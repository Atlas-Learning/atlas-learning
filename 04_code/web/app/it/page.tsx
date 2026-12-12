"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, Card, Chip, Loading, SectionTitle, cx } from "@/components/ui";
import { api, type AuditEntry, type Integration, type RosterRun, type SetupState } from "@/lib/api";
import type { CurriculumSettings, RosterWarnings, SchoolMailSettings, SsoStatus } from "@/lib/types";
import { fill, type DictKey } from "@/lib/i18n";

const STEP_LABEL: Record<string, DictKey> = {
  connect: "it.step.connect",
  sync: "it.step.sync",
  verify: "it.step.verify",
  parents: "it.step.parents",
};

/**
 * I1 · SSO et roster (refonte D5). Quatre étapes : OIDC, source de roster (avertissements
 * actionnables), domaines autorisés, accès parents (invitations, message famille mensuel D4).
 * Puis les réglages existants : curriculum (lecture), message hebdomadaire, historique.
 * Les données et la conformité sont sur /it/data (I2).
 */
export default function ITPage() {
  return (
    <AppShell narrow>
      <ITView />
    </AppShell>
  );
}

const STATUS_STYLE: Record<string, string> = {
  connected: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  pending: "bg-amber-50 text-amber-800 ring-amber-200",
  error: "bg-rose-50 text-rose-800 ring-rose-200",
  over_capacity: "bg-rose-50 text-rose-800 ring-rose-200",
  blocked: "bg-amber-50 text-amber-800 ring-amber-200",
};

const STATUS_KEY: Record<string, DictKey> = {
  pending: "it.status.pending",
  connected: "it.status.connected",
  error: "it.status.error",
  over_capacity: "it.status.over",
  blocked: "it.status.blocked",
};

// Libellés des frameworks : noms servis par la table (refonte C1), repli sur les clés
// historiques traduites pour les anciens payloads.
const FRAMEWORK_KEY: Record<string, DictKey> = {
  ATLAS: "curriculum.fw.atlas",
  CCSS_M: "curriculum.fw.ccssm",
  UK_NC: "curriculum.fw.uknc",
  MOE_UAE: "curriculum.fw.moe",
};

function frameworkName(cur: CurriculumSettings, key: string, lang: string, t: (k: DictKey) => string): string {
  const fw = cur.frameworks?.find((f) => f.key === key);
  if (fw) return lang === "ar" ? fw.name_ar : fw.name_en;
  return FRAMEWORK_KEY[key] ? t(FRAMEWORK_KEY[key]) : key;
}

