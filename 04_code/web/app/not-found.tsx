"use client";

import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { KitArtImage, buttonClass } from "@/components/ui";

/** 404 habillée Atlas (retours test 2 : la page noire par défaut de Next.js). */
export default function NotFound() {
  const { t } = useLang();
  return (
    <main className="flex min-h-screen items-center justify-center bg-sand-50 px-4">
      <div className="max-w-lg rounded-2xl bg-white px-6 py-8 text-center ring-1 ring-sand-200">
        <KitArtImage art="notFound" className="mx-auto mb-4" />
        <p className="text-sm font-semibold text-sand-500">Atlas Learning</p>
        <h1 className="mt-2 text-2xl font-semibold text-sand-800">{t("error.notfound")}</h1>
        <Link href="/" className={buttonClass("primary") + " mt-6"}>{t("error.home")}</Link>
      </div>
    </main>
  );
}
