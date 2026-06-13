import { useEffect, useRef, useState, useCallback } from "react";
import { createChart, IChartApi, ISeriesApi, ColorType, UTCTimestamp } from "lightweight-charts";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getBotStatus, listCandles, listIndicators, getBotStats,
  startBot, stopBot,
  getGetBotStatusQueryKey, getListCandlesQueryKey, getListIndicatorsQueryKey, getGetBotStatsQueryKey,
  listPositions,
} from "@workspace/api-client-react";
import type { BotStartConfig, IndicatorPoint, Candle, Position } from "@workspace/api-client-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { Activity, TrendingUp, TrendingDown, DollarSign, BarChart2, Zap, ZapOff, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

const SYMBOLS = ["TONUSDT", "BTCUSDT", "ETHUSDT", "NOTUSDT"];
const INTERVALS = ["1m", "5m", "15m", "1h", "4h", "1d"];

function useChartData(symbol: string, interval: string) {
  return useQuery({
    queryKey: getListCandlesQueryKey({ symbol, interval, limit: 200 }),
    queryFn: () => listCandles({ symbol, interval, limit: 200 }),
    refetchInterval: 30_000,
  });
}

function useIndicatorData(symbol: string, interval: string) {
  return useQuery({
    queryKey: getListIndicatorsQueryKey({ symbol, interval, limit: 200 }),
    queryFn: () => listIndicators({ symbol, interval, limit: 200 }),
    refetchInterval: 30_000,
  });
}

interface ChartPanelProps {
  candles: Candle[];
  indicators: IndicatorPoint[];
  openPosition: Position | null;
}

type CandleSeries = ISeriesApi<"Candlestick">;
type LineSeries = ISeriesApi<"Line">;
type HistoSeries = ISeriesApi<"Histogram">;

function toTs(t: number): UTCTimestamp {
  return t as UTCTimestamp;
}

