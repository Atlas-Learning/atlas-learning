"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, ErrorPanel, Loading, PageHeader, StatusPill, cx, type StatusTone } from "@/components/ui";
import { Icon } from "@/components/ds/Icon";
import { Fact, Field, INPUT, INPUT_SM, Inline, Panel, Row, Rows, TD, TH } from "@/components/atlas/kit";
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

// Statut d'un critère, posé par un humain : point de couleur à côté du menu (texte en encre).
const STATUS_TONE: Record<CriterionStatus, StatusTone> = {
  not_started: "neutral",
  on_track: "navy",
  at_risk: "amber",
  met: "teal",
};
const TONE_DOT: Record<StatusTone, string> = { neutral: "bg-hatch", navy: "bg-action", amber: "bg-progress", teal: "bg-mastered", danger: "bg-danger" };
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
  const [ind, setInd] = useState<{ teachers: number; by_domain: { domain: string; teachers: number }[] } | null>(null);

  const load = () =>
    api
      .opsTenants()
      .then((r) => {
        setRows(r.tenants);
        setInd(r.individuals ?? null);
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

  // Une ligne se choisit au clic ou au clavier (Entrée, Espace).
  const pick = (id: string) => ({
    tabIndex: 0,
    onClick: () => setSelected(id),
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelected(id); } },
  });

  return (
    <div className="flex flex-col gap-5">
      <PageHeader eyebrow={t("tenants.eyebrow2")} title={t("tenants.title")} />

      <Panel className="-mt-5 !pt-2">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px]">
            <thead>
              <tr>
                <th className={cx(TH, "ps-2")}>{t("tenants.col.org")}</th>
                <th className={TH}>{t("tenants.col.schools")}</th>
                <th className={TH}>{t("tenants.col.curriculum")}</th>
                <th className={TH}>{t("tenants.col.stage")}</th>
                <th className={cx(TH, "!text-end")}>{t("tenants.col.students")}</th>
                <th className={TH}>{t("tenants.col.looping")}</th>
                <th className={TH}>{t("tenants.col.students_active")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const on = selected === r.organization_id;
                return (
                  <tr key={r.organization_id} {...pick(r.organization_id)} aria-selected={on}
                    className={cx("cursor-pointer border-t border-line align-top", on ? "bg-action-tint" : "hover:bg-ground")}>
                    <td className={cx(TD, "ps-2 font-semibold")}>{r.name}</td>
                    <td className={TD}>
                      {r.schools.map((s) => `${s.name}${s.country ? ` (${s.country})` : ""}`).join(", ") || "—"}
                    </td>
                    <td className={TD}>
                      {r.curriculum ? (lang === "ar" ? r.curriculum.name_ar : r.curriculum.name_en) : t("group.curriculum.atlas")}
                    </td>
                    <td className={cx(TD, "tabular-nums")}>{stageText(r)}</td>
                    <td className={cx(TD, "text-end tabular-nums")}>{r.n_students}</td>
                    <td className={cx(TD, "tabular-nums")}>
                      {r.usage.teachers.total === 0 ? (
                        t("tenants.notstarted")
                      ) : (
                        <span data-ltr>
                          {r.usage.teachers.mau} · {r.usage.teachers.qau}
                          <span className="text-ink-muted"> / {r.usage.teachers.total}</span>
                        </span>
                      )}
                    </td>
                    <td className={cx(TD, "tabular-nums")}>
                      <span data-ltr>
                        {r.usage.students.mau} · {r.usage.students.qau}
                        <span className="text-ink-muted"> / {r.usage.students.total}</span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* K2 : les enseignants individuels (Atlas One) ne sont pas des écoles en pilote. Plusieurs
          inscrits d'un même domaine d'école : un signal pour l'équipe commerciale. */}
      {ind && ind.teachers > 0 && (
        <Panel title={t("ind.ops.title")} sub={fill(t("ind.ops.count"), { n: ind.teachers })}>
          {ind.by_domain.length === 0 ? <p className="text-ink-muted">{t("ind.ops.none")}</p> : (
            <>
              <p className="pb-1 text-sm font-semibold text-ink-muted">{t("ind.ops.domains")}</p>
              <Rows>
                {ind.by_domain.map((d) => (
                  <Row key={d.domain}>
                    <bdi dir="ltr" className="min-w-0 flex-1 truncate font-semibold text-ink">{d.domain}</bdi>
                    <span className="text-ink-muted">{fill(t("ind.ops.domain.n"), { n: d.teachers })}</span>
                  </Row>
                ))}
              </Rows>
            </>
          )}
        </Panel>
      )}

      {selected ? <PilotPanel key={selected} organizationId={selected} onSaved={load} /> : (
        <Panel><p className="py-8 text-center text-ink-muted">{t("tenants.pick")}</p></Panel>
      )}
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

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <Panel title={`${t("tenants.pilot")} · ${p.name}`}>
        <div className="grid gap-4 pt-1 sm:grid-cols-2">
          <Field label={t("tenants.col.stage")}>
            <select value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })} className={INPUT}>
              <option value="">{t("tenants.stage.none")}</option>
              {Object.keys(STAGE_KEY).map((k) => (
                <option key={k} value={k}>
                  {t(STAGE_KEY[k])}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("tenants.plan")} className="sm:col-span-2">
            <input value={form.plan_label} onChange={(e) => setForm({ ...form, plan_label: e.target.value })} className={INPUT} dir="auto" />
          </Field>
          <fieldset className="sm:col-span-2">
            <legend className="font-semibold text-ink">{t("tenants.dates")}</legend>
            <div className="mt-1.5 flex flex-wrap gap-3">
              <input type="date" aria-label={`${t("tenants.dates")} 1`} value={form.pilot_start} onChange={(e) => setForm({ ...form, pilot_start: e.target.value })} className={cx(INPUT, "!w-auto flex-1 tabular-nums")} data-ltr />
              <input type="date" aria-label={`${t("tenants.dates")} 2`} value={form.pilot_end} onChange={(e) => setForm({ ...form, pilot_end: e.target.value })} className={cx(INPUT, "!w-auto flex-1 tabular-nums")} data-ltr />
            </div>
          </fieldset>
        </div>

        <h3 className="mb-2 mt-5 font-display text-[17px] font-bold text-ink">{t("tenants.criteria")}</h3>
        {criteria.length === 0 && <p className="text-ink-muted">{t("tenants.criteria.none")}</p>}
        <ul className="flex flex-col gap-2.5">
          {criteria.map((c, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2.5">
              {/* retours test 5 : un critère long se lit en entier (deux lignes) */}
              <textarea
                rows={2}
                value={c.label}
                placeholder={t("tenants.criteria.label")}
                aria-label={t("tenants.criteria.label")}
                onChange={(e) => setCriteria(criteria.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                className={cx(INPUT_SM, "!w-auto min-w-[12rem] flex-[1_1_100%] resize-y py-2 leading-snug")}
                dir="auto"
              />
              <span className="inline-flex items-center gap-2">
                <span aria-hidden className={cx("h-2.5 w-2.5 shrink-0 rounded-full", TONE_DOT[STATUS_TONE[c.status]])} />
                <select
                  value={c.status}
                  aria-label={t("usage.col.status")}
                  onChange={(e) => setCriteria(criteria.map((x, j) => (j === i ? { ...x, status: e.target.value as CriterionStatus } : x)))}
                  className={cx(INPUT_SM, "!w-auto")}
                >
                  {STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {t(`tenants.status.${st}` as DictKey)}
                    </option>
                  ))}
                </select>
              </span>
              <button type="button" onClick={() => setCriteria(criteria.filter((_, j) => j !== i))} aria-label={t("imp.remove")}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-ink-muted hover:bg-ground hover:text-ink">
                <Icon name="close" size={18} />
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap items-center gap-3 pb-1.5">
          <Button variant="text" onClick={() => setCriteria([...criteria, { label: "", status: "not_started" }])}>
            + {t("tenants.criteria.add")}
          </Button>
          <span className="ms-auto">
            {state === "saved" && <Inline tone="ok">{t("tenants.saved")}</Inline>}
            {state !== "idle" && state !== "saved" && state !== "saving" && <Inline tone="error">{state}</Inline>}
          </span>
          <Button onClick={save} disabled={state === "saving"}>
            {t("tenants.save")}
          </Button>
        </div>
      </Panel>

      <div className="flex min-w-0 flex-col gap-5">
        <Panel title={t("tenants.indicators")}>
          <dl className="divide-y divide-line">
            <Fact label={t("tenants.ind2.teachers")}><span className="tabular-nums">{fill(t("group.teachers.mq"), { m: ind.usage.teachers.mau, q: ind.usage.teachers.qau, n: ind.usage.teachers.total })}</span></Fact>
            <Fact label={t("tenants.ind2.students")}><span className="tabular-nums">{fill(t("group.teachers.mq"), { m: ind.usage.students.mau, q: ind.usage.students.qau, n: ind.usage.students.total })}</span></Fact>
            <Fact label={t("tenants.ind2.classes")}><span className="tabular-nums">{fill(t("group.teachers.mq"), { m: ind.usage.classes.mau, q: ind.usage.classes.qau, n: ind.usage.classes.total })}</span></Fact>
            <Fact label={t("tenants.ind2.loops")}><span className="tabular-nums">{ind.loops_closed}</span></Fact>
            <Fact label={t("tenants.ind2.unlocks")}><span className="tabular-nums">{fill(t("evidence.of"), { a: ind.unlocks, n: ind.rechecked })}</span></Fact>
            <Fact label={t("tenants.ind2.it")}>
              <span className="inline-flex flex-wrap items-center justify-end gap-2 tabular-nums">{ind.it_warnings}{ind.it_blocking && <StatusPill tone="amber">{t("it1.warn.blocking")}</StatusPill>}</span>
            </Fact>
          </dl>
        </Panel>
        <Panel className="!pt-4">
          <Button variant="secondary" className="w-full" aria-expanded={showReport} onClick={() => setShowReport((v) => !v)}>{t("tenants.report")}</Button>
          <p className="mt-3 pb-1.5 text-sm text-ink-muted">{t("tenants.report.note")}</p>
          {showReport && (
            <>
              {/* retours test 3 (U48) : le brouillon est mis en forme, pas affiché en Markdown brut */}
              <div className="mt-2 max-h-80 overflow-auto rounded-2xl bg-ground p-4 text-sm text-ink" dir="auto">
                <MarkdownLite text={p.report_draft ?? ""} />
              </div>
              <div className="mt-1 flex justify-end">
                <Button variant="text" onClick={() => navigator.clipboard?.writeText(p.report_draft)}>
                  {t("tenants.report.copy")}
                </Button>
              </div>
            </>
          )}
        </Panel>
      </div>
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
    if (h) out.push(<p key={out.length} className={h[1].length === 1 ? "mt-2 font-display text-[17px] font-bold text-ink" : "mt-2 font-semibold text-ink"}>{inline(h[2])}</p>);
    else out.push(<p key={out.length} className="my-1">{inline(line)}</p>);
  });
  flush();
  return <>{out}</>;
}
