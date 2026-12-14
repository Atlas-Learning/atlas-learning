"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, StatusPill, Toggle, buttonClass, type StatusTone } from "@/components/ui";
import { ActionError, Banner, Note, Section, SettingRow } from "@/components/school/kit";
import { api, type Integration, type RosterRun, type SetupState } from "@/lib/api";
import { fill, type DictKey } from "@/lib/i18n";
import type { CurriculumSettings, RosterWarnings, SchoolMailSettings, SsoStatus } from "@/lib/types";

/**
 * Console IT — maquettes v3 « ITMiseEnPlace », « ITConnexion », « ITAnnuaire », « ITNotifications »,
 * « ITDonnees » (écrans 37 à 42). Données et briques partagées par les pages /it, /it/sign-in,
 * /it/rosters et /it/notifications. Rien de neuf côté serveur, sauf le réglage IA (Q24).
 */

export type StepState = "todo" | "pending" | "done";
/** `blocked` : la dernière synchronisation s'est arrêtée (maquette « ITMiseEnPlaceErreur »). */
export type StepDisplay = StepState | "blocked";
const STEP_TONE: Record<StepDisplay, StatusTone> = { todo: "neutral", pending: "amber", blocked: "amber", done: "teal" };
const STEP_KEY: Record<StepDisplay, DictKey> = {
  todo: "it5.state.todo", pending: "it5.state.pending", blocked: "sch.it.state.blocked", done: "it5.state.done",
};

export function StepPill({ state }: { state: StepDisplay }) {
  const { t } = useLang();
  return <StatusPill tone={STEP_TONE[state]}>{t(STEP_KEY[state])}</StatusPill>;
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
  if (!sso || sso.providers.length === 0) return <Note className="pb-1">{t("it5.sso.none")}</Note>;
  return (
    <div>
      {sso.providers.map((p, i) => (
        <SettingRow
          key={p.key}
          first={i === 0}
          title={PROVIDER_NAME[p.key] ?? p.key}
          sub={p.issuer ? <>{t("it1.sso.issuer")} · <span data-ltr>{p.issuer}</span></> : undefined}
        >
          <StatusPill tone="teal">{t("sch.it.connected")}</StatusPill>
        </SettingRow>
      ))}
      <a href="/login" target="_blank" rel="noreferrer" className={buttonClass("text", "-ms-2")}>{t("it1.sso.test")}</a>
    </div>
  );
}

