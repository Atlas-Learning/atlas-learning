"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { Button, ErrorPanel, Legend, Loading, PageHeader, StatusPill, cx } from "@/components/ui";
import { BackLink } from "@/components/BackLink";
import { api, ApiError } from "@/lib/api";
import type { Lesson, PlanAction, SchoolItem, StudentRow } from "@/lib/types";
import { SchoolItemRow } from "@/components/SchoolItemRow";
import { fill, type DictKey } from "@/lib/i18n";
import { formatDate } from "@/lib/format";
import { CurriculumMark } from "@/components/CurriculumMark";

// E3 · Groupe et mini-leçon — refonte G2, maquettes v2 « Groupe et leçon » et « mode édition ».
export default function ActionPage({ params }: { params: { classroomId: string; actionId: string } }) {
  return (
    <AppShell>
      <ActionView classroomId={params.classroomId} actionId={params.actionId} />
    </AppShell>
  );
}

function ActionView({ classroomId, actionId }: { classroomId: string; actionId: string }) {
  const { t, lang } = useLang();
  const confirm = useConfirm();
  const me = useMe();
  const router = useRouter();
  // F2 : le super admin agit comme l'enseignant de la classe (l'API l'autorise, l'ouverture est journalisée).
  const isTeacher = (me?.roles.includes("teacher") && me.classrooms.some((c) => c.id === classroomId)) || !!me?.roles.includes("super_admin");
  const [action, setAction] = useState<PlanAction | null>(null);
  const [lesson, setLesson] = useState<Lesson | null>(null);
  // retours test 3 : tant que la leçon charge, on n'affiche pas « No lesson yet »
  const [lessonPending, setLessonPending] = useState(false);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  // retours test 3 : « Annuler » rétablit le groupe tel qu'il était à l'ouverture du mode édition
  const [snapshot, setSnapshot] = useState<string[] | null>(null);
  const [toAdd, setToAdd] = useState("");
  const [projecting, setProjecting] = useState(false);

  const load = useCallback(() => {
    api.planAction(actionId).then((a) => {
      setAction(a);
      if (a.lesson_id) {
        setLessonPending(true);
        api.lesson(a.lesson_id).then(setLesson).catch(() => setLesson(null)).finally(() => setLessonPending(false));
      }
    }).catch((e) => setError(e instanceof ApiError ? e.detail : (e as Error).message));
    api.classStudents(classroomId).then((r) => setStudents(r.students)).catch(() => undefined);
  }, [actionId, classroomId]);

  useEffect(() => { load(); }, [load]);

  if (error) return <ErrorPanel detail={error} />;
  if (!action) return <Loading label={t("common.loading")} />;

  const label = (c: { label_en: string; label_ar: string }) => (lang === "ar" ? c.label_ar : c.label_en);
  const members = action.members ?? [];
  const active = members.filter((m) => !m.removed_by_teacher);
  const removed = members.filter((m) => m.removed_by_teacher);
  const inGroup = new Set(members.map((m) => m.student_id));
  const candidates = students.filter((s) => !inGroup.has(s.student_id));
  const useAr = lang === "ar" && lesson?.arabic_complete && lesson.status !== "draft";
  const editable = isTeacher && action.status === "proposed";
  const nEstimated = active.filter((m) => m.root.state === "estimated").length;
  const sameSkill = action.root_cause.competency_id === action.blocked.competency_id;
  const name = (m: { display_name: string | null; external_ref: string | null }) => m.display_name ?? m.external_ref ?? "—";

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    try { await fn(); load(); } catch (e) { setError(e instanceof ApiError ? e.detail : (e as Error).message); } finally { setBusy(null); }
  };

  async function taught() {
    // H14 : confirmation ; l'annulation reste possible tant que le re-check n'a pas commencé.
    if (!(await confirm({ body: t("group.taught.confirm"), confirmLabel: t("group.taught") }))) return;
    setBusy("taught");
    try {
      const r = await api.planActionDone(action!.id);
      router.push(`/teacher/${classroomId}/checkin/${r.recheck.id}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.detail : (e as Error).message);
      setBusy(null);
    }
  }

  const subtitle = lessonPending ? "" : lesson
    ? fill(t(sameSkill ? "group.sub.same" : "group.sub.blocked"), { m: lesson.duration_min, skill: label(action.blocked) })
    : t(isTeacher ? "group.sub.nolesson" : "group.sub.nolesson.ro");   // H37 : pas « mark it as taught » sans le bouton

  return (
    <div>
      {/* H13 (retours test 2026-12) : vraie projection de la leçon, plein écran, gros caractères. */}
      {projecting && lesson && (
        <LessonProjection
          title={useAr ? lesson.title_ar ?? lesson.title_en : lesson.title_en}
          steps={lesson.steps.map((st) => ({ kind: t(`group.step.${st.kind}` as DictKey), body: useAr && st.body_ar ? st.body_ar : st.body_en,
            rtl: !!(useAr && st.body_ar), minutes: st.minutes }))}
          onExit={() => setProjecting(false)}
        />
      )}
      <div className="mb-6 print:hidden"><BackLink href={`/teacher/${classroomId}/week`}>{t("week.title")}</BackLink></div>
      <PageHeader
        title={fill(t("group.headline"), { skill: label(action.root_cause), n: active.length })}
        subtitle={<>{subtitle}{action.root_cause.curriculum_mark && <span className="mt-1 block"><CurriculumMark mark={action.root_cause.curriculum_mark} /></span>}</>}
      />

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Groupe : des prénoms (G0), l'édition derrière « Edit group ». */}
        <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200 lg:col-span-2 print:hidden">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-sand-800">
              {editing ? t("group.edit.title") : t("group.title2")} · <span className="tabular-nums">{active.length}</span>
            </h2>
            {editable && (
              editing
                ? (
                  <span className="flex flex-wrap gap-2">
                    <Button variant="text" disabled={busy !== null} onClick={async () => {
                      const before = new Set(snapshot ?? []);
                      const now = new Set(active.map((m) => m.student_id));
                      const add = Array.from(before).filter((id) => !now.has(id));
                      const remove = Array.from(now).filter((id) => !before.has(id));
                      if (add.length || remove.length) await run("m", () => api.planActionMembers(action.id, add, remove));
                      setEditing(false);
                    }}>{t("common.cancel")}</Button>
                    <Button variant="secondary" onClick={() => setEditing(false)}>{t("group.edit.done")}</Button>
                  </span>
                )
                : <Button variant="text" onClick={() => { setSnapshot(active.map((m) => m.student_id)); setEditing(true); }}>{t("group.edit")}</Button>
            )}
          </div>
          <ul>
            {active.map((m) => (
              <li key={m.student_id} className="flex min-h-[52px] items-center justify-between gap-3 border-t border-sand-200 py-3">
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold text-sand-800">
                    {name(m)}
                    {m.source === "teacher_added" && <span className="ms-2 text-sm font-normal text-sand-500">{t("group.added")}</span>}
                  </p>
                  {!m.observed_error && !editing && (
                    <p className="mt-1 text-sm text-sand-500">{t("group.observed.none")}</p>
                  )}
                  {m.observed_error && !editing && (
                    <p className="mt-1 text-sm text-sand-500">
                      {t("group.observed")} <span dir="ltr">{m.observed_error.replace(/ of (\d+) items wrong$/, "/$1")}</span>{" "}
                      <span className="text-xs">({t("group.observed.legend")})</span>
                    </p>
                  )}
                </div>
                {editing && (
                  <button aria-label={`${t("group.remove")} ${name(m)}`} disabled={busy !== null}
                    onClick={() => run("m", () => api.planActionMembers(action.id, [], [m.student_id]))}
                    className="grid h-11 w-11 place-items-center rounded-full text-sand-500 hover:bg-sand-50 hover:text-sand-800">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" /></svg>
                  </button>
                )}
              </li>
            ))}
            {editing && removed.map((m) => (
              <li key={m.student_id} className="flex min-h-[52px] items-center justify-between gap-3 border-t border-sand-200 py-3">
                <p className="text-[15px] text-sand-500">{name(m)} · {t("group.removed")}</p>
                <Button variant="text" disabled={busy !== null} onClick={() => run("m", () => api.planActionMembers(action.id, [m.student_id], []))}>
                  {t("group.restore")}
                </Button>
              </li>
            ))}
          </ul>
          {editing && (
            <div className="mt-4 border-t border-sand-200 pt-4">
              <label htmlFor="add-student" className="mb-2 block text-[15px] font-semibold text-sand-800">{t("group.add")}</label>
              <div className="flex gap-3">
                <select id="add-student" value={toAdd} onChange={(e) => setToAdd(e.target.value)}
                  className="min-h-[44px] flex-1 rounded-xl bg-white px-3 text-[15px] ring-1 ring-sand-300">
                  <option value="">{t("group.add.choose")}</option>
                  {candidates.map((s) => <option key={s.student_id} value={s.student_id}>{s.display_name}</option>)}
                </select>
                <Button variant="secondary" disabled={!toAdd || busy !== null}
                  onClick={() => { const id = toAdd; setToAdd(""); run("add", () => api.planActionMembers(action.id, [id], [])); }}>
                  {t("group.add.button")}
                </Button>
              </div>
            </div>
          )}
          {!editing && nEstimated > 0 && (
            <Legend className="mt-4 border-t border-sand-200 pt-4" items={[{ kind: "hatch", label:
              nEstimated === active.length ? fill(t("group.legend.all"), { n: active.length }) : fill(t("group.legend.some"), { k: nEstimated, n: active.length }) }]} />
          )}
        </section>

        {/* Mini-leçon. */}
        <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200 lg:col-span-3">
          <div className="mb-2 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold text-sand-800">
                {lesson ? (useAr ? lesson.title_ar ?? lesson.title_en : lesson.title_en) : lessonPending ? t("common.loading") : t("week.action.nolesson")}
              </h2>
              {lesson && (
                <p className="mt-1 text-[15px] text-sand-500">
                  {fill(t("week.row.lesson"), { m: lesson.duration_min })} ·{" "}
                  {/* H30 : une leçon de démo générique le dit ; une vraie leçon pas encore relue dit « not reviewed yet » */}
                  {lesson.key?.endsWith(".demo") ? `${t("group.lesson.demo")} · ${t(`group.lesson.state.${lesson.status}` as DictKey)}` : t(`group.lesson.state.${lesson.status}` as DictKey)}
                </p>
              )}
            </div>
            {lesson && (
              <div className="flex items-center gap-2 print:hidden">
                <Button variant="secondary" onClick={() => setProjecting((p) => !p)}>{projecting ? t("checkin.exit") : t("group.lesson.project")}</Button>
                <Button variant="text" onClick={() => window.print()}>{t("group.lesson.print")}</Button>
              </div>
            )}
          </div>
          {!lesson && !lessonPending && (
            <NoLesson classroomId={classroomId} competencyId={action.root_cause.competency_id} canRequest={isTeacher} />
          )}
          {lesson && lang === "ar" && !useAr && <p className="mb-2 text-sm text-sand-500">{t("group.lesson.noar")}</p>}
          {lesson && (
            <ol>
              {lesson.steps.map((st, i) => (
                <li key={i} className="grid grid-cols-[2rem_1fr_auto] gap-x-3 border-t border-sand-200 py-4">
                  <span className="text-lg font-semibold text-sand-500 tabular-nums">{i + 1}</span>
                  <div>
                    <p className="text-[15px] font-semibold text-sand-800">{t(`group.step.${st.kind}` as DictKey)}</p>
                    <p className="mt-1 text-[15px] leading-relaxed text-sand-800" dir={useAr && st.body_ar ? "rtl" : "ltr"}>
                      {useAr && st.body_ar ? st.body_ar : st.body_en}
                    </p>
                  </div>
                  <span className="text-[15px] text-sand-500 tabular-nums">{st.minutes} {t("group.lesson.min")}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      {/* Refonte E2 : exercices de l'école pour la compétence racine (hors mesure), repliés. */}
      <SchoolExercises competencyId={action.root_cause.competency_id} />

      {/* Action principale, en bas. */}
      {isTeacher && (
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-sand-200 pt-6 print:hidden">
          {action.status === "proposed" ? (
            <>
              <p className="text-[15px] text-sand-500">{t("group.taught.hint")}</p>
              <div className="flex items-center gap-4">
                <Button variant="text" disabled={busy !== null} onClick={() => run("skip", () => api.planActionDismiss(action.id))}>{t("group.skip")}</Button>
                {/* F3 : la même étape manquante, à la maison, pour ce groupe */}
                <Link href={`/teacher/${classroomId}/homework/new?competency=${action.root_cause.competency_id}&students=${active.map((m) => m.student_id).join(",")}`}
                  className="text-[15px] font-semibold text-brand-600 hover:underline">{t("hw.from.group")}</Link>
                <Button disabled={busy !== null || active.length === 0} onClick={taught}>{t("group.taught")}</Button>
              </div>
            </>
          ) : action.status === "done" ? (
            <>
              <StatusPill tone="teal">{fill(t("group.taught.on"), { d: formatDate(action.done_at, lang) })}</StatusPill>
              <Link href={`/teacher/${classroomId}/actions/${action.id}/proof`}
                className="inline-flex min-h-[44px] items-center rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700">
                {t("group.proof")}
              </Link>
            </>
          ) : (
            <StatusPill>{t("week.action.dismissed")}</StatusPill>
          )}
        </div>
      )}
    </div>
  );
}

/** H38 : pas de mini-leçon pour cette étape manquante → la demander à Atlas, ou écrire un exercice. */
function NoLesson({ classroomId, competencyId, canRequest }: { classroomId: string; competencyId: string; canRequest: boolean }) {
  const { t, lang } = useLang();
  const [requestedAt, setRequestedAt] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.lessonRequests(classroomId).then((r) => setRequestedAt(r.requested[competencyId] ?? null)).catch(() => setRequestedAt(null));
  }, [classroomId, competencyId]);
  return (
    <div className="mt-3 border-t border-sand-200 pt-4 print:hidden">
      <p className="text-[15px] text-sand-500">{t("lessonreq.body")}</p>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        {requestedAt ? (
          <StatusPill tone="amber">{fill(t("lessonreq.done"), { d: formatDate(requestedAt, lang) })}</StatusPill>
        ) : canRequest && requestedAt === null ? (
          <Button variant="secondary" disabled={busy} onClick={async () => {
            setBusy(true);
            try { const r = await api.lessonRequest(classroomId, competencyId); setRequestedAt(r.requested_at); } finally { setBusy(false); }
          }}>{t("lessonreq.ask")}</Button>
        ) : null}
        <Link href={`/teacher/lessons/new?competency=${competencyId}`} className="text-[15px] font-semibold text-brand-600 hover:underline">
          {t("library.forskill.write")}
        </Link>
      </div>
    </div>
  );
}

function SchoolExercises({ competencyId }: { competencyId: string }) {
  const { t } = useLang();
  const [items, setItems] = useState<SchoolItem[] | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    api.schoolItems(competencyId).then((r) => setItems(r.items)).catch(() => setItems([]));
  }, [competencyId]);
  if (!items) return null;
  return (
    <section className="mt-6 rounded-2xl bg-white ring-1 ring-sand-200 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} disabled={items.length === 0}
          className="flex min-h-[44px] items-center gap-3 text-start text-lg font-semibold text-sand-800">
          {/* retours test 3 : la rotation et le retournement RTL sont deux transform distincts */}
          <span className={cx("inline-flex transition-transform", open && "rotate-90 rtl:-rotate-90")}>
            <svg className="rtl-flip" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </span>
          <span>{t("library.forskill")} · <span className="tabular-nums">{items.length}</span></span>
        </button>
        <Link href={`/teacher/lessons/new?competency=${competencyId}`} className="text-[15px] font-semibold text-brand-600 hover:underline">
          {t("library.forskill.write")}
        </Link>
      </div>
      {open && items.length > 0 && (
        <ul className="space-y-2 border-t border-sand-200 px-6 py-4">
          {items.map((it) => <SchoolItemRow key={it.id} it={it} />)}
        </ul>
      )}
    </section>
  );
}


function LessonProjection({ title, steps, onExit }: {
  title: string; steps: { kind: string; body: string; rtl: boolean; minutes: number }[]; onExit: () => void;
}) {
  const { t } = useLang();
  const [i, setI] = useState(0);
  useEffect(() => {
    const el = document.documentElement;
    el.requestFullscreen?.().catch(() => undefined);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onExit();
      if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === " ") setI((x) => Math.min(x + 1, steps.length - 1));
      if (e.key === "ArrowLeft" || e.key === "ArrowUp") setI((x) => Math.max(x - 1, 0));
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
    };
  }, [onExit, steps.length]);
  const st = steps[i];
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex flex-col bg-white px-10 py-8">
      <div className="flex items-center justify-between gap-6">
        <p className="text-2xl font-semibold text-sand-500">{title}</p>
        <Button variant="secondary" onClick={onExit}>{t("checkin.exit")}</Button>
      </div>
      {st && (
        <div className="flex flex-1 flex-col justify-center">
          <p className="text-2xl font-semibold text-brand-600">{i + 1} / {steps.length} · {st.kind} · {st.minutes} {t("group.lesson.min")}</p>
          <p className="mt-6 max-w-5xl text-4xl font-semibold leading-snug text-sand-800 sm:text-5xl" dir={st.rtl ? "rtl" : "ltr"}>{st.body}</p>
        </div>
      )}
      <div className="flex items-center justify-between gap-4">
        <Button variant="secondary" disabled={i === 0} onClick={() => setI((x) => Math.max(x - 1, 0))}>{t("projection.prev")}</Button>
        <div className="flex gap-2" aria-hidden>
          {steps.map((_, k) => <span key={k} className={cx("h-3 w-3 rounded-full", k === i ? "bg-brand-600" : "bg-sand-200")} />)}
        </div>
        <Button disabled={i === steps.length - 1} onClick={() => setI((x) => Math.min(x + 1, steps.length - 1))}>{t("projection.next")}</Button>
      </div>
    </div>
  );
}
