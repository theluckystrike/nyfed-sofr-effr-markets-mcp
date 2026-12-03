import { describe, expect, it } from 'vitest';
import {
  getLatestEffrObfrRates,
  getLatestSofrRate,
  getSofrHistory,
  getSomaHoldingsSummary,
  getTreasuryRepoOperations,
} from '../src/core.js';
import { normalizeProtocolVersion } from '../src/worker.js';
import type { FetchText } from '../src/types.js';

const BASE = 'https://markets.newyorkfed.org/api';

const mockRoutes: Record<string, unknown> = {
  [`${BASE}/rates/secured/sofr/last/1.json`]: {
    refRates: [
      {
        effectiveDate: '2026-12-01',
        type: 'SOFR',
        percentRate: 4.02,
        percentPercentile1: 3.93,
        percentPercentile25: 4.0,
        percentPercentile75: 4.07,
        percentPercentile99: 4.09,
        volumeInBillions: 3332,
        revisionIndicator: '',
      },
    ],
  },
  [`${BASE}/rates/unsecured/effr/last/1.json`]: {
    refRates: [
      {
        effectiveDate: '2026-12-01',
        type: 'EFFR',
        percentRate: 3.89,
        percentPercentile1: 3.85,
        percentPercentile99: 3.95,
        targetRateFrom: 3.75,
        targetRateTo: 4.0,
        volumeInBillions: 102,
      },
    ],
  },
  [`${BASE}/rates/unsecured/obfr/last/1.json`]: {
    refRates: [
      {
        effectiveDate: '2026-12-01',
        type: 'OBFR',
        percentRate: 3.88,
        percentPercentile1: 3.8,
        percentPercentile99: 3.95,
        volumeInBillions: 182,
      },
    ],
  },
  [`${BASE}/rates/secured/sofr/last/3.json`]: {
    refRates: [
      { effectiveDate: '2026-12-01', type: 'SOFR', percentRate: 4.02, volumeInBillions: 3332 },
      { effectiveDate: '2026-11-28', type: 'SOFR', percentRate: 3.99, volumeInBillions: 3200 },
      { effectiveDate: '2026-11-27', type: 'SOFR', percentRate: 3.97, volumeInBillions: 3150 },
    ],
  },
  [`${BASE}/rp/all/all/results/last/2.json`]: {
    repo: {
      operations: [
        {
          operationId: 'RP 120226 25',
          operationDate: '2026-12-02',
          settlementDate: '2026-12-02',
          maturityDate: '2026-12-03',
          operationType: 'Repo',
          operationMethod: 'Full Allotment',
          term: 'Overnight',
          termCalenderDays: 1,
          totalAmtSubmitted: 5000000000,
          totalAmtAccepted: 5000000000,
          participatingCpty: 3,
          acceptedCpty: 3,
        },
        {
          operationId: 'RRP 120226 10',
          operationDate: '2026-12-02',
          settlementDate: '2026-12-02',
          maturityDate: '2026-12-03',
          operationType: 'Reverse Repo',
          operationMethod: 'Fixed-Rate',
          term: 'Overnight',
          termCalenderDays: 1,
          totalAmtSubmitted: 180000000000,
          totalAmtAccepted: 180000000000,
          participatingCpty: 45,
          acceptedCpty: 45,
        },
      ],
    },
  },
  [`${BASE}/rp/all/all/results/last/6.json`]: {
    repo: {
      operations: [
        {
          operationId: 'RP 120226 25',
          operationDate: '2026-12-02',
          operationType: 'Repo',
          term: 'Overnight',
          totalAmtAccepted: 5000000000,
        },
        {
          operationId: 'RRP 120226 10',
          operationDate: '2026-12-02',
          operationType: 'Reverse Repo',
          term: 'Overnight',
          totalAmtAccepted: 180000000000,
        },
      ],
    },
  },
  [`${BASE}/soma/summary.json`]: {
    soma: {
      summary: [
        {
          asOfDate: '2026-11-19',
          total: '6510000000000.00',
          bills: '195000000000',
          notesbonds: '3600000000000',
          tips: '350000000000',
          frn: '15000000000',
          mbs: '2340000000000.00',
          cmbs: '7000000000.00',
          agencies: '3000000000',
        },
        {
          asOfDate: '2026-11-26',
          total: '6500000000000.00',
          bills: '195000000000',
          notesbonds: '3595000000000',
          tips: '350000000000',
          frn: '15000000000',
          mbs: '2335000000000.00',
          cmbs: '7000000000.00',
          agencies: '3000000000',
        },
      ],
    },
  },
};

