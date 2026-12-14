"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { EmptyState, Loading, cx } from "@/components/ui";
import { LangToggle, QUIET_LINK, Wordmark } from "@/components/access/AuthFrame";
import { LegalDoc } from "@/components/LegalDoc";
import { LEGAL_DOCS, LEGAL_VERSION, loadLegal, type LegalDocKey, type LegalDocs, type LegalLang } from "@/content/legal";
import { formatDate } from "@/lib/format";
import { fill, type DictKey } from "@/lib/i18n";

/**
 * Textes juridiques (K2) : conditions d'utilisation, conditions de vente, confidentialité, mentions
 * légales. Page publique, sans connexion. L'original est français (`?lang=fr`) ; l'anglais et
 * l'arabe sont des traductions, et la page le dit.
 */
export default function LegalPage() {
  const { t, lang } = useLang();
  const params = useParams<{ doc: string }>();
  const french = useSearchParams().get("lang") === "fr";
  const doc = (LEGAL_DOCS as string[]).includes(params.doc) ? (params.doc as LegalDocKey) : null;
  const shown: LegalLang = french ? "fr" : lang;
  const [docs, setDocs] = useState<LegalDocs | null>(null);

  useEffect(() => {
    let live = true;
    setDocs(null);
    loadLegal(shown).then((d) => { if (live) setDocs(d); });
    return () => { live = false; };
  }, [shown]);

  return (
    <div className="min-h-screen bg-ground text-ink">
      <header className="flex min-h-[60px] items-center justify-between gap-3 border-b border-line bg-surface px-5">
        <Link href="/login" aria-label={t("app.name")}><Wordmark height={30} /></Link>
        <LangToggle />
      </header>
      <main className="mx-auto flex w-full max-w-[760px] flex-col gap-4 px-5 py-8">
        {!doc ? <EmptyState art="notFound" title={t("error.notfound")} />
          : (
            <>
              <nav aria-label={t("ind.legal.all")} className="flex flex-wrap gap-x-5 gap-y-1">
                {LEGAL_DOCS.map((d) => (
                  <Link key={d} href={`/legal/${d}${french ? "?lang=fr" : ""}`} aria-current={d === doc ? "page" : undefined}
                    className={cx("inline-flex min-h-[44px] items-center font-semibold", d === doc ? "text-ink" : "text-action hover:underline")}>
                    {t(`ind.legal.${d}` as DictKey)}
                  </Link>
                ))}
              </nav>
              <div>
                <h1 className="font-display text-[32px] font-bold leading-[38px]">{t(`ind.legal.${doc}` as DictKey)}</h1>
                <p className="mt-1 text-sm text-ink-muted">{fill(t("ind.legal.version"), { d: formatDate(LEGAL_VERSION, lang) })}</p>
              </div>
              {!french && (
                <p className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-ink-muted">
                  {t("ind.legal.translation")}{" "}
                  <Link href={`/legal/${doc}?lang=fr`} className="font-semibold text-action hover:underline">{t("ind.legal.original")}</Link>
                </p>
              )}
              {!docs ? <Loading label={t("common.loading")} />
                : <div lang={shown} dir={shown === "ar" ? "rtl" : "ltr"}><LegalDoc source={docs[doc]} /></div>}
              {french && <Link href={`/legal/${doc}`} className={QUIET_LINK}>{t("ind.legal.back")}</Link>}
            </>
          )}
      </main>
    </div>
  );
}
