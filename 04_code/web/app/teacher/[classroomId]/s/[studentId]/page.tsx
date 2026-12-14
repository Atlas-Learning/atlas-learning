"use client";

import { useEffect, useState } from "react";
import { AppShell, useMe, useSuperContext } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, ErrorPanel, Legend, Loading, PageHeader, SHOW_FIRST, ShowAll, StatusPill, Tabs, TileMark, cx, type SwatchKind } from "@/components/ui";
import { Field, FootNote, MoreMenu, Panel, PanelTitle, inputClass, linkClass } from "@/components/teacher-tools/kit";
import { Icon } from "@/components/ds/Icon";
import Link from "next/link";
import { BackLink } from "@/components/BackLink";
import { TutorExplain } from "@/components/TutorExplain";
import { RemediationModal } from "@/components/RemediationModal";
import { api, type Guardian } from "@/lib/api";
import type { CompetencyMastery, FamilySummary, StudentProfile, UnlockHistory } from "@/lib/types";
import { FamilyNextStep } from "@/components/FamilyNextStep";
import { isEstimatedMastered } from "@/lib/mastery";
import { fill, type DictKey } from "@/lib/i18n";
import { gradeLabel } from "@/lib/grade";
import { formatDate } from "@/lib/format";
import type { StudentSequenceRecord } from "@/lib/types";

export default function StudentProfilePage({
  params,
}: {
  params: { classroomId: string; studentId: string };
}) {
  return (
    <AppShell>
      <ProfileView classroomId={params.classroomId} studentId={params.studentId} />
    </AppShell>
  );
}

type Tab = "diagnosis" | "skills" | "family" | "assessments";
type Group = "next_measured" | "next_estimated" | "mastered_measured" | "mastered_estimated";
const GROUP_ORDER: Group[] = ["next_measured", "next_estimated", "mastered_measured", "mastered_estimated"];
const groupOf = (c: CompetencyMastery): Group =>
  c.measured
    ? (c.mastered ? "mastered_measured" : "next_measured")
    : (isEstimatedMastered(c) ? "mastered_estimated" : "next_estimated");

