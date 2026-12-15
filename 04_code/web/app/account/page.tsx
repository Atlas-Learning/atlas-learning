"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, EmptyState, Loading, PageHeader, StatusPill, buttonClass, cx } from "@/components/ui";
import { INPUT, Inline, LINK } from "@/components/atlas/kit";
import { ConfirmDelete } from "@/components/individual/ConfirmDelete";
import { api, clearToken } from "@/lib/api";
import { rememberPassBack, renewLabel, resetCredits, useCredits } from "@/lib/credits";
import { fill, type DictKey } from "@/lib/i18n";
import type { Account, SchoolOffer } from "@/lib/types";

/**
 * E1 · Mon compte (maquette `b2c/E1MonCompte`, états `EEtats`) : moyens de connexion, offre et
 * crédits, export de ses données, suppression du compte. Réservé à l'enseignant individuel : dans
 * une école, ces réglages appartiennent à l'admin IT.
 * « Link Microsoft » passe par la connexion Microsoft avec la même adresse : c'est elle qui relie
 * le compte (K1). « Connected assistants » mène à l'écran du connecteur (J1).
 */
export default function AccountPage() {
  return <AppShell><AccountView /></AppShell>;
}

const Row = ({ label, children, action }: { label: string; children: React.ReactNode; action?: React.ReactNode }) => (
  <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-line py-4">
    <p className="w-[200px] shrink-0 font-semibold text-ink">{label}</p>
    <div className="min-w-0 flex-1 text-ink">{children}</div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);
const Card = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="rounded-3xl border border-line bg-surface px-6 pb-2 pt-5">
    <h2 className="pb-3 font-display text-xl font-bold text-ink">{title}</h2>
    {children}
  </section>
);

