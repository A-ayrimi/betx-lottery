"use client";

import { useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { useApp } from "./AppProvider";
import { useI18n } from "@/i18n/client";
import { formatLtrDate, formatPadded, usd, USD_LTR_PROPS } from "@/lib/format";
import { ticketWindowTarget } from "@/lib/roundClock";
import type { AppState } from "@/lib/types";
import { RoundCountdown } from "./RoundCountdown";
import { TicketSerialRow } from "./TicketDetails";
import { LtrTemplate } from "./LtrText";
import { LTR_PAYOUT_KEYS } from "@/lib/ltrCopyKeys";

type Ticket = NonNullable<AppState["user"]>["tickets"][number];
type TabKey = "all" | "active" | "winning" | "archive";

const PAGE_SIZE = 6;

export function MyTickets() {
  const { state } = useApp();
  const { d, t, locale, href } = useI18n();
  const [open, setOpen] = useState(true);
  const [tab, setTab] = useState<TabKey>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const tickets = state?.user?.tickets ?? [];

  const statusLabel = (ticket: Ticket) => {
    switch (ticket.status) {
      case "active":
        return d.myTickets.statusActive;
      case "pending":
        return d.myTickets.statusPending;
      case "winner":
        return d.myTickets.statusWinner;
      case "refunded":
        return d.myTickets.statusRefunded;
      default:
        return d.myTickets.statusLost;
    }
  };

  const matchesTab = (ticket: Ticket) => {
    if (tab === "active") return ticket.status === "active" || ticket.status === "pending";
    if (tab === "winning") return ticket.status === "winner";
    if (tab === "archive") return ticket.status === "lost" || ticket.status === "refunded";
    return true;
  };

  const filtered = tickets.filter(
    (ticket) =>
      matchesTab(ticket) && (!search || ticket.createdAt.slice(0, 10).includes(search.trim())),
  );

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const featured = tickets.find((ticket) => ticket.status === "winner") ?? null;
  const activeCount = tickets.filter((ticket) => ticket.status === "active" || ticket.status === "pending").length;
  const winnerCount = tickets.filter((ticket) => ticket.status === "winner").length;

  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: "all", label: d.myTickets.all },
    { key: "active", label: d.myTickets.active },
    { key: "winning", label: d.myTickets.winning },
    { key: "archive", label: d.myTickets.archive },
  ];

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      className="panel mt-4 overflow-hidden rounded-2xl"
    >
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="focus-ring flex w-full flex-wrap items-center justify-between gap-4 border-b border-rule px-6 py-4 text-start"
      >
        <span>
          <span className="micro text-neon-2">{d.myTickets.kicker}</span>
          <span className="mt-1 block text-lg font-black text-white">{d.myTickets.title}</span>
          <span className="mt-1 block text-[12px] text-mint">
            {t(d.myTickets.summary, { total: tickets.length, active: activeCount, winners: winnerCount })}
          </span>
        </span>
        <span aria-hidden className={`text-foil transition-transform ${open ? "rotate-180" : ""}`}>
          ▾
        </span>
      </button>

      {open ? (
        <div className="p-4 sm:p-6">
          {featured ? (
            <div className="mb-5 rounded-xl border border-neon-2/35 bg-neon-2/[0.06] p-4">
              <p className="micro text-neon-2">{d.myTickets.featured}</p>
              <p className="mt-2 text-sm font-bold text-white">
                <LtrTemplate
                  template={d.myTickets.featuredBody}
                  vars={{
                    round: formatPadded(featured.roundId, locale),
                    prize: usd(featured.prize, locale),
                    serial: featured.serial,
                  }}
                  keys={LTR_PAYOUT_KEYS}
                />
              </p>
              <div className="mt-2">
                <TicketSerialRow
                  ticket={{
                    serial: featured.serial,
                    roundId: featured.roundId,
                    status: featured.status,
                    kind: featured.kind,
                    createdAt: featured.createdAt,
                    prize: featured.prize,
                    walletAddress: featured.walletAddress,
                    transactionReference: featured.transactionReference,
                  }}
                />
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            {tabs.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setTab(item.key);
                  setPage(1);
                }}
                aria-pressed={tab === item.key}
                className={`focus-ring rounded-full border px-3 py-1.5 text-[11px] font-bold transition-colors ${
                  tab === item.key
                    ? "border-neon-2 bg-neon-2/15 text-neon-2"
                    : "border-rule text-mint hover:text-white"
                }`}
              >
                {item.label}
              </button>
            ))}
            <label className="ms-auto flex min-w-[220px] flex-1 items-center gap-2">
              <input
                dir="ltr"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder={d.myTickets.search}
                aria-label={d.myTickets.search}
                className="focus-ring w-full rounded-lg border border-rule bg-black/30 px-3 py-1.5 text-[11px] text-white placeholder:text-mint/40"
              />
            </label>
          </div>

          {visible.length === 0 ? (
            <p className="mt-6 text-sm text-mint/70">{d.myTickets.empty}</p>
          ) : (
            <div className="mt-5 grid gap-3 lg:grid-cols-2">
              {visible.map((ticket) => {
                const settled = state?.winners?.find((winner) => winner.roundId === ticket.roundId);
                const settledAt = settled?.drawnAt ?? ticket.createdAt;
                const rawPending = ticket.status === "active" || ticket.status === "pending";
                const roundClosed = Boolean(settled) || (state?.round?.id != null && ticket.roundId !== state.round.id);
                const pending = rawPending && !roundClosed;
                const effectiveStatus =
                  rawPending && settled
                    ? settled.winningSerial
                      ? settled.winningSerial === ticket.serial
                        ? "won"
                        : "lost"
                      : "unresolved"
                    : rawPending && roundClosed
                      ? "unresolved"
                      : ticket.status;
                const displayTicket = effectiveStatus === ticket.status ? ticket : { ...ticket, status: effectiveStatus };
                const statusText =
                  effectiveStatus === "unresolved"
                    ? locale === "fa"
                      ? "نتیجه در دسترس نیست"
                      : "Outcome unavailable"
                    : statusLabel(displayTicket);
                const target = ticketWindowTarget(
                  ticket.createdAt,
                  ticket.roundId === state?.round?.id ? state.round.closesAt : settledAt,
                );
                return (
                  <article key={ticket.id} className="rounded-xl border border-foil/25 bg-foil/[0.04] p-4">
                    <TicketSerialRow
                      ticket={{
                        serial: ticket.serial,
                        roundId: ticket.roundId,
                        status: effectiveStatus,
                        kind: ticket.kind,
                        createdAt: ticket.createdAt,
                        prize: ticket.prize,
                        walletAddress: ticket.walletAddress,
                        transactionReference: ticket.transactionReference,
                      }}
                    />

                    <dl className="mt-4 grid gap-x-4 gap-y-2 text-[11px] sm:grid-cols-2">
                      <Meta label={d.myTickets.metaRound} value={formatPadded(ticket.roundId, locale)} />
                      <Meta label={d.myTickets.metaStatus} value={statusText} />
                      <Meta label={d.myTickets.metaPurchased} value={formatLtrDate(ticket.createdAt)} />
                      <Meta label={d.myTickets.metaDrawn} value={formatLtrDate(settledAt)} />
                      <Meta label={d.myTickets.metaPayout} value={usd(ticket.prize, locale)} money />
                      <Meta label={d.myTickets.metaWallet} value={ticket.walletAddress || "—"} />
                      <Meta label={d.myTickets.metaSerial} value={ticket.serial} />
                      <Meta label={d.myTickets.metaTx} value={ticket.transactionReference || "—"} />
                    </dl>

                    {pending ? (
                      <div className="mt-3 rounded-lg border border-rule bg-black/20 p-2">
                        <RoundCountdown
                          target={target}
                          compact
                          label={d.myTickets.countdown.replace("{value}", "")}
                        />
                      </div>
                    ) : null}

                    <a
                      href={href(`/verify/${ticket.roundId}`)}
                      className="mt-3 inline-block text-[11px] text-foil underline-offset-4 hover:underline"
                    >
                      {d.spotlight.verify} →
                    </a>
                  </article>
                );
              })}
            </div>
          )}

          {filtered.length > PAGE_SIZE ? (
            <nav className="mt-5 flex flex-wrap items-center justify-between gap-3 text-[12px] text-mint" aria-label={d.myTickets.title}>
              <button
                type="button"
                onClick={() => setPage((value) => Math.max(1, value - 1))}
                disabled={safePage === 1}
                className="focus-ring rounded-lg border border-rule px-3 py-1.5 disabled:opacity-40"
              >
                {d.myTickets.prev}
              </button>
              <span dir="ltr" className="tnum whitespace-nowrap">
                {t(d.myTickets.page, { current: safePage, total: pageCount })}
              </span>
              <button
                type="button"
                onClick={() => setPage((value) => Math.min(pageCount, value + 1))}
                disabled={safePage === pageCount}
                className="focus-ring rounded-lg border border-rule px-3 py-1.5 disabled:opacity-40"
              >
                {d.myTickets.next}
              </button>
            </nav>
          ) : null}
        </div>
      ) : null}
    </motion.section>
  );
}

function Meta({
  label,
  value,
  money = false,
}: {
  label: string;
  value: ReactNode;
  money?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-rule/40 pb-1.5">
      <dt className="text-mint/70">{label}</dt>
      <dd
        dir={money ? "ltr" : undefined}
        style={money ? { unicodeBidi: "isolate" } : undefined}
        className={`min-w-0 max-w-full truncate ${money ? "font-display tnum font-bold text-white" : "text-white"}`}
      >
        {value}
      </dd>
    </div>
  );
}
