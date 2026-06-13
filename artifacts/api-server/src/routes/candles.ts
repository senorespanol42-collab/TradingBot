import { Router, type IRouter } from "express";
import { ListCandlesQueryParams, ListCandlesResponse } from "@workspace/api-zod";
import { fetchCandles } from "../lib/candles.js";

const router: IRouter = Router();

router.get("/candles", async (req, res): Promise<void> => {
  const query = ListCandlesQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }

  const symbol = query.data.symbol ?? "TONUSDT";
  const interval = query.data.interval ?? "1h";
  const limit = query.data.limit ?? 200;

  const candles = await fetchCandles(symbol, interval, Math.min(limit, 500));

  res.json(ListCandlesResponse.parse(candles));
});

export default router;
