"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { ErrorPanel, Loading, buttonClass } from "@/components/ui";
import { Dalil } from "@/components/ds/Dalil";
import { api } from "@/lib/api";
import { money, schoolCreditsHome as creditsHome } from "@/lib/credits";
import { fill } from "@/lib/i18n";
import type { AIPassOrder } from "@/lib/types";

/**
 * K9 · Retour du paiement d'un AI Pass d'école (mêmes quatre issues que D5) : payé, refusé, en
 * attente, abandon. Les crédits vont à la cagnotte de l'école, pas à un enseignant.
 */
export default function SchoolPassReturnPage() {
  return <AppShell><Return /></AppShell>;
}

function Return() {
  const { t, lang } = useLang();
  const me = useMe();
  const [order, setOrder] = useState<AIPassOrder | null>(null);
  const [school, setSchool] = useState("");
  const [missing, setMissing] = useState(false);
  const tries = useRef(0);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const sid = q.get("school"), id = q.get("order");
    if (!sid || !id) { setMissing(true); return; }
    setSchool(sid);
    let live = true, timer = 0;
    const load = (left: boolean) => api.schoolPassOrder(sid, id, left).then((o) => {
      if (!live) return;
      setOrder(o);
      if (o.status === "pending" && tries.current++ < 40) timer = window.setTimeout(() => load(false), 3000);
    }).catch(() => { if (live) setMissing(true); });
    load(q.get("left") === "1");
    return () => { live = false; window.clearTimeout(timer); };
  }, []);
  if (missing) return <ErrorPanel detail={t("pass.r.missing")} />;
  if (!order) return <Loading label={t("common.loading")} />;
  const home = creditsHome(me?.roles ?? [], school);
  const loc = lang === "ar" ? "ar-AE-u-nu-latn" : "en-GB";
  const until = order.valid_until ? new Date(`${order.valid_until}T00:00:00`).toLocaleDateString(loc, { day: "numeric", month: "long", year: "numeric" }) : "";
  const back = <Link href={home} className={buttonClass(order.status === "paid" ? "primary" : "secondary")}>{t("sc.r.back")}</Link>;
  const again = <Link href={`${home}${home.includes("?") ? "&" : "?"}tab=buy`} className={buttonClass(order.status === "failed" ? "primary" : "secondary")}>{t(order.status === "failed" ? "pass.r.retry" : "sc.r.again")}</Link>;
  const title = order.status === "paid" ? fill(t("pass.r.paid"), { n: order.credits.toLocaleString("en-US") })
    : t(order.status === "failed" ? "pass.r.failed" : order.status === "pending" ? "pass.r.pending" : "pass.r.left");
  return (
    <section className="flex flex-col items-center gap-6 rounded-3xl border border-line bg-surface p-6 sm:flex-row sm:gap-10 sm:p-10" role="status">
      <Dalil pose="hello" size={150} className="max-sm:h-[96px] max-sm:w-[96px]" />
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <h1 className="text-balance font-display text-[28px] font-bold leading-9 text-ink">{title}</h1>
        {order.status === "paid" ? (
          <>
            <p className="text-lg text-ink">{fill(t("sc.r.paid.body"), { date: until })}</p>
            <p className="rounded-2xl bg-ground px-4 py-3 text-ink">
              {fill(t("sc.orders.line"), { q: order.quantity ?? 1, n: order.credits })} · <bdi dir="ltr" className="num font-semibold">{money(order.amount_minor, order.currency, true)}</bdi>
              <span className="block text-sm text-ink-muted">{fill(t("pass.r.receipt"), { no: `⁨${order.receipt_no ?? ""}⁩`, email: `⁨${order.buyer_email}⁩` })}</span>
            </p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">{back}
              <Link href={`/school-credits/receipt?school=${school}&order=${order.id}`} className="inline-flex min-h-[44px] items-center font-semibold text-action hover:underline">{t("pass.r.download")}</Link>
            </div>
          </>
        ) : (
          <>
            <p className="text-lg text-ink">{t(order.status === "failed" ? "sc.r.failed.body" : order.status === "pending" ? "sc.r.pending.body" : "sc.r.left.body")}</p>
            <div className="flex flex-wrap gap-3">{order.status === "failed" ? <>{again}{back}</> : order.status === "pending" ? back : <>{back}{again}</>}</div>
          </>
        )}
      </div>
    </section>
  );
}
