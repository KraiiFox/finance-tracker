/**
 * Deep analytics — one report for a focus month, computed in SQL.
 *
 * Every query runs over the same CTE prelude:
 *   fx(code, rate)  live exchange rates injected as a VALUES table
 *   months(ym, d)   recursive month spine so empty months still appear
 *   t               the user's transactions in the 12-month window, already
 *                   converted into their display currency (amt), with
 *                   derived keys: ym, dom (day of month), dow, pk (payee key)
 *
 * The route turns the result sets into series, comparisons and a ranked list
 * of plain-language insights with suggested actions.
 */
import { sqlite } from '../db/index.js';
import { getServerRate, getUserCurrency } from './currency.js';

const pad = (n: number) => String(n).padStart(2, '0');
const ymOf = (y: number, m: number) => {
  const d = new Date(y, m, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};
const dayStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysIn = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export interface DeepInsight {
  id: string;
  tone: 'warn' | 'good' | 'info';
  title: string;
  body: string;
  action?: { label: string; href: string };
}

export async function buildDeepReport(userId: string, monthParam?: string) {
  const currency = await getUserCurrency(userId);
  const now = new Date();
  const todayYm = ymOf(now.getFullYear(), now.getMonth());
  const focusYm = monthParam && /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : todayYm;
  const [fy, fm] = focusYm.split('-').map(Number);

  const prevYms = [1, 2, 3].map((k) => ymOf(fy, fm - 1 - k));
  const prevYm = prevYms[0];
  const windowStartYm = ymOf(fy, fm - 1 - 11);
  const dim = daysIn(focusYm);
  const isCurrent = focusYm === todayYm;
  const isFuture = focusYm > todayYm;
  const dayOfMonth = isCurrent ? now.getDate() : dim;

  const fStart = `${focusYm}-01`;
  const fEnd = `${focusYm}-${pad(dim)}`;
  const wStart = `${windowStartYm}-01`;
  const lastDay = new Date(fy, fm - 1, isCurrent ? now.getDate() : dim);
  const d90 = new Date(lastDay); d90.setDate(d90.getDate() - 89);
  const heatEnd = new Date(lastDay);
  const heatStart = new Date(lastDay); heatStart.setDate(heatStart.getDate() - (7 * 13 - 1) - heatStart.getDay());

  // ── Exchange rates as a VALUES table ─────────────────────────────
  const curRows = sqlite
    .prepare(`SELECT DISTINCT upper(coalesce(currency, 'USD')) AS c FROM transactions WHERE user_id = ?`)
    .all(userId) as { c: string }[];
  const fx: { code: string; rate: number }[] = [];
  const fxMissing: string[] = [];
  for (const { c } of curRows) {
    if (c === currency) { fx.push({ code: c, rate: 1 }); continue; }
    try { fx.push({ code: c, rate: await getServerRate(c, currency) }); }
    catch { fx.push({ code: c, rate: 1 }); fxMissing.push(c); }
  }
  if (fx.length === 0) fx.push({ code: currency, rate: 1 });
  const fxValues = fx.map((_, i) => `(@fx_c${i}, @fx_r${i})`).join(', ');
  const params: Record<string, string | number> = {
    uid: userId, wstart: wStart, fstart: fStart, fend: fEnd, fym: focusYm, pym: prevYm,
    p1: prevYms[0], p2: prevYms[1], p3: prevYms[2],
    d90: dayStr(d90), hstart: dayStr(heatStart), hend: dayStr(heatEnd),
  };
  fx.forEach((f, i) => { params[`fx_c${i}`] = f.code; params[`fx_r${i}`] = f.rate; });

  const PRELUDE = `
    WITH RECURSIVE
    fx(code, rate) AS (VALUES ${fxValues}),
    months(ym, d) AS (
      SELECT substr(@wstart, 1, 7), @wstart
      UNION ALL
      SELECT substr(date(d, '+1 month'), 1, 7), date(d, '+1 month') FROM months WHERE d < @fstart
    ),
    t AS (
      SELECT tx.id, tx.date, tx.type, tx.description,
             tx.category_id AS cid, tx.payment_method_id AS pmid,
             tx.amount * coalesce(fx.rate, 1.0) AS amt,
             substr(tx.date, 1, 7) AS ym,
             CAST(strftime('%d', tx.date) AS INTEGER) AS dom,
             CAST(strftime('%w', tx.date) AS INTEGER) AS dow,
             lower(trim(tx.description)) AS pk
      FROM transactions tx
      LEFT JOIN fx ON fx.code = upper(coalesce(tx.currency, 'USD'))
      WHERE tx.user_id = @uid AND tx.date >= @wstart AND tx.date <= @fend
    )`;
  const q = <T>(body: string) => sqlite.prepare(`${PRELUDE}\n${body}`).all(params) as T[];

  // ── 1. Monthly series with rolling 3-month average (window fn) ───
  const monthly = q<{ ym: string; inc: number; exp: number; n: number; exp_avg3: number | null; inc_avg3: number | null }>(`
    , agg AS (
      SELECT ym,
             sum(CASE WHEN type = 'income' THEN amt ELSE 0 END) AS inc,
             sum(CASE WHEN type = 'expense' THEN amt ELSE 0 END) AS exp,
             count(*) AS n
      FROM t GROUP BY ym
    )
    SELECT m.ym, coalesce(a.inc, 0) AS inc, coalesce(a.exp, 0) AS exp, coalesce(a.n, 0) AS n,
           avg(coalesce(a.exp, 0)) OVER w AS exp_avg3,
           avg(coalesce(a.inc, 0)) OVER w AS inc_avg3
    FROM months m LEFT JOIN agg a ON a.ym = m.ym
    WINDOW w AS (ORDER BY m.ym ROWS BETWEEN 3 PRECEDING AND 1 PRECEDING)
    ORDER BY m.ym`);

  const focusRow = monthly.find((r) => r.ym === focusYm) ?? { ym: focusYm, inc: 0, exp: 0, n: 0, exp_avg3: 0, inc_avg3: 0 };
  const activeMonths = monthly.filter((r) => r.ym < focusYm && r.n > 0);
  const typicalSpend = focusRow.exp_avg3 ?? 0;
  const typicalIncome = focusRow.inc_avg3 ?? 0;

  // ── 2. Category × month pivot joined to categories ───────────────
  const catRows = q<{ cid: string | null; name: string | null; color: string | null; icon: string | null; ym: string; s: number; n: number }>(`
    SELECT t.cid, c.name, c.color, c.icon, t.ym, sum(t.amt) AS s, count(*) AS n
    FROM t LEFT JOIN categories c ON c.id = t.cid
    WHERE t.type = 'expense'
    GROUP BY t.cid, t.ym`);
  const last6 = monthly.slice(-6).map((m) => m.ym);
  const catMap = new Map<string, { id: string | null; name: string; color: string; icon: string | null; byYm: Record<string, number>; count: number }>();
  for (const r of catRows) {
    const key = r.cid ?? '__none';
    if (!catMap.has(key)) catMap.set(key, { id: r.cid, name: r.name ?? 'Uncategorized', color: r.color ?? '#9AA3A2', icon: r.icon, byYm: {}, count: 0 });
    const e = catMap.get(key)!;
    e.byYm[r.ym] = (e.byYm[r.ym] ?? 0) + r.s;
    if (r.ym === focusYm) e.count += r.n;
  }
  const categories = [...catMap.values()].map((c) => {
    const current = c.byYm[focusYm] ?? 0;
    const previous = c.byYm[prevYm] ?? 0;
    const typical = prevYms.reduce((s, ym) => s + (c.byYm[ym] ?? 0), 0) / 3;
    const delta = current - typical;
    return {
      id: c.id, name: c.name, color: c.color, icon: c.icon,
      current: round2(current), previous: round2(previous), typical: round2(typical),
      delta: round2(delta), deltaPct: typical > 0 ? Math.round((delta / typical) * 100) : null,
      share: focusRow.exp > 0 ? Math.round((current / focusRow.exp) * 1000) / 10 : 0,
      count: c.count,
      series: last6.map((ym) => round2(c.byYm[ym] ?? 0)),
    };
  }).filter((c) => c.current > 0 || c.typical > 0)
    .sort((a, b) => b.current - a.current);

  // ── 3. Spending pace: cumulative by day of month ─────────────────
  const paceRows = q<{ ym: string; dom: number; s: number }>(`
    SELECT ym, dom, sum(amt) AS s FROM t
    WHERE type = 'expense' AND ym IN (@fym, @p1, @p2, @p3)
    GROUP BY ym, dom`);
  const cumFor = (ym: string, len: number) => {
    const daily = new Array(len).fill(0);
    for (const r of paceRows) if (r.ym === ym && r.dom <= len) daily[r.dom - 1] += r.s;
    let run = 0;
    return daily.map((v) => round2((run += v)));
  };
  const focusCum = cumFor(focusYm, dim);
  const prevCum = cumFor(prevYm, dim);
  const typicalCum = new Array(dim).fill(0).map((_, i) => {
    const vals = prevYms.map((ym) => { const c = cumFor(ym, Math.min(dim, daysIn(ym))); return c[Math.min(i, c.length - 1)]; });
    return round2(vals.reduce((a, b) => a + b, 0) / 3);
  });
  const spentSoFar = focusCum[dayOfMonth - 1] ?? 0;
  const typicalSoFar = typicalCum[dayOfMonth - 1] ?? 0;
  const typicalTotal = typicalCum[dim - 1] ?? 0;
  let projected = spentSoFar;
  if (isCurrent) {
    projected = typicalTotal > 0
      ? spentSoFar + Math.max(0, typicalTotal - typicalSoFar)
      : dayOfMonth > 0 ? (spentSoFar / dayOfMonth) * dim : spentSoFar;
  }
  const pace = {
    days: dim, dayOfMonth, isCurrent,
    focus: isCurrent ? focusCum.slice(0, dayOfMonth) : focusCum,
    previous: prevCum, typical: typicalCum,
    spentSoFar: round2(spentSoFar), typicalSoFar: round2(typicalSoFar),
    typicalTotal: round2(typicalTotal), projected: round2(projected),
  };

  // ── 4. Recurring charges: same payee, ≥3 months, stable amount ──
  const recurringRows = q<{ pk: string; label: string; n: number; months: number; avg_amt: number; first: string; last: string; cat: string | null; color: string | null; last_amt: number; prior_avg: number | null; tracked: number }>(`
    , p AS (
      SELECT pk, max(description) AS label, count(*) AS n, count(DISTINCT ym) AS months,
             avg(amt) AS avg_amt, avg(amt * amt) - avg(amt) * avg(amt) AS var,
             min(date) AS first, max(date) AS last, max(cid) AS cid
      FROM t WHERE type = 'expense' GROUP BY pk
    ),
    ranked AS (
      SELECT pk, amt, row_number() OVER (PARTITION BY pk ORDER BY date DESC) AS rn
      FROM t WHERE type = 'expense'
    )
    SELECT p.pk, p.label, p.n, p.months, p.avg_amt, p.first, p.last,
           c.name AS cat, c.color,
           (SELECT amt FROM ranked r WHERE r.pk = p.pk AND r.rn = 1) AS last_amt,
           (SELECT avg(amt) FROM ranked r WHERE r.pk = p.pk AND r.rn > 1) AS prior_avg,
           EXISTS (
             SELECT 1 FROM recurring_bills b
             WHERE b.user_id = @uid AND b.is_active = 1
               AND (instr(p.pk, lower(b.name)) > 0 OR instr(lower(b.name), p.pk) > 0
                    OR instr(p.pk, lower(substr(b.name, 1, instr(b.name || ' ', ' ') - 1))) = 1)
           ) AS tracked
    FROM p LEFT JOIN categories c ON c.id = p.cid
    WHERE p.months >= 3 AND p.n <= p.months * 2
      AND p.var <= (0.2 * p.avg_amt) * (0.2 * p.avg_amt)
    ORDER BY p.avg_amt * p.months DESC
    LIMIT 15`);
  const monthsBetween = (a: string, b: string) => {
    const [ay, am] = a.split('-').map(Number); const [by, bm] = b.split('-').map(Number);
    return (by - ay) * 12 + (bm - am) + 1;
  };
  const recurring = recurringRows.map((r) => {
    const span = Math.max(1, monthsBetween(r.first, r.last));
    const perYear = (r.n / span) * 12;
    const lastSeenDays = Math.round((lastDay.getTime() - new Date(r.last + 'T00:00:00').getTime()) / 86400000);
    const priceChange = r.prior_avg && r.prior_avg > 0 ? Math.round(((r.last_amt - r.prior_avg) / r.prior_avg) * 100) : 0;
    return {
      name: r.label, category: r.cat, color: r.color,
      amount: round2(r.last_amt), average: round2(r.avg_amt),
      perYear: Math.round(perYear * 10) / 10, annualCost: round2(r.avg_amt * perYear),
      occurrences: r.n, lastDate: r.last, lastSeenDays,
      tracked: !!r.tracked, priceChange,
      possiblyCancelled: lastSeenDays > 45,
    };
  });

  // ── 5. Merchants (payees) — last 90 days ─────────────────────────
  const merchantRows = q<{ label: string; n: number; total: number; avg_amt: number; last: string; cat: string | null; color: string | null; grand: number }>(`
    , m AS (
      SELECT pk, max(description) AS label, count(*) AS n, sum(amt) AS total, avg(amt) AS avg_amt,
             max(date) AS last, max(cid) AS cid
      FROM t WHERE type = 'expense' AND date >= @d90 GROUP BY pk
    )
    SELECT m.label, m.n, m.total, m.avg_amt, m.last, c.name AS cat, c.color,
           sum(m.total) OVER () AS grand
    FROM m LEFT JOIN categories c ON c.id = m.cid
    ORDER BY m.total DESC LIMIT 10`);
  const merchants = merchantRows.map((r) => ({
    name: r.label, visits: r.n, total: round2(r.total), averageTicket: round2(r.avg_amt),
    lastDate: r.last, category: r.cat, color: r.color,
    share: r.grand > 0 ? Math.round((r.total / r.grand) * 1000) / 10 : 0,
  }));

  // ── 6. Rhythm: daily heatmap (13 weeks) + weekday averages ───────
  const dailyRows = q<{ date: string; s: number; n: number }>(`
    SELECT date, sum(amt) AS s, count(*) AS n FROM t
    WHERE type = 'expense' AND date >= @hstart AND date <= @hend
    GROUP BY date`);
  const dayMap = new Map(dailyRows.map((r) => [r.date, r]));
  const heatmap: { date: string; amount: number; count: number; dow: number }[] = [];
  const dowTotals = new Array(7).fill(0), dowDays = new Array(7).fill(0);
  for (let d = new Date(heatStart); d <= heatEnd; d.setDate(d.getDate() + 1)) {
    const key = dayStr(d); const r = dayMap.get(key);
    heatmap.push({ date: key, amount: round2(r?.s ?? 0), count: r?.n ?? 0, dow: d.getDay() });
    dowTotals[d.getDay()] += r?.s ?? 0; dowDays[d.getDay()] += 1;
  }
  const weekdays = dowTotals.map((tot, i) => ({ dow: i, average: round2(dowDays[i] ? tot / dowDays[i] : 0) }));

  // ── 7. Unusual transactions (z-score within category) ────────────
  const anomalyRows = q<{ id: string; date: string; description: string; amt: number; cat: string | null; color: string | null; usual: number }>(`
    , cs AS (
      SELECT cid, avg(amt) AS a, avg(amt * amt) - avg(amt) * avg(amt) AS v, count(*) AS n
      FROM t WHERE type = 'expense' GROUP BY cid
    )
    SELECT t.id, t.date, t.description, t.amt, c.name AS cat, c.color, cs.a AS usual
    FROM t
    JOIN cs ON cs.cid IS t.cid
    LEFT JOIN categories c ON c.id = t.cid
    WHERE t.type = 'expense' AND t.ym = @fym AND cs.n >= 4
      AND t.amt > 2 * cs.a AND (t.amt - cs.a) * (t.amt - cs.a) > 4 * cs.v
    ORDER BY t.amt / cs.a DESC
    LIMIT 6`);
  const anomalies = anomalyRows.map((r) => ({
    id: r.id, date: r.date, description: r.description, amount: round2(r.amt),
    category: r.cat ?? 'Uncategorized', color: r.color, usual: round2(r.usual),
    multiple: Math.round((r.amt / r.usual) * 10) / 10,
  }));

  // ── 8. Small purchases: bottom third of your ticket sizes (NTILE) ─
  const small = q<{ threshold: number | null; cur_n: number; cur_s: number; prev_n: number; prev_s: number }>(`
    , q AS (SELECT amt, ntile(3) OVER (ORDER BY amt) AS tile FROM t WHERE type = 'expense'),
    th AS (SELECT max(amt) AS threshold FROM q WHERE tile = 1)
    SELECT th.threshold,
           sum(CASE WHEN t.ym = @fym THEN 1 ELSE 0 END) AS cur_n,
           sum(CASE WHEN t.ym = @fym THEN t.amt ELSE 0 END) AS cur_s,
           sum(CASE WHEN t.ym = @pym THEN 1 ELSE 0 END) AS prev_n,
           sum(CASE WHEN t.ym = @pym THEN t.amt ELSE 0 END) AS prev_s
    FROM t, th WHERE t.type = 'expense' AND t.amt <= th.threshold`)[0];
  const smallPurchases = {
    threshold: round2(small?.threshold ?? 0),
    count: small?.cur_n ?? 0, total: round2(small?.cur_s ?? 0),
    previousCount: small?.prev_n ?? 0, previousTotal: round2(small?.prev_s ?? 0),
  };

  // ── 9. Income sources (12 months) ────────────────────────────────
  const incomeRows = q<{ label: string; total: number; n: number; months: number; grand: number }>(`
    , s AS (
      SELECT coalesce(c.name, max(t.description)) AS label, sum(t.amt) AS total, count(*) AS n, count(DISTINCT t.ym) AS months
      FROM t LEFT JOIN categories c ON c.id = t.cid
      WHERE t.type = 'income' GROUP BY coalesce(t.cid, t.pk)
    )
    SELECT label, total, n, months, sum(total) OVER () AS grand FROM s ORDER BY total DESC LIMIT 6`);
  const incomeMonths = monthly.filter((m) => m.ym <= focusYm).map((m) => m.inc).filter((v) => v > 0);
  const incMean = incomeMonths.reduce((a, b) => a + b, 0) / Math.max(1, incomeMonths.length);
  const incSd = Math.sqrt(incomeMonths.reduce((a, b) => a + (b - incMean) ** 2, 0) / Math.max(1, incomeMonths.length));
  const income = {
    sources: incomeRows.map((r) => ({ name: r.label, total: round2(r.total), count: r.n, months: r.months, share: r.grand > 0 ? Math.round((r.total / r.grand) * 1000) / 10 : 0 })),
    monthlyAverage: round2(incMean),
    stability: incMean > 0 ? Math.max(0, Math.round(100 - (incSd / incMean) * 100)) : 0,
  };

  // ── 10. Budget forecast (active budgets × category spend) ────────
  const budgetRows = sqlite.prepare(`
    SELECT b.id, b.name, b.amount, b.period, b.category_id AS cid, c.name AS cat, c.color
    FROM budgets b LEFT JOIN categories c ON c.id = b.category_id
    WHERE b.user_id = ? AND b.is_active = 1`).all(userId) as { id: string; name: string; amount: number; period: string; cid: string | null; cat: string | null; color: string | null }[];
  const perMonth: Record<string, number> = { weekly: 52 / 12, monthly: 1, quarterly: 1 / 3, yearly: 1 / 12 };
  const budgetsOut = budgetRows.map((b) => {
    const limit = b.amount * (perMonth[b.period] ?? 1);
    const cat = b.cid ? categories.find((c) => c.id === b.cid) : null;
    const spent = b.cid ? (cat?.current ?? 0) : focusRow.exp;
    const proj = isCurrent && dayOfMonth > 0 ? (spent / dayOfMonth) * dim : spent;
    return {
      id: b.id, name: b.name, category: b.cat, color: b.color, period: b.period,
      monthlyLimit: round2(limit), spent: round2(spent), projected: round2(proj),
      projectedPct: limit > 0 ? Math.round((proj / limit) * 100) : 0,
    };
  }).sort((a, b) => b.projectedPct - a.projectedPct);

  // ── 11. Housekeeping: uncategorized ──────────────────────────────
  const unc = q<{ n: number; s: number }>(`SELECT count(*) AS n, coalesce(sum(amt), 0) AS s FROM t WHERE cid IS NULL AND type = 'expense'`)[0];

  // ── Headline ─────────────────────────────────────────────────────
  const headline = {
    income: round2(focusRow.inc), spent: round2(focusRow.exp), net: round2(focusRow.inc - focusRow.exp),
    savingsRate: focusRow.inc > 0 ? Math.round(((focusRow.inc - focusRow.exp) / focusRow.inc) * 1000) / 10 : 0,
    typicalSpend: round2(typicalSpend), typicalIncome: round2(typicalIncome),
    spendVsTypicalPct: typicalSpend > 0 ? Math.round(((focusRow.exp - typicalSpend) / typicalSpend) * 100) : null,
    dailyAverage: round2(dayOfMonth > 0 ? focusRow.exp / dayOfMonth : 0),
    transactionCount: focusRow.n,
    projected: round2(projected),
  };

  // ── Insights: plain-language, ranked, with actions ───────────────
  const fmt = (n: number) => {
    try { return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: n >= 1000 ? 0 : 2 }).format(n); }
    catch { return `${currency} ${n.toFixed(2)}`; }
  };
  const monthName = new Date(fy, fm - 1, 1).toLocaleDateString('en-US', { month: 'long' });
  const insights: DeepInsight[] = [];
  const hasHistory = activeMonths.length >= 1 && typicalSpend > 0;

  if (isCurrent && hasHistory && dayOfMonth >= 5) {
    const diff = projected - typicalTotal;
    if (Math.abs(diff) / typicalTotal > 0.1) {
      insights.push({
        id: 'pace', tone: diff > 0 ? 'warn' : 'good',
        title: diff > 0 ? `On pace to overspend by ${fmt(diff)}` : `On pace to spend ${fmt(-diff)} less than usual`,
        body: `At your current rate you'll spend about ${fmt(projected)} in ${monthName}, against a typical ${fmt(typicalTotal)}.`,
      });
    }
  } else if (!isCurrent && !isFuture && hasHistory && headline.spendVsTypicalPct !== null && Math.abs(headline.spendVsTypicalPct) >= 10) {
    const up = headline.spendVsTypicalPct > 0;
    insights.push({
      id: 'month', tone: up ? 'warn' : 'good',
      title: `${monthName} spending was ${Math.abs(headline.spendVsTypicalPct)}% ${up ? 'above' : 'below'} normal`,
      body: `You spent ${fmt(focusRow.exp)} versus your 3-month average of ${fmt(typicalSpend)}.`,
    });
  }

  const movers = categories.filter((c) => c.id !== null && c.typical > 0 && Math.abs(c.delta) >= Math.max(20, c.typical * 0.25));
  const changeText = (c: { current: number; typical: number; deltaPct: number | null }) =>
    c.deltaPct === null ? '' : c.deltaPct > 200 ? ` (${(c.current / c.typical).toFixed(1)}× usual)` : ` (${c.deltaPct > 0 ? '+' : ''}${c.deltaPct}%)`;
  const upMover = [...movers].sort((a, b) => b.delta - a.delta)[0];
  const downMover = [...movers].sort((a, b) => a.delta - b.delta)[0];
  if (upMover && upMover.delta > 0) {
    insights.push({
      id: 'mover-up', tone: 'warn',
      title: `${upMover.name} is up ${fmt(upMover.delta)}`,
      body: `${fmt(upMover.current)} this month vs a usual ${fmt(upMover.typical)}${changeText(upMover)}.`,
      action: { label: 'See transactions', href: '/transactions' },
    });
  }
  if (downMover && downMover.delta < 0) {
    insights.push({
      id: 'mover-down', tone: 'good',
      title: `You cut ${downMover.name} by ${fmt(-downMover.delta)}`,
      body: `${fmt(downMover.current)} this month vs a usual ${fmt(downMover.typical)}${changeText(downMover)}.`,
    });
  }

  const untracked = recurring.filter((r) => !r.tracked && !r.possiblyCancelled);
  if (untracked.length > 0) {
    const yearly = untracked.reduce((s, r) => s + r.annualCost, 0);
    insights.push({
      id: 'untracked', tone: 'info',
      title: `${untracked.length} repeating charge${untracked.length > 1 ? 's' : ''} not tracked as bills`,
      body: `${untracked.slice(0, 3).map((r) => r.name).join(', ')}${untracked.length > 3 ? '…' : ''} cost about ${fmt(yearly)} a year.`,
      action: { label: 'Add as bills', href: '/bills' },
    });
  }
  const hike = recurring.filter((r) => r.priceChange >= 5 && !r.possiblyCancelled).sort((a, b) => b.priceChange - a.priceChange)[0];
  if (hike) {
    insights.push({
      id: 'price', tone: 'warn',
      title: `${hike.name} went up ${hike.priceChange}%`,
      body: `The latest charge was ${fmt(hike.amount)}, compared with ${fmt(hike.average)} on average.`,
    });
  }
  if (anomalies[0]) {
    const a = anomalies[0];
    insights.push({
      id: 'anomaly', tone: 'info',
      title: `Unusual: ${a.description}`,
      body: `${fmt(a.amount)} is ${a.multiple}× your typical ${a.category} purchase of ${fmt(a.usual)}.`,
    });
  }
  const over = budgetsOut.find((b) => b.projectedPct >= 100);
  if (over) {
    insights.push({
      id: 'budget', tone: 'warn',
      title: isCurrent ? `${over.name} is heading for ${over.projectedPct}%` : `${over.name} ended at ${over.projectedPct}%`,
      body: `${fmt(over.spent)} spent of a ${fmt(over.monthlyLimit)} monthly limit${isCurrent ? `, projecting ${fmt(over.projected)}` : ''}.`,
      action: { label: 'Review budget', href: '/budgets' },
    });
  }
  if (smallPurchases.count >= 5 && focusRow.exp > 0) {
    insights.push({
      id: 'small', tone: 'info',
      title: `${smallPurchases.count} small purchases added up to ${fmt(smallPurchases.total)}`,
      body: `Everything under ${fmt(smallPurchases.threshold)} — ${Math.round((smallPurchases.total / focusRow.exp) * 100)}% of ${monthName}'s spending.`,
    });
  }
  const weekdayAvg = [1, 2, 3, 4, 5].reduce((s, i) => s + weekdays[i].average, 0) / 5;
  const topDay = [...weekdays].sort((a, b) => b.average - a.average)[0];
  if (topDay && weekdayAvg > 0 && topDay.average > weekdayAvg * 1.5) {
    const dn = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'][topDay.dow];
    insights.push({
      id: 'weekday', tone: 'info',
      title: `${dn} are your most expensive day`,
      body: `You spend ${fmt(topDay.average)} on an average ${dn.slice(0, -1)}, ${(topDay.average / weekdayAvg).toFixed(1)}× a typical weekday.`,
    });
  }
  if (unc && unc.n >= 3) {
    insights.push({
      id: 'uncat', tone: 'info',
      title: `${unc.n} transactions are uncategorized`,
      body: `${fmt(unc.s)} in the last 12 months isn't counted in any category. A rule can sort these automatically.`,
      action: { label: 'Create a rule', href: '/automations' },
    });
  }
  if (income.sources[0] && income.sources[0].share >= 85 && income.sources.length >= 1 && focusRow.inc > 0) {
    insights.push({
      id: 'income-conc', tone: 'info',
      title: `${Math.round(income.sources[0].share)}% of income is from ${income.sources[0].name}`,
      body: `Your income relies on one source; ${income.stability}% month-to-month stability over the last year.`,
    });
  }
  if (headline.savingsRate >= 20 && focusRow.inc > 0) {
    insights.push({
      id: 'saving', tone: 'good',
      title: `You saved ${headline.savingsRate}% of income`,
      body: `${fmt(headline.net)} kept in ${monthName}.`,
    });
  }
  const order = { warn: 0, info: 1, good: 2 } as const;
  insights.sort((a, b) => order[a.tone] - order[b.tone]);

  return {
    month: focusYm, previousMonth: prevYm, currency, isCurrent, fxMissing,
    headline, insights: insights.slice(0, 8),
    monthly: monthly.map((m) => ({ ym: m.ym, income: round2(m.inc), expenses: round2(m.exp), net: round2(m.inc - m.exp), count: m.n })),
    categories, pace, recurring, merchants, heatmap, weekdays, anomalies, smallPurchases, income,
    budgets: budgetsOut,
    uncategorized: { count: unc?.n ?? 0, total: round2(unc?.s ?? 0) },
  };
}
