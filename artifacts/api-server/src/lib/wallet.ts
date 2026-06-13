/**
 * Load the TON wallet from wallet.txt (gitignored).
 * The file must contain the 24-word BIP-39/TON seed phrase on a single line.
 */

import fs from "fs";
import path from "path";
import { logger } from "./logger.js";

function findWalletFile(): string {
  // Walk up from api-server dir to find wallet.txt at workspace root or api-server dir
  const candidates = [
    path.resolve(process.cwd(), "wallet.txt"),
    path.resolve(process.cwd(), "../..", "wallet.txt"),
    path.resolve(process.cwd(), "..", "wallet.txt"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(
    "wallet.txt not found. Create a file at the project root containing your 24-word TON seed phrase."
  );
}

export function loadSeedPhrase(): string[] {
  const filePath = findWalletFile();
  const raw = fs.readFileSync(filePath, "utf-8").trim();
  const words = raw.split(/\s+/).filter(Boolean);
  if (words.length !== 24) {
    throw new Error(
      `wallet.txt must contain exactly 24 words, found ${words.length}. ` +
        "Each word separated by spaces or newlines."
    );
  }
  logger.info({ path: filePath }, "Loaded wallet seed phrase from file");
  return words;
}
