// Tool registry shared by the stdio and Cloudflare Worker entries.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  getLatestEffrObfrRates,
  getLatestSofrRate,
  getSofrHistory,
  getSomaHoldingsSummary,
  getTreasuryRepoOperations,
  InputError,
  REPO,
} from './core.js';
import type { FetchText } from './types.js';

export const VERSION = '1.0.0';

export const META = {
  alias: 'nyfed-sofr-effr-markets',
  metaDescription:
    'Live Federal Reserve Bank of New York SOFR, EFFR, OBFR reference rates, repo operations, and SOMA holdings over MCP.',
  intro:
    'Live NY Fed money-market reference rates (SOFR, EFFR, OBFR), Treasury repo operations, and SOMA balance sheet holdings.',
};

export const TOOL_INFO = [
  {
    name: 'get_latest_sofr_rate',
    blurb: 'Fetch the latest SOFR rate, 1st/25th/75th/99th percentiles, and daily transaction volume in billions.',
  },
  {
    name: 'get_latest_effr_obfr_rates',
    blurb: 'Fetch the latest EFFR (with FOMC target range), OBFR, volumes, and the EFFR-OBFR spread in bps.',
  },
  {
    name: 'get_sofr_history',
    blurb: 'Retrieve historical daily SOFR observations over 2 to 60 business days with min, max, average, and net bps change.',
  },
  {
    name: 'get_treasury_repo_operations',
    blurb: 'Fetch recent Federal Reserve Treasury repo and reverse repo (RRP) operation results and accepted amounts.',
  },
  {
    name: 'get_soma_holdings_summary',
    blurb: 'Fetch latest Federal Reserve SOMA balance sheet holdings (Bills, Notes/Bonds, TIPS, MBS) and WoW change.',
  },
];

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;

function ok(data: Record<string, unknown> & { summary: string }) {
  return {
    content: [{ type: 'text' as const, text: `${data.summary}\n\n${JSON.stringify(data, null, 2)}` }],
    structuredContent: data,
  };
}

function fail(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  return {
    isError: true,
    content: [{ type: 'text' as const, text: `${e instanceof InputError ? 'Error' : 'Upstream NY Fed API error'}: ${msg}` }],
  };
}

const wrap = <A>(fn: (a: A) => Promise<Record<string, unknown> & { summary: string }>) => async (a: A) => {
  try {
    return ok(await fn(a));
  } catch (e) {
    return fail(e);
  }
};

export function createServer(fetchText: FetchText): McpServer {
  const server = new McpServer({ name: REPO, version: VERSION });

  server.registerTool(
    'get_latest_sofr_rate',
    {
      title: 'Get latest NY Fed SOFR rate',
      description: 'Fetch the latest Secured Overnight Financing Rate (SOFR) with percentile distribution and daily volume.',
      inputSchema: {},
      annotations: { title: 'Get latest NY Fed SOFR rate', ...RO },
    },
    wrap(() => getLatestSofrRate(fetchText))
  );

  server.registerTool(
    'get_latest_effr_obfr_rates',
    {
      title: 'Get latest EFFR and OBFR rates',
      description: 'Fetch the latest Effective Federal Funds Rate (with FOMC target band) and Overnight Bank Funding Rate plus spread in bps.',
      inputSchema: {},
      annotations: { title: 'Get latest EFFR and OBFR rates', ...RO },
    },
    wrap(() => getLatestEffrObfrRates(fetchText))
  );

  server.registerTool(
    'get_sofr_history',
    {
      title: 'Get historical SOFR daily rates',
      description: 'Retrieve recent daily SOFR observations (2 to 60 business days) with period range, average, and net basis-point move.',
      inputSchema: {
        days: z.number().int().min(2).max(60).optional().describe('Number of recent business days to fetch (default 10, max 60).'),
      },
      annotations: { title: 'Get historical SOFR daily rates', ...RO },
    },
    wrap((a: any) => getSofrHistory(fetchText, a))
  );

  server.registerTool(
    'get_treasury_repo_operations',
    {
      title: 'Get NY Fed Treasury repo and reverse repo operations',
      description: 'Fetch recent Federal Reserve repo and reverse repo (RRP) operation results, terms, and submitted/accepted volumes.',
      inputSchema: {
        limit: z.number().int().min(1).max(30).optional().describe('Maximum operations to return (default 10, max 30).'),
        operation_type: z.enum(['all', 'Repo', 'Reverse Repo']).optional().describe('Filter by operation type (default "all").'),
      },
      annotations: { title: 'Get NY Fed Treasury repo and reverse repo operations', ...RO },
    },
    wrap((a: any) => getTreasuryRepoOperations(fetchText, a))
  );

  server.registerTool(
    'get_soma_holdings_summary',
    {
      title: 'Get Federal Reserve SOMA holdings summary',
      description: 'Fetch the latest System Open Market Account (SOMA) balance sheet holdings breakdown and week-over-week change.',
      inputSchema: {
        recent_weeks: z.number().int().min(1).max(26).optional().describe('Number of recent weekly snapshots to include (default 4, max 26).'),
      },
      annotations: { title: 'Get Federal Reserve SOMA holdings summary', ...RO },
    },
    wrap((a: any) => getSomaHoldingsSummary(fetchText, a))
  );

  return server;
}
