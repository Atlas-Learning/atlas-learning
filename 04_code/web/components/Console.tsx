"use client";

import { instant } from "@/lib/format";

import { useState } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { Button, SHOW_FIRST, ShowAll, StatusPill } from "@/components/ui";
import { Fact, INPUT, Inline, Panel, Row, Rows } from "@/components/atlas/kit";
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
    <span className="inline-flex items-center gap-1">
      <code className="rounded-xl bg-unmeasured px-2.5 py-1 text-sm font-semibold tabular-nums text-ink" data-ltr>{value}</code>
      <button
        type="button"
        onClick={() => { navigator.clipboard?.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
        className="inline-flex min-h-[44px] items-center px-2 text-[15px] font-semibold text-action hover:underline"
      >
        {copied ? t("console.copied") : t("console.copy")}
      </button>
    </span>
  );
}

/** Carte de la console : carte blanche à titre (brique commune de l'espace). */
export function Card({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return <Panel title={title} action={action}><div className="pb-1.5">{children}</div></Panel>;
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <Fact label={label}>{children}</Fact>;
}

/** Lien d'une ligne de la console (organisation, école, personne). */
export const ROW_LINK = "font-semibold text-action hover:underline";

export function HistoryList({ rows }: { rows: ConsoleHistory[] }) {
  const { t, lang } = useLang();
  const [all, setAll] = useState(false);
  if (rows.length === 0) return <p className="text-ink-muted">{t("it.noaudit")}</p>;
  const shown = all ? rows : rows.slice(0, SHOW_FIRST);
  const fmt = (iso: string | null) =>
    iso ? instant(iso).toLocaleString(lang === "ar" ? "ar-u-nu-latn" : "en-GB", { dateStyle: "medium", timeStyle: "short" }) : "";
  return (
    <>
      <Rows>
        {shown.map((e) => (
          <Row key={e.id}>
            <div className="min-w-0 flex-1">
              <p className="text-ink">
                {AUDIT_TEXT[e.action] ? t(AUDIT_TEXT[e.action]) : <>{t("audit.other")} · <code className="text-sm text-ink-muted" data-ltr>{e.action}</code></>}
              </p>
              <p className="text-sm tabular-nums text-ink-muted">{fmt(e.created_at)}</p>
            </div>
          </Row>
        ))}
      </Rows>
      {rows.length > SHOW_FIRST && <ShowAll className="!px-0" total={rows.length} expanded={all} onToggle={() => setAll((v) => !v)} />}
    </>
  );
}

/** Rôles (d'une organisation, d'une école ou d'une personne), avec « Remove » quand c'est permis.
 * Le retrait passe par le dialogue danger (etats.md, ligne 58). */
export function MembershipList({ rows, show, onChanged }: { rows: ConsoleMembership[]; show: "person" | "scope"; onChanged: () => void }) {
  const { t } = useLang();
  const confirm = useConfirm();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (rows.length === 0) return <p className="text-ink-muted">{t("console.none")}</p>;
  async function revoke(m: ConsoleMembership) {
    if (!(await confirm({ body: t("console.revoke.confirm"), danger: true, confirmLabel: t("console.revoke") }))) return;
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
      <Rows>
        {rows.map((m) => (
          <Row key={m.id}>
            <span className="flex min-w-0 flex-[1_1_200px] flex-wrap items-center gap-2">
              {show === "person" && m.person ? (
                <Link href={`/console/u/${m.person.id}`} className={`${ROW_LINK} break-all`} data-ltr>{m.person.email}</Link>
              ) : (
                <span className="font-semibold text-ink">
                  {m.school ? <Link href={`/console/s/${m.school.id}`} className={ROW_LINK}>{m.school.name}</Link>
                    : m.organization ? <Link href={`/console/o/${m.organization.id}`} className={ROW_LINK}>{m.organization.name}</Link>
                    : t("console.global")}
                </span>
              )}
              {m.person && !m.person.is_active && <StatusPill>{t("console.locked")}</StatusPill>}
            </span>
            <span className="flex flex-wrap items-center gap-1">
              <StatusPill tone="navy">{roleLabel(t, m.role)}{m.grades.length > 0 ? ` · ${t("usage.grade")} ${m.grades.join(", ")}` : ""}</StatusPill>
              {m.revocable && (
                <button type="button" disabled={busy !== null} onClick={() => revoke(m)}
                  className="inline-flex min-h-[44px] items-center px-2 text-[15px] font-semibold text-danger hover:underline disabled:text-ink-muted">
                  {t("console.revoke")}
                </button>
              )}
            </span>
          </Row>
        ))}
      </Rows>
      {error && <p className="mt-2"><Inline tone="error">{error}</Inline></p>}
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
  return (
    <form onSubmit={submit} className="mt-2 border-t border-line pt-3">
      <p className="mb-2 font-semibold text-ink">{t("console.grant.title")}</p>
      <div className="flex flex-wrap gap-3">
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("login.email")}
          aria-label={t("login.email")} className={`${INPUT} !w-auto min-w-[12rem] flex-1`} data-ltr />
        <select value={role} onChange={(e) => setRole(e.target.value)} aria-label={t("console.role")} className={`${INPUT} !w-auto max-w-full`}>
          {roles.map((r) => <option key={r} value={r}>{roleLabel(t, r)}</option>)}
        </select>
        {role === "dept_lead" && (
          <input value={grades} onChange={(e) => setGrades(e.target.value)} placeholder={t("console.grades")} aria-label={t("console.grades")}
            className={`${INPUT} !w-32`} data-ltr />
        )}
        <Button type="submit" variant="secondary" disabled={busy || !email}>{t("console.grant")}</Button>
      </div>
      <p className="mt-2 text-sm text-ink-muted">{t("console.grant.note")}</p>
      {error && <p className="mt-2"><Inline tone="error">{error}</Inline></p>}
    </form>
  );
}
