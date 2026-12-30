import { isApiError } from "../utils/apiError";

/** First fetch, then two retries. Three misses and the wordmark comes down. */
export const SMART_WALLET_ATTEMPTS = 3;
export const SMART_WALLET_RETRY_MS = 3000;

export function isSmartWalletNotReady(error: unknown): boolean {
  return isApiError(error) && error.code === "SMART_WALLET_NOT_READY";
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** Re-fetches Privy until the smart wallet is ready, or the attempt budget is spent. */
export async function withSmartWalletAttempts<T>(
  attempt: () => Promise<T>,
  wait: (ms: number) => Promise<void> = delay,
): Promise<T> {
  for (let i = 0; i < SMART_WALLET_ATTEMPTS; i++) {
    try {
      return await attempt();
    } catch (error) {
      if (!isSmartWalletNotReady(error) || i === SMART_WALLET_ATTEMPTS - 1) throw error;
      await wait(SMART_WALLET_RETRY_MS);
    }
  }
  throw new Error("Smart wallet attempts ended without a result");
}