function ChartPanel({ candles, indicators, openPosition }: ChartPanelProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<CandleSeries | null>(null);
  const twoPoleSeriesRef = useRef<LineSeries | null>(null);
  const vidyaSeriesRef = useRef<LineSeries | null>(null);
  const deltaVolSeriesRef = useRef<HistoSeries | null>(null);

  // Init chart
  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#9ca3af",
      },
      grid: {
        vertLines: { color: "rgba(255,255,255,0.05)" },
        horzLines: { color: "rgba(255,255,255,0.05)" },
      },
      crosshair: { mode: 1 },
      rightPriceScale: { borderColor: "rgba(255,255,255,0.1)" },
      timeScale: {
        borderColor: "rgba(255,255,255,0.1)",
        timeVisible: true,
        secondsVisible: false,
      },
      width: containerRef.current.clientWidth,
      height: containerRef.current.clientHeight,
    });

    const candleSeries = chart.addCandlestickSeries({
      upColor: "#22c55e",
      downColor: "#ef4444",
      borderUpColor: "#22c55e",
      borderDownColor: "#ef4444",
      wickUpColor: "#22c55e",
      wickDownColor: "#ef4444",
    });

    const twoPoleSeries = chart.addLineSeries({
      color: "#a78bfa",
      lineWidth: 1,
      priceScaleId: "two-pole",
    });
    chart.priceScale("two-pole").applyOptions({ scaleMargins: { top: 0.8, bottom: 0 }, visible: false });

    const vidyaSeries = chart.addLineSeries({
      color: "#f59e0b",
      lineWidth: 2,
      title: "VIDYA",
    });

    const deltaVolSeries = chart.addHistogramSeries({
      priceScaleId: "delta-vol",
    });
    chart.priceScale("delta-vol").applyOptions({ scaleMargins: { top: 0.85, bottom: 0 }, visible: false });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    twoPoleSeriesRef.current = twoPoleSeries;
    vidyaSeriesRef.current = vidyaSeries;
    deltaVolSeriesRef.current = deltaVolSeries;

    const observer = new ResizeObserver(() => {
      if (containerRef.current) {
        chart.applyOptions({
          width: containerRef.current.clientWidth,
          height: containerRef.current.clientHeight,
        });
      }
    });
    observer.observe(containerRef.current);

    return () => {
      observer.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, []);

  // Update candle data
  useEffect(() => {
    if (!candleSeriesRef.current || !candles.length) return;
    candleSeriesRef.current.setData(
      candles.map((c) => ({
        time: toTs(c.time),
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );
  }, [candles]);

  // Update indicator data
  useEffect(() => {
    if (!indicators.length) return;

    if (vidyaSeriesRef.current) {
      vidyaSeriesRef.current.setData(
        indicators
          .filter((p) => p.vidyaValue != null)
          .map((p) => ({ time: toTs(p.time), value: p.vidyaValue! }))
      );
    }

    if (twoPoleSeriesRef.current) {
      twoPoleSeriesRef.current.setData(
        indicators
          .filter((p) => p.twoPoleValue != null)
          .map((p) => ({ time: toTs(p.time), value: p.twoPoleValue! }))
      );
    }

    if (deltaVolSeriesRef.current) {
      deltaVolSeriesRef.current.setData(
        indicators.map((p) => ({
          time: toTs(p.time),
          value: p.deltaVolumePct ?? 0,
          color: (p.deltaVolumePct ?? 0) >= 0 ? "rgba(34,197,94,0.6)" : "rgba(239,68,68,0.6)",
        }))
      );
    }
  }, [indicators]);

  // Draw signal markers
  useEffect(() => {
    if (!candleSeriesRef.current || !indicators.length) return;
    const markers = indicators
      .filter((p) => p.buySignal || p.sellSignal)
      .map((p) => ({
        time: toTs(p.time),
        position: p.buySignal ? ("belowBar" as const) : ("aboveBar" as const),
        color: p.buySignal ? "#22c55e" : "#ef4444",
        shape: p.buySignal ? ("arrowUp" as const) : ("arrowDown" as const),
        text: p.buySignal ? "BUY" : "SELL",
      }));
    candleSeriesRef.current.setMarkers(markers);
  }, [indicators]);

  // Draw open position lines
  useEffect(() => {
    if (!candleSeriesRef.current || !openPosition) return;

    const pricelines: { price: number; color: string; title: string }[] = [
      { price: openPosition.entryPrice, color: "#60a5fa", title: "Entry" },
      { price: openPosition.stopLoss, color: "#ef4444", title: "SL" },
      { price: openPosition.takeProfit, color: "#22c55e", title: "TP" },
    ];

    const lines = pricelines.map(({ price, color, title }) =>
      candleSeriesRef.current!.createPriceLine({ price, color, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title })
    );

    return () => lines.forEach((l) => candleSeriesRef.current?.removePriceLine(l));
  }, [openPosition]);

  return <div ref={containerRef} className="w-full h-full" />;
}

export default function DashboardPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [symbol, setSymbol] = useState("TONUSDT");
  const [interval, setInterval] = useState("1h");

  const { data: status, isLoading: statusLoading } = useQuery({
    queryKey: getGetBotStatusQueryKey(),
    queryFn: getBotStatus,
    refetchInterval: 5_000,
  });

  const { data: stats } = useQuery({
    queryKey: getGetBotStatsQueryKey(),
    queryFn: getBotStats,
    refetchInterval: 10_000,
  });

  const { data: candles = [] } = useChartData(symbol, interval);
  const { data: indicatorData } = useIndicatorData(symbol, interval);
  const indicators = indicatorData?.points ?? [];

  const { data: positions = [] } = useQuery({
    queryKey: ["positions", "open"],
    queryFn: () => listPositions({ status: "open" }),
    refetchInterval: 5_000,
  });
  const openPosition = positions.find((p) => p.status === "open") ?? null;

  const startMutation = useMutation({
    mutationFn: (config: BotStartConfig) => startBot(config),
    onSuccess: () => {
      toast({ title: "Bot started", description: `Trading ${symbol} on ${interval}` });
      queryClient.invalidateQueries({ queryKey: getGetBotStatusQueryKey() });
    },
    onError: (err: Error) => toast({ title: "Failed to start bot", description: err.message, variant: "destructive" }),
  });

  const stopMutation = useMutation({
    mutationFn: () => stopBot(),
    onSuccess: () => {
      toast({ title: "Bot stopped" });
      queryClient.invalidateQueries({ queryKey: getGetBotStatusQueryKey() });
    },
    onError: (err: Error) => toast({ title: "Failed to stop bot", description: err.message, variant: "destructive" }),
  });

  const handleStartStop = useCallback(() => {
    if (status?.running) {
      stopMutation.mutate();
    } else {
      startMutation.mutate({ symbol, interval });
    }
  }, [status?.running, symbol, interval, startMutation, stopMutation]);

  const isRunning = status?.running ?? false;
  const winRate = stats?.winRate ?? 0;
  const totalPnl = stats?.totalPnl ?? 0;

  return (
    <div className="flex flex-col h-full w-full overflow-hidden bg-background">
      {/* Top bar */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-border shrink-0">
        <div className="flex items-center gap-2">
          <div className={cn("h-2 w-2 rounded-full", isRunning ? "bg-green-400 animate-pulse" : "bg-gray-500")} />
          <span className="text-sm font-mono font-semibold text-foreground">
            {isRunning ? "LIVE" : "IDLE"}
          </span>
        </div>

        <div className="flex items-center gap-2 ml-2">
          <Select value={symbol} onValueChange={setSymbol} disabled={isRunning}>
            <SelectTrigger className="h-8 w-32 font-mono text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SYMBOLS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={interval} onValueChange={setInterval} disabled={isRunning}>
            <SelectTrigger className="h-8 w-20 font-mono text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {INTERVALS.map((i) => <SelectItem key={i} value={i}>{i}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <Button
          size="sm"
          variant={isRunning ? "destructive" : "default"}
          className="ml-2 font-mono text-xs gap-1"
          onClick={handleStartStop}
          disabled={startMutation.isPending || stopMutation.isPending || statusLoading}
        >
          {isRunning ? <ZapOff className="h-3 w-3" /> : <Zap className="h-3 w-3" />}
          {isRunning ? "STOP BOT" : "START BOT"}
        </Button>

        <Button
          size="sm"
          variant="ghost"
          className="ml-auto h-8 w-8 p-0"
          onClick={() => queryClient.invalidateQueries()}
        >
          <RefreshCw className="h-4 w-4" />
        </Button>

        {status?.walletAddress && (
          <span className="text-xs text-muted-foreground font-mono truncate max-w-[180px]" title={status.walletAddress}>
            {status.walletAddress.slice(0, 8)}...{status.walletAddress.slice(-6)}
          </span>
        )}
      </div>

      {/* Main area */}
      <div className="flex flex-1 overflow-hidden">
        {/* Chart */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          {/* Stats strip */}
          <div className="grid grid-cols-4 gap-px bg-border shrink-0">
            {[
              {
                label: "Total Trades",
                value: stats?.totalTrades ?? 0,
                icon: <BarChart2 className="h-3.5 w-3.5" />,
              },
              {
                label: "Win Rate",
                value: `${winRate.toFixed(1)}%`,
                icon: <Activity className="h-3.5 w-3.5" />,
                color: winRate >= 50 ? "text-green-400" : "text-red-400",
              },
              {
                label: "Total P&L",
                value: `${totalPnl >= 0 ? "+" : ""}$${totalPnl.toFixed(2)}`,
                icon: <DollarSign className="h-3.5 w-3.5" />,
                color: totalPnl >= 0 ? "text-green-400" : "text-red-400",
              },
              {
                label: "Open Positions",
                value: stats?.openPositions ?? 0,
                icon: openPosition ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />,
                color: openPosition ? "text-blue-400" : "text-muted-foreground",
              },
            ].map(({ label, value, icon, color }) => (
              <div key={label} className="flex items-center gap-2 px-4 py-2 bg-background">
                <span className="text-muted-foreground">{icon}</span>
                <div>
                  <div className="text-xs text-muted-foreground">{label}</div>
                  <div className={cn("text-sm font-mono font-bold", color)}>{value}</div>
                </div>
              </div>
            ))}
          </div>

          {/* Chart area */}
          <div className="flex-1 overflow-hidden p-2">
            <ChartPanel candles={candles} indicators={indicators} openPosition={openPosition} />
          </div>
        </div>

        {/* Right panel: open position detail */}
        <div className="w-64 border-l border-border flex flex-col shrink-0 overflow-y-auto">
          <div className="px-3 py-2 border-b border-border text-xs font-mono font-semibold text-muted-foreground uppercase tracking-wider">
            Active Position
          </div>
          {openPosition ? (
            <div className="p-3 space-y-3">
              <div className="flex items-center justify-between">
                <Badge
                  variant="outline"
                  className={cn(
                    "font-mono text-xs",
                    openPosition.direction === "long" ? "text-green-400 border-green-400" : "text-red-400 border-red-400"
                  )}
                >
                  {openPosition.direction.toUpperCase()}
                </Badge>
                <span className="text-xs text-muted-foreground font-mono">{openPosition.symbol}</span>
              </div>

              {[
                { label: "Entry", value: `$${openPosition.entryPrice.toFixed(4)}`, color: "text-blue-400" },
                { label: "Stop Loss", value: `$${openPosition.stopLoss.toFixed(4)}`, color: "text-red-400" },
                { label: "Take Profit", value: `$${openPosition.takeProfit.toFixed(4)}`, color: "text-green-400" },
                { label: "Size", value: `$${openPosition.size.toFixed(2)}` },
                { label: "Margin", value: `$${openPosition.margin.toFixed(2)}` },
                { label: "Leverage", value: `${openPosition.leverage}x` },
              ].map(({ label, value, color }) => (
                <div key={label} className="flex justify-between items-center">
                  <span className="text-xs text-muted-foreground">{label}</span>
                  <span className={cn("text-xs font-mono font-medium", color ?? "text-foreground")}>{value}</span>
                </div>
              ))}

              {openPosition.txHash && (
                <div className="pt-2 border-t border-border">
                  <div className="text-xs text-muted-foreground mb-1">Tx Hash</div>
                  <div className="text-xs font-mono text-foreground break-all">{openPosition.txHash}</div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center p-6 text-center">
              <div>
                <div className="text-muted-foreground text-xs font-mono">No open position</div>
                <div className="text-muted-foreground text-xs mt-1 opacity-60">
                  Bot will enter when signal fires
                </div>
              </div>
            </div>
          )}

          <div className="mt-auto px-3 py-2 border-t border-border">
            <div className="text-xs font-mono text-muted-foreground uppercase tracking-wider mb-2">Indicators</div>
            <div className="space-y-1.5 text-xs font-mono">
              <div className="flex items-center gap-2">
                <span className="inline-block w-3 h-0.5 bg-purple-400" />
                <span className="text-muted-foreground">Two-Pole Osc</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block w-3 h-0.5 bg-amber-400" />
                <span className="text-muted-foreground">VIDYA</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block w-3 h-1 bg-green-500 opacity-60" />
                <span className="text-muted-foreground">Δ Volume</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {status?.error && (
        <div className="px-4 py-2 bg-destructive/20 border-t border-destructive/30 text-xs text-destructive font-mono shrink-0">
          ERROR: {status.error}
        </div>
      )}
    </div>
  );
}
