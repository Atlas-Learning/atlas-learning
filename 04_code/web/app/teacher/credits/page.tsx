"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { EmptyState, Loading, PageHeader, cx } from "@/components/ui";
import { TD, TH } from "@/components/atlas/kit";
import { api } from "@/lib/api";
import { renewLabel, useCredits } from "@/lib/credits";
import { fill, type DictKey } from "@/lib/i18n";
import type { CreditHistory, CreditLine } from "@/lib/types";

/**
 * D6 · Historique des crédits IA (maquette `b2c/D6Historique`) : ce qu'il reste, ce qui a été
 * utilisé dans le mois, la date de recharge, puis une ligne par mouvement. Une demande qui n'a
 * rien donné apparaît à 0. Les nombres sont en encre : ni teal ni rouge pour un solde.
 */
export default function CreditsPage() {
  return <AppShell><History /></AppShell>;
}

function History() {
  const { t, lang } = useLang();
  const credits = useCredits();
  const [month, setMonth] = useState<string | undefined>(undefined);
  const [hist, setHist] = useState<CreditHistory | null>(null);
  useEffect(() => { api.creditHistory(month).then(setHist).catch(() => setHist(null)); }, [month]);
  if (!hist || !credits) return <Loading label={t("common.loading")} />;
  if (!hist.applies || !credits.applies) return <EmptyState title={t("cr.none.title")} body={t("cr.none.body")} />;

  const loc = lang === "ar" ? "ar-AE-u-nu-latn" : "en-GB";
  const monthName = (m: string, withYear = true) => new Date(`${m}-01T00:00:00`).toLocaleDateString(loc, withYear ? { month: "long", year: "numeric" } : { month: "long" });
  const when = (iso: string) => {
    const d = new Date(iso);
    const today = new Date().toDateString() === d.toDateString();
    return today ? fill(t("cr.h.today"), { time: d.toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" }) })
      : d.toLocaleDateString(loc, { day: "numeric", month: "long" });
  };
  const what = (e: CreditLine): { title: string; sub: string | null } => {
    if (e.kind === "grant") return credits.school ? { title: t("cr.h.grant.school"), sub: null } : { title: t("cr.h.grant"), sub: "Atlas One" };
    if (e.kind === "transfer_in" || e.kind === "transfer_out") return { title: t(`cr.h.${e.kind}` as DictKey), sub: e.label };
    if (e.kind === "purchase") return { title: t("cr.h.purchase"), sub: e.label };
    return { title: t(`cr.h.${e.action ?? "assistant_request"}` as DictKey), sub: e.failed ? t("cr.h.failed") : e.label };
  };
  const sign = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
  const Tile = ({ big, title, sub }: { big: string; title: string; sub: string }) => (
    <div className="flex-1 rounded-3xl border border-line bg-surface p-5">
      <p className="num font-display text-[34px] font-bold leading-10 text-ink">{big}</p>
      <p className="font-semibold text-ink">{title}</p>
      <p className="text-sm text-ink-muted">{sub}</p>
    </div>
  );
  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow={t("cr.h.eyebrow")} title={t("cr.h.title")}
        actions={hist.months.length > 1 && (
          <label className="flex items-center gap-2 text-ink">
            <span className="sr-only">{t("cr.h.month")}</span>
            <select value={hist.month} onChange={(e) => setMonth(e.target.value)}
              className="min-h-[44px] rounded-full border border-line bg-surface px-4 font-display text-[15px] font-medium text-ink">
              {hist.months.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
            </select>
          </label>
        )} />
      <div className="flex flex-col gap-3 sm:flex-row">
        <Tile big={String(credits.total)} title={t("cr.h.left")}
          sub={fill(t(credits.school ? "cr.h.left.sub.school" : "cr.h.left.sub"), { free: credits.monthly.left, pass: credits.pass.left })} />
        <Tile big={String(hist.used)} title={fill(t("cr.h.used"), { month: monthName(hist.month, false) })}
          sub={fill(t("cr.h.used.sub"), { r: hist.requests, d: hist.documents })} />
        <Tile big={renewLabel(credits.monthly.renews_on, lang)} title={fill(t("cr.h.renew"), { n: credits.monthly.of })} sub={t("cr.h.renew.sub")} />
      </div>
      {hist.entries.length === 0 ? <EmptyState title={t("cr.h.empty")} /> : (
        <section className="overflow-x-auto rounded-3xl border border-line bg-surface px-5 py-2">
          <table className="w-full">
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className={TH}>{t("cr.h.when")}</th>
                <th scope="col" className={TH}>{t("cr.h.what")}</th>
                <th scope="col" className={cx(TH, "!pe-0 !text-end")}>{t("cr.h.credits")}</th>
              </tr>
            </thead>
            <tbody>
              {hist.entries.map((e, i) => {
                const w = what(e);
                return (
                  <tr key={i} className="border-b border-line last:border-0">
                    <td className={cx(TD, "whitespace-nowrap align-top")}>{when(e.at)}</td>
                    <td className={cx(TD, "align-top")}>
                      <p className="font-semibold">{w.title}</p>
                      {w.sub && <p className="text-sm text-ink-muted"><bdi>{w.sub}</bdi></p>}
                      {e.order_id && <Link href={`/teacher/credits/receipt/${e.order_id}`} className="text-sm font-semibold text-action hover:underline">{t("cr.h.receipt")}</Link>}
                    </td>
                    <td className={cx(TD, "num !pe-0 text-end align-top font-display font-semibold")}><bdi dir="ltr">{sign(e.credits)}</bdi></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
      <p className="text-sm text-ink-muted">{t("cr.h.note")}</p>
    </div>
  );
}
