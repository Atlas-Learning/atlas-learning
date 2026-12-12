"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, Card, Chip, ErrorPanel, Loading, SectionTitle, cx } from "@/components/ui";
import { api } from "@/lib/api";
import { fill, type DictKey } from "@/lib/i18n";
import type { CriterionStatus, PilotCriterion, TenantPilot, TenantRow } from "@/lib/types";

// O1 · Écoles et pilotes (refonte D6), super admin. Tableau des organisations clientes (étape,
// semaine du pilote, classes en boucle hebdomadaire), puis le pilote sélectionné : critères de
// succès (Q8, statut posé par un humain), indicateurs mesurés à côté, brouillon de rapport
// déterministe (aucun gain promis, invariant 10).
export default function TenantsPage() {
  return (
    <AppShell>
      <TenantsView />
    </AppShell>
  );
}

const STATUS_STYLE: Record<CriterionStatus, string> = {
  not_started: "bg-sand-100 text-sand-600 ring-sand-200",
  on_track: "bg-brand-50 text-brand-700 ring-brand-100",
  at_risk: "bg-gold-50 text-gold-700 ring-gold-200",
  met: "bg-teal-50 text-teal-700 ring-teal-100",
};
const STATUSES: CriterionStatus[] = ["not_started", "on_track", "at_risk", "met"];
const STAGE_KEY: Record<string, DictKey> = {
  demo: "usage.stage.demo",
  onboarding: "usage.stage.onboarding",
  pilot: "usage.stage.pilot",
  licensed: "usage.stage.licensed",
};

function TenantsView() {
  const { t, lang } = useLang();
  const [rows, setRows] = useState<TenantRow[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () =>
    api
      .opsTenants()
      .then((r) => {
        setRows(r.tenants);
        setSelected((cur) => cur ?? r.tenants.find((x) => x.stage === "pilot")?.organization_id ?? r.tenants[0]?.organization_id ?? null);
      })
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, []);

  if (error) return <ErrorPanel detail={error} />;
  if (!rows) return <Loading label={t("common.loading")} />;

  const stageText = (r: { stage: string | null; pilot: TenantRow["pilot"] }) => {
    const base = r.stage && STAGE_KEY[r.stage] ? t(STAGE_KEY[r.stage]) : t("tenants.stage.none");
    if (r.stage !== "pilot" || !r.pilot) return base;
    if (r.pilot.ended) return `${base} · ${t("tenants.week.ended")}`;
    return `${base} · ${r.pilot.of ? fill(t("tenants.week"), { w: r.pilot.week, n: r.pilot.of }) : fill(t("tenants.week.open"), { w: r.pilot.week })}`;
  };

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wide text-sand-500">{t("tenants.eyebrow")}</p>
        <h1 className="mt-1 text-2xl font-semibold text-sand-800">{t("tenants.title")}</h1>
      </header>

      <Card className="p-5">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-sand-100 text-xs text-sand-500">
                <th className="px-2 py-2 text-start font-semibold">{t("tenants.col.org")}</th>
                <th className="px-2 py-2 text-start font-semibold">{t("tenants.col.schools")}</th>
                <th className="px-2 py-2 text-start font-semibold">{t("tenants.col.curriculum")}</th>
                <th className="px-2 py-2 text-start font-semibold">{t("tenants.col.stage")}</th>
                <th className="px-2 py-2 text-center font-semibold">{t("tenants.col.students")}</th>
                <th className="px-2 py-2 text-start font-semibold">{t("tenants.col.looping")}</th>
                <th className="px-2 py-2 text-start font-semibold">{t("tenants.col.students_active")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.organization_id}
                  onClick={() => setSelected(r.organization_id)}
                  className={cx("cursor-pointer border-b border-sand-100 hover:bg-sand-25", selected === r.organization_id && "bg-brand-50/50")}
                >
                  <td className="px-2 py-3 font-medium text-sand-800">{r.name}</td>
                  <td className="px-2 py-3 text-sand-600">
                    {r.schools.map((s) => `${s.name}${s.country ? ` (${s.country})` : ""}`).join(", ") || "—"}
                  </td>
                  <td className="px-2 py-3 text-sand-600">
                    {r.curriculum ? (lang === "ar" ? r.curriculum.name_ar : r.curriculum.name_en) : t("group.curriculum.atlas")}
                  </td>
                  <td className="tabular-nums px-2 py-3 text-sand-700">{stageText(r)}</td>
                  <td className="num px-2 py-3 text-center text-sand-600">{r.n_students}</td>
                  <td className="tabular-nums px-2 py-3 text-sand-600">
                    {r.usage.teachers.total === 0 ? (
                      t("tenants.notstarted")
                    ) : (
                      <span className="num">
                        {r.usage.teachers.mau} · {r.usage.teachers.qau}
                        <span className="text-sand-400"> / {r.usage.teachers.total}</span>
                      </span>
                    )}
                  </td>
                  <td className="num px-2 py-3 text-sand-600">
                    {r.usage.students.mau} · {r.usage.students.qau}
                    <span className="text-sand-400"> / {r.usage.students.total}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {selected ? <PilotPanel key={selected} organizationId={selected} onSaved={load} /> : <p className="text-sm text-sand-500">{t("tenants.pick")}</p>}
    </div>
  );
}

