# Storm Bot — TON Blockchain Trading Bot

A production-ready trading bot targeting Storm Trade (TON blockchain perpetuals DEX) with a full TradingView-style web dashboard.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5 (port 8080 via workflow)
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)
- Frontend: React + Vite + Tailwind + shadcn/ui + lightweight-charts v4

## Where things live

- `artifacts/api-server/src/lib/` — bot engine, indicators, Storm Trade SDK, wallet loader, candle fetcher
- `artifacts/api-server/src/routes/` — Express routes: bot, positions, logs, candles, indicators, stats
- `artifacts/dashboard/src/pages/` — dashboard (chart), positions table, logs terminal
- `lib/db/src/schema/` — Drizzle schema: `positions`, `bot_logs` tables
- `lib/api-spec/openapi.yaml` — OpenAPI spec (source of truth for contract)
- `lib/api-client-react/src/generated/` — auto-generated React Query hooks + Zod schemas
- `wallet.txt` — TON wallet seed phrase (gitignored, never committed)

## Architecture decisions

- **Contract-first API**: OpenAPI spec drives codegen for both server (Zod) and client (React Query hooks). Never edit generated files manually.
- **Candle data**: Binance and Bybit are geo-blocked from Replit (US servers). OKX is the primary provider, with Gate.io and KuCoin as fallbacks.
- **Wallet**: 24-word BIP-39 TON seed phrase loaded from `wallet.txt` at project root (gitignored). Uses `WalletContractV4`.
- **Storm Trade SDK**: `@storm-trade/trading-sdk/sdk` (subpath export). `StormClient` from `@storm-trade/trading-sdk/api-clients`. Mainnet: `https://api5.storm.tg/api` + oracle `https://oracle.storm.tg`.
- **Position tracking**: SL/TP hits are tracked client-side by polling current price (no on-chain listener). Positions stored in PostgreSQL.

## Product

The bot implements the **Two-Pole Oscillator + Volumatic VIDYA** strategy:
- **Signal**: Two-Pole Oscillator crosses below -0.5 (buy) or above +0.5 (sell)
- **Filters**: VIDYA trend must match direction, delta volume ≥ ±20%
- **Entry**: 2 candles after signal (executed as market order)
- **Risk**: 2% of USDT balance per trade, 10x leverage
- **SL/TP**: Invalidation level ±0.1% breathing room; TP = 1.5× risk

The dashboard shows:
- Live candlestick chart with VIDYA overlay, Two-Pole oscillator, delta volume
- BUY/SELL signal markers directly on the chart
- Open position SL/TP lines
- Real-time P&L stats strip
- Positions table with all historical trades
- Live bot log terminal

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- **Binance geo-blocked**: Replit (US) cannot access Binance or Bybit — both return 451/403. Use OKX → Gate.io → KuCoin fallback chain.
- **Storm Trade SDK subpaths**: Import as `@storm-trade/trading-sdk/sdk`, not the root package (no root export).
- **Leverage BigInt**: Storm Trade expects leverage with 9 decimal places (10x = `10_000_000_000n`), price with 9 decimals, USDT amount with 6 decimals.
- **wallet.txt**: Must be in project root. Contains exactly 24 words separated by spaces.
- Always run `pnpm run typecheck:libs` after changing `lib/*` packages before typechecking artifacts.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
