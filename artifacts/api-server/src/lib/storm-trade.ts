/**
 * Storm Trade SDK integration.
 *
 * Opens long/short market orders with SL and TP via the Storm Trade
 * perpetuals DEX on the TON blockchain.
 *
 * Mainnet URLs (from SDK README):
 *   ORACLE_URL  = 'https://oracle.storm.tg'
 *   API_URL     = 'https://api5.storm.tg/api'
 *   TON_CENTER  = 'https://toncenter.com/api/v2/jsonRPC'
 *
 * SDK value formats:
 *   USDT amount : 6 decimals (1 USDT = 1_000_000n)
 *   Price       : 9 decimals (1 USD = 1_000_000_000n)
 *   Leverage    : 9 decimals (10x = 10_000_000_000n)
 */

import { TonClient, WalletContractV4 } from "@ton/ton";
import { internal } from "@ton/core";
import { mnemonicToWalletKey } from "@ton/crypto";
import { logger } from "./logger.js";

const ORACLE_URL = "https://oracle.storm.tg";
const STORM_API_URL = "https://api5.storm.tg/api";
const TON_CENTER = "https://toncenter.com/api/v2/jsonRPC";

// 9-decimal price constant for Storm Trade
const PRICE_9 = 1_000_000_000n;
// 6-decimal USDT constant
const USDT_6 = 1_000_000n;
// 9-decimal leverage constant
const LEVERAGE_9 = 1_000_000_000n;

// Map symbol like "TONUSDT" -> Storm Trade asset names
function parseSymbol(symbol: string): {
  baseAssetName: string;
  collateralAssetName: "USDT" | "TON" | "NOT" | "tgUSD";
} {
  const known = ["USDT", "tgUSD", "NOT", "TON"] as const;
  for (const q of known) {
    if (symbol.endsWith(q)) {
      return { baseAssetName: symbol.slice(0, -q.length), collateralAssetName: q };
    }
  }
  return { baseAssetName: symbol, collateralAssetName: "USDT" };
}

/**
 * Calculate position sizing:
 * - risk: 2% of USDT balance
 * - margin = notional / leverage
 */
export function calcPositionSize(params: {
  balance: number;
  entryPrice: number;
  stopLoss: number;
  leverage: number;
}): { size: number; margin: number } {
  const { balance, entryPrice, stopLoss, leverage } = params;
  const riskAmount = balance * 0.02;
  const riskPerUnit = Math.abs(entryPrice - stopLoss) / entryPrice;

  if (riskPerUnit === 0) {
    logger.warn("riskPerUnit is 0 — cannot calculate position size");
    return { size: 0, margin: 0 };
  }

  const notionalSize = riskAmount / riskPerUnit;
  const margin = notionalSize / leverage;
  return { size: notionalSize, margin };
}

/**
 * Calculate SL and TP:
 * - Long : SL = invalidation * (1 - 0.1%), TP = entry + 1.5 * risk
 * - Short: SL = invalidation * (1 + 0.1%), TP = entry - 1.5 * risk
 */
export function calcSLTP(params: {
  direction: "long" | "short";
  entryPrice: number;
  invalidationLevel: number;
}): { stopLoss: number; takeProfit: number } {
  const { direction, entryPrice, invalidationLevel } = params;
  const br = 0.001;

  if (direction === "long") {
    const stopLoss = invalidationLevel * (1 - br);
    const risk = entryPrice - stopLoss;
    return { stopLoss, takeProfit: entryPrice + 1.5 * risk };
  } else {
    const stopLoss = invalidationLevel * (1 + br);
    const risk = stopLoss - entryPrice;
    return { stopLoss, takeProfit: entryPrice - 1.5 * risk };
  }
}

export interface TradeResult {
  success: boolean;
  txHash?: string;
  error?: string;
  walletAddress?: string;
}

/**
 * Open a market position on Storm Trade mainnet.
 */
