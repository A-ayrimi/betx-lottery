"use client";

import type { ReactNode } from "react";
import { useMemo } from "react";
import { useI18n } from "@/i18n/client";
import { formatCurrency, formatPadded, USD_LTR_PROPS } from "@/lib/format";
import type { TicketStub } from "@/lib/types";
import { SignatureTicketCard } from "./SignatureTicketCard";

interface SignatureTicketGridProps {
  tierCode: string;
  capacity: number;
  remaining: number;
  tickets: TicketStub[];
  selectedSlots: readonly number[];
  quantity: number;
  ticketPrice: number;
  disabled: boolean;
  onToggle: (slot: number) => void;
  onInspect: (ticket: TicketStub) => void;
  children: ReactNode;
}

export function SignatureTicketGrid({
  tierCode,
  capacity,
  remaining,
  tickets,
  selectedSlots,
  quantity,
  ticketPrice,
  disabled,
  onToggle,
  onInspect,
  children,
}: SignatureTicketGridProps) {
  const { d, t, n, locale } = useI18n();
  const ticketsBySlot = useMemo(
    () => new Map(tickets.map((ticket) => [ticket.slotNumber, ticket])),
    [tickets],
  );

  return (
    <div className="mt-10">
      <div
        data-testid="signature-ticket-grid"
        role="group"
        aria-label={d.pool.ticketGridLabel}
        className="grid grid-cols-3 gap-3 min-[480px]:grid-cols-4 md:grid-cols-5 xl:grid-cols-6"
      >
        {Array.from({ length: capacity }, (_, index) => {
          const slot = index + 1;
          const ticket = ticketsBySlot.get(slot);
          const selected = !ticket && selectedSlots.includes(slot);
          const status = ticket ? "sold" : disabled ? "disabled" : selected ? "selected" : "available";
          const statusLabel = ticket
            ? d.pool.sold
            : disabled
              ? d.ui.statusMaintenance
              : selected
                ? d.pool.selected
                : d.pool.open;
          const accessibleLabel = ticket
            ? `${d.pool.sold} · ${d.ticket.inspect} ${ticket.serial} · ${ticket.username}${ticket.mine ? ` · ${d.pool.you}` : ""}`
            : `${statusLabel} ${n(slot)}`;

          return (
            <SignatureTicketCard
              key={ticket ? `ticket-${ticket.id}` : `slot-${slot}`}
              tierCode={tierCode}
              number={formatPadded(slot, locale)}
              status={status}
              statusLabel={statusLabel}
              dataSlotState={status}
              unitPrice={!ticket && !disabled ? ticketPrice : undefined}
              layout="pool"
              ariaLabel={accessibleLabel}
              ariaPressed={ticket ? undefined : selected}
              disabled={disabled && !ticket}
              onClick={() => (ticket ? onInspect(ticket) : onToggle(slot))}
              className="min-h-[144px] gap-3"
            >
              {ticket ? (
                <span className="signature-ticket-owner">
                  <span dir="ltr" className="block truncate font-display text-[9px] font-semibold tracking-wide">
                    {ticket.serial}
                  </span>
                  <span dir="auto" className="mt-1 flex min-w-0 items-center justify-between gap-1 text-[9px]">
                    <span className="truncate">{ticket.username}</span>
                    {ticket.mine ? (
                      <span className="signature-ticket-owner-tag shrink-0 rounded px-1.5 py-0.5 font-bold">
                        {d.pool.you}
                      </span>
                    ) : null}
                  </span>
                </span>
              ) : null}
            </SignatureTicketCard>
          );
        })}
      </div>

      <dl className="signature-ticket-summary mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" aria-live="polite">
        <div className="signature-ticket-metric min-w-0 rounded-xl border bg-[#07111e]/80 p-3">
          <dt className="micro text-foil">{d.pool.selected}</dt>
          <dd className="mt-2 text-sm font-bold text-white">
            {t(d.pool.selectedSeats, { selected: n(selectedSlots.length), quantity: n(quantity) })}
          </dd>
        </div>
        <div className="signature-ticket-metric min-w-0 rounded-xl border bg-[#07111e]/80 p-3">
          <dt className="micro text-foil">{d.pool.selectedNumbers}</dt>
          <dd dir="ltr" className="mt-2 font-display tnum text-sm font-bold text-white">
            {selectedSlots.length > 0 ? selectedSlots.map((slot) => formatPadded(slot, locale)).join(", ") : "—"}
          </dd>
        </div>
        <div className="signature-ticket-metric min-w-0 rounded-xl border bg-[#07111e]/80 p-3">
          <dt className="micro text-foil">{d.pool.price}</dt>
          <dd {...USD_LTR_PROPS} className="mt-2 font-display tnum text-base font-bold text-white">
            {formatCurrency(ticketPrice, locale)}
          </dd>
        </div>
        <div className="signature-ticket-metric min-w-0 rounded-xl border bg-[#07111e]/80 p-3">
          <dt className="micro text-foil">{d.pool.totalCost}</dt>
          <dd {...USD_LTR_PROPS} className="mt-2 font-display tnum text-base font-bold text-white">
            {formatCurrency(ticketPrice * selectedSlots.length, locale)}
          </dd>
        </div>
        <div className="signature-ticket-metric min-w-0 rounded-xl border bg-[#07111e]/80 p-3">
          <dt className="micro text-foil">{d.phase2.tiers.liveProgress}</dt>
          <dd className="mt-2 text-sm font-bold text-white">
            {t(d.pool.availability, { remaining: n(remaining), capacity: n(capacity) })}
          </dd>
        </div>
      </dl>

      <div className="panel mt-4 rounded-2xl p-4 sm:p-6">{children}</div>
    </div>
  );
}
