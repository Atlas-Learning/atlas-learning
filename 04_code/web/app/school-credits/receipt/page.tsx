"use client";

import { useEffect, useState } from "react";
import { AppShell, useMe } from "@/components/AppShell";
import { BackLink } from "@/components/BackLink";
import { useLang } from "@/components/LanguageProvider";
import { Button, ErrorPanel, Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { money, schoolCreditsHome as creditsHome } from "@/lib/credits";
import { fill } from "@/lib/i18n";
import type { AIPassOrder } from "@/lib/types";

/**
 * K9 · Reçu d'un AI Pass d'école, au nom de l'établissement (destinataire de la facture, numéro
 * fiscal s'il a été donné). À imprimer ou à enregistrer en PDF. [À CLARIFIER] Q43 : mentions
 * fiscales à valider par l'expert-comptable.
 */
export default function SchoolReceiptPage() {
  return <AppShell><Receipt /></AppShell>;
}

function Receipt() {
  const { t, lang } = useLang();
  const me = useMe();
  const [o, setO] = useState<AIPassOrder | null>(null);
  const [school, setSchool] = useState("");
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const sid = q.get("school"), id = q.get("order");
    if (!sid || !id) { setMissing(true); return; }
    setSchool(sid);
    api.schoolPassOrder(sid, id).then(setO).catch(() => setMissing(true));
  }, []);
  if (missing) return <ErrorPanel detail={t("pass.r.missing")} />;
  if (!o) return <Loading label={t("common.loading")} />;
  if (o.status !== "paid") return <ErrorPanel detail={t("rcpt.unpaid")} />;
  const loc = lang === "ar" ? "ar-AE-u-nu-latn" : "en-GB";
  const day = (iso: string) => new Date(iso).toLocaleDateString(loc, { day: "numeric", month: "long", year: "numeric" });
  const Line = ({ k, v }: { k: string; v: React.ReactNode }) => (
    <div className="flex items-baseline justify-between gap-6 border-t border-line py-3">
      <dt className="text-ink-muted">{k}</dt><dd className="text-end font-semibold text-ink">{v}</dd>
    </div>
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <BackLink href={creditsHome(me?.roles ?? [], school)}>{t("nav.credits")}</BackLink>
        <Button variant="secondary" onClick={() => window.print()}>{t("rcpt.print")}</Button>
      </div>
      <article className="mx-auto w-full max-w-[640px] rounded-3xl border border-line bg-surface p-7 print:border-0 print:p-0">
        <p className="font-display text-lg font-bold text-ink">{t("app.name")}</p>
        <h1 className="mt-4 font-display text-[26px] font-bold leading-8 text-ink">{fill(t("rcpt.title"), { no: `⁨${o.receipt_no ?? ""}⁩` })}</h1>
        <dl className="mt-4">
          <Line k={t("rcpt.date")} v={o.paid_at ? day(o.paid_at) : ""} />
          <Line k={t("sc.buy.to")} v={<bdi>{o.invoice_to}</bdi>} />
          {o.tax_no && <Line k={t("rcpt.tax")} v={<bdi dir="ltr">{o.tax_no}</bdi>} />}
          {o.invoice_no && <Line k={t("rcpt.invoice")} v={<bdi dir="ltr">{o.invoice_no}</bdi>} />}
          <Line k={t("rcpt.buyer")} v={<bdi dir="ltr">{o.buyer_email}</bdi>} />
          <Line k={t("rcpt.item")} v={fill(t("sc.orders.line"), { q: o.quantity ?? 1, n: o.credits })} />
          <Line k={t("rcpt.valid")} v={o.valid_until ? day(`${o.valid_until}T00:00:00`) : ""} />
          <Line k={t("rcpt.total")} v={<bdi dir="ltr" className="num">{money(o.amount_minor, o.currency, true)}</bdi>} />
        </dl>
        <p className="mt-2 text-sm text-ink-muted">{t(o.vat_included ? "rcpt.vat.included" : "rcpt.vat.none")}</p>
        <p className="mt-5 border-t border-line pt-4 text-sm text-ink-muted" dir="ltr" lang="fr">
          Nassim Boughazi EI, nom commercial Atlas Learning · SIREN 941 807 232 · 44 rue Camille Desmoulins, 94600 Choisy-le-Roi, France · contact@atlaslearning.ae
        </p>
        <p className="mt-2 text-sm text-ink-muted">{t(o.method === "invoice" ? "rcpt.note.transfer" : "rcpt.note")}</p>
      </article>
    </div>
  );
}