// E6 · Fiche élève — refonte G2, maquettes v2 « Fiche élève », « Compétences », « Famille ».
// Ni centile ni comparaison : le diagnostic d'abord, les compétences regroupées par état.
function ProfileView({ classroomId, studentId }: { classroomId: string; studentId: string }) {
  const { t, lang, dir } = useLang();
  const me = useMe();
  const superCtx = useSuperContext();
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [remediate, setRemediate] = useState<string | null>(null);
  const [unlocks, setUnlocks] = useState<UnlockHistory | null>(null);
  const [family, setFamily] = useState<FamilySummary | null>(null);
  const [tab, setTab] = useState<Tab>("diagnosis");

  // Point 13 : la fiche suit la matière de la classe ouverte (maths, sciences…).
  const classSubject = me?.classrooms.find((c) => c.id === classroomId)?.subject;
  useEffect(() => {
    if (!me) return;
    api.studentProfile(studentId, classSubject).then(setProfile).catch((e) => setError(e.message));
    api.studentUnlocks(studentId).then(setUnlocks).catch(() => setUnlocks(null));
    api.familySummary(studentId, undefined, classSubject).then(setFamily).catch(() => setFamily(null));
  }, [studentId, classSubject, me]);

  if (error) return <ErrorPanel detail={error} />;
  if (!profile) return <Loading label={t("common.loading")} />;

  const className = me?.classrooms.find((c) => c.id === classroomId)?.name ?? superCtx?.classroom.name ?? "";
  const grade = profile.restitution.level?.match(/\d+/)?.[0];
  const eyebrow = [
    profile.display_name,
    className ? fill(t("shell.class"), { name: className }) : null,
    grade ? fill(t("profile.level"), { g: grade }) : null,
    fill(t("profile.pathway"), { n: profile.competencies.length }),
  ].filter(Boolean).join(" · ");
  // Le titre dit la conclusion de l'onglet (maquettes v3) ; le nom reste dans le sur-titre.
  const primary = primaryDiagnosis(profile);
  const nMeasuredMastered = profile.competencies.filter((c) => c.measured && c.mastered).length;
  const title = tab === "diagnosis"
    ? (primary ? diagnosisSentence(t, lang, primary) : t("profile.nogaps.title2"))
    : tab === "skills"
      ? fill(t("tt.profile.skills.title"), { name: profile.display_name, m: nMeasuredMastered, n: profile.competencies.length })
      : profile.display_name;

  return (
    <div>
      <BackLink href={`/teacher/${classroomId}`}>{fill(t("shell.class"), { name: className })}</BackLink>
      <PageHeader
        guide={tab === "diagnosis" ? "hello" : undefined}
        eyebrow={eyebrow}
        title={title}
        actions={tab === "diagnosis" && primary
          ? <Button variant="secondary" onClick={() => setRemediate(primary.root_cause)}>{t("profile.practise")}</Button>
          : undefined}
      />
      {/* retours test 3 (U22) : passer d'une matière à l'autre sans quitter la fiche */}
      {(profile.classrooms?.length ?? 0) > 1 && (
        <nav aria-label={t("profile.classes")} className="-mt-1 mb-4 flex flex-wrap gap-2">
          {profile.classrooms!.map((c) => (
            <Link key={c.id} href={`/teacher/${c.id}/s/${studentId}`} aria-current={c.id === classroomId ? "page" : undefined}
              className={cx("inline-flex min-h-[40px] items-center rounded-full border-2 px-4 text-[15px]",
                c.id === classroomId ? "border-action bg-action-tint font-semibold text-ink" : "border-line bg-surface font-medium text-ink hover:border-brand-200")}>
              {c.name}
            </Link>
          ))}
        </nav>
      )}
      <Tabs<Tab>
        active={tab}
        onChange={setTab}
        className="!mb-4"
        tabs={[
          { key: "diagnosis", label: t("profile.tab.diagnosis") },
          { key: "skills", label: t("profile.tab.skills"), count: profile.competencies.length },
          { key: "family", label: t("profile.tab.family") },
          { key: "assessments", label: t("seq.record.title") },
        ]}
      />
      {tab === "assessments" && <TeacherAssessments studentId={studentId} classroomId={classroomId} />}
      {tab === "diagnosis" && (
        <div className="flex flex-wrap items-start gap-5">
          <div className="min-w-0 flex-[1.5_1_420px]"><Diagnosis profile={profile} studentId={studentId} /></div>
          <div className="min-w-0 flex-[1_1_300px]"><SkillsSummary profile={profile} onSeeAll={() => setTab("skills")} /></div>
        </div>
      )}
      {tab === "skills" && (
        <div className="flex flex-col gap-5">
          <SkillsAll profile={profile} />
          {unlocks && unlocks.unlocks.length > 0 && (
            <Panel className="!pb-2">
              <PanelTitle>{t("unlocks.title")}</PanelTitle>
              <ul className="mt-2">
                {unlocks.unlocks.map((u, i) => (
                  <li key={i} className="flex items-center gap-3 border-t border-line py-3 first:border-t-0">
                    <TileMark kind="mastered" />
                    <span className="min-w-0 flex-1 font-semibold text-ink">{lang === "ar" ? u.label_ar : u.label_en}</span>
                    <span className="shrink-0 text-sm text-ink-muted">{formatDate(u.unlocked_at, lang)}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      )}
      {tab === "family" && (
        <div className="flex flex-wrap items-start gap-5">
          <Panel className="min-w-0 flex-[1.4_1_380px]">
            <PanelTitle sub={t("family.preview2.body")}>{t("family.preview2")}</PanelTitle>
            <div className="mt-4 rounded-2xl bg-ground p-3 sm:p-4">
              {family ? <FamilyNextStep data={family} /> : <p className="text-sm text-ink-muted">{t("common.loading")}</p>}
            </div>
          </Panel>
          <div className="min-w-0 flex-[1_1_300px]"><GuardiansSection studentId={studentId} /></div>
        </div>
      )}

      {remediate && (
        <div dir={dir}>
          <RemediationModal competencyCode={remediate} classroomId={classroomId} studentId={studentId}
            onClose={() => setRemediate(null)} />
        </div>
      )}
    </div>
  );
}

type Diag = StudentProfile["diagnoses"][number];
const primaryDiagnosis = (profile: StudentProfile): Diag | undefined => profile.diagnoses.find((d) => !d.is_self) ?? profile.diagnoses[0];
function diagnosisSentence(t: (k: DictKey) => string, lang: string, primary: Diag) {
  const root = lang === "ar" ? primary.root_cause_label_ar : primary.root_cause_label;
  const gap = lang === "ar" ? primary.gap_label_ar : primary.gap_label;
  return primary.is_self ? fill(t("profile.why.self"), { skill: root }) : fill(t("profile.why.chain"), { gap, root });
}

function Diagnosis({ profile, studentId }: { profile: StudentProfile; studentId: string }) {
  const { t, lang } = useLang();
  const primary = primaryDiagnosis(profile);
  if (!primary) {
    return (
      <Panel>
        <PanelTitle sub={t("profile.nogaps.body")}>{t("profile.nogaps.title2")}</PanelTitle>
      </Panel>
    );
  }
  const others = profile.diagnoses.filter((d) => d !== primary && d.gap !== primary.root_cause && d.gap !== primary.gap).slice(0, 3);
  const root = lang === "ar" ? primary.root_cause_label_ar : primary.root_cause_label;
  const gap = lang === "ar" ? primary.gap_label_ar : primary.gap_label;
  const best = profile.competencies.filter((c) => c.mastered).sort((a, b) => b.ability_elo - a.ability_elo)[0];
  // Mesuré ou estimé : la tuile et la ligne de détail le disent pour chaque étape (invariant 3).
  const stateOf = (code: string): { tile: SwatchKind; detail?: string } => {
    const c = profile.competencies.find((x) => x.code === code);
    if (!c) return { tile: "unmeasured" };
    const g = groupOf(c);
    return { tile: !c.measured ? "hatch" : c.mastered ? "mastered" : "next", detail: t(`profile.group.${g}` as DictKey) };
  };
  const steps: { kicker: string; label: string; code?: string }[] = primary.is_self
    ? [...(best ? [{ kicker: t("profile.box.mastered"), label: lang === "ar" ? best.label_ar : best.label_en, code: best.code }] : []),
      { kicker: t("profile.box.next"), label: root, code: primary.root_cause }]
    : [{ kicker: t("profile.box.missing"), label: root, code: primary.root_cause },
      { kicker: t("profile.box.blocks"), label: gap, code: primary.gap }];
  return (
    <Panel className="!pb-3">
      <PanelTitle>{fill(t("profile.why.eyebrow"), { name: profile.display_name })}</PanelTitle>
      <ol className="mt-1.5">
        {steps.map((st, i) => {
          const state = st.code ? stateOf(st.code) : { tile: "unmeasured" as SwatchKind };
          return (
            <li key={i} className="flex items-center gap-3.5 py-3">
              <TileMark kind={state.tile} size={52} />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink-muted">{st.kicker}</p>
                <p className="font-display text-lg font-semibold leading-6 text-ink">{st.label}</p>
                {state.detail && <p className="text-sm text-ink-muted">{state.detail}</p>}
              </div>
            </li>
          );
        })}
      </ol>
      <TutorExplain studentId={studentId} gapCode={primary.gap} studentName={profile.display_name} />
      {others.length > 0 && (
        <ul className="mt-2 border-t border-line">
          {others.map((d) => (
            <li key={d.gap} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-line py-3 last:border-0">
              <p className="min-w-0 flex-[1_1_220px] text-ink-muted">
                {t("profile.also")} <span className="font-semibold text-ink">{lang === "ar" ? d.gap_label_ar : d.gap_label}</span>
              </p>
              <StatusPill tone="amber">{t("profile.box.next")}</StatusPill>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function groupLabel(t: (k: DictKey) => string, g: Group, n: number, measured?: number) {
  if (g === "mastered_estimated" && measured != null) return fill(t("profile.group.mastered_all"), { n, m: measured });
  return `${t(`profile.group.${g}` as DictKey)} · ${n}`;
}

function SkillsSummary({ profile, onSeeAll }: { profile: StudentProfile; onSeeAll: () => void }) {
  const { t, lang } = useLang();
  const next = profile.competencies.filter((c) => !c.mastered && !isEstimatedMastered(c));
  const mastered = profile.competencies.filter((c) => c.mastered || isEstimatedMastered(c));
  const nMeasuredMastered = mastered.filter((c) => c.measured).length;
  const nEstimated = profile.competencies.filter((c) => !c.measured).length;
  const nextEstimated = next.length > 0 && next.every((c) => !c.measured);
  const [openMastered, setOpenMastered] = useState(false);
  const [openNext, setOpenNext] = useState(false);
  const row = "border-t border-line py-2.5 text-ink first:border-t-0";
  return (
    <Panel className="!pb-3">
      <PanelTitle>{t("profile.tab.skills")}</PanelTitle>
      {next.length > 0 && (
        <div className="mt-3 border-t border-line pt-3">
          <p className="flex items-center gap-2.5 font-semibold text-ink">
            <TileMark kind={nextEstimated ? "hatch" : "next"} />
            {nextEstimated ? t("profile.group.next_estimated") : t("profile.group.next_any")} · {next.length}
          </p>
          <ul className="mt-1 ps-[38px]">
            {(openNext ? next : next.slice(0, SHOW_FIRST)).map((c) => <li key={c.code} className={row}>{lang === "ar" ? c.label_ar : c.label_en}</li>)}
          </ul>
          {next.length > SHOW_FIRST && (
            <div className="ps-[30px]"><ShowAll expanded={openNext} total={next.length} onToggle={() => setOpenNext((o) => !o)} /></div>
          )}
        </div>
      )}
      {mastered.length > 0 && (
        <div className="mt-3 border-t border-line pt-1.5">
          <button type="button" onClick={() => setOpenMastered((o) => !o)} aria-expanded={openMastered} className="flex min-h-[44px] w-full items-center gap-2.5 text-start font-semibold text-ink">
            <TileMark kind={nMeasuredMastered === mastered.length ? "mastered" : "hatch"} />
            <span className="min-w-0 flex-1">{fill(t("profile.group.mastered_all"), { n: mastered.length, m: nMeasuredMastered })}</span>
            <Icon name="chevron-down" size={16} className={cx("text-ink-muted transition-transform", openMastered && "rotate-180")} />
          </button>
          {openMastered && (
            <ul className="mt-1 ps-[38px]">
              {mastered.map((c) => <li key={c.code} className={row}>{lang === "ar" ? c.label_ar : c.label_en}</li>)}
            </ul>
          )}
        </div>
      )}
      <div className="mt-2 border-t border-line">
        <button type="button" onClick={onSeeAll} className={linkClass}>{fill(t("profile.seeall"), { n: profile.competencies.length })}</button>
      </div>
      {nEstimated > 0 && (
        <Legend className="border-t border-line pt-3 !text-sm !text-ink-muted [&_li]:items-start" items={[{ kind: "hatch", label: fill(t("profile.legend.estimated"), { k: nEstimated, n: profile.competencies.length }) }]} />
      )}
    </Panel>
  );
}

const GROUP_TILE: Record<Group, SwatchKind> = {
  next_measured: "next", next_estimated: "hatch", mastered_measured: "mastered", mastered_estimated: "hatch",
};

function SkillsAll({ profile }: { profile: StudentProfile }) {
  const { t, lang } = useLang();
  const groups = GROUP_ORDER.map((g) => ({ g, items: profile.competencies.filter((c) => groupOf(c) === g) })).filter((x) => x.items.length > 0);
  return (
    <>
      <Panel className="!py-2">
        {groups.map(({ g, items }, i) => (
          <div key={g} className={cx("py-3.5", i > 0 && "border-t border-line")}>
            <h2 className="mb-1.5 flex items-center gap-2.5 font-display text-[17px] font-semibold text-ink">
              <TileMark kind={GROUP_TILE[g]} /> {groupLabel(t, g, items.length)}
            </h2>
            <ul className={cx("grid gap-x-10", items.length > 6 && "sm:grid-cols-2")}>
              {items.map((c) => (
                <li key={c.code} className="flex items-baseline justify-between gap-4 border-t border-line py-2.5">
                  <span className="font-semibold text-ink">{lang === "ar" ? c.label_ar : c.label_en}</span>
                  {c.grade != null && <span className="shrink-0 text-sm text-ink-muted">{gradeLabel(t, c.grade)}</span>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Panel>
      <Legend className="px-1" items={[
        { kind: "mastered", label: t("profile.box.mastered") },
        { kind: "next", label: t("profile.group.next_any") },
        { kind: "hatch", label: t("profile.legend.hatch") },
      ]} />
    </>
  );
}

function GuardiansSection({ studentId }: { studentId: string }) {
  const { t } = useLang();
  const [guardians, setGuardians] = useState<Guardian[]>([]);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      setGuardians((await api.listGuardians(studentId)).guardians);
    } catch {
      setGuardians([]);
    }
  }
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentId]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!email) return;
    setBusy(true);
    try {
      await api.addGuardian(studentId, email);
      setEmail("");
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function remove(userId: string) {
    await api.removeGuardian(studentId, userId);
    await load();
  }

  return (
    <div className="flex flex-col gap-5">
      <Panel className={cx(guardians.length > 0 && "!pb-2")}>
        <PanelTitle sub={t("guardians.hint")}>{t("guardians.title2")}</PanelTitle>
        {guardians.length > 0 && (
          <ul className="mt-3">
            {guardians.map((g) => (
              <li key={g.user_id} className="flex min-h-[56px] items-center gap-3 border-t border-line py-2">
                <span className="min-w-0 flex-1 break-all font-semibold text-ink" data-ltr>{g.email}</span>
                <MoreMenu label={t("guardians.more")} items={[{ label: t("guardians.remove"), icon: "trash", danger: true, onSelect: () => remove(g.user_id) }]} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel as="form" onSubmit={add}>
        <Field label={t("guardians.link")} htmlFor="guardian-email">
          <div className="flex flex-wrap gap-3">
            <input id="guardian-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" data-ltr
              placeholder={t("guardians.placeholder")} className={cx(inputClass, "!w-auto min-w-0 flex-[1_1_180px]")} />
            <Button type="submit" variant="secondary" disabled={busy || !email}>{t("guardians.add")}</Button>
          </div>
        </Field>
      </Panel>
    </div>
  );
}

/** Phase I (I4) : les évaluations de l'enseignant dans le dossier de l'élève. Séparées de la
 * maîtrise Atlas, qu'elles ne changent jamais (décision du 2026-12-13). */
function TeacherAssessments({ studentId, classroomId }: { studentId: string; classroomId: string }) {
  const { t, lang } = useLang();
  const [rows, setRows] = useState<StudentSequenceRecord[] | null>(null);
  useEffect(() => {
    api.studentSequences(studentId).then((r) => setRows(r.sequences)).catch(() => setRows([]));
  }, [studentId]);
  if (!rows) return <Loading label={t("common.loading")} />;
  return (
    <>
      <Panel className={cx(rows.length > 0 && "!pb-2")}>
        <PanelTitle sub={rows.length === 0 ? t("seq.record.empty") : undefined}>{t("seq.record.title")}</PanelTitle>
        {rows.length > 0 && (
          <ul className="mt-2">
            {rows.map((r) => {
              const href = `/teacher/${r.classroom_id || classroomId}/assessments/${r.sequence_id}`;
              return (
                <li key={r.sequence_id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line py-3 first:border-t-0">
                  <div className="min-w-0 flex-[1_1_240px]">
                    <p className="font-semibold text-ink" dir="auto">{r.title}</p>
                    <p className="text-sm text-ink-muted">
                      {fill(t("seq.detail.answers"), { c: r.n_correct, n: r.n_items })}
                      {r.last_answer_at ? ` · ${formatDate(r.last_answer_at, lang)}` : ""}
                    </p>
                  </div>
                  <Link href={href} className={linkClass}>{t("tt.open.results")}</Link>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      <FootNote>{t("seq.not_mastery")}</FootNote>
    </>
  );
}
