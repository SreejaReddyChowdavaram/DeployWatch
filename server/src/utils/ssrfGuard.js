import dnsPromises from 'node:dns/promises';
import net from 'node:net';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
  '169.254.169.254',
]);

const ipv4ToInt = (ip) => {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return null;
  }
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
};

const inCidr4 = (ipInt, baseIp, maskBits) => {
  const baseInt = ipv4ToInt(baseIp);
  if (baseInt === null) return false;
  const mask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
};

const BLOCKED_IPV4_CIDRS = [
  ['0.0.0.0', 8],       // Current network
  ['10.0.0.0', 8],      // Private RFC1918
  ['100.64.0.0', 10],   // CGNAT RFC6598
  ['127.0.0.0', 8],     // Loopback
  ['169.254.0.0', 16],  // Link-local & Cloud Metadata
  ['172.16.0.0', 12],   // Private RFC1918
  ['192.0.0.0', 24],    // IETF Protocol Assignments
  ['192.0.2.0', 24],    // TEST-NET-1
  ['192.88.99.0', 24],  // Deprecated 6to4 relay anycast
  ['192.168.0.0', 16],  // Private RFC1918
  ['198.18.0.0', 15],   // Benchmarking
  ['198.51.100.0', 24], // TEST-NET-2
  ['203.0.113.0', 24],  // TEST-NET-3
  ['224.0.0.0', 4],     // Multicast
  ['240.0.0.0', 4],     // Reserved / Broadcast
];

// Only global unicast IPv6 (2000::/3) is monitorable; these special-purpose ranges sit inside it.
// Everything outside it (loopback, ULA, link-local, site-local, multicast) is blocked, except
// NAT64, which is judged by the IPv4 address it carries.
const GLOBAL_UNICAST_IPV6 = new net.BlockList();
GLOBAL_UNICAST_IPV6.addSubnet('2000::', 3, 'ipv6');

const BLOCKED_IPV6 = new net.BlockList();
BLOCKED_IPV6.addSubnet('2001::', 23, 'ipv6'); // IETF protocol assignments (incl. Teredo)
BLOCKED_IPV6.addSubnet('2001:db8::', 32, 'ipv6'); // Documentation
BLOCKED_IPV6.addSubnet('2002::', 16, 'ipv6'); // 6to4 (embeds arbitrary IPv4)
BLOCKED_IPV6.addSubnet('3fff::', 20, 'ipv6'); // Documentation

const NAT64_PREFIX = '64:ff9b::';

