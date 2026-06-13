---
name: Storm Trade SDK Import and Usage
description: Correct subpath imports, constructor args, and BigInt value formats for @storm-trade/trading-sdk
---

## Rule
Import from subpaths — there is no root export on `@storm-trade/trading-sdk`.

## Correct imports
```typescript
import { StormTradingSdk } from "@storm-trade/trading-sdk/sdk";
import { StormClient, OracleClient } from "@storm-trade/trading-sdk/api-clients";
import { Direction } from "@storm-trade/trading-sdk/base-packers";
```

## Constructor
```typescript
const oracleClient = new OracleClient("https://oracle.storm.tg", 2);
const stormClient = new StormClient("https://api5.storm.tg/api", oracleClient);
const sdk = new StormTradingSdk(stormClient, tonClient, traderAddress);
await sdk.init();
```

## BigInt decimal formats
| Field    | Decimals | Example (10x leverage) |
|----------|----------|------------------------|
| leverage | 9        | `10_000_000_000n`      |
| price    | 9        | `1_700_000_000n` = $1.70 |
| USDT amt | 6        | `1_000_000n` = 1 USDT  |
| TON amt  | 9        | `1_000_000_000n` = 1 TON |

## Direction enum
`Direction.long = 0`, `Direction.short = 1`

## Sending the transaction
`createMarketOpenOrder()` returns `{ to, body, value }` (TXParams). Use `internal({ to, value, body, bounce: true })` from `@ton/core` to build a `MessageRelaxed` for `wallet.sendTransfer({ messages: [...] })`.

## Why
The package.json uses subpath `exports` only — no root entry. TypeScript will fail to resolve `@storm-trade/trading-sdk` without a subpath.
