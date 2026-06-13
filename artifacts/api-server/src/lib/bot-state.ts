/**
 * In-memory bot state — single source of truth while the bot is running.
 * Persisted state (positions, logs) lives in the DB.
 */

export interface BotConfig {
  symbol: string;
  interval: string;
}

export interface BotState {
  running: boolean;
  config: BotConfig | null;
  walletAddress: string | null;
  currentPrice: number | null;
  openPositionId: number | null;
  startedAt: Date | null;
  stoppedAt: Date | null;
  error: string | null;
  // interval handle for the main loop
  loopHandle: ReturnType<typeof setInterval> | null;
}

export const botState: BotState = {
  running: false,
  config: null,
  walletAddress: null,
  currentPrice: null,
  openPositionId: null,
  startedAt: null,
  stoppedAt: null,
  error: null,
  loopHandle: null,
};
