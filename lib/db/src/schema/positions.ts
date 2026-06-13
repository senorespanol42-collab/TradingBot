import { pgTable, text, serial, timestamp, integer, doublePrecision } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const positionsTable = pgTable("positions", {
  id: serial("id").primaryKey(),
  symbol: text("symbol").notNull(),
  direction: text("direction").notNull(), // "long" | "short"
  entryPrice: doublePrecision("entry_price").notNull(),
  closePrice: doublePrecision("close_price"),
  size: doublePrecision("size").notNull(),
  margin: doublePrecision("margin").notNull(),
  stopLoss: doublePrecision("stop_loss").notNull(),
  takeProfit: doublePrecision("take_profit").notNull(),
  invalidationLevel: doublePrecision("invalidation_level"),
  leverage: integer("leverage").notNull().default(10),
  status: text("status").notNull().default("open"), // "open" | "closed_tp" | "closed_sl" | "closed_manual"
  pnl: doublePrecision("pnl"),
  pnlPercent: doublePrecision("pnl_percent"),
  txHash: text("tx_hash"),
  openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
  closedAt: timestamp("closed_at", { withTimezone: true }),
});

export const insertPositionSchema = createInsertSchema(positionsTable).omit({ id: true, openedAt: true });
export type InsertPosition = z.infer<typeof insertPositionSchema>;
export type Position = typeof positionsTable.$inferSelect;
