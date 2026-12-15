"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AppShell, useMe } from "@/components/AppShell";
import { SequenceList } from "@/components/SequenceList";
import { CurriculumMark } from "@/components/CurriculumMark";
import { useLang } from "@/components/LanguageProvider";
import { Button, EmptyState, ErrorPanel, Legend, Loading, PageHeader, SHOW_FIRST, ShowAll, StatusPill, Tabs, cx } from "@/components/ui";
import { Icon } from "@/components/ds/Icon";
import { Disclosure, ListCard, NameChip, RankBadge } from "@/components/teacher-loop/parts";
import { api } from "@/lib/api";
import { DICT, fill, type DictKey } from "@/lib/i18n";
import { DOMAIN_ORDER, domainFor, domainLabel } from "@/lib/domains";
import type { ClassGap, ClassMatrix, PlanAction, PlanMember, StudentRow, WeeklyPlan } from "@/lib/types";

// E5 · Ma classe — maquettes v3 « EnsMaClasse », « EnsCarteCompetences », « EnsEleves », « EnsEvaluations ».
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
  // retours test 4 : tous les groupes du plan de la semaine, avec leur rang (pas seulement le premier)
  const [leadMembers, setLeadMembers] = useState<Map<string, number[]>>(new Map());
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
      const open = p.actions.filter((a) => a.status === "proposed");
      Promise.all(open.map((a) => api.planAction(a.id).then((d) => ({ rank: a.rank, d })).catch(() => null))).then((rows) => {
        // retours test 5 : un élève dans deux groupes les affiche tous les deux
        const m = new Map<string, number[]>();
        for (const r of rows) if (r) for (const mem of r.d.members ?? []) if (!mem.removed_by_teacher) m.set(mem.student_id, [...(m.get(mem.student_id) ?? []), r.rank]);
        m.forEach((v) => v.sort((a, b) => a - b));
        setLeadMembers(m);
      });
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
      <PageHeader guide="plan"
        eyebrow={eyebrow}
        title={top ? fill(t(canAct ? "class.headline" : "class.headline.ro"), { skill: topLabel }) : t("class.title")}
        subtitle={top ? (
          <>
            {fill(t("class.headline.sub"), { n: top.n })}{" "}
            <Link href={`/teacher/${classroomId}/week`} className="font-semibold text-action underline">{t(canAct ? "class.week.link2" : "class.week.see")}</Link>
          </>
        ) : undefined}
      />
      {!hasData ? (
        <>
          {/* retours test 3 : pas de données (ou matière sans question en mesure) — on le dit, et
              les élèves et les évaluations de l'enseignant restent accessibles */}
          <EmptyState art="noCheckIn" title={t("empty.class.title")}
            body={me?.classrooms.find((c) => c.id === classroomId)?.measurable === false ? t("week.nomeasure.body") : t("empty.class.body")} />
          <div className="mt-6">
            <Tabs<Tab>
              active={tab === "assessments" ? "assessments" : "students"}
              onChange={setTab}
              className="mb-5"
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
            className="mb-5"
            tabs={[
              { key: "priorities", label: t("class.tab.priorities"), count: gaps.length },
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
  if (gaps.length === 0) return <p className="text-ink-muted">{t("profile.nogaps.body")}</p>;
  return (
    <>
      <ListCard as="ol">
        {shown.map((g, i) => {
          const pct = Math.min(100, Math.round((g.student_count / Math.max(1, classSize)) * 100));
          const planned = g.in_plan ?? inPlan.has(g.root_cause);
          return (
            <PriorityRow key={g.root_cause} g={g} rank={i + 1} first={i === 0} pct={pct} planned={planned} classroomId={classroomId}
              canAdd={canAct && !planned && !!plan && g.not_in_plan_reason !== "no_plan"} adding={busy === g.root_cause} onAdd={() => add(g.root_cause)} />
          );
        })}
      </ListCard>
      {err && <p className="mt-3 text-sm text-ink" role="alert">{err}</p>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
        {gaps.length > SHOW_FIRST ? <ShowAll total={gaps.length} expanded={all} onToggle={() => setAll((a) => !a)} /> : <span />}
        <p className="flex items-center gap-2 text-sm text-ink-muted">
          <span aria-hidden className="hatch-amber inline-block h-2 w-8 shrink-0 rounded-full" />
          {t("class.legend.share")}
        </p>
      </div>
    </>
  );
}

/** Une priorité : rang, étape manquante, part de la classe, place dans le plan. Quand l'étape est
 * dans le plan de la semaine, « Show students » déplie les prénoms du groupe (chargés à la demande ;
 * hachuré = estimé). */
function PriorityRow({ g, rank, first, pct, planned, classroomId, canAdd, adding, onAdd }: {
  g: ClassGap; rank: number; first: boolean; pct: number; planned: boolean; classroomId: string;
  canAdd: boolean; adding: boolean; onAdd: () => void;
}) {
  const { t, lang } = useLang();
  const [open, setOpen] = useState(false);
  const [members, setMembers] = useState<PlanMember[] | null>(null);
  const actionId = g.plan_action_id ?? null;
  useEffect(() => {
    if (!open || !actionId || members) return;
    api.planAction(actionId).then((a) => setMembers((a.members ?? []).filter((m) => !m.removed_by_teacher))).catch(() => setMembers([]));
  }, [open, actionId, members]);
  const name = lang === "ar" ? g.root_cause_label_ar : g.root_cause_label_en;
  const href = actionId ? `/teacher/${classroomId}/actions/${actionId}` : null;
  return (
    <li className={cx("flex flex-wrap items-center gap-x-4 gap-y-2.5 px-5 py-4 sm:px-6", !first && "border-t border-line")}>
      <div className="flex min-w-0 flex-[1_1_280px] items-start gap-4 sm:items-center">
      <RankBadge n={rank} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {/* H42 : la ligne mène au groupe de la semaine quand l'étape y est */}
        {href ? (
          <Link href={href} className="font-display text-[17px] font-semibold text-ink hover:text-action hover:underline">{name}</Link>
        ) : (
          <p className="font-display text-[17px] font-semibold text-ink">{name}</p>
        )}
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
          <span className="tabular-nums">{fill(t("common.n_students"), { n: g.student_count })}</span>
          {/* retours test 3 : la barre suit le sens de lecture (plus de data-ltr) */}
          <span className="relative h-2 w-28 overflow-hidden rounded-full bg-unmeasured" aria-hidden>
            <span className="hatch-amber absolute inset-y-0 start-0 rounded-full" style={{ width: `${pct}%` }} />
          </span>
        </p>
        <CurriculumMark mark={g.curriculum_mark} />
        {!planned && g.not_in_plan_reason && (
          <p className="text-sm text-ink-muted">{t(`class.notinplan.${g.not_in_plan_reason}` as DictKey)}</p>
        )}
      </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 ps-12 sm:ps-0">
        {planned && <StatusPill tone="navy">{t("class.inplan")}</StatusPill>}
        {canAdd && <Button variant="secondary" size="sm" disabled={adding} onClick={onAdd}>{t("class.addtoplan")}</Button>}
        {planned && actionId && (
          <Disclosure open={open} onToggle={() => setOpen((o) => !o)}>{t(open ? "tl.students.hide" : "tl.students.show")}</Disclosure>
        )}
      </div>
      {open && actionId && (
        <div className="flex basis-full flex-col gap-2 pb-1 ps-12">
          {!members ? (
            <span className="block h-9 w-2/3 max-w-sm animate-pulse rounded-full bg-unmeasured" role="status" aria-label={t("common.loading")} />
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {members.map((m) => (
                  <NameChip key={m.student_id} estimated={m.root.state === "estimated"}>{m.display_name ?? m.external_ref ?? "—"}</NameChip>
                ))}
              </div>
              {members.some((m) => m.root.state === "estimated") && <p className="text-[13px] text-ink-muted">{t("tl.chips.hatched")}</p>}
            </>
          )}
        </div>
      )}
    </li>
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
  const { t } = useLang();
  const [onlyToWork, setOnlyToWork] = useState(true);
  const [openDomains, setOpenDomains] = useState<Set<string>>(new Set());
  const [openSkill, setOpenSkill] = useState<string | null>(null);
  const rows = useMemo(() => matrix.competencies.map((c) => ({ c, n: countsFor(matrix, c.code), d: domainFor(c) })), [matrix]);
  // domaines des fractions dans leur ordre, puis ceux des banques dans l'ordre d'apparition
  const domains = [...(DOMAIN_ORDER as readonly string[]).filter((d) => rows.some((r) => r.d === d)),
    ...Array.from(new Set(rows.map((r) => r.d).filter((d) => d.startsWith("bank:"))))];
  return (
    <>
      <div className="mb-4 flex gap-2.5" role="group">
        {([true, false] as const).map((v) => (
          <button key={String(v)} type="button" onClick={() => setOnlyToWork(v)} aria-pressed={onlyToWork === v}
            className={cx("min-h-[44px] rounded-full border-2 bg-surface px-4 text-[15px] text-ink",
              onlyToWork === v ? "border-action font-semibold" : "border-line font-medium hover:border-brand-200")}>
            {v ? t("map.filter.towork") : fill(t("map.filter.all"), { n: rows.length })}
          </button>
        ))}
      </div>
      <p className="mb-4 max-w-3xl text-sm text-ink-muted">{t("class.map.note")}</p>
      <ListCard as="div" className="px-5 py-1 sm:px-6">
        {domains.map((d, di) => {
          const inDomain = rows.filter((r) => r.d === d);
          const toWork = inDomain.filter((r) => r.n.nm + r.n.ne > 0);
          const expanded = !onlyToWork || openDomains.has(d);
          const shown = expanded ? inDomain : toWork;
          const hidden = inDomain.length - shown.length;
          return (
            <section key={d} className={cx("py-4", di > 0 && "border-t border-line")}>
              <div className="flex flex-wrap items-center justify-between gap-x-3">
                <h3 className="font-display text-[17px] font-semibold text-ink">
                  {domainLabel(t, d, (k) => k in DICT)} <span className="font-sans text-sm font-normal text-ink-muted">· {fill(t("common.n_skills"), { n: inDomain.length })}</span>
                </h3>
                {onlyToWork && hidden > 0 && (
                  <Button variant="text" size="sm" onClick={() => setOpenDomains((s) => new Set(s).add(d))}>
                    {fill(t(toWork.length ? "map.showmore" : "map.show"), { n: hidden })}
                  </Button>
                )}
              </div>
              {shown.length > 0 && (
                <table className="mt-1 w-full table-fixed">
                  {/* largeurs dans un colgroup : la colonne « classe » disparaît sur téléphone */}
                  <colgroup>
                    <col className="w-[56%] sm:w-[40%]" />
                    <col className="hidden sm:table-column" />
                    <col className="w-[22%] sm:w-24" />
                    <col className="w-[22%] sm:w-24" />
                  </colgroup>
                  <thead>
                    <tr className="text-[13px] text-ink-muted">
                      <th scope="col" className="py-2 text-start font-medium">{t("map.col.skill")}</th>
                      <th scope="col" className="hidden py-2 text-start font-medium sm:table-cell">{fill(t("map.col.class"), { n: matrix.students.length })}</th>
                      <th scope="col" className="py-2 text-end font-medium">{t("map.col.next")}</th>
                      <th scope="col" className="py-2 text-end font-medium">{t("map.col.mastered")}</th>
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
      </ListCard>
      <Legend className="mt-4" items={[
        { kind: "mastered", label: t("map.legend.mm") },
        { kind: "next", label: t("map.legend.nm") },
        { kind: "hatch-amber", label: t("map.legend.ne") },
        { kind: "hatch", label: t("map.legend.en") },
      ]} />
    </>
  );
}

/** H42 : une compétence de la carte s'ouvre sur les élèves concernés (prénoms, comptes de l'école). */
function SkillRow({ c, n, matrix, open, onToggle }: {
  c: ClassMatrix["competencies"][number]; n: Counts; matrix: ClassMatrix; open: boolean; onToggle: () => void;
}) {
  const { t, lang } = useLang();
  const isNext = (st: ClassMatrix["students"][number]) => {
    const cell = st.cells[c.code];
    return !!cell && (cell.state === "progress" || (cell.state === "estimated" && cell.elo != null && cell.elo < 1500));
  };
  const byName = (a: ClassMatrix["students"][number], b: ClassMatrix["students"][number]) =>
    (a.display_name || a.external_ref).localeCompare(b.display_name || b.external_ref);
  const next = matrix.students.filter(isNext).sort(byName);
  const mastered = matrix.students.filter((st) => st.cells[c.code]?.state === "mastered").sort(byName);
  const chips = (list: ClassMatrix["students"], estimated: (st: ClassMatrix["students"][number]) => boolean) =>
    list.length ? (
      <span className="flex flex-wrap gap-2">
        {list.map((st) => <NameChip key={st.student_id} estimated={estimated(st)}>{st.display_name || st.external_ref}</NameChip>)}
      </span>
    ) : <span className="text-ink-muted">—</span>;
  return (
    <>
      <tr className="border-t border-line">
        <td className="py-2 pe-4 align-middle">
          <button type="button" onClick={onToggle} aria-expanded={open}
            className="flex min-h-[44px] items-center gap-1.5 text-start font-semibold text-ink hover:text-action">
            <span>{lang === "ar" ? c.label_ar : c.label_en}</span>
            <Icon name="chevron-down" size={14} className={cx("text-action transition-transform", open && "rotate-180")} />
          </button>
          <CurriculumMark mark={c.curriculum_mark} className="-mt-1 mb-1" />
        </td>
        <td className="hidden py-2 pe-4 align-middle sm:table-cell"><ClassBar n={n} /></td>
        <td className="py-2 text-end align-middle tabular-nums text-ink">{n.nm + n.ne}</td>
        <td className="py-2 text-end align-middle tabular-nums text-ink">{n.mm}</td>
      </tr>
      {open && (
        <tr>
          <td colSpan={4} className="pb-4">
            <div className="flex flex-col gap-3 rounded-2xl bg-ground px-4 py-3.5 text-sm [&_span.border-line]:bg-surface">
              <div className="flex flex-col gap-1.5">
                <p className="font-semibold text-ink">{t("map.col.next")}</p>
                {chips(next, (st) => st.cells[c.code]?.state === "estimated")}
              </div>
              <div className="flex flex-col gap-1.5">
                <p className="font-semibold text-ink">{t("map.col.mastered")}</p>
                {chips(mastered, () => false)}
              </div>
              {next.some((st) => st.cells[c.code]?.state === "estimated") && <p className="text-[13px] text-ink-muted">{t("tl.chips.hatched")}</p>}
            </div>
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
    <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-unmeasured" aria-hidden>
      {n.mm > 0 && <span className="bg-mastered" style={{ width: w(n.mm) }} />}
      {n.nm > 0 && <span className="bg-progress" style={{ width: w(n.nm) }} />}
      {n.ne > 0 && <span className="hatch-amber" style={{ width: w(n.ne) }} />}
      {n.en > 0 && <span className="hatch-sand" style={{ width: w(n.en) }} />}
    </div>
  );
}

function Students({ students, classroomId, highlight, lead }: { students: StudentRow[]; classroomId: string; highlight: Map<string, number[]>; lead?: PlanAction }) {
  const { t, lang } = useLang();
  const me = useMe();
  const [q, setQ] = useState("");
  const sorted = [...students].sort((a, b) => a.display_name.localeCompare(b.display_name, lang));
  const shown = sorted.filter((s) => s.display_name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      <label htmlFor="find-student" className="mb-1.5 block text-sm font-medium text-ink">{t("class.find")}</label>
      <div className="relative mb-4 w-full max-w-sm">
        <Icon name="search" size={18} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-ink-muted" />
        <input id="find-student" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off"
          className="min-h-[48px] w-full rounded-2xl border border-line bg-surface pe-4 ps-11 text-ink focus:border-action" />
      </div>
      {/* K4 : dans un espace individuel, l'enseignant gère lui-même ses élèves et leurs cartes. */}
      {me?.individual && (
        <p className="mb-4">
          <Link href={students.length === 0 ? "/teacher/students/add" : "/teacher/students"} className="inline-flex min-h-[44px] items-center gap-1.5 font-semibold text-action hover:underline">
            {t(students.length === 0 ? "cards.add.cta" : "cards.manage")}<Icon name="chevron-right" size={14} />
          </Link>
        </p>
      )}
      {shown.length === 0 ? (
        <p className="text-ink-muted">{t("tl.students.none")}</p>
      ) : (
        <ListCard className="grid gap-x-10 px-5 py-1 sm:grid-cols-2 sm:px-6">
          {shown.map((s) => (
            <li key={s.student_id} className="border-b border-line last:border-b-0 sm:[&:nth-last-child(2):nth-child(odd)]:border-b-0">
              <Link href={`/teacher/${classroomId}/s/${s.student_id}`} className="group flex min-h-[56px] items-center gap-3 py-2">
                <span className="min-w-0 flex-1 truncate font-semibold text-ink group-hover:text-action">{s.display_name}</span>
                {(highlight.get(s.student_id) ?? []).map((n) => <StatusPill key={n} tone="navy">{fill(t("tl.students.ingroup.n"), { n })}</StatusPill>)}
                <span className="inline-flex items-center gap-1 font-medium text-action group-hover:underline">
                  {t("tl.students.open")}<Icon name="chevron-right" size={14} />
                </span>
              </Link>
            </li>
          ))}
        </ListCard>
      )}
      <div className="mt-4 flex flex-col gap-1.5 text-sm text-ink-muted">
        {lead && highlight.size > 0 && (
          <p className="flex items-center gap-2">
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full bg-action" />
            {t("class.legend.groups")}
          </p>
        )}
        <p>{t("tl.students.order")}</p>
      </div>
    </>
  );
}
