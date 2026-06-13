/**
 * Tests for indicator calculations.
 * Run with: node --experimental-vm-modules artifacts/api-server/src/tests/indicators.test.ts
 *
 * Uses Node.js built-in test runner (node:test).
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeIndicators, getConfirmedSignal, type Candle } from "../lib/indicators.js";

// Generate synthetic candle data for testing
function makeSyntheticCandles(n: number): Candle[] {
  const candles: Candle[] = [];
  let price = 1000;
  let time = 1_700_000_000;
  for (let i = 0; i < n; i++) {
    const change = (Math.random() - 0.49) * 10;
    price = Math.max(1, price + change);
    const open = price;
    const close = price + (Math.random() - 0.5) * 5;
    const high = Math.max(open, close) + Math.random() * 3;
    const low = Math.min(open, close) - Math.random() * 3;
    const volume = 1000 + Math.random() * 5000;
    candles.push({ time, open, high: Math.max(high, low), low: Math.min(high, low), close, volume });
    time += 3600;
  }
  return candles;
}

describe("computeIndicators", () => {
  it("returns same length array as input candles", () => {
    const candles = makeSyntheticCandles(300);
    const results = computeIndicators(candles);
    assert.equal(results.length, candles.length);
  });

  it("timestamps match input candle times", () => {
    const candles = makeSyntheticCandles(150);
    const results = computeIndicators(candles);
    for (let i = 0; i < candles.length; i++) {
      assert.equal(results[i].time, candles[i].time);
    }
  });

  it("twoPoleValue is null for early bars (warm-up period)", () => {
    const candles = makeSyntheticCandles(300);
    const results = computeIndicators(candles);
    // First ~25 bars need SMA(25) to be valid, then another 25, then filter
    // At least some early bars should be null
    const nullCount = results.filter((r) => r.twoPoleValue === null).length;
    assert.ok(nullCount > 0, "Some early bars should have null twoPoleValue");
  });

  it("vidyaTrend is either 'up' or 'down' for non-null bars", () => {
    const candles = makeSyntheticCandles(300);
    const results = computeIndicators(candles);
    for (const r of results) {
      assert.ok(r.vidyaTrend === "up" || r.vidyaTrend === "down", `vidyaTrend must be up or down, got: ${r.vidyaTrend}`);
    }
  });

  it("buy signal requires twoPoleValue < -0.5", () => {
    const candles = makeSyntheticCandles(300);
    const results = computeIndicators(candles);
    for (const r of results) {
      if (r.buySignal) {
        assert.ok(r.twoPoleValue !== null, "Buy signal bar must have a twoPoleValue");
        assert.ok(r.twoPoleValue! < -0.5, `Buy signal at two_p=${r.twoPoleValue} must be < -0.5`);
      }
    }
  });

  it("sell signal requires twoPoleValue > 0.5", () => {
    const candles = makeSyntheticCandles(300);
    const results = computeIndicators(candles);
    for (const r of results) {
      if (r.sellSignal) {
        assert.ok(r.twoPoleValue !== null, "Sell signal bar must have a twoPoleValue");
        assert.ok(r.twoPoleValue! > 0.5, `Sell signal at two_p=${r.twoPoleValue} must be > 0.5`);
      }
    }
  });

  it("buy and sell signal cannot both be true on same bar", () => {
    const candles = makeSyntheticCandles(300);
    const results = computeIndicators(candles);
    for (const r of results) {
      assert.ok(!(r.buySignal && r.sellSignal), "Cannot have both buy and sell signal on same bar");
    }
  });

  it("invalidation level is set when signal fires", () => {
    const candles = makeSyntheticCandles(400);
    const results = computeIndicators(candles);
    for (const r of results) {
      if (r.buySignal || r.sellSignal) {
        assert.ok(r.invalidationLevel !== null, "Signal bar should have an invalidation level");
      }
    }
  });
});

describe("getConfirmedSignal", () => {
  it("returns null when no signal at index", () => {
    const candles = makeSyntheticCandles(300);
    const results = computeIndicators(candles);
    // Find a bar with no signal
    const noSignalIdx = results.findIndex((r) => !r.buySignal && !r.sellSignal);
    assert.ok(noSignalIdx >= 0);
    const confirmed = getConfirmedSignal(results, noSignalIdx);
    assert.equal(confirmed, null);
  });

  it("rejects long signal when VIDYA trend is down", () => {
    const candles = makeSyntheticCandles(400);
    const results = computeIndicators(candles);
    // Find a buy signal where VIDYA is down — should be rejected
    const idx = results.findIndex((r) => r.buySignal && r.vidyaTrend === "down");
    if (idx >= 0) {
      const confirmed = getConfirmedSignal(results, idx);
      assert.equal(confirmed, null);
    }
    // (Test is conditional — passes if no such signal found)
  });

  it("rejects short signal when VIDYA trend is up", () => {
    const candles = makeSyntheticCandles(400);
    const results = computeIndicators(candles);
    const idx = results.findIndex((r) => r.sellSignal && r.vidyaTrend === "up");
    if (idx >= 0) {
      const confirmed = getConfirmedSignal(results, idx);
      assert.equal(confirmed, null);
    }
  });
});

describe("calcSLTP (imported from storm-trade)", () => {
  it("long trade: TP > entry > SL", async () => {
    const { calcSLTP } = await import("../lib/storm-trade.js");
    const { stopLoss, takeProfit } = calcSLTP({
      direction: "long",
      entryPrice: 1000,
      invalidationLevel: 950,
    });
    assert.ok(takeProfit > 1000, `TP ${takeProfit} should be > entry 1000`);
    assert.ok(stopLoss < 1000, `SL ${stopLoss} should be < entry 1000`);
  });

  it("short trade: entry > TP > 0, SL > entry", async () => {
    const { calcSLTP } = await import("../lib/storm-trade.js");
    const { stopLoss, takeProfit } = calcSLTP({
      direction: "short",
      entryPrice: 1000,
      invalidationLevel: 1050,
    });
    assert.ok(stopLoss > 1000, `SL ${stopLoss} should be > entry 1000`);
    assert.ok(takeProfit < 1000, `TP ${takeProfit} should be < entry 1000`);
  });

  it("TP is 1.5x risk from entry", async () => {
    const { calcSLTP } = await import("../lib/storm-trade.js");
    const entry = 1000;
    const invalidation = 950; // breathing room will adjust
    const { stopLoss, takeProfit } = calcSLTP({
      direction: "long",
      entryPrice: entry,
      invalidationLevel: invalidation,
    });
    const risk = entry - stopLoss;
    const reward = takeProfit - entry;
    const rr = reward / risk;
    // Should be ~1.5 RR
    assert.ok(Math.abs(rr - 1.5) < 0.001, `Expected RR ~1.5, got ${rr}`);
  });
});

describe("calcPositionSize", () => {
  it("risks exactly 2% of balance", async () => {
    const { calcPositionSize } = await import("../lib/storm-trade.js");
    const balance = 1000;
    const entryPrice = 500;
    const stopLoss = 475; // 5% risk per unit
    const leverage = 10;

    const { size, margin } = calcPositionSize({ balance, entryPrice, stopLoss, leverage });

    const riskAmount = balance * 0.02; // $20
    const riskPerUnit = Math.abs(entryPrice - stopLoss) / entryPrice; // 0.05

    // Expected size = 20 / 0.05 = 400 notional
    const expectedSize = riskAmount / riskPerUnit;
    const expectedMargin = expectedSize / leverage;

    assert.ok(Math.abs(size - expectedSize) < 0.01, `size ${size} should be ~${expectedSize}`);
    assert.ok(Math.abs(margin - expectedMargin) < 0.01, `margin ${margin} should be ~${expectedMargin}`);
  });
});
