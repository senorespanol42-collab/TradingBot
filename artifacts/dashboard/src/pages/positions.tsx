import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { listPositions, getListPositionsQueryKey } from "@workspace/api-client-react";
import type { Position, ListPositionsStatus } from "@workspace/api-client-react";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { TrendingUp, TrendingDown, Clock, CheckCircle2, XCircle } from "lucide-react";

const STATUS_OPTS = ["all", "open", "closed"] as const;

function statusBadge(status: string) {
  if (status === "open") return <Badge variant="outline" className="text-blue-400 border-blue-400 font-mono text-xs gap-1"><Clock className="h-3 w-3" />OPEN</Badge>;
  if (status === "closed_tp") return <Badge variant="outline" className="text-green-400 border-green-400 font-mono text-xs gap-1"><CheckCircle2 className="h-3 w-3" />TP</Badge>;
  if (status === "closed_sl") return <Badge variant="outline" className="text-red-400 border-red-400 font-mono text-xs gap-1"><XCircle className="h-3 w-3" />SL</Badge>;
  return <Badge variant="outline" className="font-mono text-xs">{status.toUpperCase()}</Badge>;
}

function PositionRow({ pos }: { pos: Position }) {
  const pnlColor = pos.pnl == null ? "text-muted-foreground" : pos.pnl >= 0 ? "text-green-400" : "text-red-400";

  return (
    <tr className="border-b border-border hover:bg-muted/20 transition-colors">
      <td className="px-4 py-3 text-xs font-mono text-muted-foreground">{pos.id}</td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-1.5">
          {pos.direction === "long"
            ? <TrendingUp className="h-3.5 w-3.5 text-green-400" />
            : <TrendingDown className="h-3.5 w-3.5 text-red-400" />}
          <span className="text-xs font-mono font-semibold text-foreground">{pos.symbol}</span>
        </div>
      </td>
      <td className="px-4 py-3">
        <Badge
          variant="outline"
          className={cn("font-mono text-xs", pos.direction === "long" ? "text-green-400 border-green-400" : "text-red-400 border-red-400")}
        >
          {pos.direction.toUpperCase()}
        </Badge>
      </td>
      <td className="px-4 py-3 text-xs font-mono text-foreground">${pos.entryPrice.toFixed(4)}</td>
      <td className="px-4 py-3 text-xs font-mono text-foreground">
        {pos.closePrice != null ? `$${pos.closePrice.toFixed(4)}` : "—"}
      </td>
      <td className="px-4 py-3 text-xs font-mono text-red-400">${pos.stopLoss.toFixed(4)}</td>
      <td className="px-4 py-3 text-xs font-mono text-green-400">${pos.takeProfit.toFixed(4)}</td>
      <td className="px-4 py-3 text-xs font-mono text-foreground">${pos.size.toFixed(2)}</td>
      <td className="px-4 py-3 text-xs font-mono text-foreground">${pos.margin.toFixed(2)}</td>
      <td className="px-4 py-3 text-xs font-mono text-foreground">{pos.leverage}x</td>
      <td className="px-4 py-3">{statusBadge(pos.status)}</td>
      <td className={cn("px-4 py-3 text-xs font-mono font-semibold", pnlColor)}>
        {pos.pnl != null ? `${pos.pnl >= 0 ? "+" : ""}$${pos.pnl.toFixed(2)}` : "—"}
      </td>
      <td className={cn("px-4 py-3 text-xs font-mono", pnlColor)}>
        {pos.pnlPercent != null ? `${pos.pnlPercent >= 0 ? "+" : ""}${pos.pnlPercent.toFixed(2)}%` : "—"}
      </td>
      <td className="px-4 py-3 text-xs text-muted-foreground font-mono whitespace-nowrap">
        {new Date(pos.openedAt).toLocaleString()}
      </td>
      <td className="px-4 py-3 text-xs text-muted-foreground font-mono whitespace-nowrap">
        {pos.closedAt ? new Date(pos.closedAt).toLocaleString() : "—"}
      </td>
    </tr>
  );
}

export default function PositionsPage() {
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const { data: positions = [], isLoading } = useQuery({
    queryKey: getListPositionsQueryKey({ status: statusFilter as ListPositionsStatus }),
    queryFn: () => listPositions({ status: statusFilter as ListPositionsStatus }),
    refetchInterval: 5_000,
  });

  const open = positions.filter((p) => p.status === "open").length;
  const tp = positions.filter((p) => p.status === "closed_tp").length;
  const sl = positions.filter((p) => p.status === "closed_sl").length;
  const totalPnl = positions.reduce((s, p) => s + (p.pnl ?? 0), 0);

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-4 px-4 py-3 border-b border-border shrink-0">
        <h1 className="text-sm font-mono font-semibold text-foreground uppercase tracking-wider">Positions</h1>

        <div className="flex items-center gap-3 ml-4 text-xs font-mono">
          <span className="text-blue-400">{open} open</span>
          <span className="text-green-400">{tp} TP</span>
          <span className="text-red-400">{sl} SL</span>
          <span className={cn("font-semibold", totalPnl >= 0 ? "text-green-400" : "text-red-400")}>
            {totalPnl >= 0 ? "+" : ""}${totalPnl.toFixed(2)} total P&L
          </span>
        </div>

        <div className="ml-auto">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-7 w-28 text-xs font-mono">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_OPTS.map((s) => (
                <SelectItem key={s} value={s} className="text-xs font-mono">{s.toUpperCase()}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        {isLoading ? (
          <div className="flex items-center justify-center h-32 text-xs text-muted-foreground font-mono">
            Loading positions...
          </div>
        ) : positions.length === 0 ? (
          <div className="flex items-center justify-center h-32 text-xs text-muted-foreground font-mono">
            No positions found
          </div>
        ) : (
          <table className="w-full text-left min-w-[1200px]">
            <thead className="sticky top-0 bg-background z-10 border-b border-border">
              <tr>
                {["#", "Symbol", "Dir", "Entry", "Close", "SL", "TP", "Size", "Margin", "Lev", "Status", "P&L", "P&L%", "Opened", "Closed"].map((h) => (
                  <th key={h} className="px-4 py-2 text-xs font-mono font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {positions.map((pos) => <PositionRow key={pos.id} pos={pos} />)}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
