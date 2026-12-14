"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AppShell, useMe } from "@/components/AppShell";
import { SequenceList } from "@/components/SequenceList";
import { CurriculumMark } from "@/components/CurriculumMark";
import { useLang } from "@/components/LanguageProvider";
import { Button, EmptyState, ErrorPanel, Legend, Loading, PageHeader, SHOW_FIRST, ShowAll, Tabs, cx } from "@/components/ui";
import { api } from "@/lib/api";
import { fill, type DictKey } from "@/lib/i18n";
import { DOMAIN_ORDER, domainFor, domainLabel } from "@/lib/domains";
import { DICT } from "@/lib/i18n";
import type { ClassGap, ClassMatrix, PlanAction, StudentRow, WeeklyPlan } from "@/lib/types";

// E5 · Ma classe — refonte G2, maquettes v2 « Ma classe », « Carte », « Élèves ».
export default function TeacherClassPage({ params }: { params: { classroomId: string } }) {
  return (
    <AppShell>
      <ClassView classroomId={params.classroomId} />
    </AppShell>
  );
}

type Tab = "priorities" | "map" | "students" | "assessments";

function ClassView({ classroomId }: { classroomId: string }) {
  const me = useMe();
  // Retours test 3 : coordinateur et direction voient la classe EN LECTURE SEULE — ni « Add to this
  // week », ni titre qui s'adresse à l'enseignant.
  const canAct = !!me && ((me.roles.includes("teacher") && me.classrooms.some((c) => c.id === classroomId)) || me.roles.includes("super_admin"));
  const { t, lang } = useLang();
  const [gaps, setGaps] = useState<ClassGap[] | null>(null);
  const [students, setStudents] = useState<StudentRow[] | null>(null);
  const [matrix, setMatrix] = useState<ClassMatrix | null>(null);
  const [plan, setPlan] = useState<WeeklyPlan | null>(null);
  const [leadMembers, setLeadMembers] = useState<Set<string>>(new Set());
  const [className, setClassName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [tab, setTabState] = useState<Tab>("priorities");
  // ?tab=… ouvre l'onglet voulu ; retours test 3 : l'onglet choisi reste dans l'adresse (F5, partage)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("tab");
    if (q === "assessments" || q === "map" || q === "students" || q === "priorities") setTabState(q);
  }, []);
  const setTab = (next: Tab) => {
    setTabState(next);
    const url = new URL(window.location.href);
    if (next === "priorities") url.searchParams.delete("tab"); else url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  };

  const [reload, setReload] = useState(0);
  useEffect(() => {
    Promise.all([api.classGaps(classroomId), api.classStudents(classroomId)])
      .then(([g, s]) => { setGaps(g.gaps); setStudents(s.students); setClassName(s.name); })
      .catch((e) => setError(e.message));
    api.classroomMatrix(classroomId).then(setMatrix).catch(() => setMatrix(null));
    api.classroomPlan(classroomId).then((p) => {
      setPlan(p);
      const lead = p.actions.find((a) => a.status === "proposed");
      if (lead) api.planAction(lead.id).then((a) => setLeadMembers(new Set((a.members ?? []).filter((m) => !m.removed_by_teacher).map((m) => m.student_id)))).catch(() => undefined);
    }).catch(() => setPlan(null));
  }, [classroomId, reload]);

  if (error) return <ErrorPanel detail={error} />;
  if (!gaps || !students) return <Loading label={t("common.loading")} />;

  // Des priorités existent dès les premières réponses, même si aucune compétence n'est encore
  // « mesurée » avec assez de confiance (K-12 : peu de réponses par compétence au début).
  const hasData = students.some((s) => s.n_measured > 0) || gaps.length > 0;
  // H7 : le titre suit la prochaine action du plan (comme « This week »), sinon la 1re priorité
  const lead = plan?.actions.find((a) => a.status === "proposed");
  const topGap = gaps[0];
  const top = lead ? { label_en: lead.root_cause.label_en, label_ar: lead.root_cause.label_ar, n: lead.n_members }
    : topGap ? { label_en: topGap.root_cause_label_en, label_ar: topGap.root_cause_label_ar, n: topGap.student_count } : null;
  const topLabel = top ? (lang === "ar" ? top.label_ar : top.label_en) : "";
  const eyebrow = `${fill(t("shell.class"), { name: className })} · ${fill(t("common.n_students"), { n: students.length })}`;

  return (
    <div>
      <PageHeader
        eyebrow={eyebrow}
        title={top ? fill(t(canAct ? "class.headline" : "class.headline.ro"), { skill: topLabel }) : t("class.title")}
        subtitle={top ? (
          <>
            {fill(t("class.headline.sub"), { n: top.n })}{" "}
            <Link href={`/teacher/${classroomId}/week`} className="font-semibold text-brand-600 underline">{t(canAct ? "class.week.link2" : "class.week.see")}</Link>
          </>
        ) : undefined}
      />
      {!hasData ? (
        <>
          {/* retours test 3 : pas de données (ou matière sans question en mesure) — on le dit, et
              les élèves et les évaluations de l'enseignant restent accessibles */}
          <EmptyState title={t("empty.class.title")}
            body={me?.classrooms.find((c) => c.id === classroomId)?.measurable === false ? t("week.nomeasure.body") : t("empty.class.body")} />
          <div className="mt-8">
            <Tabs<Tab>
              active={tab === "assessments" ? "assessments" : "students"}
              onChange={setTab}
              tabs={[
                { key: "students", label: t("class.tab.students"), count: students.length },
                { key: "assessments", label: t("seq.tab") },
              ]}
            />
            {tab === "assessments" ? <SequenceList classroomId={classroomId} />
              : <Students students={students} classroomId={classroomId} highlight={leadMembers} lead={lead} />}
          </div>
        </>
      ) : (
        <>
          <Tabs<Tab>
            active={tab}
            onChange={setTab}
            tabs={[
              { key: "priorities", label: t("class.tab.priorities") },
              { key: "map", label: t("class.tab.map") },
              { key: "students", label: t("class.tab.students"), count: students.length },
              { key: "assessments", label: t("seq.tab") },
            ]}
          />
          {tab === "priorities" && <Priorities gaps={gaps} plan={plan} classSize={students.length} classroomId={classroomId}
            canAct={canAct} onAdded={() => setReload((x) => x + 1)} />}
          {tab === "map" && matrix && <SkillsMap matrix={matrix} />}
          {tab === "students" && <Students students={students} classroomId={classroomId} highlight={leadMembers} lead={lead} />}
          {tab === "assessments" && <SequenceList classroomId={classroomId} />}
        </>
      )}
    </div>
  );
}

