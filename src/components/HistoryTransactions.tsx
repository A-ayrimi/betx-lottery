"use client";

import { useApp } from "./AppProvider";
import { useI18n } from "@/i18n/client";
import { formatPadded, usd } from "@/lib/format";

export function HistoryTransactions() {
  const { state, isDemoSession } = useApp();
  const { d, t, ago, locale } = useI18n();
  const user = state?.user;
  if (!user) return null;

  const statusLabel = (status: string) => (d.wallet.status as Record<string, string>)[status] ?? status;
  const rows = [
    ...user.deposits.map((item) => ({
      key: `d${item.id}`,
      kind: d.wallet.deposit,
      amount: item.amount,
      status: item.status,
      at: item.createdAt,
      link: null as string | null,
      sign: "+",
    })),
    ...user.withdrawals.map((item) => ({
      key: `w${item.id}`,
      kind: d.wallet.withdrawal,
      amount: item.amount,
      status: item.status,
      at: item.createdAt,
      link: item.txHash ? `https://solscan.io/tx/${item.txHash}` : null,
      sign: "−",
    })),
    ...(isDemoSession
      ? (state?.activity ?? [])
          .filter((item) => item.user === user.username)
          .map((item) => {
            const purchase = item.type === "ticket_buy";
            return {
              key: `demo${item.id}`,
              kind: purchase
                ? d.wallet.demoTicketPurchase
                : item.roundId != null
                  ? t(d.wallet.demoLotteryPrize, { round: formatPadded(item.roundId, locale) })
                  : d.wallet.demoPrize,
              amount: item.amount,
              status: d.wc.demoBadge,
              at: item.at,
              link: null as string | null,
              sign: purchase ? "−" : "+",
            };
          })
      : []),
  ].sort((a, b) => b.at.localeCompare(a.at));

  if (!rows.length) return null;

  return (
    <section aria-labelledby="transaction-history-title" className="panel mt-4 overflow-hidden rounded-2xl">
      <h2 id="transaction-history-title" className="micro border-b border-rule px-6 py-4 text-mint">{d.wallet.transactions}</h2>
      <div className="divide-y divide-rule/50">
        {rows.map((row, index) => (
          <div key={`${row.key}-${row.at ?? "na"}-${row.sign}-${index}`} className="grid grid-cols-[82px_1fr_auto] items-center gap-3 px-4 py-3.5 text-[12px] sm:grid-cols-[96px_1fr_auto] sm:gap-4 sm:px-6 sm:text-[13px]">
            <span className="text-white">{row.kind}</span>
            <span className="text-mint">
              {statusLabel(row.status)} · <span>{ago(row.at)}</span>
              {row.link ? <a href={row.link} target="_blank" rel="noopener noreferrer" className="ms-2 text-neon-2 underline-offset-4 hover:underline">{d.wc.viewTx}</a> : null}
            </span>
            <span dir="ltr" className={`font-display tnum whitespace-nowrap font-bold ${row.sign === "+" ? "text-neon-2" : "text-foil"}`}>
              {row.sign}{usd(row.amount, locale)}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