export async function openPosition(params: {
  seedWords: string[];
  symbol: string;
  direction: "long" | "short";
  margin: number;
  size: number;
  stopLoss: number;
  takeProfit: number;
  entryPrice: number;
}): Promise<TradeResult> {
  const { seedWords, symbol, direction, margin, stopLoss, takeProfit } = params;

  try {
    // Dynamic imports to keep SDK out of the module graph until needed
    const { StormTradingSdk } = await import(
      "@storm-trade/trading-sdk/sdk" as string
    ) as { StormTradingSdk: unknown };

    const { StormClient, OracleClient } = await import(
      "@storm-trade/trading-sdk/api-clients" as string
    ) as {
      StormClient: new (baseURL: string, oracleClient: unknown) => unknown;
      OracleClient: new (baseURL: string, apiVersion: 1 | 2) => unknown;
    };

    // Direction enum from base-packers: 0 = long, 1 = short
    const { Direction } = await import(
      "@storm-trade/trading-sdk/base-packers" as string
    ) as { Direction: { long: number; short: number } };

    logger.info({ symbol, direction, margin }, "Opening position on Storm Trade");

    const keyPair = await mnemonicToWalletKey(seedWords);
    const wallet = WalletContractV4.create({ publicKey: keyPair.publicKey, workchain: 0 });
    const traderAddress = wallet.address.toString({ bounceable: false });

    const tonClient = new TonClient({ endpoint: TON_CENTER });
    const oracleClient = new OracleClient(ORACLE_URL, 2);
    const stormClient = new StormClient(STORM_API_URL, oracleClient);

    const sdk = (
      new (StormTradingSdk as new (
        client: unknown,
        tonClient: unknown,
        address: string
      ) => {
        init(): Promise<void>;
        createMarketOpenOrder(opts: {
          baseAssetName: string;
          collateralAssetName: string;
          direction: number;
          amount: bigint;
          leverage: bigint;
          stopTriggerPrice?: bigint;
          takeTriggerPrice?: bigint;
        }): Promise<{ to: { toString(): string }; body: import("@ton/core").Cell; value: bigint }>;
      })(stormClient, tonClient, traderAddress)
    );

    await sdk.init();

    const { baseAssetName, collateralAssetName } = parseSymbol(symbol);
    const directionInt = direction === "long" ? Direction.long : Direction.short;

    const marginBigInt = BigInt(Math.floor(margin * Number(USDT_6)));
    const stopBigInt = BigInt(Math.floor(stopLoss * Number(PRICE_9)));
    const takeBigInt = BigInt(Math.floor(takeProfit * Number(PRICE_9)));

    const txParams = await sdk.createMarketOpenOrder({
      baseAssetName,
      collateralAssetName,
      direction: directionInt,
      amount: marginBigInt,
      leverage: 10n * LEVERAGE_9,
      stopTriggerPrice: stopBigInt,
      takeTriggerPrice: takeBigInt,
    });

    // Send via wallet using internal() message builder from @ton/core
    const contract = tonClient.open(wallet);
    const seqno = await contract.getSeqno();

    await contract.sendTransfer({
      secretKey: keyPair.secretKey,
      seqno,
      messages: [
        internal({
          to: txParams.to.toString(),
          value: txParams.value,
          body: txParams.body,
          bounce: true,
        }),
      ],
    });

    const txHash = `seqno_${seqno}_${Date.now()}`;
    logger.info({ symbol, direction, txHash, traderAddress }, "Position opened on Storm Trade");
    return { success: true, txHash, walletAddress: traderAddress };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error({ err: msg, symbol, direction }, "Failed to open position on Storm Trade");
    return { success: false, error: msg };
  }
}

export async function getWalletAddress(seedWords: string[]): Promise<string> {
  const keyPair = await mnemonicToWalletKey(seedWords);
  const wallet = WalletContractV4.create({ publicKey: keyPair.publicKey, workchain: 0 });
  return wallet.address.toString({ bounceable: false });
}