function PilotPanel({ organizationId, onSaved }: { organizationId: string; onSaved: () => void }) {
  const { t } = useLang();
  const [p, setP] = useState<TenantPilot | null>(null);
  const [criteria, setCriteria] = useState<PilotCriterion[]>([]);
  const [form, setForm] = useState<{ stage: string; plan_label: string; pilot_start: string; pilot_end: string }>({
    stage: "",
    plan_label: "",
    pilot_start: "",
    pilot_end: "",
  });
  const [state, setState] = useState<"idle" | "saving" | "saved" | string>("idle");
  const [showReport, setShowReport] = useState(false);

  const apply = (x: TenantPilot) => {
    setP(x);
    setCriteria(x.criteria);
    setForm({ stage: x.stage ?? "", plan_label: x.plan_label ?? "", pilot_start: x.pilot_start ?? "", pilot_end: x.pilot_end ?? "" });
  };
  useEffect(() => {
    api.opsTenantPilot(organizationId).then(apply).catch((e) => setState(e.message));
  }, [organizationId]);

  if (!p) return <Loading label={t("common.loading")} />;

  async function save() {
    setState("saving");
    try {
      const r = await api.opsTenantPilotPatch(organizationId, {
        stage: form.stage || null,
        plan_label: form.plan_label || null,
        pilot_start: form.pilot_start || null,
        pilot_end: form.pilot_end || null,
        pilot_criteria: criteria.filter((c) => c.label.trim()),
      });
      apply(r);
      setState("saved");
      onSaved();
    } catch (e) {
      setState((e as Error).message);
    }
  }

  const ind = p.indicators;
  const INPUT = "mt-1 w-full rounded-lg border border-sand-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-brand-400";

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="p-5 lg:col-span-2">
        <SectionTitle title={`${t("tenants.pilot")} · ${p.name}`} />
        <div className="grid gap-3 sm:grid-cols-4">
          <label className="text-xs text-sand-500">
            {t("tenants.col.stage")}
            <select value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })} className={INPUT}>
              <option value="">{t("tenants.stage.none")}</option>
              {Object.keys(STAGE_KEY).map((k) => (
                <option key={k} value={k}>
                  {t(STAGE_KEY[k])}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-sand-500 sm:col-span-3">
            {t("tenants.plan")}
            <input value={form.plan_label} onChange={(e) => setForm({ ...form, plan_label: e.target.value })} className={INPUT} />
          </label>
          <label className="text-xs text-sand-500 sm:col-span-2">
            {t("tenants.dates")}
            <div className="flex gap-2">
              <input type="date" value={form.pilot_start} onChange={(e) => setForm({ ...form, pilot_start: e.target.value })} className={cx(INPUT, "num")} data-ltr />
              <input type="date" value={form.pilot_end} onChange={(e) => setForm({ ...form, pilot_end: e.target.value })} className={cx(INPUT, "num")} data-ltr />
            </div>
          </label>
        </div>

        <h3 className="mb-2 mt-5 text-sm font-semibold text-sand-700">{t("tenants.criteria")}</h3>
        {criteria.length === 0 && <p className="text-sm text-sand-400">{t("tenants.criteria.none")}</p>}
        <ul className="space-y-2">
          {criteria.map((c, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2">
              <input
                value={c.label}
                placeholder={t("tenants.criteria.label")}
                onChange={(e) => setCriteria(criteria.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                className="min-w-0 flex-1 rounded-lg border border-sand-300 bg-white px-2 py-1.5 text-sm"
                dir="auto"
              />
              <select
                value={c.status}
                onChange={(e) => setCriteria(criteria.map((x, j) => (j === i ? { ...x, status: e.target.value as CriterionStatus } : x)))}
                className={cx("rounded-full px-2 py-1 text-xs font-medium ring-1", STATUS_STYLE[c.status])}
              >
                {STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {t(`tenants.status.${st}` as DictKey)}
                  </option>
                ))}
              </select>
              <button onClick={() => setCriteria(criteria.filter((_, j) => j !== i))} className="text-xs text-sand-400 hover:text-sand-700" aria-label="remove">
                ✕
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button variant="ghost" onClick={() => setCriteria([...criteria, { label: "", status: "not_started" }])}>
            + {t("tenants.criteria.add")}
          </Button>
          <span className="ms-auto text-xs">
            {state === "saved" && <span className="text-teal-700">{t("tenants.saved")}</span>}
            {state !== "idle" && state !== "saved" && state !== "saving" && <span className="text-danger">{state}</span>}
          </span>
          <Button onClick={save} disabled={state === "saving"}>
            {t("tenants.save")}
          </Button>
        </div>
      </Card>

      <div className="space-y-6">
        <Card className="p-5">
          <SectionTitle title={t("tenants.indicators")} />
          <ul className="tabular-nums space-y-2 text-sm text-sand-700">
            <li>
              <b className="num">{ind.usage.teachers.mau} · {ind.usage.teachers.qau} / {ind.usage.teachers.total}</b> {t("tenants.ind.teachers")}
            </li>
            <li>
              <b className="num">{ind.usage.students.mau} · {ind.usage.students.qau} / {ind.usage.students.total}</b> {t("tenants.ind.students")}
            </li>
            <li>
              <b className="num">{ind.usage.classes.mau} · {ind.usage.classes.qau} / {ind.usage.classes.total}</b> {t("tenants.ind.classes")}
            </li>
            <li>
              <b>{ind.loops_closed}</b> {t("tenants.ind.loops")}
            </li>
            <li>
              <b>{fill(t("evidence.of"), { a: ind.unlocks, n: ind.rechecked })}</b> {t("tenants.ind.unlocks")}
            </li>
            <li>
              <b>{ind.it_warnings}</b> {t("tenants.ind.it")}
              {ind.it_blocking && <Chip className="ms-2 bg-gold-50 text-gold-700 ring-gold-200">{t("it1.warn.blocking")}</Chip>}
            </li>
          </ul>
        </Card>
        <Card className="p-5">
          <Button variant="outline" className="w-full" onClick={() => setShowReport((v) => !v)}>
            {t("tenants.report")}
          </Button>
          {showReport && (
            <>
              <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap rounded-lg bg-sand-50 p-3 text-xs text-sand-700" data-ltr>
                {p.report_draft}
              </pre>
              <div className="mt-2 flex items-center justify-between gap-2">
                <p className="text-[11px] text-sand-500">{t("tenants.report.note")}</p>
                <Button variant="ghost" onClick={() => navigator.clipboard?.writeText(p.report_draft)}>
                  {t("tenants.report.copy")}
                </Button>
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
