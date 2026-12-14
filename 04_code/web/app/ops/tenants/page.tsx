"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, Card, ErrorPanel, Loading, PageHeader, SectionTitle, StatusPill, cx } from "@/components/ui";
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
      <PageHeader eyebrow={t("tenants.eyebrow2")} title={t("tenants.title")} />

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
          <dl className="divide-y divide-sand-200 border-t border-sand-200 text-[15px]">
            <Ind label={t("tenants.ind2.teachers")} value={fill(t("group.teachers.mq"), { m: ind.usage.teachers.mau, q: ind.usage.teachers.qau, n: ind.usage.teachers.total })} />
            <Ind label={t("tenants.ind2.students")} value={fill(t("group.teachers.mq"), { m: ind.usage.students.mau, q: ind.usage.students.qau, n: ind.usage.students.total })} />
            <Ind label={t("tenants.ind2.classes")} value={fill(t("group.teachers.mq"), { m: ind.usage.classes.mau, q: ind.usage.classes.qau, n: ind.usage.classes.total })} />
            <Ind label={t("tenants.ind2.loops")} value={String(ind.loops_closed)} />
            <Ind label={t("tenants.ind2.unlocks")} value={fill(t("evidence.of"), { a: ind.unlocks, n: ind.rechecked })} />
            <Ind label={t("tenants.ind2.it")} value={<>{ind.it_warnings}{ind.it_blocking && <StatusPill tone="amber" className="ms-2">{t("it1.warn.blocking")}</StatusPill>}</>} />
          </dl>
        </Card>
        <Card className="p-5">
          <Button variant="secondary" className="w-full" onClick={() => setShowReport((v) => !v)}>
            {t("tenants.report")}
          </Button>
          {showReport && (
            <>
              {/* retours test 3 : le brouillon est mis en forme, pas affiché en Markdown brut */}
              <div className="mt-3 max-h-80 overflow-auto rounded-lg bg-sand-50 p-3 text-sm text-sand-700" dir="auto">
                <MarkdownLite text={p.report_draft ?? ""} />
              </div>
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

function Ind({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <dt className="text-sand-500">{label}</dt>
      <dd className="text-end font-semibold tabular-nums text-sand-800">{value}</dd>
    </div>
  );
}


/** Mise en forme minimale d'un brouillon Markdown (titres, puces, gras) sans HTML brut. */
function MarkdownLite({ text }: { text: string }) {
  const inline = (line: string) =>
    line.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : <span key={i}>{part}</span>);
  const out: JSX.Element[] = [];
  let bullets: string[] = [];
  const flush = () => {
    if (bullets.length) out.push(<ul key={`u${out.length}`} className="my-1 list-disc ps-5">{bullets.map((b, i) => <li key={i}>{inline(b)}</li>)}</ul>);
    bullets = [];
  };
  text.split("\n").forEach((raw) => {
    const line = raw.trimEnd();
    if (/^\s*[-*] /.test(line)) { bullets.push(line.replace(/^\s*[-*] /, "")); return; }
    flush();
    if (!line.trim()) return;
    const h = line.match(/^(#{1,3}) (.*)$/);
    if (h) out.push(<p key={out.length} className={h[1].length === 1 ? "mt-2 text-base font-semibold text-sand-800" : "mt-2 font-semibold text-sand-800"}>{inline(h[2])}</p>);
    else out.push(<p key={out.length} className="my-1">{inline(line)}</p>);
  });
  flush();
  return <>{out}</>;
}
