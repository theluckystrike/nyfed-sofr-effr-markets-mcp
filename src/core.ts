// Core business logic for Federal Reserve Bank of New York Markets Data API (SOFR, EFFR, OBFR, Repo, SOMA).
import type { FetchText } from './types.js';

export const REPO = 'nyfed-sofr-effr-markets-mcp';
export const BUNDLE_URL = `https://mcp.zovo.one/buy/bundle?src=gh.${REPO}`;
export const CHECK_URL = 'https://www.mcpstamp.com/check/';
export const SERVICES_URL = 'https://www.mcpstamp.com/services/#audit';
export const FREE_SERVERS_URL = 'https://www.mcpstamp.com/free-servers/';

const NYFED_API = 'https://markets.newyorkfed.org/api';

export class InputError extends Error {}

function parseJson<T>(raw: string, ctx: string): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new Error(`Invalid JSON from NY Fed Markets API (${ctx}).`);
  }
}

function toNum(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function fmtTrillions(n: number | null): string {
  if (n == null) return 'n/a';
  if (Math.abs(n) >= 1e12) return `$${(n / 1e12).toFixed(3)}T`;
  if (Math.abs(n) >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  return `$${n.toLocaleString('en-US')}`;
}

export async function getLatestSofrRate(
  fetchText: FetchText
): Promise<Record<string, unknown> & { summary: string }> {
  const raw = await fetchText(`${NYFED_API}/rates/secured/sofr/last/1.json`, { cacheTtl: 900 });
  const data = parseJson<{ refRates?: Array<Record<string, any>> }>(raw, 'sofr/last/1');
  const r = Array.isArray(data.refRates) ? data.refRates[0] : null;
  if (!r) throw new Error('No SOFR observation returned by NY Fed.');

  const summary = `Latest SOFR (${r.effectiveDate}): ${r.percentRate}% (1st-99th percentile ${r.percentPercentile1}% to ${r.percentPercentile99}%, volume $${r.volumeInBillions}B).`;

  return {
    summary,
    type: r.type ?? 'SOFR',
    effectiveDate: r.effectiveDate ?? null,
    percentRate: toNum(r.percentRate),
    percentPercentile1: toNum(r.percentPercentile1),
    percentPercentile25: toNum(r.percentPercentile25),
    percentPercentile75: toNum(r.percentPercentile75),
    percentPercentile99: toNum(r.percentPercentile99),
    volumeInBillions: toNum(r.volumeInBillions),
    revisionIndicator: r.revisionIndicator || null,
  };
}

export async function getLatestEffrObfrRates(
  fetchText: FetchText
): Promise<Record<string, unknown> & { summary: string }> {
  const [effrRaw, obfrRaw] = await Promise.all([
    fetchText(`${NYFED_API}/rates/unsecured/effr/last/1.json`, { cacheTtl: 900 }),
    fetchText(`${NYFED_API}/rates/unsecured/obfr/last/1.json`, { cacheTtl: 900 }),
  ]);

  const effr = parseJson<{ refRates?: Array<Record<string, any>> }>(effrRaw, 'effr/last/1').refRates?.[0];
  const obfr = parseJson<{ refRates?: Array<Record<string, any>> }>(obfrRaw, 'obfr/last/1').refRates?.[0];
  if (!effr || !obfr) throw new Error('Missing EFFR or OBFR observation from NY Fed.');

  const effrRate = toNum(effr.percentRate);
  const obfrRate = toNum(obfr.percentRate);
  const spreadBps =
    effrRate != null && obfrRate != null ? Number(((effrRate - obfrRate) * 100).toFixed(1)) : null;

  const summary = `EFFR (${effr.effectiveDate}): ${effrRate}% (target ${effr.targetRateFrom}%-${effr.targetRateTo}%, vol $${effr.volumeInBillions}B); OBFR (${obfr.effectiveDate}): ${obfrRate}% (vol $${obfr.volumeInBillions}B); spread ${spreadBps != null ? `${spreadBps} bps` : 'n/a'}.`;

  return {
    summary,
    effr: {
      effectiveDate: effr.effectiveDate ?? null,
      percentRate: effrRate,
      targetRateFrom: toNum(effr.targetRateFrom),
      targetRateTo: toNum(effr.targetRateTo),
      percentPercentile1: toNum(effr.percentPercentile1),
      percentPercentile99: toNum(effr.percentPercentile99),
      volumeInBillions: toNum(effr.volumeInBillions),
    },
    obfr: {
      effectiveDate: obfr.effectiveDate ?? null,
      percentRate: obfrRate,
      percentPercentile1: toNum(obfr.percentPercentile1),
      percentPercentile99: toNum(obfr.percentPercentile99),
      volumeInBillions: toNum(obfr.volumeInBillions),
    },
    effrMinusObfrBps: spreadBps,
  };
}

export async function getSofrHistory(
  fetchText: FetchText,
  args: { days?: number }
): Promise<Record<string, unknown> & { summary: string }> {
  const days = Math.min(Math.max(args.days ?? 10, 2), 60);
  const raw = await fetchText(`${NYFED_API}/rates/secured/sofr/last/${days}.json`, { cacheTtl: 900 });
  const data = parseJson<{ refRates?: Array<Record<string, any>> }>(raw, `sofr/last/${days}`);
  const rows = Array.isArray(data.refRates) ? data.refRates : [];
  if (rows.length === 0) throw new Error('No historical SOFR observations returned.');

  const observations = rows.map((r) => ({
    effectiveDate: String(r.effectiveDate ?? ''),
    percentRate: toNum(r.percentRate),
    volumeInBillions: toNum(r.volumeInBillions),
  }));

  const rates = observations.map((o) => o.percentRate).filter((x): x is number => x != null);
  const minRate = rates.length ? Math.min(...rates) : null;
  const maxRate = rates.length ? Math.max(...rates) : null;
  const avgRate = rates.length ? Number((rates.reduce((a, b) => a + b, 0) / rates.length).toFixed(4)) : null;

  // NY Fed returns newest first
  const latest = observations[0];
  const oldest = observations[observations.length - 1];
  const netChangeBps =
    latest.percentRate != null && oldest.percentRate != null
      ? Number(((latest.percentRate - oldest.percentRate) * 100).toFixed(1))
      : null;

  const summary = `SOFR over the last ${observations.length} business days (${oldest.effectiveDate} to ${latest.effectiveDate}): latest ${latest.percentRate}%, avg ${avgRate}%, range ${minRate}%-${maxRate}%, net change ${netChangeBps != null ? `${netChangeBps >= 0 ? '+' : ''}${netChangeBps} bps` : 'n/a'}.`;

  return {
    summary,
    count: observations.length,
    latestDate: latest.effectiveDate,
    oldestDate: oldest.effectiveDate,
    latestRate: latest.percentRate,
    minRate,
    maxRate,
    averageRate: avgRate,
    netChangeBps,
    observations,
  };
}

export async function getTreasuryRepoOperations(
  fetchText: FetchText,
  args: { limit?: number; operation_type?: 'all' | 'Repo' | 'Reverse Repo' }
): Promise<Record<string, unknown> & { summary: string }> {
  const limit = Math.min(Math.max(args.limit ?? 10, 1), 30);
  const opFilter = args.operation_type ?? 'all';
  const fetchCount = opFilter === 'all' ? limit : Math.min(limit * 3, 50);

  const raw = await fetchText(`${NYFED_API}/rp/all/all/results/last/${fetchCount}.json`, { cacheTtl: 900 });
  const data = parseJson<{ repo?: { operations?: Array<Record<string, any>> } }>(raw, 'repo/results');
  let ops = Array.isArray(data.repo?.operations) ? data.repo.operations : [];

  if (opFilter !== 'all') {
    ops = ops.filter((o) => String(o.operationType ?? '').toLowerCase() === opFilter.toLowerCase());
  }

  const sliced = ops.slice(0, limit).map((o) => ({
    operationId: o.operationId ?? null,
    operationDate: o.operationDate ?? null,
    settlementDate: o.settlementDate ?? null,
    maturityDate: o.maturityDate ?? null,
    operationType: o.operationType ?? null,
    operationMethod: o.operationMethod ?? null,
    term: o.term ?? null,
    termCalendarDays: toNum(o.termCalenderDays),
    totalAmtSubmitted: toNum(o.totalAmtSubmitted),
    totalAmtAccepted: toNum(o.totalAmtAccepted),
    participatingCpty: toNum(o.participatingCpty),
    acceptedCpty: toNum(o.acceptedCpty),
  }));

  const latest = sliced[0];
  const summary = latest
    ? `Returned ${sliced.length} recent NY Fed ${opFilter === 'all' ? 'repo and reverse repo' : opFilter} operations. Latest: ${latest.operationType} (${latest.term}) on ${latest.operationDate}, accepted ${fmtTrillions(latest.totalAmtAccepted)}.`
    : `No NY Fed repo operations matched filter "${opFilter}".`;

  return {
    summary,
    operationTypeFilter: opFilter,
    count: sliced.length,
    operations: sliced,
  };
}

export async function getSomaHoldingsSummary(
  fetchText: FetchText,
  args: { recent_weeks?: number }
): Promise<Record<string, unknown> & { summary: string }> {
  const weeks = Math.min(Math.max(args.recent_weeks ?? 4, 1), 26);
  const raw = await fetchText(`${NYFED_API}/soma/summary.json`, { cacheTtl: 3600 });
  const data = parseJson<{ soma?: { summary?: Array<Record<string, any>> } }>(raw, 'soma/summary');
  const rows = Array.isArray(data.soma?.summary) ? data.soma.summary : [];
  if (rows.length === 0) throw new Error('No SOMA holdings summary returned by NY Fed.');

  const recent = rows.slice(-weeks).reverse().map((r) => ({
    asOfDate: String(r.asOfDate ?? ''),
    totalUsd: toNum(r.total),
    billsUsd: toNum(r.bills),
    notesBondsUsd: toNum(r.notesbonds),
    tipsUsd: toNum(r.tips),
    frnUsd: toNum(r.frn),
    mbsUsd: toNum(r.mbs),
    cmbsUsd: toNum(r.cmbs),
    agenciesUsd: toNum(r.agencies),
  }));

  const latest = recent[0];
  const prev = recent[1];
  const wowChangeUsd =
    latest.totalUsd != null && prev?.totalUsd != null ? Math.round(latest.totalUsd - prev.totalUsd) : null;

  const summary = `NY Fed SOMA total holdings as of ${latest.asOfDate}: ${fmtTrillions(latest.totalUsd)} (Notes/Bonds ${fmtTrillions(latest.notesBondsUsd)}, MBS ${fmtTrillions(latest.mbsUsd)}, Bills ${fmtTrillions(latest.billsUsd)})${wowChangeUsd != null ? `, WoW change ${wowChangeUsd >= 0 ? '+' : ''}${fmtTrillions(wowChangeUsd)}` : ''}.`;

  return {
    summary,
    latest,
    weekOverWeekChangeUsd: wowChangeUsd,
    recentWeeks: recent,
  };
}
