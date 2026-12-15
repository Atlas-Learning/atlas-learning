"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { BackLink } from "@/components/BackLink";
import { useLang } from "@/components/LanguageProvider";
import { Button, EmptyState, Loading, PageHeader, cx } from "@/components/ui";
import { INPUT, Inline } from "@/components/atlas/kit";
import { Icon } from "@/components/ds/Icon";
import { api, reasonOf } from "@/lib/api";
import { money, passBack, useCredits } from "@/lib/credits";
import { fill, type DictKey } from "@/lib/i18n";
import type { AIPassCatalog } from "@/lib/types";

/**
 * D4 · Choisir un AI Pass (maquette `b2c/D4ChoisirUnAIPass`) : un pass, son prix, ce qu'un crédit
 * permet, puis la page de paiement du prestataire. Atlas ne voit jamais la carte. L'acheteur dit
 * où il réside et demande la mise à disposition immédiate de ses crédits (CGV §6).
 * « VAT included » ne s'affiche que si le serveur le dit (Atlas immatriculé à la TVA des Émirats).
 */
export default function PassPage() {
  return <AppShell><Pass /></AppShell>;
}

function Pass() {
  const { t, lang } = useLang();
  const credits = useCredits();
  const [cat, setCat] = useState<AIPassCatalog | null>(null);
  const [country, setCountry] = useState("");
  const [waiver, setWaiver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<DictKey | null>(null);
  const [back, setBack] = useState("/teacher/assistant");
  useEffect(() => {
    setBack(passBack());
    // Q60 : le pays de résidence se DEMANDE à l'achat (CGV §2) ; il ne se déduit pas de celui de la classe
    api.aiPass().then((c) => { setCat(c); setCountry(""); })
      .catch(() => setCat(null));
  }, []);
  if (!cat) return <Loading label={t("common.loading")} />;
  if (!cat.eligible) return <EmptyState title={t("pass.na.title")} body={t("pass.na.body")} />;
  const p = cat.products[0];
  const free = credits?.applies ? credits.monthly.of : 15;

  const go = async () => {
    setBusy(true); setError(null);
    try {
      const r = await api.aiPassCheckout({ product: p.code, country, waiver, lang });
      window.location.assign(r.url);                       // la page du prestataire : Atlas ne voit pas la carte
    } catch (e) {
      setBusy(false);
      const reason = reasonOf(e);
      setError(reason === "country" ? "pass.err.country" : reason === "closed" || reason === "provider" ? "pass.err.provider" : "pass.err");
    }
  };
  const Point = ({ k }: { k: DictKey }) => (
    <li className="flex items-start gap-2.5 text-ink"><Icon name="check" size={18} className="mt-1 shrink-0 text-action" />{t(k)}</li>
  );
  const Row = ({ what, cost }: { what: DictKey; cost: string }) => (
    <div className="flex items-baseline justify-between gap-4 border-t border-line py-3.5">
      <p className="text-ink">{t(what)}</p><p className="num shrink-0 font-display font-semibold text-ink">{cost}</p>
    </div>
  );
  return (
    <div className="flex flex-col gap-4">
      <BackLink href={back}>{t("pass.back")}</BackLink>
      <PageHeader guide="hello" title={t("pass.title")} subtitle={fill(t("pass.sub"), { n: free })} />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <section className="flex flex-col gap-4 rounded-3xl border-2 border-action bg-surface p-6">
          <p className="font-display font-semibold text-action">{t("pass.name")}</p>
          <div className="flex items-baseline justify-between gap-4">
            <p className="num font-display text-[34px] font-bold leading-10 text-ink">{fill(t("cr.cost.n"), { n: p.credits })}</p>
            <div className="text-end">
              <p className="num font-display text-[28px] font-bold leading-9 text-ink"><bdi dir="ltr">{money(p.amount_minor, p.currency)}</bdi></p>
              {cat.vat_included && <p className="text-sm text-ink-muted">{t("pass.vat")}</p>}
            </div>
          </div>
          <ul className="flex flex-col gap-2.5">
            <Point k="pass.p1" /><Point k="pass.p2" /><Point k="pass.p3" /><Point k="pass.p4" />
          </ul>
          {!cat.open ? <Inline tone="error">{t("pass.closed")}</Inline> : (
            <>
              <label className="flex flex-col gap-1.5 font-semibold text-ink">
                {t("pass.country")}
                <select className={cx(INPUT, "font-normal")} value={country} onChange={(e) => setCountry(e.target.value)}>
                  <option value="">{t("pass.country.pick")}</option>
                  {cat.countries.map((c) => <option key={c} value={c}>{t(`ind.country.${c}` as DictKey)}</option>)}
                </select>
                <span className="text-sm font-normal text-ink-muted">{t("pass.country.help")}</span>
              </label>
              <label className="flex cursor-pointer items-start gap-3 text-ink">
                <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-action" checked={waiver} onChange={(e) => setWaiver(e.target.checked)} />
                <span>{t("pass.waiver")}</span>
              </label>
              {error && <Inline tone="error">{t(error)}</Inline>}
              <Button disabled={busy || !country || !waiver} onClick={go} className="w-full !min-h-[56px]">{t("pass.cta")}</Button>
              <p className="text-sm text-ink-muted">
                {t(cat.provider === "simulated" ? "pass.provider.demo" : "pass.provider")}{" "}
                <a href="/legal/sales" className="font-semibold text-action hover:underline">{t("pass.terms")}</a>
              </p>
            </>
          )}
        </section>
        <section className="rounded-3xl border border-line bg-surface p-6">
          <h2 className="pb-3 font-display text-xl font-bold text-ink">{t("pass.what")}</h2>
          <Row what="pass.what.request" cost={fill(t("cr.cost.one"), { n: 1 })} />
          <Row what="pass.what.file" cost={fill(t("cr.cost.n"), { n: 3 })} />
          <Row what="pass.what.doc" cost={fill(t("cr.cost.n"), { n: 3 })} />
          <Row what="pass.what.free" cost={t("pass.free")} />
          <p className="border-t border-line pt-3 text-sm text-ink-muted">{fill(t("pass.what.note"), { n: p.credits, d: Math.floor(p.credits / 3) })}</p>
        </section>
      </div>
    </div>
  );
}
