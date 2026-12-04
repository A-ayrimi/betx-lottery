"use client";

import type { CSSProperties, ReactNode } from "react";
import { formatCurrency } from "@/lib/format";
import { useI18n } from "@/i18n/client";
import { ticketGridThemeForTier } from "@/lib/ticketGridThemes";

export type SignatureTicketStatus =
  | "available"
  | "selected"
  | "sold"
  | "disabled"
  | "active"
  | "pending"
  | "winner"
  | "lost"
  | "refunded";

type ThemeVariables = CSSProperties & {
  "--ticket-surface": string;
  "--ticket-metal-one": string;
  "--ticket-metal-two": string;
  "--ticket-metal-three": string;
  "--ticket-accent": string;
  "--ticket-detail": string;
  "--ticket-selected-start": string;
  "--ticket-selected-middle": string;
  "--ticket-selected-end": string;
  "--ticket-glow": string;
};

interface SignatureTicketCardProps {
  tierCode?: string;
  number: string;
  numberLabel?: string;
  status: SignatureTicketStatus;
  statusLabel: string;
  dataSlotState?: string;
  unitPrice?: number;
  context?: string;
  layout?: "pool" | "collection";
  ariaLabel?: string;
  ariaPressed?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  className?: string;
  children?: ReactNode;
}

export function SignatureTicketCard({
  tierCode,
  number,
  numberLabel,
  status,
  statusLabel,
  dataSlotState,
  unitPrice,
  context,
  layout = "pool",
  ariaLabel,
  ariaPressed,
  disabled = false,
  onClick,
  className = "",
  children,
}: SignatureTicketCardProps) {
  const { locale } = useI18n();
  const theme = ticketGridThemeForTier(tierCode ?? "");
  const themeVariables: ThemeVariables = {
    "--ticket-surface": theme.surface,
    "--ticket-metal-one": theme.metalOne,
    "--ticket-metal-two": theme.metalTwo,
    "--ticket-metal-three": theme.metalThree,
    "--ticket-accent": theme.accent,
    "--ticket-detail": theme.detail,
    "--ticket-selected-start": theme.selectedStart,
    "--ticket-selected-middle": theme.selectedMiddle,
    "--ticket-selected-end": theme.selectedEnd,
    "--ticket-glow": theme.glow,
  };
  const numberClass = number.length > 7 ? "signature-ticket-number--serial" : "signature-ticket-number--slot";
  const classNames = [
    "signature-ticket-card",
    `signature-ticket-card--${status}`,
    `signature-ticket-card--${layout}`,
    className,
  ]
    .filter(Boolean)
    .join(" ");

  const content = (
    <>
      <span className="signature-ticket-header">
        <span className="signature-ticket-brand">
          <TicketMark />
          <span>BETX</span>
        </span>
        <span className={`signature-ticket-status signature-ticket-status--${status}`}>
          {status === "selected" ? <CheckMark /> : null}
          <span>{statusLabel}</span>
        </span>
      </span>

      <span className="signature-ticket-number-block">
        {numberLabel ? <span className="signature-ticket-number-label">{numberLabel}</span> : null}
        <span dir="ltr" className={`signature-ticket-number ${numberClass}`}>
          {number}
        </span>
      </span>

      {context || unitPrice !== undefined ? (
        <span className="signature-ticket-footer">
          <span dir="auto" className="signature-ticket-context">
            {context}
          </span>
          {unitPrice !== undefined ? (
            <bdi dir="ltr" className="signature-ticket-price">
              {formatCurrency(unitPrice, locale)}
            </bdi>
          ) : null}
        </span>
      ) : null}

      {children ? <span className="signature-ticket-extra">{children}</span> : null}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        data-slot-state={dataSlotState}
        data-ticket-state={status}
        data-tier-theme={theme.key}
        aria-label={ariaLabel}
        aria-pressed={ariaPressed}
        disabled={disabled}
        onClick={onClick}
        style={themeVariables}
        className={`${classNames} focus-ring flex w-full flex-col justify-between rounded-2xl p-3 text-start`}
      >
        {content}
      </button>
    );
  }

  return (
    <article
      data-ticket-state={status}
      data-tier-theme={theme.key}
      style={themeVariables}
      className={`${classNames} flex w-full flex-col justify-between rounded-2xl p-4 text-start`}
    >
      {content}
    </article>
  );
}

function TicketMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-4 w-4">
      <path d="M4 7a2 2 0 0 0 2-2h12a2 2 0 0 0 2 2v2a3 3 0 0 0 0 6v2a2 2 0 0 0-2 2H6a2 2 0 0 0-2-2v-2a3 3 0 0 0 0-6V7Z" />
      <path d="M13 8v1.5m0 2v1m0 2V16" strokeDasharray="1 1" />
    </svg>
  );
}

function CheckMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="signature-ticket-selected-mark h-3 w-3">
      <path d="m4 10 4 4 8-8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
