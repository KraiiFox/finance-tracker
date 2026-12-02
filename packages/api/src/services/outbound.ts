/**
 * Outbound request guard (SSRF protection).
 *
 * Every server-side request to a user-supplied URL (webhooks, AI endpoint) goes
 * through an http(s) Agent that checks the *actual* IP being connected to, at
 * connect time. That covers DNS rebinding and redirects too, since each new
 * connection goes through the same check.
 *
 * Policy:
 *  - Cloud metadata / link-local addresses are always blocked.
 *  - Loopback, private (RFC1918), CGNAT, ULA etc. are blocked unless the
 *    requesting user is an admin (the self-hoster, who may legitimately point
 *    the AI at a local Ollama or a webhook at Home Assistant) or
 *    ALLOW_PRIVATE_OUTBOUND=true is set.
 */
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { db } from '../db/index.js';
import { users } from '../db/schema.js';
import { eq } from 'drizzle-orm';

const alwaysBlocked = new net.BlockList();
alwaysBlocked.addSubnet('169.254.0.0', 16, 'ipv4'); // link-local, incl. cloud metadata 169.254.169.254
alwaysBlocked.addSubnet('0.0.0.0', 8, 'ipv4'); // "this network"
alwaysBlocked.addSubnet('224.0.0.0', 4, 'ipv4'); // multicast
alwaysBlocked.addSubnet('240.0.0.0', 4, 'ipv4'); // reserved + broadcast
alwaysBlocked.addSubnet('fe80::', 10, 'ipv6'); // link-local
alwaysBlocked.addSubnet('ff00::', 8, 'ipv6'); // multicast
alwaysBlocked.addAddress('::', 'ipv6'); // unspecified
alwaysBlocked.addAddress('fd00:ec2::254', 'ipv6'); // AWS IMDS over IPv6

const privateRanges = new net.BlockList();
privateRanges.addSubnet('127.0.0.0', 8, 'ipv4'); // loopback
privateRanges.addSubnet('10.0.0.0', 8, 'ipv4');
privateRanges.addSubnet('172.16.0.0', 12, 'ipv4');
privateRanges.addSubnet('192.168.0.0', 16, 'ipv4');
privateRanges.addSubnet('100.64.0.0', 10, 'ipv4'); // CGNAT
privateRanges.addSubnet('198.18.0.0', 15, 'ipv4'); // benchmarking
privateRanges.addAddress('::1', 'ipv6'); // loopback
privateRanges.addSubnet('fc00::', 7, 'ipv6'); // unique local

const METADATA_HOSTNAMES = new Set(['metadata.google.internal', 'metadata.internal', 'instance-data']);

/** Unwrap IPv4-mapped IPv6 (::ffff:127.0.0.1) so it is checked as IPv4. */
function normalize(address: string): { address: string; type: 'ipv4' | 'ipv6' } {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return { address: mapped[1], type: 'ipv4' };
  return { address, type: net.isIPv6(address) ? 'ipv6' : 'ipv4' };
}

/** Returns a reason string if the address may not be contacted, otherwise null. */
export function blockedReason(address: string, allowPrivate: boolean): string | null {
  const { address: a, type } = normalize(address);
  if (alwaysBlocked.check(a, type)) return `address ${address} is not allowed`;
  if (!allowPrivate && privateRanges.check(a, type)) {
    return `address ${address} is on a private or local network`;
  }
  return null;
}

export class OutboundBlockedError extends Error {
  constructor(reason: string) {
    super(`Outbound request blocked: ${reason}`);
    this.name = 'OutboundBlockedError';
  }
}

/** Whether this user may send requests to private/local network addresses. */
export function userMayReachPrivate(userId: string): boolean {
  if (process.env.ALLOW_PRIVATE_OUTBOUND === 'true') return true;
  const u = db.select({ role: users.role }).from(users).where(eq(users.id, userId)).get();
  return u?.role === 'admin';
}

