import { useState, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { listLogs, getListLogsQueryKey } from "@workspace/api-client-react";
import type { LogEntry, ListLogsLevel } from "@workspace/api-client-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { Download } from "lucide-react";

const LEVELS = ["all", "debug", "info", "warn", "error"] as const;
const LIMITS = [50, 100, 200, 500];

function levelColor(level: string) {
  if (level === "error") return "text-red-400";
  if (level === "warn") return "text-yellow-400";
  if (level === "info") return "text-blue-400";
  if (level === "debug") return "text-gray-500";
  return "text-gray-400";
}

function levelBg(level: string) {
  if (level === "error") return "bg-red-950/30";
  if (level === "warn") return "bg-yellow-950/20";
  return "";
}

function LogRow({ log }: { log: LogEntry }) {
  const [expanded, setExpanded] = useState(false);
  const ts = new Date(log.timestamp).toISOString().replace("T", " ").replace("Z", "");

  return (
    <div
      className={cn("border-b border-border/50 px-4 py-1.5 cursor-pointer hover:bg-muted/10 transition-colors", levelBg(log.level))}
      onClick={() => log.data && setExpanded((e) => !e)}
    >
      <div className="flex items-start gap-3 font-mono text-xs">
        <span className="text-muted-foreground shrink-0 tabular-nums">{ts}</span>
        <span className={cn("uppercase font-bold w-10 shrink-0 tabular-nums", levelColor(log.level))}>
          {log.level}
        </span>
        <span className="text-foreground flex-1 min-w-0">{log.message}</span>
        {log.data && (
          <span className="text-muted-foreground text-xs shrink-0">
            {expanded ? "▲" : "▼"}
          </span>
        )}
      </div>
      {expanded && log.data && (
        <pre className="mt-1.5 ml-[calc(7rem+12px)] text-xs text-muted-foreground bg-muted/20 rounded p-2 overflow-x-auto whitespace-pre-wrap break-all">
          {(() => {
            try {
              return JSON.stringify(JSON.parse(log.data), null, 2);
            } catch {
              return log.data;
            }
          })()}
        </pre>
      )}
    </div>
  );
}

export default function LogsPage() {
  const [level, setLevel] = useState("all");
  const [limit, setLimit] = useState(100);
  const [autoScroll, setAutoScroll] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);

  const { data: logs = [], isLoading } = useQuery({
    queryKey: getListLogsQueryKey({ level: level !== "all" ? (level as ListLogsLevel) : undefined, limit }),
    queryFn: () => listLogs({ level: level !== "all" ? (level as ListLogsLevel) : undefined, limit }),
    refetchInterval: 3_000,
  });

  useEffect(() => {
    if (autoScroll && bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [logs, autoScroll]);

  const handleDownload = () => {
    const text = logs
      .map((l) => `[${l.timestamp}] ${l.level.toUpperCase()} ${l.message}${l.data ? ` | ${l.data}` : ""}`)
      .join("\n");
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `storm_bot_logs_${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const errorCount = logs.filter((l) => l.level === "error").length;
  const warnCount = logs.filter((l) => l.level === "warn").length;

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-4 px-4 py-3 border-b border-border shrink-0 flex-wrap">
        <h1 className="text-sm font-mono font-semibold text-foreground uppercase tracking-wider">Bot Logs</h1>

        <div className="flex items-center gap-3 text-xs font-mono ml-2">
          {errorCount > 0 && <span className="text-red-400">{errorCount} errors</span>}
          {warnCount > 0 && <span className="text-yellow-400">{warnCount} warnings</span>}
          <span className="text-muted-foreground">{logs.length} entries</span>
        </div>

        <div className="flex items-center gap-3 ml-auto">
          <div className="flex items-center gap-2">
            <Switch id="autoscroll" checked={autoScroll} onCheckedChange={setAutoScroll} />
            <Label htmlFor="autoscroll" className="text-xs font-mono text-muted-foreground cursor-pointer">
              Auto-scroll
            </Label>
          </div>

          <Select value={level} onValueChange={setLevel}>
            <SelectTrigger className="h-7 w-24 text-xs font-mono">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LEVELS.map((l) => (
                <SelectItem key={l} value={l} className="text-xs font-mono">{l.toUpperCase()}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={String(limit)} onValueChange={(v) => setLimit(Number(v))}>
            <SelectTrigger className="h-7 w-20 text-xs font-mono">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LIMITS.map((l) => (
                <SelectItem key={l} value={String(l)} className="text-xs font-mono">{l} rows</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={handleDownload} title="Download logs">
            <Download className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Log terminal */}
      <div className="flex-1 overflow-y-auto bg-black/20">
        {isLoading ? (
          <div className="flex items-center justify-center h-32 text-xs text-muted-foreground font-mono">
            Loading logs...
          </div>
        ) : logs.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-32 text-center gap-2">
            <span className="text-xs text-muted-foreground font-mono">No logs yet</span>
            <span className="text-xs text-muted-foreground font-mono opacity-60">Start the bot to see activity</span>
          </div>
        ) : (
          <>
            {[...logs].reverse().map((log) => (
              <LogRow key={log.id} log={log} />
            ))}
          </>
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
