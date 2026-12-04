import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { AppProvider } from "@/components/AppProvider";
import { PlatformShell } from "@/components/PlatformShell";
import { WalletProvider } from "@/components/WalletProvider";
import { getDictionary } from "@/i18n";
import { I18nProvider } from "@/i18n/client";
import { isLocale } from "@/i18n/config";
import { previewState } from "@/lib/previewFallback";
import { config, publicConfig } from "@/lib/config";

const SERVER_RENDERED_AT = Date.now();

export default async function PlatformLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();

  const dict = getDictionary(locale);
  const publicCfg = publicConfig();
  // Only production uses the canonical APP_URL. Local development keeps the browser origin.
  const canonicalOrigin = process.env.NODE_ENV === "production" ? config.appUrl : "";
  const demoMode = !publicCfg.live;
  const databaseTestMode =
    demoMode && process.env.NODE_ENV === "development" && process.env.BETX_TEST_DATABASE_UI === "true";
  const demoEnabled = demoMode && !databaseTestMode;
  const initialState = demoEnabled ? previewState(SERVER_RENDERED_AT) : null;

  return (
    <I18nProvider locale={locale} dict={dict}>
      <AppProvider
        initialState={initialState}
        demoEnabled={demoEnabled}
        previewFallbackEnabled={demoMode}
        canonicalOrigin={canonicalOrigin}
      >
        <WalletProvider demoEnabled={demoEnabled}>
          <PlatformShell
            demoMode={demoMode}
            maintenance={publicCfg.maintenance}
            year={new Date(SERVER_RENDERED_AT).getUTCFullYear()}
          >
            {children}
          </PlatformShell>
        </WalletProvider>
      </AppProvider>
    </I18nProvider>
  );
}