function Priorities({ gaps, plan, classSize, classroomId, onAdded, canAct }: {
  gaps: ClassGap[]; plan: WeeklyPlan | null; classSize: number; classroomId: string; onAdded: () => void; canAct: boolean;
}) {
  const { t, lang } = useLang();
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const inPlan = new Set((plan?.actions ?? []).filter((a) => a.status !== "dismissed").map((a) => a.root_cause.code));
  const add = async (code: string) => {
    setBusy(code); setErr(null);
    try { await api.planAddAction(classroomId, code); onAdded(); } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };
  const shown = all ? gaps : gaps.slice(0, SHOW_FIRST);
  if (gaps.length === 0) return <p className="text-[15px] text-sand-500">{t("profile.nogaps.body")}</p>;
  return (
    <>
      <ol className="overflow-hidden rounded-2xl bg-white ring-1 ring-sand-200">
        {shown.map((g, i) => {
          const pct = Math.min(100, Math.round((g.student_count / Math.max(1, classSize)) * 100));
          return (
            <li key={g.root_cause} className={cx("flex flex-wrap items-center gap-x-6 gap-y-2 px-6 py-5", i > 0 && "border-t border-sand-200")}>
              <span className="w-6 text-lg font-semibold text-sand-500 tabular-nums">{i + 1}</span>
              <div className="min-w-0 flex-1">
                {/* H42 : la ligne mène au groupe de la semaine quand l'étape y est */}
                {g.plan_action_id ? (
                  <Link href={`/teacher/${classroomId}/actions/${g.plan_action_id}`} className="text-lg font-semibold text-sand-800 hover:text-brand-600 hover:underline">
                    {lang === "ar" ? g.root_cause_label_ar : g.root_cause_label_en}
                  </Link>
                ) : (
                  <p className="text-lg font-semibold text-sand-800">{lang === "ar" ? g.root_cause_label_ar : g.root_cause_label_en}</p>
                )}
                <CurriculumMark mark={g.curriculum_mark} className="mt-1" />
                {!(g.in_plan ?? inPlan.has(g.root_cause)) && g.not_in_plan_reason && (
                  <p className="mt-0.5 text-sm text-sand-500">{t(`class.notinplan.${g.not_in_plan_reason}` as DictKey)}</p>
                )}
              </div>
              {(g.in_plan ?? inPlan.has(g.root_cause)) ? (
                g.plan_action_id ? (
                  <Link href={`/teacher/${classroomId}/actions/${g.plan_action_id}`} className="text-[15px] font-semibold text-brand-600 hover:underline">{t("class.inplan")}</Link>
                ) : <span className="text-[15px] font-semibold text-brand-600">{t("class.inplan")}</span>
              ) : canAct && plan && g.not_in_plan_reason !== "no_plan" ? (
                <Button variant="secondary" disabled={busy === g.root_cause} onClick={() => add(g.root_cause)}>{t("class.addtoplan")}</Button>
              ) : null}
              <span className="relative h-2 w-40 overflow-hidden rounded-full bg-sand-100" aria-hidden>
                <span className="hatch-amber absolute inset-y-0 start-0 rounded-full" style={{ width: `${pct}%` }} />
              </span>
              <span className="w-24 text-end text-[15px] text-sand-800 tabular-nums">{fill(t("common.n_students"), { n: g.student_count })}</span>
            </li>
          );
        })}
      </ol>
      {err && <p className="mt-3 text-sm text-sand-800">{err}</p>}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
        {gaps.length > SHOW_FIRST ? <ShowAll total={gaps.length} expanded={all} onToggle={() => setAll((a) => !a)} /> : <span />}
        <Legend items={[{ kind: "hatch-amber", label: t("class.legend.share") }]} />
      </div>
    </>
  );
}

