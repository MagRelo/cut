import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../utils/apiError";
import { SMART_WALLET_RETRY_MS, withSmartWalletAttempts } from "./smartWalletAttempts";

function notReady(): ApiError {
  return new ApiError(
    409,
    "Your wallet is not ready. Try again.",
    undefined,
    "SMART_WALLET_NOT_READY",
  );
}

describe("withSmartWalletAttempts", () => {
  it("stops after 3 tries and waits 3 seconds between them", async () => {
    const attempt = vi.fn().mockRejectedValue(notReady());
    const wait = vi.fn(async () => undefined);

    await expect(withSmartWalletAttempts(attempt, wait)).rejects.toMatchObject({
      code: "SMART_WALLET_NOT_READY",
    });
    expect(attempt).toHaveBeenCalledTimes(3);
    expect(wait).toHaveBeenCalledTimes(2);
    expect(wait).toHaveBeenCalledWith(SMART_WALLET_RETRY_MS);
    expect(SMART_WALLET_RETRY_MS).toBe(3000);
  });

  it("returns the first ready attempt without waiting", async () => {
    const attempt = vi.fn().mockResolvedValue("profile");
    const wait = vi.fn(async () => undefined);

    await expect(withSmartWalletAttempts(attempt, wait)).resolves.toBe("profile");
    expect(attempt).toHaveBeenCalledTimes(1);
    expect(wait).not.toHaveBeenCalled();
  });

  it("does not retry other errors", async () => {
    const attempt = vi.fn().mockRejectedValue(new ApiError(500, "down"));
    const wait = vi.fn(async () => undefined);

    await expect(withSmartWalletAttempts(attempt, wait)).rejects.toThrow("down");
    expect(attempt).toHaveBeenCalledTimes(1);
    expect(wait).not.toHaveBeenCalled();
  });
});