function AccountView() {
  const { t, lang, setLang } = useLang();
  const credits = useCredits();
  const [a, setA] = useState<Account | null>(null);
  const [denied, setDenied] = useState(false);
  const [note, setNote] = useState<{ tone: "ok" | "error"; key: DictKey } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [delError, setDelError] = useState<string | null>(null);
  const [offer, setOffer] = useState<SchoolOffer | null>(null);
  useEffect(() => {
    api.account().then(setA).catch(() => setDenied(true));
    api.schoolOffer().then(setOffer).catch(() => setOffer(null));
  }, []);
  if (denied) return <EmptyState title={t("acct.na.title")} body={t("acct.na.body")} />;
  if (!a) return <Loading label={t("common.loading")} />;

  const changeLang = async (l: "en" | "ar") => {
    setLang(l);
    try { setA(await api.accountLang(l)); } catch { /* la langue de l'écran a changé quand même */ }
  };
  const exportAll = async () => {
    setNote(null);
    try {
      const blob = new Blob([JSON.stringify(await api.accountExport(), null, 2)], { type: "application/json" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "atlas-my-data.json";
      link.click();
      URL.revokeObjectURL(link.href);
      setNote({ tone: "ok", key: "acct.export.done" });
    } catch { setNote({ tone: "error", key: "acct.export.err" }); }
  };
  const remove = async (word: string) => {
    setBusy(true); setDelError(null);
    try {
      await api.accountDelete(word);
      clearToken(); resetCredits();
      try { window.sessionStorage.clear(); } catch { /* stockage indisponible */ }
      window.location.assign("/login?deleted=1");
    } catch { setBusy(false); setDelError(t("acct.del.err")); }
  };
  const provider = (k: string) => (k === "google" ? "Google" : "Microsoft");

  return (
    <div className="flex flex-col gap-4">
      <PageHeader guide="hello" eyebrow={<bdi>{[a.first_name, a.group].filter(Boolean).join(" · ")}</bdi>} title={t("acct.title")} />
      <Card title={t("acct.signin")}>
        <Row label={t("acct.email")}><bdi dir="ltr">{a.email}</bdi></Row>
        <Row label={t("acct.linked")}
          action={a.providers.filter((p) => !p.linked).map((p) => (
            <a key={p.key} href={`/api/oauth/${p.key}/start`} className={cx(LINK, "ms-4")}>{fill(t("acct.link"), { p: provider(p.key) })}</a>
          ))}>
          <div className="flex flex-wrap gap-2">
            {a.providers.map((p) => (
              <StatusPill key={p.key} tone={p.linked ? "navy" : "neutral"}>
                {fill(t(p.linked ? "acct.linked.yes" : "acct.linked.no"), { p: provider(p.key) })}
              </StatusPill>
            ))}
          </div>
        </Row>
        <Row label={t("acct.maillink")}>{t("acct.maillink.body")}</Row>
        <Row label={t("acct.lang")}>
          <select aria-label={t("acct.lang")} className={cx(INPUT, "max-w-[220px]")} value={lang} onChange={(e) => changeLang(e.target.value as "en" | "ar")}>
            <option value="en">English</option>
            <option value="ar">العربية</option>
          </select>
        </Row>
      </Card>

      {offer?.available && (
        <section className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-3xl border-2 border-action bg-surface p-5">
          <div className="min-w-[240px] flex-1">
            <h2 className="font-display text-lg font-bold text-ink">{fill(t("lnk.title"), { school: `\u2068${offer.organization ?? ""}\u2069` })}</h2>
            <p className="text-ink-muted">{t("lnk.account")}</p>
          </div>
          <Link href="/account/link" className={buttonClass("secondary")}>{t("lnk.see")}</Link>
        </section>
      )}
      <Card title={t("acct.plan")}>
        <Row label={t("acct.plan.name")} action={<Link href="/account/school" className={LINK}>{t("acct.plan.school")}</Link>}>
          {fill(t("acct.plan.body"), { name: a.plan.name, n: a.plan.max_students ?? 0 })}
        </Row>
        <Row label={t("acct.credits")} action={<Link href="/teacher/credits" className={LINK}>{t("cr.history")}</Link>}>
          {credits?.applies ? (
            <>
              {fill(t("acct.credits.body"), { n: credits.total, free: credits.monthly.left, pass: credits.pass.left,
                date: renewLabel(credits.monthly.renews_on, lang) })}
              {credits.pass_available && (
                <> · <Link href="/teacher/credits/pass" onClick={rememberPassBack} className="font-semibold text-action hover:underline">{t("cr.more")}</Link></>
              )}
            </>
          ) : "—"}
        </Row>
        <Row label={t("acct.assistants")} action={<Link href="/teacher/connector" className={LINK}>{t("acct.assistants.open")}</Link>}>
          <span className="text-ink-muted">{t("acct.assistants.body")}</span>
        </Row>
      </Card>

      <Card title={t("acct.data")}>
        <div className="flex flex-col gap-3 border-t border-line py-4">
          <p className="text-ink">{t("acct.data.body")}</p>
          <div><Button variant="secondary" onClick={exportAll}>{t("acct.export")}</Button></div>
          {note && <Inline tone={note.tone}>{t(note.key)}</Inline>}
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line py-4">
          <Button variant="danger" onClick={() => { setDeleting(true); setDelError(null); }}>{t("acct.del")}</Button>
          <p className="min-w-0 flex-1 text-sm text-ink-muted">{t("acct.del.note")}</p>
        </div>
      </Card>

      {deleting && (
        <ConfirmDelete title={t("acct.del.title")} lead={t("acct.del.lead")} cta={t("acct.del.cta")} busy={busy} error={delError}
          points={[
            t("acct.del.p1"),
            fill(t("acct.del.p2"), { name: `⁨${a.group ?? ""}⁩`, n: a.students }),
            t("acct.del.p3"),
            fill(t("acct.del.p4"), { n: credits?.applies ? credits.total : 0 }),
          ]}
          note={t("acct.del.receipts")} onCancel={() => setDeleting(false)} onConfirm={remove} />
      )}
    </div>
  );
}