// IPv6-only networks reach IPv4 sites through 64:ff9b::/96 (RFC 6052). Returns the embedded
// IPv4 address, or null when the address is outside that prefix.
const embeddedNat64Ipv4 = (ip) => {
  const canonical = new URL(`http://[${ip}]/`).hostname.slice(1, -1);
  if (!canonical.startsWith(NAT64_PREFIX)) return null;
  const groups = canonical.slice(NAT64_PREFIX.length).split(':');
  if (groups.length > 2) return null;
  const [hi, lo] = ['0', ...groups].slice(-2).map((group) => Number.parseInt(group || '0', 16));
  return `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;
};

export const isBlockedIpAddress = (ip, { allowLoopbackForTesting = false } = {}) => {
  if (!ip || typeof ip !== 'string') return true;
  const cleaned = ip.trim().toLowerCase().split('%')[0];
  const version = net.isIP(cleaned);

  if (version === 4) {
    if (allowLoopbackForTesting && cleaned === '127.0.0.1') {
      return false;
    }
    const ipInt = ipv4ToInt(cleaned);
    if (ipInt === null) return true;
    return BLOCKED_IPV4_CIDRS.some(([base, bits]) => inCidr4(ipInt, base, bits));
  }

  if (version === 6) {
    if (cleaned === '::1' || cleaned === '::' || cleaned === '0:0:0:0:0:0:0:1') {
      return !allowLoopbackForTesting;
    }
    // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
    if (cleaned.startsWith('::ffff:')) {
      const mapped = cleaned.slice(7);
      if (net.isIPv4(mapped)) {
        return isBlockedIpAddress(mapped, { allowLoopbackForTesting });
      }
      // Hex form e.g. ::ffff:7f00:1
      const hexParts = mapped.split(':');
      if (hexParts.length === 2) {
        const hi = Number.parseInt(hexParts[0], 16);
        const lo = Number.parseInt(hexParts[1], 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
          return isBlockedIpAddress(ipv4, { allowLoopbackForTesting });
        }
      }
      return true;
    }

    const nat64Target = embeddedNat64Ipv4(cleaned);
    if (nat64Target) return isBlockedIpAddress(nat64Target);

    return !GLOBAL_UNICAST_IPV6.check(cleaned, 'ipv6') || BLOCKED_IPV6.check(cleaned, 'ipv6');
  }

  return true;
};

/**
 * Validates URL syntax, protocol, and hostname rules synchronously.
 */
export const validatePublicUrlSyntax = (
  rawUrl,
  { allowHttpForTesting = false, allowLoopbackForTesting = false } = {}
) => {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format. Please provide a valid HTTPS URL.');
  }

  const allowedProtocols = allowHttpForTesting ? ['https:', 'http:'] : ['https:'];
  if (!allowedProtocols.includes(parsed.protocol)) {
    throw new Error('Only publicly accessible HTTPS URLs are allowed.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs containing embedded credentials are not allowed.');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname) {
    throw new Error('URL must contain a valid hostname.');
  }

  if (!allowLoopbackForTesting) {
    if (
      BLOCKED_HOSTNAMES.has(hostname) ||
      hostname.endsWith('.localhost') ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal') ||
      hostname.endsWith('.arpa')
    ) {
      throw new Error('Localhost and internal hostnames are not permitted.');
    }
  }

  if (net.isIP(hostname) && isBlockedIpAddress(hostname, { allowLoopbackForTesting })) {
    throw new Error('Private, loopback, link-local, and metadata IP addresses are not permitted.');
  }

  return parsed;
};

/**
 * Resolves DNS for a hostname and validates EVERY returned IP address
 * to prevent SSRF and DNS rebinding attacks.
 */
export const resolveAndValidateHost = async (
  hostname,
  { allowLoopbackForTesting = false } = {}
) => {
  const cleanHost = hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (net.isIP(cleanHost)) {
    if (isBlockedIpAddress(cleanHost, { allowLoopbackForTesting })) {
      throw new Error('Target IP address is in a blocked private or reserved range.');
    }
    return { address: cleanHost, family: net.isIPv6(cleanHost) ? 6 : 4 };
  }

  let records;
  try {
    records = await dnsPromises.lookup(cleanHost, { all: true });
  } catch (err) {
    const dnsErr = new Error(`DNS resolution failed for ${cleanHost}`);
    dnsErr.code = err.code || 'ENOTFOUND';
    throw dnsErr;
  }

  if (!records || records.length === 0) {
    const dnsErr = new Error(`DNS resolution returned no addresses for ${cleanHost}`);
    dnsErr.code = 'ENOTFOUND';
    throw dnsErr;
  }

  for (const rec of records) {
    if (isBlockedIpAddress(rec.address, { allowLoopbackForTesting })) {
      const ssrfErr = new Error(
        `Resolved IP (${rec.address}) belongs to a blocked private or reserved network.`
      );
      ssrfErr.code = 'SSRF_BLOCKED_IP';
      throw ssrfErr;
    }
  }

  return records[0];
};

export const normalizeHealthCheckPath = (rawPath) => {
  if (!rawPath || typeof rawPath !== 'string') return '/';
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed === '/') return '/';
  if (trimmed.includes('://') || trimmed.startsWith('//')) {
    throw new Error('Health-check path must be a relative path starting with /.');
  }
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
};

export const buildHealthCheckUrl = (deploymentUrl, healthCheckPath = '/', options = {}) => {
  const parsed = validatePublicUrlSyntax(deploymentUrl, options);
  const normalizedPath = normalizeHealthCheckPath(healthCheckPath);
  const target = new URL(normalizedPath, parsed.origin);
  if (target.origin !== parsed.origin) {
    throw new Error('Health-check path cannot alter the target origin.');
  }
  return {
    deploymentUrl: parsed.origin + (parsed.pathname === '/' ? '' : parsed.pathname),
    healthCheckPath: normalizedPath,
    healthCheckUrl: target.toString(),
  };
};
