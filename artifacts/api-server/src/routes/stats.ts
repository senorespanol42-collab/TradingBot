import { Router, type IRouter } from "express";
import { db, positionsTable } from "@workspace/db";
import { GetBotStatsResponse } from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/stats", async (_req, res): Promise<void> => {
  const positions = await db.select().from(positionsTable);

  const closed = positions.filter((p) => p.status !== "open");
  const wins = closed.filter((p) => p.pnl !== null && p.pnl > 0);
  const losses = closed.filter((p) => p.pnl !== null && p.pnl <= 0);
  const open = positions.filter((p) => p.status === "open");

  const totalPnl = closed.reduce((sum, p) => sum + (p.pnl ?? 0), 0);
  const totalMargin = closed.reduce((sum, p) => sum + p.margin, 0);
  const totalPnlPercent = totalMargin > 0 ? (totalPnl / totalMargin) * 100 : 0;
  const winRate = closed.length > 0 ? (wins.length / closed.length) * 100 : 0;

  // Average actual RR achieved (|pnl| / risk_amount)
  const rrValues = closed
    .filter((p) => p.pnl !== null && p.margin > 0)
    .map((p) => Math.abs(p.pnl!) / (p.margin * 0.02 * 10)); // risk = 2% * balance * leverage

  const avgRR = rrValues.length > 0 ? rrValues.reduce((a, b) => a + b, 0) / rrValues.length : 0;

  const pnls = closed.map((p) => p.pnl ?? 0);
  const bestTrade = pnls.length > 0 ? Math.max(...pnls) : null;
  const worstTrade = pnls.length > 0 ? Math.min(...pnls) : null;

  res.json(
    GetBotStatsResponse.parse({
      totalTrades: closed.length,
      winTrades: wins.length,
      lossTrades: losses.length,
      winRate,
      totalPnl,
      totalPnlPercent,
      avgRR,
      openPositions: open.length,
      bestTrade,
      worstTrade,
    })
  );
});

export default router;