const mockFetch: FetchText = async (url) => {
  const hit = mockRoutes[url];
  if (!hit) throw new Error(`HTTP 404 for ${url}`);
  return JSON.stringify(hit);
};

describe('nyfed-sofr-effr-markets-mcp', () => {
  it('getLatestSofrRate returns rate, percentiles, and volume', async () => {
    const res = await getLatestSofrRate(mockFetch);
    expect(res.percentRate).toBe(4.02);
    expect(res.volumeInBillions).toBe(3332);
    expect(res.effectiveDate).toBe('2026-12-01');
  });

  it('getLatestEffrObfrRates computes EFFR-OBFR spread in bps', async () => {
    const res = await getLatestEffrObfrRates(mockFetch);
    expect((res.effr as any).percentRate).toBe(3.89);
    expect((res.obfr as any).percentRate).toBe(3.88);
    expect(res.effrMinusObfrBps).toBe(1);
  });

  it('getSofrHistory calculates min, max, average, and net bps move', async () => {
    const res = await getSofrHistory(mockFetch, { days: 3 });
    expect(res.count).toBe(3);
    expect(res.minRate).toBe(3.97);
    expect(res.maxRate).toBe(4.02);
    expect(res.netChangeBps).toBe(5);
  });

  it('getSofrHistory clamps days below minimum to 2', async () => {
    await expect(getSofrHistory(mockFetch, { days: 1 })).rejects.toThrow('HTTP 404');
  });

  it('getTreasuryRepoOperations returns both Repo and Reverse Repo operations', async () => {
    const res = await getTreasuryRepoOperations(mockFetch, { limit: 2 });
    expect(res.count).toBe(2);
    expect((res.operations as any[])[0].operationType).toBe('Repo');
    expect((res.operations as any[])[1].operationType).toBe('Reverse Repo');
  });

  it('getTreasuryRepoOperations filters by Reverse Repo', async () => {
    const res = await getTreasuryRepoOperations(mockFetch, { limit: 2, operation_type: 'Reverse Repo' });
    expect(res.count).toBe(1);
    expect((res.operations as any[])[0].operationId).toBe('RRP 120226 10');
  });

  it('getSomaHoldingsSummary returns latest snapshot and WoW change', async () => {
    const res = await getSomaHoldingsSummary(mockFetch, { recent_weeks: 2 });
    expect((res.latest as any).asOfDate).toBe('2026-11-26');
    expect((res.latest as any).totalUsd).toBe(6500000000000);
    expect(res.weekOverWeekChangeUsd).toBe(-10000000000);
  });

  it('getSomaHoldingsSummary handles 1-week request without WoW change', async () => {
    const res = await getSomaHoldingsSummary(mockFetch, { recent_weeks: 1 });
    expect(res.weekOverWeekChangeUsd).toBeNull();
  });

  it('getLatestSofrRate throws on empty refRates array', async () => {
    const emptyFetch: FetchText = async () => JSON.stringify({ refRates: [] });
    await expect(getLatestSofrRate(emptyFetch)).rejects.toThrow('No SOFR observation');
  });

  it('getSomaHoldingsSummary throws on invalid JSON', async () => {
    const badFetch: FetchText = async () => 'not-json';
    await expect(getSomaHoldingsSummary(badFetch, {})).rejects.toThrow('Invalid JSON');
  });

  it('normalizeProtocolVersion clamps future 2026-07-28 header down to SDK version', () => {
    const req = new Request('https://example.com/mcp', {
      method: 'POST',
      headers: { 'mcp-protocol-version': '2026-07-28' },
    });
    const norm = normalizeProtocolVersion(req);
    expect(norm.headers.get('mcp-protocol-version')).not.toBe('2026-07-28');
  });
});
