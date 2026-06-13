import { Router, type IRouter } from "express";
import {
  GetBotStatusResponse,
  StartBotBody,
  StartBotResponse,
  StopBotResponse,
} from "@workspace/api-zod";
import { botState } from "../lib/bot-state.js";
import { startBotEngine, stopBotEngine } from "../lib/bot-engine.js";
import { logger } from "../lib/logger.js";

const router: IRouter = Router();

router.get("/bot/status", async (_req, res): Promise<void> => {
  res.json(
    GetBotStatusResponse.parse({
      running: botState.running,
      symbol: botState.config?.symbol ?? "TONUSDT",
      interval: botState.config?.interval ?? "1h",
      walletAddress: botState.walletAddress,
      currentPrice: botState.currentPrice,
      openPositionId: botState.openPositionId,
      startedAt: botState.startedAt?.toISOString() ?? null,
      stoppedAt: botState.stoppedAt?.toISOString() ?? null,
      error: botState.error,
    })
  );
});

router.post("/bot/start", async (req, res): Promise<void> => {
  const parsed = StartBotBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  if (botState.running) {
    res.status(400).json({ error: "Bot is already running" });
    return;
  }

  const config = { symbol: parsed.data.symbol, interval: parsed.data.interval };

  // Start async — don't await the full engine startup in the HTTP handler
  startBotEngine(config).catch((err) => {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error({ err: msg }, "Failed to start bot engine");
    botState.error = msg;
    botState.running = false;
  });

  res.json(
    StartBotResponse.parse({
      running: true,
      symbol: config.symbol,
      interval: config.interval,
      walletAddress: botState.walletAddress,
      currentPrice: botState.currentPrice,
      openPositionId: botState.openPositionId,
      startedAt: new Date().toISOString(),
      stoppedAt: null,
      error: null,
    })
  );
});

router.post("/bot/stop", async (_req, res): Promise<void> => {
  stopBotEngine();
  res.json(
    StopBotResponse.parse({
      running: false,
      symbol: botState.config?.symbol ?? "TONUSDT",
      interval: botState.config?.interval ?? "1h",
      walletAddress: botState.walletAddress,
      currentPrice: botState.currentPrice,
      openPositionId: botState.openPositionId,
      startedAt: botState.startedAt?.toISOString() ?? null,
      stoppedAt: botState.stoppedAt?.toISOString() ?? null,
      error: null,
    })
  );
});

export default router;
