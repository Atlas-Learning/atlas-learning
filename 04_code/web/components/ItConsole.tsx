"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, StatusPill, Toggle, cx, type StatusTone } from "@/components/ui";
import { api, type Integration, type RosterRun, type SetupState } from "@/lib/api";
import { fill, type DictKey } from "@/lib/i18n";
import type { CurriculumSettings, RosterWarnings, SchoolMailSettings, SsoStatus } from "@/lib/types";

/**
 * Console IT — refonte G5 (maquettes v2 « it-mise-en-place », « it-connexion », « it-rosters »,
 * « it-notifications »). Données et briques partagées par les pages /it, /it/sign-in,
 * /it/rosters et /it/notifications. Rien de neuf côté serveur, sauf le réglage IA (Q24).
 */

export type StepState = "todo" | "pending" | "done";
const STEP_TONE: Record<StepState, StatusTone> = { todo: "neutral", pending: "amber", done: "teal" };
const STEP_KEY: Record<StepState, DictKey> = { todo: "it5.state.todo", pending: "it5.state.pending", done: "it5.state.done" };

export function StepPill({ state }: { state: StepState }) {
  const { t } = useLang();
  return <StatusPill tone={STEP_TONE[state]} className="text-sm">{t(STEP_KEY[state])}</StatusPill>;
}

export const PROVIDER_NAME: Record<string, string> = {
  google: "Google",
  microsoft: "Microsoft Entra ID",
  uaepass: "UAE PASS",
  generic: "OIDC",
};

export const ROSTER_SOURCES = [
  { key: "google", label: "Google Classroom" },
  { key: "oneroster", label: "OneRoster API" },
  { key: "oneroster_csv", label: "OneRoster CSV" },
  { key: "wonde", label: "Wonde" },
];

export interface ItData {
  integration: Integration | null;
  runs: RosterRun[];
  setup: SetupState | null;
  curriculum: CurriculumSettings | null;
  sso: SsoStatus | null;
  warnings: RosterWarnings | null;
}

export function useItData() {
  const [data, setData] = useState<ItData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    const [integration, history, setup, curriculum, sso, warnings] = await Promise.all([
      api.adminIntegration(), api.rosteringRuns(), api.adminSetup(), api.adminCurriculum(), api.adminSso(), api.rosterWarnings(),
    ]);
    setData({ integration, runs: history.runs, setup, curriculum, sso, warnings });
  }, []);
  useEffect(() => {
    refresh().catch(() => setError("load"));
  }, [refresh]);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await refresh();
    } catch {
      setError("action");
    } finally {
      setBusy(false);
    }
  }
  return {
    data, error, busy, refresh,
    sync: (force = false) => run(() => api.rosteringSync(force)),
    inviteParents: () => run(() => api.parentsInvite()),
  };
}

/** Les quatre étapes de la mise en place, calculées une seule fois pour toutes les pages. */
export function stepStates(d: ItData) {
  const ssoOk = (d.sso?.providers.length ?? 0) > 0;
  const synced = !!d.integration?.integration?.last_sync_at;
  const roster: StepState = synced && !d.warnings?.blocking ? "done" : d.integration?.integration ? "pending" : "todo";
  const domainsOk = (d.warnings?.allowed_domains.length ?? 0) > 0;
  const parentsOk = d.setup?.steps.find((x) => x.key === "parents")?.done ?? false;
  const sso: StepState = ssoOk ? "done" : "todo";
  const domains: StepState = domainsOk ? "done" : "todo";
  const parents: StepState = parentsOk ? "done" : "todo";
  const nDone = [sso, roster, domains, parents].filter((s) => s === "done").length;
  return { sso, roster, domains, parents, nDone };
}

