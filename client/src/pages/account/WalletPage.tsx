import { useEffect, useMemo, useRef } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { ArrowRightIcon, ExclamationTriangleIcon, WalletIcon } from "@heroicons/react/24/outline";
import { Breadcrumbs } from "../../components/common/Breadcrumbs";
import {
  AccountPanelHeading,
  accountBodyClassName,
  accountPanelClassName,
  accountPanelIconClassName,
  accountSectionHeadingClassName,
} from "../../components/account/AccountPanel";
import { Receive } from "../../components/account/wallet/Receive";
import { Send } from "../../components/account/wallet/Send";
import { WalletHeaderBalance } from "../../components/account/wallet/WalletBalancePanel";
import { useAuth } from "../../contexts/AuthContext";
import { defaultPaymentTokenSymbol, isTargetTestnet } from "../../config/targetChain";
import { parseFundPageSearchParams } from "../../lib/fundLinks";

export function WalletPage() {
  const [searchParams] = useSearchParams();
  const { tab, recipient } = useMemo(
    () => parseFundPageSearchParams(searchParams.toString()),
    [searchParams],
  );
  const sendSectionRef = useRef<HTMLElement>(null);
  const { paymentTokenSymbol } = useAuth();
  const showTestnetWarning = isTargetTestnet();
  const tokenSymbol = paymentTokenSymbol ?? defaultPaymentTokenSymbol();

  useEffect(() => {
    if (tab !== "send") return;
    sendSectionRef.current?.scrollIntoView({ block: "start" });
  }, [tab]);

  if (tab === "activity") {
    return <Navigate to="/account/activity" replace />;
  }

  return (
    <>
      <Breadcrumbs
        items={[{ label: "Account", path: "/account" }, { label: "Wallet" }]}
        className="mb-2"
      />

      <div className="space-y-4">
        <div className={`${accountPanelClassName} overflow-hidden`}>
          <AccountPanelHeading
            icon={<WalletIcon className={accountPanelIconClassName} aria-hidden />}
            aside={<WalletHeaderBalance />}
          >
            Wallet
          </AccountPanelHeading>

          <div className="space-y-6">
            {showTestnetWarning ? (
              <div className="border border-slate-900 px-3 py-3" role="note">
                <div className="flex items-center gap-2">
                  <ExclamationTriangleIcon className="h-4 w-4 shrink-0 text-gray-900" aria-hidden />
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-900">
                    Testnet only
                  </p>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-gray-800">
                  Play The Cut is currently on <strong>Base Sepolia testnet</strong>. Contests use
                  testnet <strong>xUSDC</strong>—not real USDC. Do not send mainnet funds or real
                  USDC to your wallet; deposits will not land and may be lost.
                </p>
              </div>
            ) : null}

            <p className={accountBodyClassName}>
              Your wallet belongs to you. Play The Cut does not hold or control your funds.
            </p>

            <div>
              <h2 className={accountSectionHeadingClassName}>Powered by {tokenSymbol}</h2>
              <p className={accountBodyClassName}>
                Play The Cut uses {tokenSymbol} - a digital dollar - for all contest entries and
                payouts. You can buy {tokenSymbol} through Coinbase, Kraken, Robinhood, and other
                supported exchanges and wallets.
              </p>
            </div>

            <section>
              <h2 className={accountSectionHeadingClassName}>Receive USDC</h2>
              <Receive />
            </section>
          </div>
        </div>

        <section id="send" ref={sendSectionRef} className={`${accountPanelClassName} scroll-mt-20`}>
          <AccountPanelHeading
            icon={<ArrowRightIcon className={accountPanelIconClassName} aria-hidden />}
          >
            Send USDC
          </AccountPanelHeading>
          <Send
            initialRecipientAddress={recipient ?? undefined}
            lockRecipient={Boolean(recipient)}
          />
        </section>
      </div>
    </>
  );
}
