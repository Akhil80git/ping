import dns from 'node:dns/promises';
import net from 'node:net';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata.goog',
  '169.254.169.254',
  '0.0.0.0',
  '::1',
  '::',
]);

function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return 0;
  }
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

function isBlockedIpv4(ip: string): boolean {
  const num = ipv4ToInt(ip);
  const ranges: Array<[number, number]> = [
    [ipv4ToInt('0.0.0.0'), ipv4ToInt('0.255.255.255')],       // Current network
    [ipv4ToInt('10.0.0.0'), ipv4ToInt('10.255.255.255')],     // Private RFC1918
    [ipv4ToInt('100.64.0.0'), ipv4ToInt('100.127.255.255')],  // CGNAT RFC6598
    [ipv4ToInt('127.0.0.0'), ipv4ToInt('127.255.255.255')],   // Loopback
    [ipv4ToInt('169.254.0.0'), ipv4ToInt('169.254.255.255')], // Link-local / Cloud Metadata
    [ipv4ToInt('172.16.0.0'), ipv4ToInt('172.31.255.255')],   // Private RFC1918
    [ipv4ToInt('192.0.0.0'), ipv4ToInt('192.0.0.255')],       // IETF protocol
    [ipv4ToInt('192.168.0.0'), ipv4ToInt('192.168.255.255')], // Private RFC1918
    [ipv4ToInt('198.18.0.0'), ipv4ToInt('198.19.255.255')],   // Benchmark
    [ipv4ToInt('224.0.0.0'), ipv4ToInt('255.255.255.255')],   // Multicast & Reserved
  ];
  return ranges.some(([start, end]) => num >= start && num <= end);
}

export function isBlockedIpAddress(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  if (!ip) return true;

  // Handle IPv4-mapped IPv6 like ::ffff:127.0.0.1
  if (ip.startsWith('::ffff:')) {
    const v4 = ip.slice(7);
    if (net.isIPv4(v4)) {
      return isBlockedIpv4(v4);
    }
  }

  if (net.isIPv4(ip)) {
    return isBlockedIpv4(ip);
  }

  if (net.isIPv6(ip)) {
    if (ip === '::1' || ip === '::') return true;
    // Unique local (fc00::/7) and link-local (fe80::/10)
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true;
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
      return true;
    }
    return false;
  }

  return true;
}

export interface ValidatedUrlResult {
  ok: true;
  normalizedUrl: string;
  hostname: string;
}

export interface InvalidUrlResult {
  ok: false;
  reason: string;
}

export async function validatePublicTargetUrl(rawInput: string): Promise<ValidatedUrlResult | InvalidUrlResult> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, reason: 'URL cannot be empty.' };
  }

  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { ok: false, reason: 'Invalid URL format. Example: https://my-app.onrender.com' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Only http:// and https:// URLs are supported.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'URLs with embedded credentials are not allowed.' };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    return { ok: false, reason: 'Local, loopback, and internal network hosts cannot be monitored.' };
  }

  if (net.isIP(hostname)) {
    if (isBlockedIpAddress(hostname)) {
      return { ok: false, reason: 'Private or reserved IP addresses cannot be monitored.' };
    }
    return { ok: true, normalizedUrl: parsed.toString(), hostname };
  }

  try {
    const records = await dns.lookup(hostname, { all: true });
    if (!records.length) {
      return { ok: false, reason: 'Hostname could not be resolved.' };
    }
    for (const rec of records) {
      if (isBlockedIpAddress(rec.address)) {
        return { ok: false, reason: 'Target hostname resolves to a private or restricted IP address.' };
      }
    }
  } catch {
    return { ok: false, reason: 'Could not resolve hostname DNS. Verify the domain exists.' };
  }

  return { ok: true, normalizedUrl: parsed.toString(), hostname };
}

export async function isSafeBrowserSubrequestUrl(rawUrl: string): Promise<boolean> {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'data:' || parsed.protocol === 'blob:' || parsed.protocol === 'about:') {
      return true;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
      return false;
    }
    if (net.isIP(hostname)) {
      return !isBlockedIpAddress(hostname);
    }
    const records = await dns.lookup(hostname, { all: true });
    return records.length > 0 && records.every((r) => !isBlockedIpAddress(r.address));
  } catch {
    return false;
  }
}
