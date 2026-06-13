/**
 * Main trading bot engine.
 *
 * Loop runs every 5 seconds (on candle close, we check for signal validity).
 * Signal timing: after signal prints on candle N, we enter on close of candle N+2.
 *
 * Algorithm:
 * 1. Fetch latest candles from Binance
 * 2. Compute Two-Pole Oscillator + VIDYA indicators
 * 3. Check candle N-2 (2 bars ago) for a valid signal:
 *    - Two-Pole buy/sell signal at N-2
 *    - VIDYA trend matches at N-2
 *    - Delta volume >= 20% at N-2
 * 4. If signal confirmed AND no open position: enter trade
 * 5. Check open position for SL/TP hits using current price
 */

import { db, positionsTable, logsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { fetchCandles, fetchCurrentPrice } from "./candles.js";
import { computeIndicators, getConfirmedSignal } from "./indicators.js";
import { calcSLTP, calcPositionSize, openPosition, getWalletAddress } from "./storm-trade.js";
import { loadSeedPhrase } from "./wallet.js";
import { botState } from "./bot-state.js";
import { logger } from "./logger.js";

async function botLog(level: "info" | "warn" | "error" | "debug", message: string, data?: unknown) {
  const levelMap = { info: "INFO", warn: "WARN", error: "ERROR", debug: "DEBUG" };
  logger[level]({ botData: data }, `[BOT] ${message}`);
  try {
    await db.insert(logsTable).values({
      level,
      message,
      data: data !== undefined ? JSON.stringify(data) : null,
    });
  } catch {
    // non-critical — don't crash the bot if log insert fails
  }
}

async function checkAndClosePosition(symbol: string, currentPrice: number) {
  if (!botState.openPositionId) return;

  const [pos] = await db
    .select()
    .from(positionsTable)
    .where(eq(positionsTable.id, botState.openPositionId));

  if (!pos || pos.status !== "open") {
    botState.openPositionId = null;
    return;
  }

  const { direction, entryPrice, stopLoss, takeProfit, size, margin } = pos;
  let closed = false;
  let closeReason: "closed_tp" | "closed_sl" | null = null;

  if (direction === "long") {
    if (currentPrice <= stopLoss) { closed = true; closeReason = "closed_sl"; }
    else if (currentPrice >= takeProfit) { closed = true; closeReason = "closed_tp"; }
  } else {
    if (currentPrice >= stopLoss) { closed = true; closeReason = "closed_sl"; }
    else if (currentPrice <= takeProfit) { closed = true; closeReason = "closed_tp"; }
  }

  if (closed && closeReason) {
    const pnl =
      direction === "long"
        ? (currentPrice - entryPrice) / entryPrice * size
        : (entryPrice - currentPrice) / entryPrice * size;
    const pnlPercent = (pnl / margin) * 100;

    await db
      .update(positionsTable)
      .set({
        status: closeReason,
        closePrice: currentPrice,
        pnl,
        pnlPercent,
        closedAt: new Date(),
      })
      .where(eq(positionsTable.id, pos.id));

    botState.openPositionId = null;

    await botLog(
      closeReason === "closed_tp" ? "info" : "warn",
      `Position ${closeReason === "closed_tp" ? "closed at TAKE PROFIT" : "closed at STOP LOSS"}`,
      { positionId: pos.id, direction, entryPrice, closePrice: currentPrice, pnl: pnl.toFixed(4), pnlPercent: pnlPercent.toFixed(2) + "%" }
    );
  }
}

async function tryEnterTrade(symbol: string, currentPrice: number, seedWords: string[]) {
  if (botState.openPositionId) return; // already in a trade

  const interval = botState.config?.interval ?? "1h";

  // Fetch 300 candles for indicator calculation
  const candles = await fetchCandles(symbol, interval, 300);
  if (candles.length < 50) {
    await botLog("warn", "Not enough candles to compute indicators", { count: candles.length });
    return;
  }

  const indicators = computeIndicators(candles);
  const n = indicators.length;

  // Check candle at index n-3 (signal must have printed 2 bars ago, so we enter now at close of n-1)
  const signalIndex = n - 3;
  if (signalIndex < 0) return;

  const confirmed = getConfirmedSignal(indicators, signalIndex);
  if (!confirmed) return;

  const { direction, invalidationLevel } = confirmed;
  const entryPrice = currentPrice; // market order fills at current price

  const { stopLoss, takeProfit } = calcSLTP({ direction, entryPrice, invalidationLevel });

  // Validate SL/TP make sense
  if (direction === "long" && stopLoss >= entryPrice) {
    await botLog("warn", "Invalid SL for long trade — SL >= entry, skipping", { stopLoss, entryPrice });
    return;
  }
  if (direction === "short" && stopLoss <= entryPrice) {
    await botLog("warn", "Invalid SL for short trade — SL <= entry, skipping", { stopLoss, entryPrice });
    return;
  }

  // Simulate 1000 USDT balance for now (real balance would come from TON wallet query)
  const balance = 1000;
  const { size, margin } = calcPositionSize({ balance, entryPrice, stopLoss, leverage: 10 });

  if (margin <= 0) {
    await botLog("warn", "Calculated margin is zero — cannot enter trade");
    return;
  }

  await botLog("info", `Signal confirmed — opening ${direction.toUpperCase()} position`, {
    symbol, direction, entryPrice, stopLoss, takeProfit, invalidationLevel, size, margin, leverage: 10,
  });

  // Attempt to place trade on Storm Trade
  const tradeResult = await openPosition({
    seedWords,
    symbol,
    direction,
    margin,
    size,
    stopLoss,
    takeProfit,
    entryPrice,
  });

  if (!tradeResult.success) {
    await botLog("error", "Failed to place order on Storm Trade", { error: tradeResult.error });
    return;
  }

  // Record position in DB
  const [newPos] = await db
    .insert(positionsTable)
    .values({
      symbol,
      direction,
      entryPrice,
      size,
      margin,
      stopLoss,
      takeProfit,
      invalidationLevel,
      leverage: 10,
      status: "open",
      txHash: tradeResult.txHash ?? null,
    })
    .returning();

  botState.openPositionId = newPos.id;

  await botLog("info", `Position #${newPos.id} opened on Storm Trade`, {
    id: newPos.id, direction, entryPrice, stopLoss, takeProfit, txHash: tradeResult.txHash,
  });
}

async function botIteration(seedWords: string[]) {
  if (!botState.running || !botState.config) return;

  const { symbol } = botState.config;

  // Fetch current price
  const price = await fetchCurrentPrice(symbol);
  if (price === null) {
    await botLog("warn", "Could not fetch current price", { symbol });
    return;
  }
  botState.currentPrice = price;

  // Check if existing position hit SL/TP
  await checkAndClosePosition(symbol, price);

  // Try to enter a new trade
  await tryEnterTrade(symbol, price, seedWords);
}

export async function startBotEngine(config: { symbol: string; interval: string }) {
  if (botState.running) {
    logger.warn("Bot is already running");
    return;
  }

  await botLog("info", "Starting trading bot engine", config);

  let seedWords: string[];
  try {
    seedWords = loadSeedPhrase();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await botLog("error", "Cannot start bot — wallet error", { error: msg });
    botState.error = msg;
    throw err;
  }

  try {
    const { getWalletAddress: getAddr } = await import("./storm-trade.js");
    botState.walletAddress = await getAddr(seedWords);
    await botLog("info", `Wallet loaded`, { address: botState.walletAddress });
  } catch {
    // non-critical — proceed without wallet address display
  }

  botState.running = true;
  botState.config = config;
  botState.startedAt = new Date();
  botState.stoppedAt = null;
  botState.error = null;

  // Run immediately once, then every 30 seconds
  try {
    await botIteration(seedWords);
  } catch (err) {
    logger.error({ err }, "Bot iteration error (first run)");
  }

  botState.loopHandle = setInterval(async () => {
    try {
      await botIteration(seedWords);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error({ err: msg }, "Bot iteration error");
      await botLog("error", "Bot iteration failed", { error: msg });
    }
  }, 30_000);

  await botLog("info", "Bot engine started", { symbol: config.symbol, interval: config.interval });
}

export function stopBotEngine() {
  if (botState.loopHandle) {
    clearInterval(botState.loopHandle);
    botState.loopHandle = null;
  }
  botState.running = false;
  botState.stoppedAt = new Date();
  logger.info("Bot engine stopped");
}
