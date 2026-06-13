/**
 * Fetch OHLCV candle data with multi-provider fallback.
 *
 * Providers tried in order:
 *   1. OKX — generally accessible globally
 *   2. Gate.io — accessible from most regions
 *   3. KuCoin — accessible from most regions
 *
 * Binance and Bybit are geo-blocked from Replit (US-based servers).
 */

import { logger } from "./logger.js";

export interface BinanceCandle {
  time: number; // unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

// ─── Interval converters ──────────────────────────────────────────────────────

function toOKXInterval(interval: string): string {
  const map: Record<string, string> = {
    "1m": "1m", "3m": "3m", "5m": "5m", "15m": "15m", "30m": "30m",
    "1h": "1H", "2h": "2H", "4h": "4H", "6h": "6H", "12h": "12H",
    "1d": "1D", "1w": "1W",
  };
  return map[interval] ?? "1H";
}

function toGateInterval(interval: string): string {
  const map: Record<string, string> = {
    "1m": "1m", "5m": "5m", "15m": "15m", "30m": "30m",
    "1h": "1h", "4h": "4h", "8h": "8h", "1d": "1d", "1w": "7d",
  };
  return map[interval] ?? "1h";
}

function toKucoinInterval(interval: string): string {
  const map: Record<string, string> = {
    "1m": "1min", "5m": "5min", "15m": "15min", "30m": "30min",
    "1h": "1hour", "4h": "4hour", "8h": "8hour", "1d": "1day", "1w": "1week",
  };
  return map[interval] ?? "1hour";
}

// KuCoin uses "-" separator: TONUSDT → TON-USDT
function toKucoinSymbol(symbol: string): string {
  const stables = ["USDT", "USDC", "BTC", "ETH"];
  for (const s of stables) {
    if (symbol.endsWith(s)) {
      return `${symbol.slice(0, -s.length)}-${s}`;
    }
  }
  return symbol;
}

// ─── Provider implementations ─────────────────────────────────────────────────

async function fetchOKX(symbol: string, interval: string, limit: number): Promise<BinanceCandle[]> {
  const okxInterval = toOKXInterval(interval);
  // OKX uses USDT-SWAP: TONUSDT → TON-USDT-SWAP (for perpetuals)
  // For spot: TON-USDT
  const okxSymbol = symbol.replace(/USDT$/, "-USDT");
  const url = `https://www.okx.com/api/v5/market/candles?instId=${okxSymbol}&bar=${okxInterval}&limit=${Math.min(limit, 300)}`;

  const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
  if (!res.ok) throw new Error(`OKX HTTP ${res.status}`);

  const json = await res.json() as {
    code: string;
    data: Array<[string, string, string, string, string, string, string, string, string]>;
  };

  if (json.code !== "0") throw new Error(`OKX error code ${json.code}`);

  // OKX returns newest-first
  return [...json.data].reverse().map((k) => ({
    time: Math.floor(parseInt(k[0], 10) / 1000),
    open: parseFloat(k[1]),
    high: parseFloat(k[2]),
    low: parseFloat(k[3]),
    close: parseFloat(k[4]),
    volume: parseFloat(k[5]),
  }));
}

async function fetchGate(symbol: string, interval: string, limit: number): Promise<BinanceCandle[]> {
  const gateInterval = toGateInterval(interval);
  const url = `https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=${symbol.replace(/USDT$/, "_USDT")}&interval=${gateInterval}&limit=${Math.min(limit, 1000)}`;

  const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
  if (!res.ok) throw new Error(`Gate.io HTTP ${res.status}`);

  const json = await res.json() as Array<{
    t: number; o: string; h: string; l: string; c: string; v: string;
  }>;

  return json.map((k) => ({
    time: k.t,
    open: parseFloat(k.o),
    high: parseFloat(k.h),
    low: parseFloat(k.l),
    close: parseFloat(k.c),
    volume: parseFloat(k.v),
  }));
}

async function fetchKucoin(symbol: string, interval: string, limit: number): Promise<BinanceCandle[]> {
  const kucoinInterval = toKucoinInterval(interval);
  const kucoinSymbol = toKucoinSymbol(symbol);
  // KuCoin needs startAt/endAt. Use last N candles by going back.
  const intervalSeconds: Record<string, number> = {
    "1min": 60, "5min": 300, "15min": 900, "30min": 1800,
    "1hour": 3600, "4hour": 14400, "8hour": 28800, "1day": 86400, "1week": 604800,
  };
  const secs = intervalSeconds[kucoinInterval] ?? 3600;
  const endAt = Math.floor(Date.now() / 1000);
  const startAt = endAt - secs * Math.min(limit, 1500);

  const url = `https://api.kucoin.com/api/v1/market/candles?type=${kucoinInterval}&symbol=${kucoinSymbol}&startAt=${startAt}&endAt=${endAt}`;

  const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
  if (!res.ok) throw new Error(`KuCoin HTTP ${res.status}`);

  const json = await res.json() as {
    code: string;
    data: Array<[string, string, string, string, string, string, string]>;
  };

  if (json.code !== "200000") throw new Error(`KuCoin error ${json.code}`);

  // KuCoin newest-first
  return [...json.data].reverse().map((k) => ({
    time: parseInt(k[0], 10),
    open: parseFloat(k[1]),
    close: parseFloat(k[2]),
    high: parseFloat(k[3]),
    low: parseFloat(k[4]),
    volume: parseFloat(k[5]),
  }));
}

// ─── Public API ───────────────────────────────────────────────────────────────

export async function fetchCandles(
  symbol: string,
  interval: string,
  limit: number = 300
): Promise<BinanceCandle[]> {
  const providers = [
    { name: "OKX", fn: () => fetchOKX(symbol, interval, limit) },
    { name: "Gate.io", fn: () => fetchGate(symbol, interval, limit) },
    { name: "KuCoin", fn: () => fetchKucoin(symbol, interval, limit) },
  ];

  let lastErr: Error | null = null;
  for (const { name, fn } of providers) {
    try {
      const candles = await fn();
      if (candles.length > 0) {
        logger.debug({ provider: name, symbol, interval, count: candles.length }, "Fetched candles");
        return candles;
      }
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      logger.warn({ provider: name, err: lastErr.message }, "Candle provider failed, trying next");
    }
  }

  logger.error({ symbol, interval }, "All candle providers failed");
  throw lastErr ?? new Error("All candle providers failed");
}

export async function fetchCurrentPrice(symbol: string): Promise<number | null> {
  // OKX ticker
  try {
    const okxSymbol = symbol.replace(/USDT$/, "-USDT");
    const res = await fetch(`https://www.okx.com/api/v5/market/ticker?instId=${okxSymbol}`, {
      signal: AbortSignal.timeout(5_000),
    });
    if (res.ok) {
      const json = await res.json() as { code: string; data: Array<{ last: string }> };
      if (json.code === "0" && json.data.length) {
        return parseFloat(json.data[0].last);
      }
    }
  } catch { /* try next */ }

  // Gate.io ticker
  try {
    const gatePair = symbol.replace(/USDT$/, "_USDT");
    const res = await fetch(`https://api.gateio.ws/api/v4/spot/tickers?currency_pair=${gatePair}`, {
      signal: AbortSignal.timeout(5_000),
    });
    if (res.ok) {
      const json = await res.json() as Array<{ last: string }>;
      if (json.length) return parseFloat(json[0].last);
    }
  } catch { /* give up */ }

  return null;
}