function guardedLookup(allowPrivate: boolean): net.LookupFunction {
  return (hostname, options, callback) => {
    dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
      if (err) return (callback as any)(err);
      const list = addresses as dns.LookupAddress[];
      for (const { address } of list) {
        const reason = blockedReason(address, allowPrivate);
        if (reason) return (callback as any)(new OutboundBlockedError(`${hostname} resolves to ${reason.replace(/^address /, '')}`));
      }
      if ((options as dns.LookupOptions).all) return (callback as any)(null, list);
      return callback(null, list[0].address, list[0].family);
    });
  };
}

/** Literal IP hosts skip DNS lookup entirely, so check them before connecting. */
function checkLiteralHost(host: string | undefined | null, allowPrivate: boolean) {
  if (!host) return;
  const bare = host.replace(/^\[|\]$/g, '');
  if (net.isIP(bare)) {
    const reason = blockedReason(bare, allowPrivate);
    if (reason) throw new OutboundBlockedError(reason);
  }
}

class GuardedHttpAgent extends http.Agent {
  constructor(private allowPrivate: boolean) {
    super({ lookup: guardedLookup(allowPrivate) } as http.AgentOptions);
  }
  createConnection(options: any, cb?: any) {
    checkLiteralHost(options.host, this.allowPrivate);
    return (http.Agent.prototype as any).createConnection.call(this, options, cb);
  }
}

class GuardedHttpsAgent extends https.Agent {
  constructor(private allowPrivate: boolean) {
    super({ lookup: guardedLookup(allowPrivate) } as https.AgentOptions);
  }
  createConnection(options: any, cb?: any) {
    checkLiteralHost(options.host, this.allowPrivate);
    return (https.Agent.prototype as any).createConnection.call(this, options, cb);
  }
}

/** An agent for `url`'s protocol that refuses to connect to disallowed addresses. */
export function guardedAgent(url: string, allowPrivate: boolean): http.Agent {
  return new URL(url).protocol === 'https:' ? new GuardedHttpsAgent(allowPrivate) : new GuardedHttpAgent(allowPrivate);
}

/**
 * Up-front validation for user-supplied URLs (used when saving settings/webhooks
 * so the user gets a clear error). The connect-time agent check is what actually
 * enforces the policy.
 */
export async function validateOutboundUrl(rawUrl: string, allowPrivate: boolean): Promise<string | null> {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    return 'Invalid URL';
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return 'Only http and https URLs are allowed';
  if (u.username || u.password) return 'URLs with embedded credentials are not allowed';

  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (METADATA_HOSTNAMES.has(host) || host.endsWith('.metadata.google.internal')) return 'This host is not allowed';

  if (net.isIP(host)) return blockedReason(host, allowPrivate) ? privateMessage(allowPrivate) : null;

  try {
    const addresses = await dns.promises.lookup(host, { all: true });
    for (const { address } of addresses) {
      if (blockedReason(address, allowPrivate)) return privateMessage(allowPrivate);
    }
  } catch {
    return `Could not resolve host "${host}"`;
  }
  return null;
}

function privateMessage(allowPrivate: boolean): string {
  return allowPrivate
    ? 'This address is not allowed'
    : 'Local and private network addresses can only be used by an administrator';
}

/**
 * POST a body to a user-supplied URL through the guarded agent. Redirects are
 * not followed. Resolves to the HTTP status code.
 */
export function guardedPost(
  url: string,
  headers: Record<string, string>,
  body: string,
  opts: { allowPrivate: boolean; timeoutMs: number }
): Promise<number> {
  const u = new URL(url);
  const host = u.hostname.toLowerCase();
  if (METADATA_HOSTNAMES.has(host) || host.endsWith('.metadata.google.internal')) {
    return Promise.reject(new OutboundBlockedError('metadata host'));
  }
  const mod = u.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = mod.request(
      u,
      {
        method: 'POST',
        agent: guardedAgent(url, opts.allowPrivate),
        headers: { ...headers, 'Content-Length': Buffer.byteLength(body).toString() },
        timeout: opts.timeoutMs,
      },
      (res) => {
        res.resume(); // discard body
        resolve(res.statusCode ?? 0);
      }
    );
    req.on('timeout', () => req.destroy(new Error('Request timed out')));
    req.on('error', reject);
    req.end(body);
  });
}
