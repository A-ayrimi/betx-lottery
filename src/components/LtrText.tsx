"use client";

import type { ReactNode } from "react";
import { LTR_ISOLATE } from "@/lib/format";

export function LtrToken({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <bdi dir="ltr" style={LTR_ISOLATE} className={className}>
      {children}
    </bdi>
  );
}

export function LtrTemplate({
  template,
  vars,
  keys,
  className,
}: {
  template: string;
  vars: Record<string, string | number | null | undefined>;
  keys: readonly string[];
  className?: string;
}) {
  const parts = template.split(/\{(\w+)\}/g);
  return (
    <>
      {parts.map((part, index) => {
        if (index % 2 === 0) return part;
        const value = part in vars ? vars[part] : `{${part}}`;
        const text = value === null || value === undefined ? "" : String(value);
        return keys.includes(part) ? (
          <LtrToken key={index} className={className}>
            {text}
          </LtrToken>
        ) : (
          <span key={index}>{text}</span>
        );
      })}
    </>
  );
}
