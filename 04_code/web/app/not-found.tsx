"use client";

import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { buttonClass } from "@/components/ui";
import { LangSwitch } from "@/components/AppShell";

/** 404 habillée Atlas (retours test 2 : la page noire par défaut de Next.js). */
export default function NotFound() {
  const { t } = useLang();
  return (
    <main className="flex min-h-screen items-center justify-center bg-sand-50 px-4">
      <div className="max-w-lg rounded-2xl bg-white px-6 py-8 text-center ring-1 ring-sand-200">
        <p className="text-sm font-semibold text-sand-500">Atlas Learning</p>
        <h1 className="mt-2 text-2xl font-semibold text-sand-800">{t("error.notfound")}</h1>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-4">
          <Link href="/" className={buttonClass("primary")}>{t("error.home")}</Link>
          <LangSwitch />
        </div>
      </div>
    </main>
  );
}
