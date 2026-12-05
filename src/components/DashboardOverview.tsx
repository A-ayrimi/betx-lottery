"use client";

import Link from "next/link";
import { useApp } from "./AppProvider";
import { BalanceBadge } from "./BalanceBadge";
import { useI18n } from "@/i18n/client";
import { usd } from "@/lib/format";
import { TicketSerialRow } from "./TicketDetails";

const MAX_USER_TICKET_RECORDS = 50;

export function DashboardOverview() {
  const { state, demoEnabled, isPreview, isDemoSession, openWalletConnect } = useApp();
  const { d, href, locale, t, n } = useI18n();
  const user = state?.user;
  const tickets = user?.tickets ?? [];
  const latestTicket = tickets[0] ?? null;
  const demo = demoEnabled || isPreview || isDemoSession;
  const ticketRecordsMayBeTruncated = !demo && tickets.length >= MAX_USER_TICKET_RECORDS;
  const activeTicketCount = tickets.filter((ticket) => ticket.status === "active" || ticket.status === "pending").length;
  const verifiedWinnerCount = demo ? 0 : tickets.filter((ticket) => ticket.status === "winner").length;
  const totalTicketCount = user
    ? ticketRecordsMayBeTruncated
      ? `${n(MAX_USER_TICKET_RECORDS)}+`
      : n(tickets.length)
    : "—";
  const destinations = [
    { path: "/referrals", title: d.platformNav.referrals },
    { path: "/history", title: d.platformNav.history },
    { path: "/verify", title: d.platformNav.verify },
    { path: "/treasury", title: d.platformNav.treasury },
    { path: "/responsible-gaming", title: d.platformNav.responsibleGaming },
    { path: "/help", title: d.platformNav.help },
    { path: "/leaderboard", title: d.platformNav.leaderboard },
  ];

  return (
    <div className="mx-auto max-w-[1240px] px-4 py-10 sm:px-6 lg:py-14">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="micro text-neon-2">{d.platformNav.account}</p>
          <h1 className="mt-2 text-3xl font-black text-white sm:text-4xl">{d.platformNav.dashboard}</h1>
          <p className="mt-2 text-sm text-mint">{user?.username ?? d.wallet.loginToSee}</p>
        </div>
        {!user ? (
          <button type="button" onClick={openWalletConnect} className="btn-foil focus-ring rounded-xl px-5 py-3 text-sm font-bold">
            {demo ? d.wc.demoLogin : d.wc.connectWallet}
          </button>
        ) : null}
      </header>

      <section aria-label={d.platformNav.dashboard} className="mt-7 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Link href={href("/wallet")} className="panel focus-ring rounded-2xl p-4 transition hover:border-neon/40 sm:p-5">
          <p className="micro flex flex-wrap items-center justify-between gap-2 text-mint">
            <span>{d.wallet.balance}</span>
            <BalanceBadge kind={demo ? "demo" : "ledger"} />
          </p>
          <p dir="ltr" className="font-display tnum mt-3 text-2xl font-black text-white sm:text-3xl">
            {user ? usd(user.balance, locale) : "—"}
          </p>
          <span className="mt-3 inline-block text-xs text-neon-2">{d.platformNav.wallet} →</span>
        </Link>
        <Link href={href("/history")} className="panel focus-ring rounded-2xl p-4 transition hover:border-foil/40 sm:p-5">
          <p className="micro text-mint">{d.myTickets.totalTickets}</p>
          <p dir="ltr" className="mt-3 text-2xl font-black text-white sm:text-3xl">{totalTicketCount}</p>
          <span className="mt-3 inline-block text-xs text-foil">{d.platformNav.history} →</span>
        </Link>
        <Link href={href("/history")} className="panel focus-ring rounded-2xl p-4 transition hover:border-foil/40 sm:p-5">
          <p className="micro text-mint">{d.myTickets.activeTickets}</p>
          <p dir="ltr" className="mt-3 text-2xl font-black text-white sm:text-3xl">
            {user ? n(activeTicketCount) : "—"}
          </p>
          <span className="mt-3 inline-block text-xs text-foil">{d.platformNav.history} →</span>
        </Link>
        <Link href={href("/history")} className="panel focus-ring rounded-2xl p-4 transition hover:border-foil/40 sm:p-5">
          <p className="micro text-mint">{d.myTickets.verifiedWins}</p>
          <p dir="ltr" className="mt-3 text-2xl font-black text-white sm:text-3xl">
            {user ? n(verifiedWinnerCount) : "—"}
          </p>
          <span className="mt-2 block text-[10px] leading-5 text-mint/70">{d.homePage.approvedSettled}</span>
        </Link>
      </section>

      <aside role="note" className="mt-4 rounded-xl border border-rule/70 bg-black/15 px-4 py-3 text-[11px] leading-5 text-mint/80">
        <p>{demo ? d.wallet.bodyDemo : d.homePage.ledgerNote}</p>
        {ticketRecordsMayBeTruncated ? (
          <p className="mt-2 text-mint/65">
            {t(d.myTickets.ticketSnapshotNote, { limit: n(MAX_USER_TICKET_RECORDS) })}
          </p>
        ) : null}
      </aside>

      {user ? (
        <section className="mt-8" aria-labelledby="dashboard-latest-ticket">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 id="dashboard-latest-ticket" className="text-xl font-black text-white">{d.myTickets.latestTicket}</h2>
              {demo ? (
                <span className="rounded-full border border-white/20 bg-white/[0.06] px-2.5 py-1 text-[9px] font-bold tracking-wider text-mint">
                  {d.ui.statusDemo}
                </span>
              ) : null}
            </div>
            <Link href={href("/history")} className="focus-ring rounded-lg px-2 py-1 text-xs font-bold text-foil hover:underline">
              {d.platformNav.history} →
            </Link>
          </div>
          {latestTicket ? (
            <div className="mt-4 max-w-3xl">
              <TicketSerialRow
                ticket={{
                  serial: latestTicket.serial,
                  roundId: latestTicket.roundId,
                  status: latestTicket.status,
                  kind: latestTicket.kind,
                  createdAt: latestTicket.createdAt,
                  prize: latestTicket.prize,
                  walletAddress: latestTicket.walletAddress,
                  transactionReference: latestTicket.transactionReference,
                }}
              />
            </div>
          ) : (
            <div className="panel mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl p-4">
              <p className="text-sm text-mint">{d.myTickets.empty}</p>
              <Link href={href("/pools")} className="focus-ring rounded-lg px-2 py-1 text-xs font-bold text-foil hover:underline">
                {d.platformNav.pools} →
              </Link>
            </div>
          )}
        </section>
      ) : null}

      <nav aria-label={d.platformNav.account} className="mt-8 lg:hidden">
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {destinations.map((item) => (
            <li key={item.path}>
              <Link href={href(item.path)} className="panel focus-ring flex min-h-11 items-center justify-between gap-2 rounded-xl px-3 py-2 text-start text-xs font-bold text-white transition hover:border-neon/35 hover:bg-white/[0.03]">
                <span>{item.title}</span>
                <span aria-hidden className="shrink-0 text-neon-2">→</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
