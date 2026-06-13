/**
 * Indicator calculations matching the PineScript indicators exactly:
 *
 * Primary: Two-Pole Oscillator [BigBeluga]
 *   - SMA(close, 25) normalized deviation + two-pole EMA filter
 *   - Buy signal: oscillator crosses above signal line (4-bar lag) AND value < 0 (below zero)
 *   - But per tutorial: signal is only VALID if it prints BELOW the -0.5 level
 *   - Invalidation level for buy: low[0] - area  (area = sma(high-low, 100))
 *
 * Secondary: Volumatic VIDYA [BigBeluga]
 *   - VIDYA = Variable Index Dynamic Average using CMO
 *   - Length=34 per tutorial, momentum=20
 *   - Trend up if close crosses above upper_band (vidya + atr*2)
 *   - Trend down if close crosses below lower_band (vidya - atr*2)
 *   - Delta volume >= 20% required to confirm signal validity
 */

export interface Candle {
  time: number; // unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface IndicatorResult {
  time: number;
  // Two-Pole Oscillator
  twoPoleValue: number | null;
  twoPolePrev: number | null; // lagged 4 bars for signal line
  // VIDYA
  vidyaValue: number | null; // smoothed_value (upper or lower band)
  vidyaTrend: "up" | "down" | null;
  deltaVolumePct: number | null;
  // Signals
  buySignal: boolean;
  sellSignal: boolean;
  invalidationLevel: number | null;
}

function sma(values: number[], period: number, index: number): number {
  if (index < period - 1) return NaN;
  let sum = 0;
  for (let i = index - period + 1; i <= index; i++) {
    sum += values[i];
  }
  return sum / period;
}

function stdev(values: number[], period: number, index: number): number {
  if (index < period - 1) return NaN;
  const mean = sma(values, period, index);
  let sumSq = 0;
  for (let i = index - period + 1; i <= index; i++) {
    sumSq += (values[i] - mean) ** 2;
  }
  return Math.sqrt(sumSq / period);
}

function atr(candles: Candle[], period: number, index: number): number {
  if (index === 0) return candles[0].high - candles[0].low;
  let sum = 0;
  const start = Math.max(0, index - period + 1);
  for (let i = start; i <= index; i++) {
    const hl = candles[i].high - candles[i].low;
    const hc = i > 0 ? Math.abs(candles[i].high - candles[i - 1].close) : hl;
    const lc = i > 0 ? Math.abs(candles[i].low - candles[i - 1].close) : hl;
    sum += Math.max(hl, hc, lc);
  }
  return sum / (index - start + 1);
}