function ITView() {
  const { t, lang } = useLang();
  const me = useMe();
  // Q14 : le framework affiché se règle côté Atlas ; l'école le lit sans le modifier.
  const canSetCurriculum = me?.roles.includes("super_admin") ?? false;
  const [data, setData] = useState<Integration | null>(null);
  const [runs, setRuns] = useState<RosterRun[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [setup, setSetup] = useState<SetupState | null>(null);
  const [curriculum, setCurriculum] = useState<CurriculumSettings | null>(null);
  const [sso, setSso] = useState<SsoStatus | null>(null);
  const [warnings, setWarnings] = useState<RosterWarnings | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [curError, setCurError] = useState<string | null>(null);

  async function refresh() {
    const [integ, history, log, st, cur, ss, warn] = await Promise.all([
      api.adminIntegration(), api.rosteringRuns(), api.adminAudit(), api.adminSetup(),
      api.adminCurriculum(), api.adminSso(), api.rosterWarnings(),
    ]);
    setSso(ss);
    setWarnings(warn);
    setData(integ);
    setRuns(history.runs);
    setAudit(log.entries);
    setSetup(st);
    setCurriculum(cur);
  }

  async function setCurriculumView(view: string) {
    setBusy(true);
    setCurError(null);
    try {
      await api.adminSetCurriculum(view);
      setCurriculum(await api.adminCurriculum());
    } catch {
      setCurError(t("curriculum.error"));
    } finally {
      setBusy(false);
    }
  }

  async function inviteParents() {
    setBusy(true);
    try {
      await api.parentsInvite();
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    refresh().catch(() => setError(t("it.loaderror"))).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function sync(force = false) {
    setBusy(true);
    setError(null);
    try {
      await api.rosteringSync(force);
      await refresh();
    } catch {
      setError(t("it.syncerror"));
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Loading label={t("common.loading")} />;

  const fmt = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString(lang === "ar" ? "ar" : "en-GB") : t("it.never");
  const status = data?.integration?.status ?? "pending";

  const ssoOk = (sso?.providers.length ?? 0) > 0;
  const rosterOk = !!data?.integration?.last_sync_at && !warnings?.blocking;
  const domainsOk = (warnings?.allowed_domains.length ?? 0) > 0;
  const parentsOk = setup?.steps.find((x) => x.key === "parents")?.done ?? false;
  const nDone = [ssoOk, rosterOk, domainsOk, parentsOk].filter(Boolean).length;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-sand-500">
            {data?.organization.name ? `${data.organization.name} · ` : ""}
            {t("it1.eyebrow")}
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-sand-800">{t("it1.title")}</h1>
          <p className="tabular-nums mt-1 text-sm text-sand-500">{fill(t("it1.progress"), { n: nDone })}</p>
        </div>
        <Link href="/it/data" className="text-sm font-medium text-brand-700 hover:underline">
          {t("it1.data")} <span className="rtl-flip inline-block" aria-hidden>→</span>
        </Link>
      </header>

      {/* 1 · SSO */}
      <Step n={1} done={ssoOk} title={t("it1.sso.title")}>
        {ssoOk ? (
          <>
            <p className="text-sm text-sand-600">
              {fill(t("it1.sso.connected"), { p: sso!.providers.map((p) => PROVIDER_NAME[p.key] ?? p.key).join(", ") })}
            </p>
            <ul className="mt-2 space-y-1 text-xs text-sand-500">
              {sso!.providers.map((p) =>
                p.issuer ? (
                  <li key={p.key}>
                    {t("it1.sso.issuer")} · <span data-ltr>{p.issuer}</span>
                  </li>
                ) : null,
              )}
            </ul>
            <a href="/login" target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-medium text-brand-700 hover:underline">
              {t("it1.sso.test")} ↗
            </a>
          </>
        ) : (
          <p className="text-sm text-sand-600">{t("it1.sso.none")}</p>
        )}
      </Step>

      {/* 2 · Source de roster (+ avertissements actionnables) */}
      <Step n={2} done={rosterOk} title={t("it1.roster.title")}>
        <div className="flex flex-wrap items-center gap-2">
          {ROSTER_SOURCES.map((src) => (
            <Chip
              key={src.key}
              className={cx(
                data?.integration?.provider === src.key ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-sand-600 ring-sand-200",
              )}
            >
              {src.label}
            </Chip>
          ))}
          <Chip className={`ms-auto shrink-0 ${STATUS_STYLE[status] ?? STATUS_STYLE.pending}`}>
            {t(STATUS_KEY[status] ?? "it.status.pending")}
          </Chip>
        </div>
        {warnings?.last_run && (
          <p className="tabular-nums mt-3 text-xs text-sand-500">
            {fill(t("it1.roster.last"), {
              when: fmt(warnings.last_run.started_at),
              created: warnings.last_run.created,
              updated: warnings.last_run.updated,
            })}
            {" · "}
            {t("it.seats")}{" "}
            {data?.organization.seats != null
              ? `${data.organization.seats_used} / ${data.organization.seats}`
              : String(data?.organization.seats_used ?? 0)}
          </p>
        )}
        {warnings && warnings.warnings.length > 0 ? (
          <ul className="mt-3 space-y-2">
            {warnings.warnings.map((w) => (
              <li
                key={w.kind}
                className="flex flex-wrap items-center gap-2 rounded-xl border border-gold-200 bg-gold-50 px-3 py-2 text-sm text-sand-800"
              >
                <span>{fill(t(`it1.warn.${w.kind}` as DictKey), { n: w.count })}</span>
                {(w.kind === "sync_blocked" || w.kind === "sync_errors") && (
                  <Chip className="bg-white text-gold-700 ring-gold-300">{t("it1.warn.blocking")}</Chip>
                )}
                <span className="ms-auto text-xs font-medium text-brand-700">
                  {w.kind === "classes_without_grade" && w.classes?.[0] ? (
                    <Link href={`/admin/${w.classes[0].school_id}/classes`} className="hover:underline">
                      {t("it1.warn.fix.set_grade")}
                    </Link>
                  ) : w.kind === "sync_errors" ? (
                    <button onClick={() => sync(false)} disabled={busy} className="hover:underline">
                      {t("it1.warn.fix.retry_sync")}
                    </button>
                  ) : (
                    t(`it1.warn.fix.${w.action}` as DictKey)
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-teal-700">{t("it1.roster.ok")}</p>
        )}

        {data?.integration?.last_error && (
          <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700" data-ltr>
            {data.integration.last_error}
          </p>
        )}
        {error && <p className="mt-3 text-sm text-danger">{error}</p>}

        {status === "blocked" && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <p className="text-sm font-medium text-amber-900">{t("it.blocked.title")}</p>
            <p className="mt-1 text-sm text-amber-800">
              {t("it.blocked.body").replace(
                "{n}",
                String(runs.find((r) => r.status === "blocked")?.pending_deactivations ?? "?"),
              )}
            </p>
            <Button onClick={() => sync(true)} disabled={busy} className="mt-3 bg-rose-600 text-white hover:bg-rose-700">
              {t("it.blocked.approve")}
            </Button>
          </div>
        )}

        <div className="mt-4">
          <Button onClick={() => sync(false)} disabled={busy}>
            {busy ? t("it.syncing") : t("it.sync")}
          </Button>
        </div>
      </Step>

      {/* 3 · Domaines autorisés */}
      <Step n={3} done={domainsOk} title={t("it1.domains.title")}>
        {domainsOk ? (
          <div className="flex flex-wrap gap-2">
            {warnings!.allowed_domains.map((d) => (
              <span key={d} className="rounded-md bg-sand-50 px-2 py-1 font-mono text-sm text-sand-700 ring-1 ring-sand-200" data-ltr>
                {d}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-sm text-sand-500">{t("it1.domains.none")}</p>
        )}
        <p className="mt-2 text-xs text-sand-500">{t("it1.domains.body")}</p>
      </Step>

      {/* 4 · Accès parents (invitations + message famille mensuel, D4) */}
      <Step n={4} done={parentsOk} title={t("it1.parents.title")}>
        <p className="text-sm text-sand-600">{t("it1.parents.body")}</p>
        <div className="mt-3">
          {parentsOk ? (
            <Chip className="bg-teal-50 text-teal-700 ring-teal-100">{t("it1.parents.invited")}</Chip>
          ) : (
            <Button variant="outline" onClick={inviteParents} disabled={busy}>
              {t("it1.parents.invite")}
            </Button>
          )}
        </div>
        <FamilyMailToggles />
      </Step>

      {/* Vue curriculaire (B3) : framework d'affichage du tenant — un seul actif en v1 (D-B3). */}
      {curriculum && (
        <Card className="p-5">
          <div className="mb-1 flex items-center justify-between gap-4">
            <SectionTitle title={t("curriculum.title")} />
            <Chip className="shrink-0 bg-brand-50 text-brand-700 ring-brand-200">
              {t("curriculum.current")} · {frameworkName(curriculum, curriculum.curriculum_view, lang, t)}
            </Chip>
          </div>
          <p className="mb-3 text-xs text-sand-500">
            {canSetCurriculum ? t("curriculum.hint") : t("curriculum.readonly")}
          </p>
          {/* Refonte C3 : un framework choisi mais encore en brouillon chez Atlas n'est pas servi. */}
          {curriculum.configured_view && curriculum.configured_view !== curriculum.curriculum_view && (
            <p className="mb-3 rounded-lg bg-gold-50 px-3 py-2 text-xs text-gold-700">
              {t("curriculum.configured.draft")} <span className="font-medium" data-ltr>({curriculum.configured_view})</span>
            </p>
          )}
          <label className="block text-xs text-sand-400" htmlFor="curriculum-view">
            {t("curriculum.select")}
          </label>
          <select
            id="curriculum-view"
            value={curriculum.curriculum_view}
            onChange={(e) => setCurriculumView(e.target.value)}
            disabled={busy || !canSetCurriculum}
            className="mt-1 w-full max-w-xs rounded-lg border border-sand-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-400 disabled:opacity-50 sm:w-auto"
          >
            {curriculum.available_frameworks.map((fw) => (
              <option key={fw} value={fw}>
                {frameworkName(curriculum, fw, lang, t)}
              </option>
            ))}
          </select>
          {curError && <p className="mt-3 text-sm text-danger">{curError}</p>}
        </Card>
      )}

      {/* B6 / I1 : message hebdomadaire « votre plan est prêt », réglé par école. */}
      <WeeklyMailSettings />

      {/* Historique des synchronisations */}
      <Card className="p-5">
        <SectionTitle title={t("it.runs")} />
        {runs.length === 0 ? (
          <p className="py-4 text-sm text-sand-500">{t("it.noruns")}</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-xs text-sand-400">
              <tr className="border-b border-sand-100 text-start">
                <th className="py-2 text-start font-medium">{t("it.col.date")}</th>
                <th className="py-2 text-end font-medium">{t("it.col.created")}</th>
                <th className="py-2 text-end font-medium">{t("it.col.updated")}</th>
                <th className="py-2 text-end font-medium">{t("it.col.deactivated")}</th>
                <th className="py-2 text-end font-medium">{t("it.col.errors")}</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id} className="border-b border-sand-50 last:border-0">
                  <td className="py-2 text-sand-700">{fmt(r.started_at)}</td>
                  <td className="py-2 text-end text-sand-700">{r.created}</td>
                  <td className="py-2 text-end text-sand-700">{r.updated}</td>
                  <td className="py-2 text-end text-sand-700">{r.deactivated}</td>
                  <td className={`py-2 text-end ${r.errors ? "text-rose-600" : "text-sand-400"}`}>
                    {r.errors}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

    </div>
  );
}

const PROVIDER_NAME: Record<string, string> = {
  google: "Google",
  microsoft: "Microsoft Entra ID",
  uaepass: "UAE PASS",
  generic: "OIDC",
};

const ROSTER_SOURCES = [
  { key: "google", label: "Google Classroom" },
  { key: "oneroster", label: "OneRoster API" },
  { key: "oneroster_csv", label: "OneRoster CSV" },
  { key: "wonde", label: "Wonde" },
];

function Step({ n, done, title, children }: { n: number; done: boolean; title: string; children: React.ReactNode }) {
  return (
    <Card className="p-5">
      <div className="flex gap-4">
        <span
          className={cx(
            "num grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-semibold",
            done ? "bg-teal-600 text-white" : "bg-sand-100 text-sand-600 ring-1 ring-sand-300",
          )}
          aria-hidden
        >
          {done ? "✓" : n}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="mb-2 text-base font-semibold text-sand-800">
            <span className="num">{n}</span> · {title}
          </h2>
          {children}
        </div>
      </div>
    </Card>
  );
}

/** D4 : opt-in du message famille mensuel, par école. */
function FamilyMailToggles() {
  const { t } = useLang();
  const [schools, setSchools] = useState<SchoolMailSettings[] | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  useEffect(() => {
    api.adminSchools().then((r) => setSchools(r.schools)).catch(() => setSchools([]));
  }, []);
  if (!schools || schools.length === 0) return null;
  async function toggle(s: SchoolMailSettings) {
    setSaving(s.id);
    try {
      const r = await api.schoolSettingsPatch(s.id, { family_mail_enabled: !s.family_mail_enabled });
      setSchools((all) => (all ?? []).map((x) => (x.id === s.id ? { ...x, family_mail_enabled: r.family_mail_enabled } : x)));
    } finally {
      setSaving(null);
    }
  }
  return (
    <div className="mt-4 border-t border-sand-100 pt-3">
      <p className="text-sm font-medium text-sand-800">{t("it1.parents.monthly")}</p>
      <p className="text-xs text-sand-500">{t("it1.parents.monthly.hint")}</p>
      <ul className="mt-2 space-y-1.5">
        {schools.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-3 text-sm">
            <span className="text-sand-700">{s.name}</span>
            <button
              role="switch"
              aria-checked={!!s.family_mail_enabled}
              disabled={saving === s.id}
              onClick={() => toggle(s)}
              className={cx(
                "rounded-full px-3 py-1 text-xs font-medium ring-1",
                s.family_mail_enabled ? "bg-teal-600 text-white ring-teal-600" : "bg-white text-sand-600 ring-sand-300",
              )}
            >
              {s.family_mail_enabled ? t("it1.on") : t("it1.off")}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}


function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-sand-400">{label}</dt>
      <dd className="mt-0.5 font-medium text-sand-800" data-ltr>{value}</dd>
    </div>
  );
}


function WeeklyMailSettings() {
  const { t } = useLang();
  const [schools, setSchools] = useState<SchoolMailSettings[] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Partial<SchoolMailSettings>>>({});
  const [state, setState] = useState<Record<string, "saving" | "saved" | "error" | undefined>>({});

  useEffect(() => {
    api.adminSchools().then((r) => setSchools(r.schools)).catch(() => setSchools([]));
  }, []);

  if (!schools || schools.length === 0) return null;

  const get = (s: SchoolMailSettings, k: "country" | "plan_mail_weekday" | "plan_mail_hour" | "timezone") =>
    k in (drafts[s.id] ?? {}) ? (drafts[s.id] as Record<string, unknown>)[k] : s[k];
  const set = (id: string, k: string, v: unknown) => setDrafts((d) => ({ ...d, [id]: { ...(d[id] ?? {}), [k]: v } }));

  async function save(s: SchoolMailSettings) {
    const d = drafts[s.id];
    if (!d) return;
    setState((x) => ({ ...x, [s.id]: "saving" }));
    try {
      const r = await api.schoolSettingsPatch(s.id, d as Record<string, never>);
      setSchools((all) => (all ?? []).map((x) => (x.id === s.id ? { ...x, ...r, id: s.id, name: s.name } : x)));
      setDrafts((x) => { const n = { ...x }; delete n[s.id]; return n; });
      setState((x) => ({ ...x, [s.id]: "saved" }));
    } catch {
      setState((x) => ({ ...x, [s.id]: "error" }));
    }
  }

  const SELECT = "mt-1 w-full rounded-lg border border-sand-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-brand-400";
  return (
    <Card className="p-5">
      <SectionTitle title={t("mail.title")} />
      <p className="mb-3 text-xs text-sand-500">{t("mail.subtitle")}</p>
      <ul className="space-y-4">
        {schools.map((s) => (
          <li key={s.id} className="rounded-xl border border-sand-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-sand-800">{s.name}</p>
              <p className="tabular-nums text-xs text-sand-500">
                {t("mail.effective")}: {t(`mail.day.${s.effective.weekday}` as DictKey)} · {String(s.effective.hour).padStart(2, "0")}:00 · {s.effective.timezone}
              </p>
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-4">
              <label className="text-xs text-sand-500">{t("mail.country")}
                <input value={(get(s, "country") as string | null) ?? ""} maxLength={2} placeholder="AE"
                  onChange={(e) => set(s.id, "country", e.target.value.toUpperCase() || null)} className={cx(SELECT, "num uppercase")} data-ltr />
              </label>
              <label className="text-xs text-sand-500">{t("mail.weekday")}
                <select value={(get(s, "plan_mail_weekday") as number | null) ?? ""} className={SELECT}
                  onChange={(e) => set(s.id, "plan_mail_weekday", e.target.value === "" ? null : Number(e.target.value))}>
                  <option value="">{t("mail.default")}</option>
                  {[0, 1, 2, 3, 4, 5, 6].map((d) => <option key={d} value={d}>{t(`mail.day.${d}` as DictKey)}</option>)}
                </select>
              </label>
              <label className="text-xs text-sand-500">{t("mail.hour")}
                <select value={(get(s, "plan_mail_hour") as number | null) ?? ""} className={cx(SELECT, "num")}
                  onChange={(e) => set(s.id, "plan_mail_hour", e.target.value === "" ? null : Number(e.target.value))}>
                  <option value="">{t("mail.default")}</option>
                  {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
                </select>
              </label>
              <label className="text-xs text-sand-500">{t("mail.timezone")}
                <input value={(get(s, "timezone") as string | null) ?? ""} placeholder={s.effective.timezone}
                  onChange={(e) => set(s.id, "timezone", e.target.value || null)} className={SELECT} data-ltr />
              </label>
            </div>
            <div className="mt-2 flex items-center justify-end gap-2 text-xs">
              {state[s.id] === "saved" && <span className="text-teal-700">{t("mail.saved")}</span>}
              {state[s.id] === "error" && <span className="text-danger">{t("mail.error")}</span>}
              <Button variant="outline" disabled={!drafts[s.id] || state[s.id] === "saving"} onClick={() => save(s)}>{t("mail.save")}</Button>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
