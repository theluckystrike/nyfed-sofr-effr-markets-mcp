# nyfed-sofr-effr-markets-mcp

Live Federal Reserve Bank of New York reference rates (SOFR, EFFR, OBFR), Treasury repo and reverse repo operations, and System Open Market Account (SOMA) balance sheet holdings over Model Context Protocol (MCP). Fixed-income desks, corporate treasurers, and macro analysts can query authoritative NY Fed market data with zero API keys and zero sign-up. It connects right away.

## Hosted endpoint

Point any Streamable HTTP MCP client at the free hosted Cloudflare Worker endpoint.

```text
https://nyfed-sofr-effr-markets-mcp.lipmichal.workers.dev/mcp
```

## Available tools

| Tool | Purpose |
| --- | --- |
| `get_latest_sofr_rate` | Fetch the latest SOFR rate, 1st/25th/75th/99th percentiles, and daily volume in billions |
| `get_latest_effr_obfr_rates` | Fetch the latest EFFR (with FOMC target band), OBFR, volumes, and EFFR-OBFR spread in bps |
| `get_sofr_history` | Retrieve daily SOFR history over 2 to 60 business days with min, max, average, and net bps move |
| `get_treasury_repo_operations` | Fetch recent Federal Reserve Treasury repo and reverse repo (RRP) operation results |
| `get_soma_holdings_summary` | Fetch latest Federal Reserve SOMA holdings breakdown (Bills, Notes/Bonds, TIPS, MBS) and WoW change |

## Client configuration

Add the remote URL to Claude Desktop, Cursor, or VS Code MCP settings.

```json
{
  "mcpServers": {
    "nyfed-sofr-effr-markets": {
      "url": "https://nyfed-sofr-effr-markets-mcp.lipmichal.workers.dev/mcp"
    }
  }
}
```

## Run locally over stdio

You can also run the server locally on Node 20 or newer over stdio.

```bash
npm install
npm run build
npm start
```

## Compliance and reliability

Every upstream request queries `markets.newyorkfed.org/api/` with a polite `User-Agent` header (`mcpstamp-nyfed/1.0 (hello@mcpstamp.com)`) and automatic retry on transient network or 5xx errors. Cloudflare edge caching applies only to HTTP 2xx responses, so upstream faults don't linger in cache. All five tools declare read-only, non-destructive, idempotent, open-world annotations, and the Worker negotiates protocol version `2026-07-28` down to the SDK version cleanly.

## More MCP Servers and Readiness Check

This server belongs to the public MCP directory maintained by MCPStamp and Zovo.

- [Free live-data MCP directory](https://www.mcpstamp.com/free-servers/) with hosted keyless endpoints and client setup guides.
- [Free MCP readiness checker](https://www.mcpstamp.com/check/) to score any MCP server for Claude, ChatGPT, and registry submission.
- [MCP Readiness Audit ($490)](https://www.mcpstamp.com/services/#audit) for teams shipping a production server who want a hands-on security, schema, and store review.
- [Zovo Pro MCP Bundle ($39 one-time)](https://mcp.zovo.one/buy/bundle?src=gh.nyfed-sofr-effr-markets-mcp) with hosted commercial servers and priority endpoints.
