"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { BackLink } from "@/components/BackLink";
import { useLang } from "@/components/LanguageProvider";
import { Button, EmptyState, Loading, PageHeader, buttonClass, cx } from "@/components/ui";
import { Dalil } from "@/components/ds/Dalil";
import { Icon } from "@/components/ds/Icon";
import { INPUT, Inline, TEXTAREA } from "@/components/atlas/kit";
import { api, ApiError } from "@/lib/api";
import { type DictKey } from "@/lib/i18n";
import type { Account } from "@/lib/types";

const ROLES = ["teacher", "coordinator", "leadership", "it", "other"] as const;
const GETS: [DictKey, DictKey][] = [["sch.g1", "sch.g1.b"], ["sch.g2", "sch.g2.b"], ["sch.g3", "sch.g3.b"], ["sch.g4", "sch.g4.b"]];

/**
 * E3 · Atlas pour mon école (maquette `b2c/E3AtlasPourMonEcole`, états `EEtats`) : ce que l'école
 * obtient (rien de chiffré, aucune promesse d'efficacité : invariant 10), un formulaire qui arrive
 * à l'équipe Atlas, et l'invitation d'un collègue. La classe de l'enseignant ne change pas.
 */
export default function SchoolPage() {
  return <AppShell><SchoolView /></AppShell>;
}

function SchoolView() {
  const { t } = useLang();
  const [a, setA] = useState<Account | null>(null);
  const [denied, setDenied] = useState(false);
  const [name, setName] = useState("");
  const [role, setRole] = useState<(typeof ROLES)[number]>("teacher");
  const [email, setEmail] = useState("");
  const [more, setMore] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<DictKey | null>(null);
  const [invite, setInvite] = useState("");
  const [inviteNote, setInviteNote] = useState<{ tone: "ok" | "error"; key: DictKey } | null>(null);
  useEffect(() => { api.account().then((x) => { setA(x); setEmail(x.email); }).catch(() => setDenied(true)); }, []);
  if (denied) return <EmptyState title={t("acct.na.title")} body={t("acct.na.body")} />;
  if (!a) return <Loading label={t("common.loading")} />;

  const send = async () => {
    setBusy(true); setError(null);
    try { await api.schoolInterest({ school_name: name, role, email, note: more || undefined }); setSent(true); }
    catch (e) { setError(e instanceof ApiError && e.status === 429 ? "sch.err.often" : "sch.err"); }
    setBusy(false);
  };
  const sendInvite = async () => {
    setInviteNote(null);
    try { await api.inviteColleague(invite); setInvite(""); setInviteNote({ tone: "ok", key: "sch.invite.done" }); }
    catch (e) { setInviteNote({ tone: "error", key: e instanceof ApiError && e.status === 429 ? "sch.invite.often" : "sch.invite.err" }); }
  };

  return (
    <div className="flex flex-col gap-4">
      <BackLink href="/account">{t("acct.title")}</BackLink>
      <PageHeader guide="hello" eyebrow={t("sch.eyebrow")} title={t("sch.title")} />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section className="rounded-3xl border border-line bg-surface p-6">
          <h2 className="pb-3 font-display text-xl font-bold text-ink">{t("sch.gets")}</h2>
          <ul className="flex flex-col gap-4">
            {GETS.map(([k, b]) => (
              <li key={k} className="flex items-start gap-3">
                <Icon name="check" size={18} className="mt-1 shrink-0 text-action" />
                <span><span className="block font-semibold text-ink">{t(k)}</span><span className="block text-ink-muted">{t(b)}</span></span>
              </li>
            ))}
          </ul>
        </section>
        {sent ? (
          <section role="status" className="flex flex-col gap-3 rounded-3xl border border-line bg-surface p-6">
            <div className="flex items-center gap-3">
              <Dalil pose="hello" size={64} />
              <h2 className="text-balance font-display text-xl font-bold text-ink">{t("sch.sent")}</h2>
            </div>
            <p className="text-ink">{t("sch.sent.body").split("{email}").map((part, i) => <span key={i}>{i > 0 && <bdi dir="ltr">{email}</bdi>}{part}</span>)}</p>
            <Link href="/" className={buttonClass("secondary", "w-full")}>{t("sch.sent.back")}</Link>
          </section>
        ) : (
          <section className="flex flex-col gap-3.5 rounded-3xl border border-line bg-surface p-6">
            <h2 className="font-display text-xl font-bold text-ink">{t("sch.form")}</h2>
            <label className="flex flex-col gap-1.5 font-semibold text-ink">{t("sch.name")}
              <input className={cx(INPUT, "font-normal")} value={name} maxLength={120} placeholder={t("sch.name.ph")} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1.5 font-semibold text-ink">{t("sch.role")}
              <select className={cx(INPUT, "font-normal")} value={role} onChange={(e) => setRole(e.target.value as (typeof ROLES)[number])}>
                {ROLES.map((r) => <option key={r} value={r}>{t(`sch.role.${r}` as DictKey)}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 font-semibold text-ink">{t("sch.email")}
              <input type="email" dir="ltr" className={cx(INPUT, "font-normal rtl:text-right")} value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1.5 font-semibold text-ink">{t("sch.more")}
              <textarea className={cx(TEXTAREA, "min-h-[88px] font-normal")} value={more} maxLength={600} placeholder={t("sch.more.ph")} onChange={(e) => setMore(e.target.value)} />
            </label>
            {error && <Inline tone="error">{t(error)}</Inline>}
            <div><Button disabled={busy || !name.trim() || !email.includes("@")} onClick={send}>{t("sch.send")}</Button></div>
            <p className="text-sm text-ink-muted">{t("sch.note")}</p>
          </section>
        )}
      </div>
      <section className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-3xl border border-line bg-surface p-6">
        <div className="min-w-[240px] flex-1">
          <h2 className="font-display text-xl font-bold text-ink">{t("sch.invite")}</h2>
          <p className="text-ink-muted">{t("sch.invite.body")}</p>
        </div>
        <div className="flex min-w-[260px] flex-1 flex-wrap items-center gap-2.5">
          <input type="email" dir="ltr" aria-label={t("sch.invite.label")} className={cx(INPUT, "min-w-[200px] flex-1 rtl:text-right")} value={invite}
            placeholder="colleague@example.com" onChange={(e) => setInvite(e.target.value)} />
          <Button variant="secondary" disabled={!invite.includes("@")} onClick={sendInvite}>{t("sch.invite.cta")}</Button>
        </div>
        {inviteNote && <div className="w-full"><Inline tone={inviteNote.tone}>{t(inviteNote.key)}</Inline></div>}
      </section>
    </div>
  );
}
