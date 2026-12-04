"use client";

import { useApp } from "./AppProvider";
import { HistoryTransactions } from "./HistoryTransactions";
import { MyTickets } from "./MyTickets";
import { useI18n } from "@/i18n/client";
import { WinnerSpotlight } from "./WinnerSpotlight";
import { WinnersHistory } from "./WinnersHistory";

export function HistoryOverview() {
  const { state, openWalletConnect, demoEnabled } = useApp();
  const { d } = useI18n();

  return (
    <div className="mx-auto max-w-[1240px] px-4 py-10 sm:px-6 lg:py-14">
      <header>
        <p className="micro text-neon-2">{d.platformNav.history}</p>
        <h1 className="mt-2 text-3xl font-black text-white sm:text-4xl">{d.myTickets.title}</h1>
        <p className="mt-3 max-w-[70ch] text-sm leading-7 text-mint">{d.wallet.transactions}</p>
      </header>
      {state?.user ? (
        <MyTickets />
      ) : (
        <div className="panel mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
          <p className="text-sm leading-7 text-mint">{d.wallet.loginToSee}</p>
          <button type="button" onClick={openWalletConnect} className="btn-foil focus-ring rounded-xl px-5 py-3 text-sm font-bold">
            {demoEnabled ? d.wc.demoLogin : d.wc.connectWallet}
          </button>
        </div>
      )}
      <HistoryTransactions />
      <WinnerSpotlight />
      <WinnersHistory />
    </div>
  );
}
