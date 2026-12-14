"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppShell, useMe, useSuperContext } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, ErrorPanel, Legend, Loading, MasteryPill, PageHeader, SHOW_FIRST, ShowAll, Swatch, Tabs, cx, useDismiss, type SwatchKind } from "@/components/ui";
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
const GROUP_SWATCH: Record<Group, SwatchKind> = {
  next_measured: "next", next_estimated: "hatch-amber", mastered_measured: "mastered", mastered_estimated: "hatch-teal",
};
const groupOf = (c: CompetencyMastery): Group =>
  c.measured
    ? (c.mastered ? "mastered_measured" : "next_measured")
    : (isEstimatedMastered(c) ? "mastered_estimated" : "next_estimated");

// E6 · Fiche élève — refonte G2, maquettes v2 « Fiche élève », « Compétences », « Famille ».
// Ni centile ni comparaison : le diagnostic d'abord, les compétences regroupées par état.
function ProfileView({ classroomId, studentId }: { classroomId: string; studentId: string }) {
  const { t, lang, dir } = useLang();
  const me = useMe();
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

  const superCtx = useSuperContext();
  if (error) return <ErrorPanel detail={error} />;
  if (!profile) return <Loading label={t("common.loading")} />;

  const className = me?.classrooms.find((c) => c.id === classroomId)?.name ?? superCtx?.classroom.name ?? "";
  const grade = profile.restitution.level?.match(/\d+/)?.[0];
  const subtitle = [
    grade ? fill(t("profile.level"), { g: grade }) : null,
    fill(t("profile.pathway"), { n: profile.competencies.length }),
  ].filter(Boolean).join(" · ");

  return (
    <div>
      <div className="mb-6"><BackLink href={`/teacher/${classroomId}`}>{fill(t("shell.class"), { name: className })}</BackLink></div>
      <PageHeader title={profile.display_name} subtitle={subtitle} />
      {/* retours test 3 : passer d'une matière à l'autre sans quitter la fiche */}
      {(profile.classrooms?.length ?? 0) > 1 && (
        <nav aria-label={t("profile.classes")} className="-mt-2 mb-6 flex flex-wrap gap-2">
          {profile.classrooms!.map((c) => (
            <Link key={c.id} href={`/teacher/${c.id}/s/${studentId}`} aria-current={c.id === classroomId ? "page" : undefined}
              className={cx("rounded-full px-3 py-1 text-sm ring-1",
                c.id === classroomId ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-sand-700 ring-sand-300 hover:bg-sand-100")}>
              {c.name}
            </Link>
          ))}
        </nav>
      )}
      <Tabs<Tab>
        active={tab}
        onChange={setTab}
        tabs={[
          { key: "diagnosis", label: t("profile.tab.diagnosis") },
          { key: "skills", label: t("profile.tab.skills"), count: profile.competencies.length },
          { key: "family", label: t("profile.tab.family") },
          { key: "assessments", label: t("seq.record.title") },
        ]}
      />
      {tab === "assessments" && <TeacherAssessments studentId={studentId} classroomId={classroomId} />}
      {tab === "diagnosis" && (
        <div className="space-y-6">
          <Diagnosis profile={profile} studentId={studentId} onRemediate={setRemediate} />
          <SkillsSummary profile={profile} onSeeAll={() => setTab("skills")} />
        </div>
      )}
      {tab === "skills" && (
        <div className="space-y-6">
          <SkillsAll profile={profile} />
          {unlocks && unlocks.unlocks.length > 0 && (
            <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
              <h2 className="mb-2 text-lg font-semibold text-sand-800">{t("unlocks.title")}</h2>
              <ul>
                {unlocks.unlocks.map((u, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 border-t border-sand-200 py-3 text-[15px]">
                    <span className="text-sand-800">{lang === "ar" ? u.label_ar : u.label_en}</span>
                    <span className="text-sand-500">{formatDate(u.unlocked_at, lang)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
      {tab === "family" && (
        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
            <h2 className="text-lg font-semibold text-sand-800">{t("family.preview2")}</h2>
            <p className="mb-4 mt-1 text-[15px] text-sand-500">{t("family.preview2.body")}</p>
            <div className="rounded-2xl bg-sand-50 p-5">
              {family ? <FamilyNextStep data={family} /> : <p className="text-sm text-sand-500">{t("common.loading")}</p>}
            </div>
          </section>
          <GuardiansSection studentId={studentId} />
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

function Diagnosis({ profile, studentId, onRemediate }: { profile: StudentProfile; studentId: string; onRemediate: (code: string) => void }) {
  const { t, lang } = useLang();
  const primary = profile.diagnoses.find((d) => !d.is_self) ?? profile.diagnoses[0];
  const others = profile.diagnoses.filter((d) => d !== primary && d.gap !== primary.root_cause && d.gap !== primary.gap).slice(0, 3);
  if (!primary) {
    return (
      <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
        <h2 className="text-xl font-semibold text-sand-800">{t("profile.nogaps.title2")}</h2>
        <p className="mt-1 text-[15px] text-sand-500">{t("profile.nogaps.body")}</p>
      </section>
    );
  }
  const root = lang === "ar" ? primary.root_cause_label_ar : primary.root_cause_label;
  const gap = lang === "ar" ? primary.gap_label_ar : primary.gap_label;
  const best = profile.competencies.filter((c) => c.mastered).sort((a, b) => b.ability_elo - a.ability_elo)[0];
  const sentence = primary.is_self
    ? fill(t("profile.why.self"), { skill: root })
    : fill(t("profile.why.chain"), { gap, root });
  return (
    <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
      <p className="text-[15px] text-sand-500">{fill(t("profile.why.eyebrow"), { name: profile.display_name })}</p>
      <h2 className="mt-2 text-xl font-semibold leading-snug text-sand-800 sm:text-2xl">{sentence}</h2>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        {primary.is_self ? (
          best && <StepBox tone="mastered" kicker={t("profile.box.mastered")} label={lang === "ar" ? best.label_ar : best.label_en} />
        ) : (
          <StepBox tone="next" kicker={t("profile.box.missing")} label={root} />
        )}
        <svg className="rtl-flip shrink-0 text-sand-500" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" /></svg>
        {primary.is_self
          ? <StepBox tone="next" kicker={t("profile.box.next")} label={root} />
          : <StepBox tone="neutral" kicker={t("profile.box.blocks")} label={gap} />}
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <Button variant="secondary" onClick={() => onRemediate(primary.root_cause)}>{t("profile.practise")}</Button>
        <TutorExplain studentId={studentId} gapCode={primary.gap} />
      </div>
      {others.length > 0 && (
        <ul className="mt-5 border-t border-sand-200">
          {others.map((d) => (
            <li key={d.gap} className="flex flex-wrap items-center justify-between gap-3 border-b border-sand-200 py-3 last:border-0">
              <p className="text-[15px] text-sand-500">
                {t("profile.also")} <span className="text-sand-800">{lang === "ar" ? d.gap_label_ar : d.gap_label}</span>
              </p>
              <MasteryPill state="next">{t("profile.box.next")}</MasteryPill>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function StepBox({ tone, kicker, label }: { tone: "mastered" | "next" | "neutral"; kicker: string; label: string }) {
  const style = tone === "mastered" ? "bg-teal-50 text-teal-700" : tone === "next" ? "bg-gold-50 text-gold-700" : "bg-sand-50 text-sand-500";
  return (
    <div className={cx("rounded-xl px-5 py-3", style)}>
      <p className="text-sm font-semibold">{kicker}</p>
      <p className="mt-0.5 text-[15px] font-semibold text-sand-800">{label}</p>
    </div>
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
  return (
    <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-sand-800">{t("profile.tab.skills")}</h2>
        <Button variant="text" onClick={onSeeAll}>{fill(t("profile.seeall"), { n: profile.competencies.length })}</Button>
      </div>
      {next.length > 0 && (
        <div className="border-t border-sand-200 py-3">
          <p className="flex items-center gap-3 text-[15px] font-semibold text-sand-800">
            <Swatch kind={nextEstimated ? "hatch-amber" : "next"} />
            {nextEstimated ? t("profile.group.next_estimated") : t("profile.group.next_any")} · {next.length}
          </p>
          <ul className="mt-1 ps-7">
            {(openNext ? next : next.slice(0, SHOW_FIRST)).map((c) => <li key={c.code} className="border-t border-sand-200 py-2.5 text-[15px] text-sand-800 first:border-0">{lang === "ar" ? c.label_ar : c.label_en}</li>)}
          </ul>
          {next.length > SHOW_FIRST && (
            <div className="ps-7"><ShowAll expanded={openNext} total={next.length} onToggle={() => setOpenNext((o) => !o)} /></div>
          )}
        </div>
      )}
      {mastered.length > 0 && (
        <div className="border-t border-sand-200 py-3">
          <button onClick={() => setOpenMastered((o) => !o)} aria-expanded={openMastered} className="flex min-h-[44px] items-center gap-3 text-[15px] font-semibold text-sand-800">
            <span className={cx("inline-flex transition-transform", openMastered && "rotate-90 rtl:-rotate-90")}>
              <svg className="rtl-flip" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </span>
            <Swatch kind={nMeasuredMastered === mastered.length ? "mastered" : "hatch-teal"} />
            {fill(t("profile.group.mastered_all"), { n: mastered.length, m: nMeasuredMastered })}
          </button>
          {openMastered && (
            <ul className="mt-1 ps-7">
              {mastered.map((c) => <li key={c.code} className="border-t border-sand-200 py-2.5 text-[15px] text-sand-800 first:border-0">{lang === "ar" ? c.label_ar : c.label_en}</li>)}
            </ul>
          )}
        </div>
      )}
      {nEstimated > 0 && (
        <Legend className="border-t border-sand-200 pt-4" items={[{ kind: "hatch", label: fill(t("profile.legend.estimated"), { k: nEstimated, n: profile.competencies.length }) }]} />
      )}
    </section>
  );
}

function SkillsAll({ profile }: { profile: StudentProfile }) {
  const { t, lang } = useLang();
  const groups = GROUP_ORDER.map((g) => ({ g, items: profile.competencies.filter((c) => groupOf(c) === g) })).filter((x) => x.items.length > 0);
  return (
    <section className="rounded-2xl bg-white px-6 py-2 ring-1 ring-sand-200">
      {groups.map(({ g, items }, i) => (
        <div key={g} className={cx("py-4", i > 0 && "border-t border-sand-200")}>
          <p className="mb-2 flex items-center gap-3 text-[15px] font-semibold text-sand-800">
            <Swatch kind={GROUP_SWATCH[g]} /> {groupLabel(t, g, items.length)}
          </p>
          <ul className={cx("grid gap-x-10", items.length > 6 && "sm:grid-cols-2")}>
            {items.map((c) => (
              <li key={c.code} className="flex items-baseline justify-between gap-4 border-t border-sand-200 py-2.5 text-[15px]">
                <span className="text-sand-800">{lang === "ar" ? c.label_ar : c.label_en}</span>
                {c.grade != null && <span className="shrink-0 text-sm text-sand-500">{gradeLabel(t, c.grade)}</span>}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <Legend className="border-t border-sand-200 py-4" items={[{ kind: "hatch", label: t("profile.legend.hatch") }]} />
    </section>
  );
}

function GuardiansSection({ studentId }: { studentId: string }) {
  const { t } = useLang();
  const [guardians, setGuardians] = useState<Guardian[]>([]);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  useDismiss(menuRef, menu !== null, useCallback(() => setMenu(null), []));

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
    setMenu(null);
    await api.removeGuardian(studentId, userId);
    await load();
  }

  return (
    <section className="self-start rounded-2xl bg-white p-6 ring-1 ring-sand-200">
      <h2 className="text-lg font-semibold text-sand-800">{t("guardians.title2")}</h2>
      <p className="mb-4 mt-1 text-[15px] text-sand-500">{t("guardians.hint")}</p>
      {guardians.length > 0 && (
        <ul className="mb-5" ref={menuRef}>
          {guardians.map((g) => (
            <li key={g.user_id} className="relative flex min-h-[52px] items-center justify-between gap-3 border-t border-sand-200 py-2">
              <span className="text-[15px] font-semibold text-sand-800" data-ltr>{g.email}</span>
              <button aria-label={t("guardians.more")} aria-haspopup="menu" aria-expanded={menu === g.user_id}
                onClick={() => setMenu((m) => (m === g.user_id ? null : g.user_id))}
                className="grid h-11 w-11 place-items-center rounded-full text-sand-800 hover:bg-sand-50">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
              </button>
              {menu === g.user_id && (
                <div role="menu" className="absolute end-0 top-12 z-10 w-48 rounded-xl bg-white p-1.5 shadow-lift ring-1 ring-sand-200">
                  <button role="menuitem" onClick={() => remove(g.user_id)} className="block w-full rounded-lg px-3 py-2.5 text-start text-[15px] text-sand-800 hover:bg-sand-50">
                    {t("guardians.remove")}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add}>
        <label htmlFor="guardian-email" className="mb-2 block text-[15px] font-semibold text-sand-800">{t("guardians.link")}</label>
        <div className="flex gap-3">
          <input id="guardian-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" data-ltr
            className="min-h-[44px] min-w-0 flex-1 rounded-xl bg-white px-4 text-[15px] ring-1 ring-sand-300 focus:ring-brand-600" />
          <Button type="submit" variant="secondary" disabled={busy || !email}>{t("guardians.add")}</Button>
        </div>
      </form>
    </section>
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
    <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
      <h2 className="text-lg font-semibold text-sand-800">{t("seq.record.title")}</h2>
      <p className="mb-4 mt-1 text-[15px] text-sand-500">{t("seq.not_mastery")}</p>
      {rows.length === 0 ? <p className="text-sm text-sand-500">{t("seq.record.empty")}</p> : (
        <ul>
          {rows.map((r) => (
            <li key={r.sequence_id} className="flex flex-wrap items-center justify-between gap-3 border-t border-sand-200 py-3 text-[15px]">
              <a href={`/teacher/${r.classroom_id || classroomId}/assessments/${r.sequence_id}`} className="font-semibold text-brand-700 hover:underline" dir="auto">{r.title}</a>
              <span className="text-sand-600">
                {fill(t("seq.detail.answers"), { c: r.n_correct, n: r.n_items })}
                {r.last_answer_at ? ` · ${formatDate(r.last_answer_at, lang)}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
