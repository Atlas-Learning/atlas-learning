"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { KitArtImage, buttonClass } from "@/components/ui";
import { LangSwitch } from "@/components/AppShell";

/** Écran 5 · 404 habillée Atlas (maquette v3 `Introuvable`) : l'illustration, le titre, une action. */
export default function NotFound() {
  const { t } = useLang();
  // retours test 4 : l'onglet porte un titre, pas l'adresse
  useEffect(() => { document.title = `${t("error.notfound.title")} · Atlas Learning`; }, [t]);
  return (
    <div className="flex min-h-screen items-center justify-center bg-ground text-ink">
      <main className="flex max-w-[760px] flex-wrap items-center justify-center gap-x-12 gap-y-6 px-6 py-12 sm:px-8">
        <KitArtImage art="notFound" className="!h-[200px] !w-[200px] flex-none sm:!h-[260px] sm:!w-[260px]" />
        <div className="flex flex-[1_1_300px] flex-col items-start gap-3">
          <h1 className="text-balance font-display text-[32px] font-bold leading-[38px] sm:text-[40px] sm:leading-[46px]">{t("error.notfound")}</h1>
          <p className="text-lg text-ink-muted">{t("acc.notfound.body")}</p>
          {/* U38 : la 404 se lit aussi dans l'autre langue */}
          <div className="mt-1 flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link href="/" className={buttonClass("primary")}>{t("error.home")}</Link>
            <LangSwitch icon className="inline-flex items-center gap-1.5" />
          </div>
        </div>
      </main>
    </div>
  );
}
