import { Router, type IRouter } from "express";
import { desc } from "drizzle-orm";
import { db, logsTable } from "@workspace/db";
import { ListLogsQueryParams, ListLogsResponse } from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/logs", async (req, res): Promise<void> => {
  const query = ListLogsQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }

  const { limit = 100, level } = query.data;

  let rows = await db
    .select()
    .from(logsTable)
    .orderBy(desc(logsTable.timestamp))
    .limit(limit);

  if (level) {
    rows = rows.filter((r) => r.level === level);
  }

  // Return in chronological order (newest first for the query, reversed for display)
  res.json(
    ListLogsResponse.parse(
      rows.map((r) => ({
        id: r.id,
        level: r.level,
        message: r.message,
        data: r.data ?? null,
        timestamp: r.timestamp.toISOString(),
      }))
    )
  );
});

export default router;