export function SsoBody({ sso }: { sso: SsoStatus | null }) {
  const { t } = useLang();
  if (!sso || sso.providers.length === 0) return <p className="text-[15px] text-sand-500">{t("it5.sso.none")}</p>;
  return (
    <div>
      <p className="text-[15px] text-sand-800">
        {fill(t("it1.sso.connected"), { p: sso.providers.map((p) => PROVIDER_NAME[p.key] ?? p.key).join(", ") })}
      </p>
      {sso.providers.some((p) => p.issuer) && (
        <ul className="mt-2 space-y-1 text-sm text-sand-500">
          {sso.providers.map((p) => p.issuer ? <li key={p.key}>{t("it1.sso.issuer")} · <span data-ltr>{p.issuer}</span></li> : null)}
        </ul>
      )}
      <a href="/login" target="_blank" rel="noreferrer" className="mt-3 inline-block text-[15px] font-semibold text-brand-600 hover:underline">
        {t("it1.sso.test")}
      </a>
    </div>
  );
}

export function DomainsBody({ warnings }: { warnings: RosterWarnings | null }) {
  const { t } = useLang();
  const domains = warnings?.allowed_domains ?? [];
  return (
    <div>
      {domains.length > 0 ? (
        <p className="text-[17px] font-semibold text-sand-800" data-ltr>{domains.join(", ")}</p>
      ) : (
        <p className="text-[15px] text-sand-500">{t("it1.domains.none")}</p>
      )}
      <p className="mt-2 text-[15px] text-sand-500">{t("it5.domains.body")}</p>
    </div>
  );
}

export function ParentsBody({ done, busy, onInvite }: { done: boolean; busy: boolean; onInvite: () => void }) {
  const { t } = useLang();
  return (
    <div>
      <p className="text-[15px] text-sand-500">{t("it5.parents.body")}</p>
      {!done && <Button variant="secondary" className="mt-4" disabled={busy} onClick={onInvite}>{t("it1.parents.invite")}</Button>}
    </div>
  );
}

