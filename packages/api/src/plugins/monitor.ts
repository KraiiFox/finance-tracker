import fp from 'fastify-plugin';
import { FastifyPluginAsync } from 'fastify';

interface WindowData {
  at: number;
  total: number;
  byRoute: Record<string, number>;
  byStatus: Record<string, number>;
  avgMs: number;
  slowestMs: number;
}

interface RecentRequest {
  ts: number;
  method: string;
  route: string;
  status: number;
  ms: number;
  user: string;
}

const WINDOW_MS = 60_000;
const RECENT_MAX = 300;
const HISTORY_MAX = 1440; // 24h of 1-minute windows

const monitorPlugin: FastifyPluginAsync = async (fastify) => {
  const enabled = process.env.ENABLE_REQUEST_MONITOR !== 'false';

  const boot = Date.now();
  let totals = 0;
  let window: WindowData = { at: boot, total: 0, byRoute: {}, byStatus: {}, avgMs: 0, slowestMs: 0 };
  const history: WindowData[] = [];
  const recent: RecentRequest[] = [];

  const roll = () => {
    const now = Date.now();
    if (now - window.at < WINDOW_MS) return;
    history.push(window);
    while (history.length > HISTORY_MAX) history.shift();
    window = { at: now, total: 0, byRoute: {}, byStatus: {}, avgMs: 0, slowestMs: 0 };
  };

  fastify.addHook('onRequest', async (request) => {
    if (!enabled) return;
    (request as any).__monitorStart = process.hrtime.bigint();
  });

  fastify.addHook('onResponse', async (request, reply) => {
    if (!enabled) return;
    if (request.routeOptions?.url === '/api/requests') return; // don't count ourselves

    const started = (request as any).__monitorStart as bigint | undefined;
    const ms = started ? Number(process.hrtime.bigint() - started) / 1e6 : 0;

    roll();
    window.total += 1;
    totals += 1;

    const route = request.routeOptions?.url ?? request.url;
    window.byRoute[`${request.method} ${route}`] = (window.byRoute[`${request.method} ${route}`] ?? 0) + 1;
    window.byStatus[String(reply.statusCode)] = (window.byStatus[String(reply.statusCode)] ?? 0) + 1;
    window.avgMs = window.total === 1 ? ms : (window.avgMs * (window.total - 1) + ms) / window.total;
    if (ms > window.slowestMs) window.slowestMs = ms;

    recent.push({ ts: Date.now(), method: request.method, route, status: reply.statusCode, ms, user: request.userId || 'anon' });
    while (recent.length > RECENT_MAX) recent.shift();

    fastify.log.debug({ method: request.method, route, status: reply.statusCode, ms: Number(ms.toFixed(1)), user: request.userId || 'anon' }, 'request done');
  });

  // Per-minute summary so you can watch usage without opening the endpoint.
  const timer = setInterval(() => {
    roll();
    fastify.log.info(
      { windowTotal: window.total, totals, top: Object.entries(window.byRoute).sort((a, b) => b[1] - a[1]).slice(0, 5), statuses: window.byStatus },
      'api-stats'
    );
  }, WINDOW_MS);
  fastify.addHook('onClose', () => clearInterval(timer));

  if (!enabled) return;

  // Admin-only: the request monitor exposes per-user activity across the whole instance.
  fastify.get('/api/requests', { config: { admin: true } }, async () => {
    roll();
    return {
      serverUptimeMs: Date.now() - boot,
      totals,
      currentWindow: window,
      recent,
      history: history.slice(-60),
    };
  });
};

export default fp(monitorPlugin, { name: 'request-monitor' });