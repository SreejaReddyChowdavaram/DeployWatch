import crypto from 'node:crypto';
import { env } from '../config/env.js';

const ALGORITHM = 'aes-256-gcm';

const getEncryptionKey = () => {
  if (!env.tokenEncryptionKey || !/^[0-9a-fA-F]{64}$/.test(env.tokenEncryptionKey)) {
    throw new Error('TOKEN_ENCRYPTION_KEY must be a 64-character hex string.');
  }
  return Buffer.from(env.tokenEncryptionKey, 'hex');
};

/**
 * Encrypts a provider token using AES-256-GCM.
 * Never returns or logs plaintext.
 */
export const encryptToken = (plaintext) => {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');

  return {
    encryptedToken: encrypted,
    tokenIv: iv.toString('hex'),
    tokenAuthTag: authTag,
    tokenLast4: plaintext.slice(-4),
  };
};

/**
 * Decrypts a stored provider token in memory for backend API calls.
 */
export const decryptToken = ({ encryptedToken, tokenIv, tokenAuthTag }) => {
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    key,
    Buffer.from(tokenIv, 'hex')
  );
  decipher.setAuthTag(Buffer.from(tokenAuthTag, 'hex'));

  let decrypted = decipher.update(encryptedToken, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
};
