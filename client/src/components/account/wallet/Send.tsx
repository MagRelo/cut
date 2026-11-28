import { useEffect, useState, type ReactNode } from "react";
import { useAccount } from "wagmi";
import { formatUnits, isAddress, parseUnits } from "viem";
import { ErrorMessage } from "../../common/ErrorMessage";
import { TxButton } from "../../common/TxButton";
import { useEffectiveWalletAddress } from "../../../hooks/useEffectiveWalletAddress";
import { useSendUsdc } from "../../../chain/verbs";
import { useAuth } from "../../../contexts/AuthContext";
import { defaultPaymentTokenSymbol, isTargetTestnet } from "../../../config/targetChain";
import { PAYMENT_TOKEN_DECIMALS } from "../../../lib/paymentTokenSpend";
import { BLOCKCHAIN_NETWORK } from "../../../lib/legalPlaceholders";
import { AssetChips, walletSpecLabelClassName } from "./AssetChips";

export type SendProps = {
  /** Pre-fill recipient (e.g. admin support: target user wallet). */
  initialRecipientAddress?: string;
  /** If true, recipient field is read-only. */
  lockRecipient?: boolean;
};

const fieldClassName =
  "min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-gray-100";

function SendSpec({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className={walletSpecLabelClassName}>{label}</p>
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

export const Send = ({ initialRecipientAddress, lockRecipient = false }: SendProps) => {
  const { isConnected } = useAccount();
  const effectiveAddress = useEffectiveWalletAddress();
  const {
    paymentTokenBalance,
    paymentTokenAddress,
    paymentTokenSymbol,
    paymentTokenDecimals,
    balancesUnavailable,
    refetchBalances,
  } = useAuth();

  const resolvedDecimals = paymentTokenDecimals ?? PAYMENT_TOKEN_DECIMALS;
  const paymentBalance = paymentTokenBalance ?? 0n;
  const targetSymbol = paymentTokenSymbol ?? defaultPaymentTokenSymbol();
  const showCexOfframp = !isTargetTestnet();
  const networkLabel = showCexOfframp ? BLOCKCHAIN_NETWORK : "Base Sepolia";

  const [recipientAddress, setRecipientAddress] = useState(initialRecipientAddress ?? "");
  const [amount, setAmount] = useState("");
  const [sendError, setSendError] = useState<string | null>(null);

  useEffect(() => {
    if (initialRecipientAddress !== undefined) {
      setRecipientAddress(initialRecipientAddress);
    }
  }, [initialRecipientAddress]);

  const {
    execute,
    retrySave,
    phase,
    error: transactionError,
    reset,
    createTransferCalls,
  } = useSendUsdc();

  const handleMaxSend = () => {
    if (balancesUnavailable) return;
    setAmount(formatUnits(paymentBalance, resolvedDecimals));
    setSendError(null);
  };

  const validateSend = (): boolean => {
    if (balancesUnavailable) {
      setSendError("Could not load your balances. Check your connection and try again.");
      return false;
    }

    if (!recipientAddress.trim()) {
      setSendError("Please enter a wallet address");
      return false;
    }

    if (!isAddress(recipientAddress.trim())) {
      setSendError("Please enter a valid wallet address");
      return false;
    }

    if (!amount || Number.parseFloat(amount) <= 0) {
      setSendError("Please enter a valid amount");
      return false;
    }

    let amountBigInt: bigint;
    try {
      amountBigInt = parseUnits(amount, resolvedDecimals);
    } catch {
      setSendError("Please enter a valid amount");
      return false;
    }

    if (amountBigInt > paymentBalance) {
      setSendError("Insufficient balance");
      return false;
    }

    if (!paymentTokenAddress) {
      setSendError("Payment token is not configured");
      return false;
    }

    setSendError(null);
    return true;
  };

  const clearConfirmed = () => {
    if (phase === "confirmed") reset();
  };

  const handleSend = async () => {
    if (phase === "recordFailed") {
      await retrySave();
      return;
    }
    if (!validateSend()) return;
    if (!effectiveAddress || !paymentTokenAddress) {
      setSendError("Wallet not connected");
      return;
    }

    let amountWei: bigint;
    try {
      amountWei = parseUnits(amount, resolvedDecimals);
    } catch {
      setSendError("Please enter a valid amount");
      return;
    }

    try {
      const calls = createTransferCalls(recipientAddress.trim(), amount);
      await execute(calls, {
        kind: "SEND",
        tokenAddress: paymentTokenAddress as `0x${string}`,
        amountWei: amountWei.toString(),
        from: effectiveAddress,
        to: recipientAddress.trim() as `0x${string}`,
      });
    } catch (err) {
      setSendError(err instanceof Error ? err.message : "Transaction failed");
    }
  };

  const formattedBalance = (balance: bigint) =>
    Number(formatUnits(balance, resolvedDecimals)).toFixed(2);

  return (
    <div className="space-y-4 font-display">
      <p className="text-sm leading-relaxed text-gray-700">
        Send {targetSymbol} to another player, wallet or exchange.
      </p>

      <div className="flex flex-col gap-4">
        <AssetChips tokenSymbol={targetSymbol} networkLabel={networkLabel} flush />

        <SendSpec label="Available">
          <p className="font-display text-sm font-medium tabular-nums leading-none text-gray-900">
            {balancesUnavailable ? "—" : `$${formattedBalance(paymentBalance)} ${targetSymbol}`}
          </p>
        </SendSpec>

        <div>
          <label htmlFor="recipient" className={`${walletSpecLabelClassName} block`}>
            Wallet address
          </label>
          <input
            id="recipient"
            type="text"
            value={recipientAddress}
            onChange={(e) => {
              setRecipientAddress(e.target.value);
              setSendError(null);
              clearConfirmed();
            }}
            readOnly={lockRecipient}
            className={`${fieldClassName} mt-1.5 font-mono ${lockRecipient ? "bg-gray-50" : ""}`}
            placeholder={`0x… ${networkLabel} ${targetSymbol} address`}
          />
        </div>

        <div>
          <label htmlFor="send-amount" className={`${walletSpecLabelClassName} block`}>
            Amount ({targetSymbol})
          </label>
          <div className="mt-1.5 flex gap-2">
            <input
              id="send-amount"
              type="number"
              min="0"
              step="0.01"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setSendError(null);
                clearConfirmed();
              }}
              className={fieldClassName}
            />
            <button
              type="button"
              onClick={() => {
                handleMaxSend();
                clearConfirmed();
              }}
              className="min-h-11 shrink-0 rounded-md border border-slate-300 px-4 text-sm font-medium text-gray-800 hover:bg-gray-50"
            >
              Max
            </button>
          </div>
        </div>
      </div>

      {balancesUnavailable && (
        <p className="text-sm text-amber-800">
          Could not load balance.{" "}
          <button type="button" className="underline" onClick={() => void refetchBalances()}>
            Retry
          </button>
        </p>
      )}

      <TxButton
        block
        phase={phase}
        idleLabel={`Send ${targetSymbol}`}
        onClick={() => void handleSend()}
        disabled={!isConnected || (phase !== "recordFailed" && balancesUnavailable)}
        error={transactionError}
      />
      {sendError && phase === "idle" ? <ErrorMessage message={sendError} /> : null}
    </div>
  );
};