export function computeIndicators(candles: Candle[]): IndicatorResult[] {
  const n = candles.length;
  const closes = candles.map((c) => c.close);
  const highs = candles.map((c) => c.high);
  const lows = candles.map((c) => c.low);
  const volumes = candles.map((c) => c.volume);

  // ---- Two-Pole Oscillator ----
  // sma1 = sma(close, 25)
  // sma_n1 = (close - sma1 - sma(close - sma1, 25)) / stdev(close - sma1, 25)
  // area = sma(high-low, 100)
  // two_pole_filter(sma_n1, 15)

  const filterLength = 15;
  const alpha = 2.0 / (filterLength + 1);

  const sma1Arr: number[] = new Array(n).fill(NaN);
  const sma_n1Arr: number[] = new Array(n).fill(NaN);
  const areaArr: number[] = new Array(n).fill(NaN);
  const twoPoleArr: number[] = new Array(n).fill(NaN);

  // Precompute sma1
  for (let i = 0; i < n; i++) {
    sma1Arr[i] = sma(closes, 25, i);
  }

  // Precompute (close - sma1)
  const diff1: number[] = new Array(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    if (!isNaN(sma1Arr[i])) {
      diff1[i] = closes[i] - sma1Arr[i];
    }
  }

  // Compute sma_n1 = (diff1 - sma(diff1, 25)) / stdev(diff1, 25)
  for (let i = 0; i < n; i++) {
    const s = sma(diff1, 25, i);
    const sd = stdev(diff1, 25, i);
    if (!isNaN(s) && !isNaN(sd) && sd !== 0) {
      sma_n1Arr[i] = (diff1[i] - s) / sd;
    }
  }

  // Precompute area = sma(high-low, 100)
  const hlArr = candles.map((c) => c.high - c.low);
  for (let i = 0; i < n; i++) {
    areaArr[i] = sma(hlArr, 100, i);
  }

  // Two-pole filter
  let smooth1 = NaN;
  let smooth2 = NaN;
  for (let i = 0; i < n; i++) {
    const src = sma_n1Arr[i];
    if (isNaN(src)) continue;
    if (isNaN(smooth1)) {
      smooth1 = src;
    } else {
      smooth1 = (1 - alpha) * smooth1 + alpha * src;
    }
    if (isNaN(smooth2)) {
      smooth2 = smooth1;
    } else {
      smooth2 = (1 - alpha) * smooth2 + alpha * smooth1;
    }
    twoPoleArr[i] = smooth2;
  }

  // ---- VIDYA ----
  // vidya_length=34, vidya_momentum=20, band_distance=2
  // VIDYA calc with CMO alpha
  const vidyaLength = 34;
  const vidyaMomentum = 20;
  const bandDistance = 2;
  const vidyaAlpha = 2 / (vidyaLength + 1);

  const vidyaRawArr: number[] = new Array(n).fill(NaN);
  const vidyaSmoothedArr: number[] = new Array(n).fill(NaN);

  // Compute raw VIDYA
  let vidyaValue = 0;
  for (let i = 0; i < n; i++) {
    if (i === 0) {
      vidyaRawArr[i] = closes[i];
      continue;
    }

    // momentum = change(close)
    const momentum = closes[i] - closes[i - 1];

    // Sum positive/negative momentum over vidyaMomentum bars
    let sumPos = 0;
    let sumNeg = 0;
    for (let j = Math.max(0, i - vidyaMomentum + 1); j <= i; j++) {
      const m = j > 0 ? closes[j] - closes[j - 1] : 0;
      if (m >= 0) sumPos += m;
      else sumNeg += -m;
    }

    const total = sumPos + sumNeg;
    const absCmo = total !== 0 ? Math.abs(100 * (sumPos - sumNeg) / total) : 0;

    vidyaValue = vidyaAlpha * (absCmo / 100) * closes[i] + (1 - vidyaAlpha * (absCmo / 100)) * vidyaValue;
    vidyaRawArr[i] = vidyaValue;
  }

  // Smooth with sma(15)
  for (let i = 0; i < n; i++) {
    vidyaSmoothedArr[i] = sma(vidyaRawArr, 15, i);
  }

  // ATR(200) for bands
  const atrLongArr: number[] = new Array(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    atrLongArr[i] = atr(candles, 200, i);
  }

  // Trend state + bands
  let isTrendUp = false;
  const trendArr: ("up" | "down")[] = new Array(n).fill("down");
  const smoothedValueArr: number[] = new Array(n).fill(NaN); // "smoothed_value" = upper or lower band

  for (let i = 0; i < n; i++) {
    if (isNaN(vidyaSmoothedArr[i]) || isNaN(atrLongArr[i])) {
      trendArr[i] = isTrendUp ? "up" : "down";
      continue;
    }
    const upperBand = vidyaSmoothedArr[i] + atrLongArr[i] * bandDistance;
    const lowerBand = vidyaSmoothedArr[i] - atrLongArr[i] * bandDistance;

    // crossover(close, upperBand): close > upperBand && close[1] <= upperBand[1]
    if (i > 0) {
      const prevUpper = !isNaN(vidyaSmoothedArr[i - 1]) ? vidyaSmoothedArr[i - 1] + atrLongArr[i - 1] * bandDistance : upperBand;
      const prevLower = !isNaN(vidyaSmoothedArr[i - 1]) ? vidyaSmoothedArr[i - 1] - atrLongArr[i - 1] * bandDistance : lowerBand;

      if (closes[i] > upperBand && closes[i - 1] <= prevUpper) {
        isTrendUp = true;
      }
      if (closes[i] < lowerBand && closes[i - 1] >= prevLower) {
        isTrendUp = false;
      }
    }
    trendArr[i] = isTrendUp ? "up" : "down";

    // smoothed_value is the tracking band (lower when up, upper when down)
    smoothedValueArr[i] = isTrendUp ? lowerBand : upperBand;
  }

  // Delta volume accumulation per trend segment
  const deltaVolumePctArr: number[] = new Array(n).fill(0);
  let upTrendVolume = 0;
  let downTrendVolume = 0;
  for (let i = 0; i < n; i++) {
    const trendChanged = i > 0 && trendArr[i] !== trendArr[i - 1];
    if (trendChanged) {
      upTrendVolume = 0;
      downTrendVolume = 0;
    }
    if (closes[i] > candles[i].open) upTrendVolume += volumes[i];
    else if (closes[i] < candles[i].open) downTrendVolume += volumes[i];

    const avg = (upTrendVolume + downTrendVolume) / 2;
    deltaVolumePctArr[i] = avg > 0 ? ((upTrendVolume - downTrendVolume) / avg) * 100 : 0;
  }

  // ---- Signal detection ----
  const results: IndicatorResult[] = [];

  for (let i = 0; i < n; i++) {
    const two_p = twoPoleArr[i];
    const two_pp = i >= 4 ? twoPoleArr[i - 4] : NaN; // 4-bar lag for signal line
    const area = areaArr[i];

    // Crossover/crossunder (two_p vs two_pp)
    const prev_two_p = i > 0 ? twoPoleArr[i - 1] : NaN;
    const prev_two_pp = i >= 5 ? twoPoleArr[i - 5] : NaN;

    // buy: two_p crosses over two_pp AND two_p < 0
    // VALID only if two_p < -0.5 (per tutorial)
    let buySignal = false;
    if (!isNaN(two_p) && !isNaN(two_pp) && !isNaN(prev_two_p) && !isNaN(prev_two_pp)) {
      const crossOver = two_p > two_pp && prev_two_p <= prev_two_pp;
      buySignal = crossOver && two_p < 0 && two_p < -0.5;
    }

    // sell: two_p crosses under two_pp AND two_p > 0
    // VALID only if two_p > 0.5 (per tutorial)
    let sellSignal = false;
    if (!isNaN(two_p) && !isNaN(two_pp) && !isNaN(prev_two_p) && !isNaN(prev_two_pp)) {
      const crossUnder = two_p < two_pp && prev_two_p >= prev_two_pp;
      sellSignal = crossUnder && two_p > 0 && two_p > 0.5;
    }

    // Invalidation level
    let invalidationLevel: number | null = null;
    if (!isNaN(area)) {
      if (buySignal) invalidationLevel = lows[i] - area;
      else if (sellSignal) invalidationLevel = highs[i] + area;
    }

    results.push({
      time: candles[i].time,
      twoPoleValue: isNaN(two_p) ? null : two_p,
      twoPolePrev: isNaN(two_pp) ? null : two_pp,
      vidyaValue: isNaN(smoothedValueArr[i]) ? null : smoothedValueArr[i],
      vidyaTrend: trendArr[i],
      deltaVolumePct: deltaVolumePctArr[i],
      buySignal,
      sellSignal,
      invalidationLevel,
    });
  }

  return results;
}

/**
 * Checks whether a trade signal at `signalIndex` is fully confirmed:
 * - Two-Pole: valid buy/sell signal at or before signalIndex
 * - VIDYA trend matches direction
 * - Delta volume >= 20% (abs)
 * - Entry is 2 candles AFTER signal candle
 */
export function getConfirmedSignal(
  results: IndicatorResult[],
  signalIndex: number
): { direction: "long" | "short"; invalidationLevel: number } | null {
  const sig = results[signalIndex];
  if (!sig) return null;

  const isLong = sig.buySignal;
  const isShort = sig.sellSignal;
  if (!isLong && !isShort) return null;

  // VIDYA must match direction
  if (isLong && sig.vidyaTrend !== "up") return null;
  if (isShort && sig.vidyaTrend !== "down") return null;

  // Delta volume: long needs >= +20%, short needs <= -20%
  const delta = sig.deltaVolumePct ?? 0;
  if (isLong && delta < 20) return null;
  if (isShort && delta > -20) return null;

  if (sig.invalidationLevel === null) return null;

  return {
    direction: isLong ? "long" : "short",
    invalidationLevel: sig.invalidationLevel,
  };
}
