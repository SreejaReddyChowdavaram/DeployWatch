import dns from 'node:dns';
import dnsPromises from 'node:dns/promises';
import axios from 'axios';
import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

let listenersAttached = false;

const attachConnectionListeners = () => {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on('connected', () => {
    console.log('[DeployWatch] MongoDB Atlas connected.');
  });

  mongoose.connection.on('error', (err) => {
    console.error('[DeployWatch] MongoDB connection error:', err.message);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[DeployWatch] MongoDB disconnected.');
  });
};

/**
 * SRV targets must stay inside the cluster's own domain, or whoever controls the DNS answer
 * could redirect database traffic (and credentials) to their host.
 */
export const isTrustedSrvTarget = (srvHost, target) => {
  const parentDomain = srvHost.toLowerCase().split('.').slice(1).join('.');
  return (
    parentDomain.includes('.') &&
    /^[a-z0-9.-]+$/i.test(target) &&
    target.toLowerCase().endsWith(`.${parentDomain}`)
  );
};

/**
 * Resolves a mongodb+srv:// URI into a standard mongodb:// seedlist URI
 * via DNS-over-HTTPS (Google DoH) when UDP/TCP port 53 SRV lookups are blocked.
 * Never logs credentials or connection strings.
 */
const resolveSrvViaDoh = async (srvUri) => {
  const parsed = new URL(srvUri);
  const host = parsed.hostname;
  const auth = parsed.username
    ? `${encodeURIComponent(decodeURIComponent(parsed.username))}:${encodeURIComponent(
        decodeURIComponent(parsed.password)
      )}@`
    : '';

  const [srvRes, txtRes] = await Promise.all([
    axios.get('https://dns.google/resolve', {
      params: { name: `_mongodb._tcp.${host}`, type: 'SRV' },
      timeout: 5000,
    }),
    axios
      .get('https://dns.google/resolve', {
        params: { name: host, type: 'TXT' },
        timeout: 5000,
      })
      .catch(() => ({ data: {} })),
  ]);

  const srvAnswers = srvRes.data?.Answer || [];
  const seeds = srvAnswers
    .map((ans) => {
      const parts = String(ans.data || '').trim().split(/\s+/);
      if (parts.length < 4) return null;
      const port = parts[2];
      const target = parts[3].replace(/\.$/, '');
      if (!isTrustedSrvTarget(host, target)) {
        throw new Error('SRV record points outside the MongoDB cluster domain.');
      }
      return `${target}:${port}`;
    })
    .filter(Boolean);

  if (seeds.length === 0) {
    throw new Error('DoH SRV lookup returned no MongoDB hosts.');
  }

  const params = new URLSearchParams(parsed.search);
  const txtAnswers = txtRes.data?.Answer || [];
  for (const ans of txtAnswers) {
    const rawTxt = String(ans.data || '').replace(/^"|"$/g, '');
    const txtParams = new URLSearchParams(rawTxt);
    for (const [k, v] of txtParams.entries()) {
      if (!params.has(k)) params.set(k, v);
    }
  }
  if (!params.has('tls') && !params.has('ssl')) {
    params.set('tls', 'true');
  }

  const dbPath = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '/deploywatch';
  return `mongodb://${auth}${seeds.join(',')}${dbPath}?${params.toString()}`;
};

/**
 * Waits for index builds. The job lock and the one-open-incident rule rely on unique indexes,
 * so on a new database nothing may run before they exist.
 */
const ensureIndexes = async () => {
  for (const model of Object.values(mongoose.models)) {
    try {
      await model.init();
    } catch (error) {
      logger.error('index_build_failed', {
        model: model.modelName,
        errorCategory: 'DATABASE_INDEX',
        message: error.message,
      });
    }
  }
};

/**
 * Connects to MongoDB Atlas using MONGODB_URI from server/.env.
 * Falls back to public DNS (dns + dns/promises) and then DNS-over-HTTPS
 * if local DNS refuses SRV lookups for mongodb+srv:// URIs.
 * Never logs connection strings or credentials.
 */
const openConnection = async () => {
  if (!env.mongodbUri) {
    throw new Error('MONGODB_URI is not configured in server/.env');
  }

  attachConnectionListeners();

  const options = { serverSelectionTimeoutMS: 10000 };

  try {
    await mongoose.connect(env.mongodbUri, options);
    return mongoose.connection;
  } catch (error) {
    const isSrvLookupFailure =
      env.mongodbUri.startsWith('mongodb+srv://') &&
      (error.code === 'ECONNREFUSED' ||
        error.code === 'ETIMEOUT' ||
        error.message?.includes('querySrv'));

    if (!isSrvLookupFailure) {
      console.error('[DeployWatch] Failed to connect to MongoDB Atlas:', error.message);
      throw error;
    }

    console.warn('[DeployWatch] Local DNS refused SRV lookup; retrying with public DNS...');
    dns.setServers(['8.8.8.8', '1.1.1.1']);
    dnsPromises.setServers(['8.8.8.8', '1.1.1.1']);

    try {
      await mongoose.connect(env.mongodbUri, options);
      return mongoose.connection;
    } catch (dnsRetryError) {
      console.warn('[DeployWatch] Direct DNS SRV failed; resolving seedlist via HTTPS...');
      try {
        const directUri = await resolveSrvViaDoh(env.mongodbUri);
        await mongoose.connect(directUri, options);
        return mongoose.connection;
      } catch (dohError) {
        console.error('[DeployWatch] Failed to connect to MongoDB Atlas:', dohError.message || dnsRetryError.message);
        throw dohError;
      }
    }
  }
};

export const connectDatabase = async () => {
  const connection = await openConnection();
  await ensureIndexes();
  return connection;
};

export const disconnectDatabase = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    console.log('[DeployWatch] MongoDB connection closed gracefully.');
  }
};

export const isDatabaseConnected = () => mongoose.connection.readyState === 1;
