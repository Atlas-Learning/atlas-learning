"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { ErrorPanel, Loading, buttonClass } from "@/components/ui";
import { Dalil } from "@/components/ds/Dalil";
import { Icon } from "@/components/ds/Icon";
import { api } from "@/lib/api";
import { money, passBack, refreshCredits, useCredits } from "@/lib/credits";
import { fill } from "@/lib/i18n";
import type { AIPassOrder } from "@/lib/types";

/**
 * D5 · Retour du paiement (maquette `b2c/D5RetourDuPaiement`, états `DEtats`) : quatre issues.
 * Payé : crédits ajoutés, reçu. Refusé : rien n'a été prélevé. En attente : la page se met à jour
 * seule. Abandon : rien n'a été payé. Dans tous les cas, le travail en cours est où il était.
 */
export default function PassReturnPage() {
  return <AppShell><Return /></AppShell>;
}

function Return() {
  const { t, lang } = useLang();
  const credits = useCredits();
  const [order, setOrder] = useState<AIPassOrder | null>(null);
  const [missing, setMissing] = useState(false);
  const [back, setBack] = useState("/teacher/assistant");
  const tries = useRef(0);

  useEffect(() => {
    setBack(passBack());
    const q = new URLSearchParams(window.location.search);
    const id = q.get("order");
    if (!id) { setMissing(true); return; }
    let live = true;
    let timer = 0;
    const load = (left: boolean) => api.aiPassOrder(id, left).then((o) => {
      if (!live) return;
      setOrder(o);
      if (o.status === "paid") refreshCredits();
      // En attente : la confirmation du prestataire peut suivre de quelques secondes.
      if (o.status === "pending" && tries.current++ < 40) timer = window.setTimeout(() => load(false), 3000);
    }).catch(() => { if (live) setMissing(true); });
    load(q.get("left") === "1");
    return () => { live = false; window.clearTimeout(timer); };
  }, []);

  if (missing) return <ErrorPanel detail={t("pass.r.missing")} />;
  if (!order) return <Loading label={t("common.loading")} />;
  const loc = lang === "ar" ? "ar-AE-u-nu-latn" : "en-GB";
  const until = order.valid_until ? new Date(`${order.valid_until}T00:00:00`).toLocaleDateString(loc, { day: "numeric", month: "long", year: "numeric" }) : "";
  const toBack = <Link href={back} className={buttonClass(order.status === "paid" ? "primary" : "secondary")}>{t("pass.r.back")}</Link>;
  const again = <Link href="/teacher/credits/pass" className={buttonClass(order.status === "failed" ? "primary" : "secondary")}>{t(order.status === "failed" ? "pass.r.retry" : "pass.r.again")}</Link>;

  return (
    <section className="flex flex-col items-center gap-6 rounded-3xl border border-line bg-surface p-6 sm:flex-row sm:items-center sm:gap-10 sm:p-10" role="status">
      <Dalil pose="hello" size={150} className="max-sm:h-[96px] max-sm:w-[96px]" />
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        {order.status === "paid" ? (
          <>
            <h1 className="text-balance font-display text-[28px] font-bold leading-9 text-ink">{fill(t("pass.r.paid"), { n: order.credits })}</h1>
            <p className="text-lg text-ink">{fill(t("pass.r.paid.body"), { n: credits?.applies ? credits.total : order.credits, date: until })}</p>
            <div className="rounded-2xl bg-ground px-4 py-3">
              <div className="flex items-baseline justify-between gap-4">
                <p className="text-ink">{t("pass.name")} · {fill(t("cr.cost.n"), { n: order.credits })}</p>
                <p className="num font-display font-semibold text-ink"><bdi dir="ltr">{money(order.amount_minor, order.currency, true)}</bdi></p>
              </div>
              <p className="text-sm text-ink-muted">
                {order.vat_included && <>{t("pass.vat")} · </>}
                {fill(t("pass.r.receipt"), { no: `⁨${order.receipt_no ?? ""}⁩`, email: `⁨${order.buyer_email}⁩` })}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1">
              {toBack}
              <Link href={`/teacher/credits/receipt/${order.id}`} className="inline-flex min-h-[44px] items-center gap-2 font-semibold text-action hover:underline">
                <Icon name="download" size={18} />{t("pass.r.download")}
              </Link>
            </div>
            <p className="text-sm text-ink-muted">{t("pass.r.draft")}</p>
          </>
        ) : order.status === "failed" ? (
          <>
            <h1 className="text-balance font-display text-[28px] font-bold leading-9 text-ink">{t("pass.r.failed")}</h1>
            <p className="text-lg text-ink">{t("pass.r.failed.body")}</p>
            <div className="flex flex-wrap gap-3 pt-1">{again}{toBack}</div>
          </>
        ) : order.status === "pending" ? (
          <>
            <h1 className="text-balance font-display text-[28px] font-bold leading-9 text-ink">{t("pass.r.pending")}</h1>
            <p className="text-lg text-ink">{t("pass.r.pending.body")}</p>
            <div className="flex flex-wrap gap-3 pt-1">{toBack}</div>
          </>
        ) : (
          <>
            <h1 className="text-balance font-display text-[28px] font-bold leading-9 text-ink">{t("pass.r.left")}</h1>
            <p className="text-lg text-ink">{t("pass.r.left.body")}</p>
            <div className="flex flex-wrap gap-3 pt-1">{toBack}{again}</div>
          </>
        )}
      </div>
    </section>
  );
}
