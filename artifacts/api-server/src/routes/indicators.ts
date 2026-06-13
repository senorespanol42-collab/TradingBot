import { Router, type IRouter } from "express";
import { ListIndicatorsQueryParams, ListIndicatorsResponse } from "@workspace/api-zod";
import { fetchCandles } from "../lib/candles.js";
import { computeIndicators } from "../lib/indicators.js";

const router: IRouter = Router();

router.get("/indicators", async (req, res): Promise<void> => {
  const query = ListIndicatorsQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }

  const symbol = query.data.symbol ?? "TONUSDT";
  const interval = query.data.interval ?? "1h";
  const limit = query.data.limit ?? 200;

  // Fetch extra candles for warm-up (indicators need look-back period)
  const warmup = 200;
  const candles = await fetchCandles(symbol, interval, Math.min(limit + warmup, 500));
  const indicators = computeIndicators(candles);

  // Return only the requested number of most recent points
  const trimmed = indicators.slice(-limit);

  res.json(
    ListIndicatorsResponse.parse({
      points: trimmed.map((p) => ({
        time: p.time,
        twoPoleValue: p.twoPoleValue,
        twoPolePrev: p.twoPolePrev,
        vidyaValue: p.vidyaValue,
        vidyaTrend: p.vidyaTrend,
        deltaVolumePct: p.deltaVolumePct,
        buySignal: p.buySignal,
        sellSignal: p.sellSignal,
        invalidationLevel: p.invalidationLevel,
      })),
    })
  );
});

export default router;
