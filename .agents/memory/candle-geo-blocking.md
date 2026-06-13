---
name: Candle Data Geo-Blocking on Replit
description: Binance (451) and Bybit (CloudFront 403) are blocked from Replit US servers. Use multi-provider fallback.
---

## Rule
Never use Binance or Bybit APIs directly from Replit-hosted servers — both are geo-restricted from US-based hosts.

## Working providers (tested June 2026)
1. **OKX** (`https://www.okx.com/api/v5/market/candles`) — primary, works well
2. **Gate.io** (`https://api.gateio.ws/api/v4/spot/candlesticks`) — fallback
3. **KuCoin** (`https://api.kucoin.com/api/v1/market/candles`) — fallback

## Why
Binance returns HTTP 451 ("Service unavailable from a restricted location").
Bybit returns HTTP 403 via CloudFront ("configured to block access from your country").

## How to apply
In `artifacts/api-server/src/lib/candles.ts`, providers are tried in order and the first successful response is returned. OKX spot symbol format: `TON-USDT`. Gate.io format: `TON_USDT`. KuCoin format: `TON-USDT`.