type Counts = { mm: number; nm: number; ne: number; en: number; total: number };

function countsFor(matrix: ClassMatrix, code: string): Counts {
  const c: Counts = { mm: 0, nm: 0, ne: 0, en: 0, total: matrix.students.length };
  for (const st of matrix.students) {
    const cell = st.cells[code];
    if (!cell) continue;
    if (cell.state === "mastered") c.mm++;
    else if (cell.state === "progress") c.nm++;
    else if (cell.state === "estimated") (cell.elo != null && cell.elo < 1500 ? c.ne++ : c.en++);
  }
  return c;
}

function SkillsMap({ matrix }: { matrix: ClassMatrix }) {
  const { t, lang } = useLang();
  const [onlyToWork, setOnlyToWork] = useState(true);
  const [openDomains, setOpenDomains] = useState<Set<string>>(new Set());
  const [openSkill, setOpenSkill] = useState<string | null>(null);
  const rows = useMemo(() => matrix.competencies.map((c) => ({ c, n: countsFor(matrix, c.code), d: domainFor(c) })), [matrix]);
  // domaines des fractions dans leur ordre, puis ceux des banques dans l'ordre d'apparition
  const domains = [...(DOMAIN_ORDER as readonly string[]).filter((d) => rows.some((r) => r.d === d)),
    ...Array.from(new Set(rows.map((r) => r.d).filter((d) => d.startsWith("bank:"))))];
  return (
    <>
      <p className="mb-4 max-w-3xl text-sm text-sand-500">{t("class.map.note")}</p>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex gap-2" role="group">
          {([true, false] as const).map((v) => (
            <button key={String(v)} onClick={() => setOnlyToWork(v)} aria-pressed={onlyToWork === v}
              className={cx("min-h-[44px] rounded-full px-4 text-[15px] font-semibold ring-1",
                onlyToWork === v ? "bg-brand-50 text-brand-600 ring-brand-600" : "bg-white text-sand-800 ring-sand-200")}>
              {v ? t("map.filter.towork") : fill(t("map.filter.all"), { n: rows.length })}
            </button>
          ))}
        </div>
        <Legend items={[
          { kind: "mastered", label: t("map.legend.mm") },
          { kind: "next", label: t("map.legend.nm") },
          { kind: "hatch-amber", label: t("map.legend.ne") },
          { kind: "hatch", label: t("map.legend.en") },
        ]} />
      </div>
      <div className="rounded-2xl bg-white px-6 py-2 ring-1 ring-sand-200">
        {domains.map((d, di) => {
          const inDomain = rows.filter((r) => r.d === d);
          const toWork = inDomain.filter((r) => r.n.nm + r.n.ne > 0);
          const expanded = !onlyToWork || openDomains.has(d);
          const shown = expanded ? inDomain : toWork;
          const hidden = inDomain.length - shown.length;
          return (
            <section key={d} className={cx("py-4", di > 0 && "border-t border-sand-200")}>
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-lg font-semibold text-sand-800">
                  {domainLabel(t, d, (k) => k in DICT)} <span className="font-normal text-sand-500">· {fill(t("common.n_skills"), { n: inDomain.length })}</span>
                </h3>
                {onlyToWork && hidden > 0 && (
                  <Button variant="text" onClick={() => setOpenDomains((s) => new Set(s).add(d))}>
                    {fill(t(toWork.length ? "map.showmore" : "map.show"), { n: hidden })}
                  </Button>
                )}
              </div>
              {shown.length > 0 && (
                <table className="mt-2 w-full table-fixed text-[15px]">
                  <thead className="sr-only sm:not-sr-only">
                    <tr className="text-sand-500">
                      <th className="w-[45%] py-2 text-start font-semibold sm:w-[40%]">{t("map.col.skill")}</th>
                      <th className="hidden py-2 text-start font-semibold sm:table-cell">{fill(t("map.col.class"), { n: matrix.students.length })}</th>
                      <th className="w-24 py-2 text-end font-semibold">{t("map.col.next")}</th>
                      <th className="w-24 py-2 text-end font-semibold">{t("map.col.mastered")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map(({ c, n }) => (
                      <SkillRow key={c.code} c={c} n={n} matrix={matrix} open={openSkill === c.code}
                        onToggle={() => setOpenSkill((o) => (o === c.code ? null : c.code))} />
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}

/** H42 : une compétence de la carte s'ouvre sur les élèves concernés (prénoms, comptes de l'école). */
function SkillRow({ c, n, matrix, open, onToggle }: {
  c: ClassMatrix["competencies"][number]; n: Counts; matrix: ClassMatrix; open: boolean; onToggle: () => void;
}) {
  const { t, lang } = useLang();
  const names = (pred: (st: ClassMatrix["students"][number]) => boolean) =>
    matrix.students.filter(pred).map((st) => st.display_name || st.external_ref).sort((a, b) => a.localeCompare(b));
  const next = names((st) => {
    const cell = st.cells[c.code];
    return !!cell && (cell.state === "progress" || (cell.state === "estimated" && cell.elo != null && cell.elo < 1500));
  });
  const mastered = names((st) => st.cells[c.code]?.state === "mastered");
  return (
    <>
      <tr className="border-t border-sand-200">
        <td className="py-3 pe-4 font-medium text-sand-800">
          <button onClick={onToggle} aria-expanded={open} className="text-start hover:text-brand-600 hover:underline">
            {lang === "ar" ? c.label_ar : c.label_en}
          </button>
          <CurriculumMark mark={c.curriculum_mark} className="mt-0.5" />
        </td>
        <td className="hidden py-3 pe-4 sm:table-cell"><ClassBar n={n} /></td>
        <td className="py-3 text-end tabular-nums text-sand-800">{n.nm + n.ne}</td>
        <td className="py-3 text-end tabular-nums text-sand-800">{n.mm}</td>
      </tr>
      {open && (
        <tr>
          <td colSpan={4} className="pb-4 text-sm text-sand-800">
            <p><span className="font-semibold">{t("map.col.next")}:</span> {next.length ? next.join(", ") : "—"}</p>
            <p className="mt-1"><span className="font-semibold">{t("map.col.mastered")}:</span> {mastered.length ? mastered.join(", ") : "—"}</p>
          </td>
        </tr>
      )}
    </>
  );
}

/** Barre empilée de la classe : maîtrisé mesuré, prochaine étape mesurée puis estimée, estimé sans lacune. */
function ClassBar({ n }: { n: Counts }) {
  const w = (k: number) => `${(k / Math.max(1, n.total)) * 100}%`;
  return (
    <div className="flex h-3 w-full overflow-hidden rounded-full bg-sand-100" aria-hidden>
      <span className="bg-teal-500" style={{ width: w(n.mm) }} />
      <span className="bg-gold-400" style={{ width: w(n.nm) }} />
      <span className="hatch-amber" style={{ width: w(n.ne) }} />
      <span className="hatch-sand" style={{ width: w(n.en) }} />
    </div>
  );
}

function Students({ students, classroomId, highlight, lead }: { students: StudentRow[]; classroomId: string; highlight: Set<string>; lead?: PlanAction }) {
  const { t, lang } = useLang();
  const [q, setQ] = useState("");
  const sorted = [...students].sort((a, b) => a.display_name.localeCompare(b.display_name, lang));
  const shown = sorted.filter((s) => s.display_name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      <label htmlFor="find-student" className="mb-2 block text-[15px] font-semibold text-sand-800">{t("class.find")}</label>
      <input id="find-student" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off"
        className="mb-6 min-h-[44px] w-full max-w-sm rounded-xl bg-white px-4 text-[15px] ring-1 ring-sand-300 focus:ring-brand-600" />
      <ul className="grid gap-x-8 rounded-2xl bg-white px-6 py-2 ring-1 ring-sand-200 sm:grid-cols-2 lg:grid-cols-4">
        {shown.map((s) => (
          <li key={s.student_id} className="border-b border-sand-200">
            <Link href={`/teacher/${classroomId}/s/${s.student_id}`} className="flex min-h-[52px] items-center gap-2 text-[17px] font-semibold text-sand-800 hover:text-brand-600">
              {s.display_name}
              {highlight.has(s.student_id) && <span className="h-2.5 w-2.5 rounded-full bg-gold-400" aria-label={t("class.ingroup")} />}
            </Link>
          </li>
        ))}
      </ul>
      {lead && highlight.size > 0 && (
        <Legend className="mt-5" items={[{ kind: "next", label: fill(t("class.legend.group"), { skill: lang === "ar" ? lead.root_cause.label_ar : lead.root_cause.label_en }) }]} />
      )}
    </>
  );
}
