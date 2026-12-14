"use client";

import { instant } from "@/lib/format";

import { useState } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { Button, SHOW_FIRST, ShowAll, StatusPill } from "@/components/ui";
import { api, ApiError, type ConsoleHistory, type ConsoleMembership } from "@/lib/api";
import { AUDIT_TEXT } from "@/lib/audit";
import type { DictKey } from "@/lib/i18n";

/**
 * F2b · Briques de la console d'administration des comptes (super admin) : identifiant court
 * copiable (lien avec le CRM), historique en phrases, rôles avec retrait, formulaire d'attribution.
 */

export function roleLabel(t: (k: DictKey) => string, role: string) {
  const key = `persona.${role}` as DictKey;
  const v = t(key);
  return v === key ? role : v;
}

export function stageLabel(t: (k: DictKey) => string, stage: string) {
  const k = `usage.stage.${stage}` as DictKey;
  const v = t(k);
  return v === k ? stage : v;
}

export function ShortId({ value }: { value: string }) {
  const { t } = useLang();
  const [copied, setCopied] = useState(false);
  return (
    <span className="inline-flex items-center gap-2">
      <code className="rounded-lg bg-sand-100 px-2 py-0.5 text-sm font-semibold tabular-nums text-sand-800" data-ltr>{value}</code>
      <button
        type="button"
        onClick={() => { navigator.clipboard?.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
        className="text-sm font-semibold text-brand-600 hover:underline"
      >
        {copied ? t("console.copied") : t("console.copy")}
      </button>
    </span>
  );
}

export function Card({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <h2 className="text-lg font-semibold text-sand-800">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 border-t border-sand-200 py-3 first:border-0">
      <dt className="text-[15px] text-sand-500">{label}</dt>
      <dd className="text-end text-[15px] font-semibold text-sand-800">{children}</dd>
    </div>
  );
}

export function HistoryList({ rows }: { rows: ConsoleHistory[] }) {
  const { t, lang } = useLang();
  const [all, setAll] = useState(false);
  if (rows.length === 0) return <p className="text-[15px] text-sand-500">{t("it.noaudit")}</p>;
  const shown = all ? rows : rows.slice(0, SHOW_FIRST);
  const fmt = (iso: string | null) =>
    iso ? instant(iso).toLocaleString(lang === "ar" ? "ar-u-nu-latn" : "en-GB", { dateStyle: "medium", timeStyle: "short" }) : "";
  return (
    <>
      <ul>
        {shown.map((e) => (
          <li key={e.id} className="flex flex-wrap justify-between gap-3 border-t border-sand-200 py-2.5 text-[15px] first:border-0">
            <span className="text-sand-800">
              {AUDIT_TEXT[e.action] ? t(AUDIT_TEXT[e.action]) : <>{t("audit.other")} · <code className="text-sm text-sand-500" data-ltr>{e.action}</code></>}
            </span>
            <span className="tabular-nums text-sand-500">{fmt(e.created_at)}</span>
          </li>
        ))}
      </ul>
      {rows.length > SHOW_FIRST && <ShowAll className="mt-3" total={rows.length} expanded={all} onToggle={() => setAll((v) => !v)} />}
    </>
  );
}

/** Rôles (d'une organisation, d'une école ou d'une personne), avec « Remove » quand c'est permis. */
export function MembershipList({ rows, show, onChanged }: { rows: ConsoleMembership[]; show: "person" | "scope"; onChanged: () => void }) {
  const { t } = useLang();
  const confirm = useConfirm();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (rows.length === 0) return <p className="text-[15px] text-sand-500">{t("console.none")}</p>;
  async function revoke(m: ConsoleMembership) {
    if (!(await confirm({ body: t("console.revoke.confirm"), danger: true }))) return;
    setBusy(m.id); setError(null);
    try {
      await api.consoleRevoke(m.id);
      onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.detail : (e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  return (
    <>
      <ul>
        {rows.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-3 border-t border-sand-200 py-3 text-[15px] first:border-0">
            <span className="min-w-0 flex-1">
              {show === "person" && m.person ? (
                <Link href={`/console/u/${m.person.id}`} className="font-semibold text-brand-600 hover:underline" data-ltr>{m.person.email}</Link>
              ) : (
                <span className="font-semibold text-sand-800">
                  {m.school ? <Link href={`/console/s/${m.school.id}`} className="text-brand-600 hover:underline">{m.school.name}</Link>
                    : m.organization ? <Link href={`/console/o/${m.organization.id}`} className="text-brand-600 hover:underline">{m.organization.name}</Link>
                    : t("console.global")}
                </span>
              )}
              {m.person && !m.person.is_active && <StatusPill className="ms-2">{t("console.locked")}</StatusPill>}
            </span>
            <StatusPill tone="navy">{roleLabel(t, m.role)}{m.grades.length > 0 ? ` · ${t("usage.grade")} ${m.grades.join(", ")}` : ""}</StatusPill>
            {m.revocable && <Button variant="text" disabled={busy !== null} onClick={() => revoke(m)}>{t("console.revoke")}</Button>}
          </li>
        ))}
      </ul>
      {error && <p className="mt-2 text-[15px] text-gold-700" role="alert">{error}</p>}
    </>
  );
}

/** Attribuer un rôle client par e-mail (le compte est créé s'il n'existe pas). */
export function GrantForm({ roles, organizationId, schoolId, onDone }: {
  roles: string[]; organizationId?: string; schoolId?: string; onDone: () => void;
}) {
  const { t } = useLang();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState(roles[0]);
  const [grades, setGrades] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      await api.consoleGrant({
        email, role,
        organization_id: role === "it_admin" || role === "group_admin" ? organizationId : undefined,
        school_id: role === "ped_admin" || role === "dept_lead" ? schoolId : undefined,
        grades: role === "dept_lead" ? grades.split(/[ ,]+/).filter(Boolean).map(Number) : undefined,
      });
      setEmail(""); setGrades("");
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : (err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const INPUT = "min-h-[44px] rounded-xl border border-sand-300 bg-white px-3 text-[15px] outline-none focus:border-brand-600";
  return (
    <form onSubmit={submit} className="mt-4 border-t border-sand-200 pt-4">
      <p className="mb-2 text-[15px] font-semibold text-sand-800">{t("console.grant.title")}</p>
      <div className="flex flex-wrap gap-3">
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("login.email")}
          aria-label={t("login.email")} className={`${INPUT} min-w-[16rem] flex-1`} data-ltr />
        <select value={role} onChange={(e) => setRole(e.target.value)} aria-label={t("console.role")} className={INPUT}>
          {roles.map((r) => <option key={r} value={r}>{roleLabel(t, r)}</option>)}
        </select>
        {role === "dept_lead" && (
          <input value={grades} onChange={(e) => setGrades(e.target.value)} placeholder={t("console.grades")} aria-label={t("console.grades")}
            className={`${INPUT} w-32`} data-ltr />
        )}
        <Button type="submit" variant="secondary" disabled={busy || !email}>{t("console.grant")}</Button>
      </div>
      <p className="mt-2 text-sm text-sand-500">{t("console.grant.note")}</p>
      {error && <p className="mt-2 text-[15px] text-gold-700" role="alert">{error}</p>}
    </form>
  );
}
