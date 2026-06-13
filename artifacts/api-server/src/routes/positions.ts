import { Router, type IRouter } from "express";
import { eq, desc } from "drizzle-orm";
import { db, positionsTable } from "@workspace/db";
import {
  ListPositionsQueryParams,
  ListPositionsResponse,
  GetPositionParams,
  GetPositionResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/positions", async (req, res): Promise<void> => {
  const query = ListPositionsQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }

  const { status, limit = 100 } = query.data;

  let rows = await db
    .select()
    .from(positionsTable)
    .orderBy(desc(positionsTable.openedAt))
    .limit(limit);

  if (status && status !== "all") {
    if (status === "open") {
      rows = rows.filter((r) => r.status === "open");
    } else if (status === "closed") {
      rows = rows.filter((r) => r.status !== "open");
    }
  }

  res.json(
    ListPositionsResponse.parse(
      rows.map((r) => ({
        id: r.id,
        symbol: r.symbol,
        direction: r.direction,
        entryPrice: r.entryPrice,
        closePrice: r.closePrice ?? null,
        size: r.size,
        margin: r.margin,
        stopLoss: r.stopLoss,
        takeProfit: r.takeProfit,
        invalidationLevel: r.invalidationLevel ?? null,
        leverage: r.leverage,
        status: r.status,
        pnl: r.pnl ?? null,
        pnlPercent: r.pnlPercent ?? null,
        txHash: r.txHash ?? null,
        openedAt: r.openedAt.toISOString(),
        closedAt: r.closedAt?.toISOString() ?? null,
      }))
    )
  );
});

router.get("/positions/:id", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = GetPositionParams.safeParse({ id: parseInt(raw, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [pos] = await db
    .select()
    .from(positionsTable)
    .where(eq(positionsTable.id, params.data.id));

  if (!pos) {
    res.status(404).json({ error: "Position not found" });
    return;
  }

  res.json(
    GetPositionResponse.parse({
      id: pos.id,
      symbol: pos.symbol,
      direction: pos.direction,
      entryPrice: pos.entryPrice,
      closePrice: pos.closePrice ?? null,
      size: pos.size,
      margin: pos.margin,
      stopLoss: pos.stopLoss,
      takeProfit: pos.takeProfit,
      invalidationLevel: pos.invalidationLevel ?? null,
      leverage: pos.leverage,
      status: pos.status,
      pnl: pos.pnl ?? null,
      pnlPercent: pos.pnlPercent ?? null,
      txHash: pos.txHash ?? null,
      openedAt: pos.openedAt.toISOString(),
      closedAt: pos.closedAt?.toISOString() ?? null,
    })
  );
});

export default router;
