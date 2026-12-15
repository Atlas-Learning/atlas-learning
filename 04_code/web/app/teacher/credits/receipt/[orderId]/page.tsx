"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { BackLink } from "@/components/BackLink";
import { useLang } from "@/components/LanguageProvider";
import { Button, ErrorPanel, Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { money } from "@/lib/credits";
import { fill } from "@/lib/i18n";
import type { AIPassOrder } from "@/lib/types";

/**
 * Reçu d'un AI Pass (K7) : numéro, date, acheteur, montant, vendeur. « Download » passe par
 * l'impression du navigateur (« Enregistrer en PDF »). Mentions du vendeur : celles des mentions
 * légales. [À CLARIFIER] Q43 : mentions fiscales à valider par l'expert-comptable.
 */
export default function ReceiptPage({ params }: { params: { orderId: string } }) {
  return <AppShell><Receipt id={params.orderId} /></AppShell>;
}

function Receipt({ id }: { id: string }) {
  const { t, lang } = useLang();
  const [o, setO] = useState<AIPassOrder | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => { api.aiPassOrder(id).then(setO).catch(() => setMissing(true)); }, [id]);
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
        <BackLink href="/teacher/credits">{t("cr.history")}</BackLink>
        <Button variant="secondary" onClick={() => window.print()}>{t("rcpt.print")}</Button>
      </div>
      <article className="mx-auto w-full max-w-[640px] rounded-3xl border border-line bg-surface p-7 print:border-0 print:p-0">
        <p className="font-display text-lg font-bold text-ink">{t("app.name")}</p>
        <h1 className="mt-4 font-display text-[26px] font-bold leading-8 text-ink">{fill(t("rcpt.title"), { no: `⁨${o.receipt_no ?? ""}⁩` })}</h1>
        <dl className="mt-4">
          <Line k={t("rcpt.date")} v={o.paid_at ? day(o.paid_at) : ""} />
          <Line k={t("rcpt.buyer")} v={<bdi dir="ltr">{o.buyer_email}</bdi>} />
          <Line k={t("rcpt.item")} v={<>{t("pass.name")} · {fill(t("cr.cost.n"), { n: o.credits })}</>} />
          <Line k={t("rcpt.valid")} v={o.valid_until ? day(`${o.valid_until}T00:00:00`) : ""} />
          <Line k={t("rcpt.total")} v={<bdi dir="ltr" className="num">{money(o.amount_minor, o.currency, true)}</bdi>} />
        </dl>
        <p className="mt-2 text-sm text-ink-muted">{t(o.vat_included ? "rcpt.vat.included" : "rcpt.vat.none")}</p>
        <p className="mt-5 border-t border-line pt-4 text-sm text-ink-muted" dir="ltr" lang="fr">
          Nassim Boughazi EI, nom commercial Atlas Learning · SIREN 941 807 232 · 44 rue Camille Desmoulins, 94600 Choisy-le-Roi, France · contact@atlaslearning.ae
        </p>
        <p className="mt-2 text-sm text-ink-muted">{t("rcpt.note")}</p>
      </article>
    </div>
  );
}
