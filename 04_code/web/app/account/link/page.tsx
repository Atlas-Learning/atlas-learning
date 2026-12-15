"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useConfirm } from "@/components/ConfirmDialog";
import { useLang } from "@/components/LanguageProvider";
import { Button, EmptyState, Loading, buttonClass, cx } from "@/components/ui";
import { Dalil } from "@/components/ds/Dalil";
import { INPUT, Inline } from "@/components/atlas/kit";
import { api } from "@/lib/api";
import { resetCredits } from "@/lib/credits";
import { fill, type DictKey } from "@/lib/i18n";
import type { SchoolOffer } from "@/lib/types";

/**
 * E4 · Votre école a rejoint Atlas (maquette `b2c/E4VotreEcoleARejointAtlas`, états `EEtats`) :
 * ce qui change, ce qui reste, puis « Link my class » ou « Later ». Proposé, jamais imposé : rien
 * ne bouge tant que l'enseignant n'a pas choisi, et « Later » n'a pas de date limite.
 */
export default function LinkPage() {
  return <AppShell><LinkView /></AppShell>;
}

const iso = (s: string) => `⁨${s}⁩`;

function LinkView() {
  const { t } = useLang();
  const confirm = useConfirm();
  const [o, setO] = useState<SchoolOffer | null>(null);
  const [school, setSchool] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => {
    api.schoolOffer().then((x) => { setO(x); if (x.schools?.length === 1) setSchool(x.schools[0].id); }).catch(() => setO({ available: false }));
  }, []);
  if (!o) return <Loading label={t("common.loading")} />;
  const group = o.group ?? "";

  if (done) {
    return (
      <section role="status" className="mx-auto flex w-full max-w-[560px] flex-col gap-3 rounded-3xl border border-line bg-surface p-7">
        <h1 className="text-balance font-display text-[26px] font-bold leading-8 text-ink">{fill(t("lnk.done"), { name: iso(group), school: iso(done) })}</h1>
        <p className="text-ink">{t("lnk.done.body")}</p>
        {/* rechargement complet : le compte est maintenant celui d'un enseignant de l'école */}
        <a href="/" className={buttonClass("primary", "w-full")}>{t("lnk.done.cta")}</a>
      </section>
    );
  }
  if (!o.available) return <EmptyState title={t("lnk.none.title")} body={t("lnk.none.body")} />;

  const picked = o.schools?.find((x) => x.id === school);
  const link = async () => {
    if (!picked) return;
    if (!(await confirm({ body: fill(t("lnk.confirm"), { name: iso(group), school: iso(picked.name) }), confirmLabel: fill(t("lnk.cta"), { school: iso(picked.name) }), safeDefault: true }))) return;
    setBusy(true); setError(false);
    try { await api.schoolLink(picked.id); resetCredits(); setDone(picked.name); }
    catch { setBusy(false); setError(true); }
  };
  const later = async () => {
    await api.schoolOfferLater().catch(() => undefined);
    window.location.assign("/");
  };
  const List = ({ title, keys }: { title: DictKey; keys: DictKey[] }) => (
    <section className="flex-1 rounded-3xl border border-line bg-surface p-6">
      <h2 className="pb-2 font-display text-xl font-bold text-ink">{t(title)}</h2>
      <ul className="list-disc space-y-2 ps-5 text-ink">{keys.map((k) => <li key={k}>{t(k)}</li>)}</ul>
    </section>
  );
  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col items-center gap-5 rounded-3xl border border-line bg-surface p-7 sm:flex-row sm:gap-8">
        <Dalil pose="hello" size={120} className="max-sm:h-[88px] max-sm:w-[88px]" />
        <div className="min-w-0">
          <h1 className="text-balance font-display text-[28px] font-bold leading-9 text-ink">{fill(t("lnk.title"), { school: iso(o.organization ?? "") })}</h1>
          <p className="mt-1 text-lg text-ink">{fill(t("lnk.sub"), { name: iso(group) })}</p>
        </div>
      </section>
      <div className="flex flex-col gap-4 lg:flex-row">
        <List title="lnk.changes" keys={["lnk.c1", "lnk.c2", "lnk.c3"]} />
        <List title="lnk.stays" keys={["lnk.s1", "lnk.s2", "lnk.s3"]} />
      </div>
      {(o.schools?.length ?? 0) > 1 && (
        <label className="flex max-w-[420px] flex-col gap-1.5 font-semibold text-ink">{t("lnk.school")}
          <select className={cx(INPUT, "font-normal")} value={school} onChange={(e) => setSchool(e.target.value)}>
            <option value="">—</option>
            {o.schools!.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
      )}
      {error && <Inline tone="error">{t("lnk.err")}</Inline>}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Button disabled={busy || !picked} onClick={link}>{fill(t("lnk.cta"), { school: iso(picked?.name ?? o.organization ?? "") })}</Button>
        <Button variant="secondary" disabled={busy} onClick={later}>{t("lnk.later")}</Button>
        <p className="min-w-[220px] flex-1 text-sm text-ink-muted">{t("lnk.later.note")}</p>
      </div>
      <p><Link href="/account" className="font-semibold text-action hover:underline">{t("acct.title")}</Link></p>
    </div>
  );
}