/** Source de roster : la source active est signalée, « Sync now » est la seule action pleine. */
export function RosterBody({ d, busy, onSync, failed }: { d: ItData; busy: boolean; onSync: (force?: boolean) => void; failed?: boolean }) {
  const { t, lang } = useLang();
  const provider = d.integration?.integration?.provider;
  const status = d.integration?.integration?.status;
  const warnings = d.warnings?.warnings ?? [];
  const pending = d.runs.find((r) => r.status === "blocked")?.pending_deactivations;
  return (
    <div>
      {/* H19 (retours test 2026-12) : la source n'est pas un choix cliquable — Atlas la branche ;
          sans source, les classes sont gérées à la main et « Sync now » n'a pas de sens. */}
      {provider ? (
        <p className="text-[15px] text-sand-800">
          {t("it1.roster.connected")}{" "}
          <span className="font-semibold">{ROSTER_SOURCES.find((x) => x.key === provider)?.label ?? provider}</span>
        </p>
      ) : (
        <p className="text-[15px] text-sand-800">{t("it1.roster.manual")}</p>
      )}
      <p className="mt-1 text-sm text-sand-500">
        {fill(t("it1.roster.available"), { list: ROSTER_SOURCES.filter((x) => x.key !== provider).map((x) => x.label).join(", ") })}
      </p>
      {provider && (
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <Button disabled={busy} onClick={() => onSync(false)}>{busy ? t("it.syncing") : t("it.sync")}</Button>
          {failed ? (
            <p className="text-[15px] font-semibold text-gold-700" role="alert">{t("it.syncerror")}</p>
          ) : !d.warnings?.last_run ? (
            <p className="text-[15px] text-sand-500">{t("it.noruns")}</p>
          ) : warnings.length === 0 ? (
            <p className="text-[15px] text-sand-500">{t("it1.roster.ok")}</p>
          ) : null}
        </div>
      )}
      {d.warnings?.last_run && (
        <p className="mt-3 text-sm tabular-nums text-sand-500">
          {fill(t("it1.roster.last"), {
            when: new Date(d.warnings.last_run.started_at ?? Date.now()).toLocaleString(lang === "ar" ? "ar-u-nu-latn" : "en-GB", { dateStyle: "medium", timeStyle: "short" }),
            created: d.warnings.last_run.created,
            updated: d.warnings.last_run.updated,
          })}
        </p>
      )}
      {warnings.length > 0 && (
        <ul className="mt-4 divide-y divide-sand-200 border-t border-sand-200">
          {warnings.map((w) => (
            <li key={w.kind} className="flex flex-wrap items-center gap-3 py-3 text-[15px] text-sand-800">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-gold-400" aria-hidden />
              <span>{fill(t(`it1.warn.${w.kind}` as DictKey), { n: w.count })}</span>
              {(w.kind === "sync_blocked" || w.kind === "sync_errors") && <StatusPill tone="amber">{t("it1.warn.blocking")}</StatusPill>}
              <span className="ms-auto text-[15px] font-semibold text-brand-600">
                {w.kind === "classes_without_grade" && w.classes?.[0] ? (
                  <Link href={`/admin/${w.classes[0].school_id}/classes`} className="hover:underline">{t("it1.warn.fix.set_grade")}</Link>
                ) : w.kind === "sync_errors" ? (
                  <button onClick={() => onSync(false)} disabled={busy} className="hover:underline">{t("it1.warn.fix.retry_sync")}</button>
                ) : (
                  t(`it1.warn.fix.${w.action}` as DictKey)
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {status === "blocked" && (
        <div className="mt-4 rounded-xl bg-gold-50 p-4">
          <p className="text-[15px] font-semibold text-gold-700">{t("it.blocked.title")}</p>
          <p className="mt-1 text-[15px] text-sand-800">{fill(t("it.blocked.body"), { n: pending ?? "?" })}</p>
          <Button variant="secondary" className="mt-3" disabled={busy} onClick={() => onSync(true)}>{t("it.blocked.approve")}</Button>
        </div>
      )}
    </div>
  );
}

/** Une carte de page IT : titre, pastille d'état à droite, contenu. */
export function ItCard({ title, state, pill, children }: { title: string; state?: StepState; pill?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
      <div className="mb-3 flex items-start justify-between gap-4">
        <h2 className="text-lg font-semibold text-sand-800">{title}</h2>
        {pill ?? (state && <StepPill state={state} />)}
      </div>
      {children}
    </section>
  );
}

/** Écoles administrées (réglages par école : messages, IA). */
export function useAdminSchools() {
  const [schools, setSchools] = useState<SchoolMailSettings[] | null>(null);
  useEffect(() => {
    api.adminSchools().then((r) => setSchools(r.schools)).catch(() => setSchools([]));
  }, []);
  return [schools, setSchools] as const;
}

/** Réglage booléen par école, en interrupteur (message famille D4, import IA Q24). */
export function SchoolToggles({ field, label }: { field: "family_mail_enabled" | "ai_import_enabled"; label: string }) {
  const { t } = useLang();
  const [schools, setSchools] = useAdminSchools();
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [saved, setSaved] = useState(false);
  if (!schools) return null;
  if (schools.length === 0) return <p className="text-[15px] text-sand-500">{t("it5.noschool")}</p>;
  async function toggle(s: SchoolMailSettings, next: boolean) {
    setSaving(s.id);
    setError(false);
    setSaved(false);
    try {
      const r = await api.schoolSettingsPatch(s.id, { [field]: next } as Record<string, never>);
      setSchools((all) => (all ?? []).map((x) => (x.id === s.id ? { ...x, [field]: (r as unknown as Record<string, unknown>)[field] as boolean } : x)));
      setSaved(true);
    } catch {
      setError(true);
    } finally {
      setSaving(null);
    }
  }
  return (
    <div>
      <table className="w-full text-[15px]">
        <thead>
          <tr className="text-sm text-sand-500">
            <th className="py-2 text-start font-semibold">{t("group.col.school")}</th>
            <th className="py-2 text-end font-semibold">{label}</th>
          </tr>
        </thead>
        <tbody>
          {schools.map((s) => (
            <tr key={s.id} className="border-t border-sand-200">
              <td className="py-2 font-semibold text-sand-800">{s.name}</td>
              <td className="py-2 text-end">
                <span className="inline-flex justify-end">
                  <Toggle checked={!!s[field]} disabled={saving === s.id} label={`${label} · ${s.name}`} onChange={(v) => toggle(s, v)} />
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {error && <p className="mt-3 text-[15px] text-gold-700" role="alert">{t("mail.error")}</p>}
      {/* retours test 3 : l'interrupteur dit qu'il a bien enregistré */}
      <p className="mt-3 text-[15px] text-teal-700" role="status">{saved ? t("mail.saved") : ""}</p>
    </div>
  );
}
