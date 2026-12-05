"use client";

import { Faq, HowItWorks } from "./Sections";
import { PlatformPageHeading } from "./PlatformPageHeading";
import { useI18n } from "@/i18n/client";

export function HelpOverview() {
  const { d } = useI18n();
  return (
    <div>
      <PlatformPageHeading title="help" description={d.nav.faq} />
      <HowItWorks />
      <Faq />
    </div>
  );
}