export function DomainsBody({ warnings }: { warnings: RosterWarnings | null }) {
  const { t } = useLang();
  const domains = warnings?.allowed_domains ?? [];
  return (
    <div>
      {domains.length > 0 ? (
        <ul>
          {domains.map((d, i) => (
            <li key={d} className={i > 0 ? "border-t border-line py-2.5" : "py-2.5"}>
              <span className="font-semibold text-ink" data-ltr>{d}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-1 text-ink">{t("it1.domains.none")}</p>
      )}
      <Note className="pb-1">{t("it5.domains.body")}</Note>
    </div>
  );
}

export function ParentsBody({ done, busy, onInvite }: { done: boolean; busy: boolean; onInvite: () => void }) {
  const { t } = useLang();
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 pb-1">
      <Note className="min-w-0 flex-[1_1_260px]">{t("it5.parents.body")}</Note>
      {!done && <Button variant="secondary" size="sm" disabled={busy} onClick={onInvite}>{t("it1.parents.invite")}</Button>}
    </div>
  );
}

/** Le bouton de synchronisation : l'action pleine de l'écran (en-tête de l'annuaire, étape 2 de la mise en place). */
export function SyncButton({ d, busy, onSync }: { d: ItData; busy: boolean; onSync: (force?: boolean) => void }) {
  const { t } = useLang();
  if (!d.integration?.integration?.provider) return null;
  return <Button disabled={busy} onClick={() => onSync(false)}>{busy ? t("it.syncing") : t("it.sync")}</Button>;
}

/** Source de roster : la source active est signalée, « Sync now » est la seule action pleine.
 * `syncInHeader` : le bouton vit dans l'en-tête de la page (écran Annuaire). */
export function RosterBody({ d, busy, onSync, failed, syncInHeader }: {
  d: ItData; busy: boolean; onSync: (force?: boolean) => void; failed?: boolean; syncInHeader?: boolean;
}) {
  const { t, lang } = useLang();
  const provider = d.integration?.integration?.provider;
  const status = d.integration?.integration?.status;
  const warnings = d.warnings?.warnings ?? [];
  const pending = d.runs.find((r) => r.status === "blocked")?.pending_deactivations;
  const state = failed ? null : !d.warnings?.last_run ? t("it.noruns") : warnings.length === 0 ? t("it1.roster.ok") : null;
  return (
    <div>
      {/* H19 (retours test 2026-12) : la source n'est pas un choix cliquable — Atlas la branche ;
          sans source, les classes sont gérées à la main et « Sync now » n'a pas de sens. */}
      <SettingRow
        first
        title={provider ? (ROSTER_SOURCES.find((x) => x.key === provider)?.label ?? provider) : t("it1.roster.manual")}
        sub={(
          <>
            {provider && <>{t("it1.roster.connected")} {ROSTER_SOURCES.find((x) => x.key === provider)?.label ?? provider}. </>}
            {fill(t("it1.roster.available"), { list: ROSTER_SOURCES.filter((x) => x.key !== provider).map((x) => x.label).join(", ") })}
          </>
        )}
      >
        {provider && !syncInHeader && <SyncButton d={d} busy={busy} onSync={onSync} />}
      </SettingRow>
      {failed && <ActionError className="my-2">{t("it.syncerror")}</ActionError>}
      {(d.warnings?.last_run || (provider && state)) && (
        <p className="border-t border-line py-2.5 text-sm tabular-nums text-ink-muted">
          {d.warnings?.last_run && fill(t("it1.roster.last"), {
            when: new Date(d.warnings.last_run.started_at ?? Date.now()).toLocaleString(lang === "ar" ? "ar-u-nu-latn" : "en-GB", { dateStyle: "medium", timeStyle: "short" }),
            created: d.warnings.last_run.created,
            updated: d.warnings.last_run.updated,
          })}
          {d.warnings?.last_run && provider && state ? " · " : ""}
          {provider && state}
        </p>
      )}
      {warnings.length > 0 && (
        <ul>
          {warnings.map((w) => (
            <li key={w.kind} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line py-2.5 text-ink">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-progress" aria-hidden />
              <span className="min-w-0 flex-[1_1_240px]">{fill(t(`it1.warn.${w.kind}` as DictKey), { n: w.count })}</span>
              {(w.kind === "sync_blocked" || w.kind === "sync_errors") && <StatusPill tone="amber">{t("it1.warn.blocking")}</StatusPill>}
              <span className="font-semibold text-action">
                {w.kind === "classes_without_grade" && w.classes?.[0] ? (
                  <Link href={`/admin/${w.classes[0].school_id}/classes`} className={buttonClass("text")}>{t("it1.warn.fix.set_grade")}</Link>
                ) : w.kind === "sync_errors" ? (
                  <Button variant="text" onClick={() => onSync(false)} disabled={busy}>{t("it1.warn.fix.retry_sync")}</Button>
                ) : (
                  <span className="text-sm font-normal text-ink-muted">{t(`it1.warn.fix.${w.action}` as DictKey)}</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {status === "blocked" && (
        <Banner
          alert
          className="my-2"
          action={<Button variant="secondary" size="sm" disabled={busy} onClick={() => onSync(true)}>{t("it.blocked.approve")}</Button>}
        >
          <p className="font-semibold">{t("it.blocked.title")}</p>
          <p>{fill(t("it.blocked.body"), { n: pending ?? "?" })}</p>
        </Banner>
      )}
    </div>
  );
}

/** Une carte de page IT : titre, pastille d'état à droite, contenu. */
export function ItCard({ title, sub, state, pill, children }: { title: string; sub?: string; state?: StepDisplay; pill?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Section title={title} sub={sub} aside={pill ?? (state && <StepPill state={state} />)}>
      {children}
    </Section>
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
export function SchoolToggles({ field, label, onSaved }: { field: "family_mail_enabled" | "ai_import_enabled"; label: string; onSaved?: () => void }) {
  const { t } = useLang();
  const [schools, setSchools] = useAdminSchools();
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState(false);
  // retours test 4 : « Saved » à côté du réglage modifié (école), pas sous la dernière ligne
  const [saved, setSaved] = useState<string | null>(null);
  if (!schools) return null;
  if (schools.length === 0) return <Note className="pb-1">{t("it5.noschool")}</Note>;
  async function toggle(s: SchoolMailSettings, next: boolean) {
    setSaving(s.id);
    setError(false);
    setSaved(null);
    try {
      const r = await api.schoolSettingsPatch(s.id, { [field]: next } as Record<string, never>);
      setSchools((all) => (all ?? []).map((x) => (x.id === s.id ? { ...x, [field]: (r as unknown as Record<string, unknown>)[field] as boolean } : x)));
      setSaved(s.id);
      onSaved?.();   // retours test 5 : le journal se met à jour sans recharger la page
    } catch {
      setError(true);
    } finally {
      setSaving(null);
    }
  }
  return (
    <div>
      {/* Erreur d'enregistrement (etats.md, 41) : bandeau, le réglage reste tel qu'il était. */}
      {error && <ActionError className="mb-1">{t("mail.error")}</ActionError>}
      {schools.map((s, i) => (
        <SettingRow key={s.id} first={i === 0} title={s.name}>
          <span className="inline-flex items-center gap-3">
            {saved === s.id && <span className="text-sm font-semibold text-mastered-text" role="status">{t("mail.saved")}</span>}
            <Toggle checked={!!s[field]} disabled={saving === s.id} label={`${label} · ${s.name}`} onChange={(v) => toggle(s, v)} />
          </span>
        </SettingRow>
      ))}
    </div>
  );
}
