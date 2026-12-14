"use client";

import { flash } from "@/components/Flash";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { Button, ErrorPanel, KitArtImage, Loading, PageHeader, StatusPill, buttonClass, cx } from "@/components/ui";
import { Icon } from "@/components/ds/Icon";
import { CardTitle, NameChip, RankBadge } from "@/components/teacher-loop/parts";
import { LessonProjection } from "@/components/teacher-loop/LessonProjection";
import { LessonPrintSheet } from "@/components/teacher-loop/LessonPrintSheet";
import { BackLink } from "@/components/BackLink";
import { api, ApiError } from "@/lib/api";
import type { Lesson, PlanAction, SchoolItem, StudentRow } from "@/lib/types";
import { SchoolItemRow } from "@/components/SchoolItemRow";
import { fill, type DictKey } from "@/lib/i18n";
import { formatDate } from "@/lib/format";
import { CurriculumMark } from "@/components/CurriculumMark";

// E3 · Groupe et mini-leçon — maquettes v3 « EnsGroupeLecon », « EnsLeconProjetee », « ImpressionLecon ».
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
  const [className, setClassName] = useState("");

  const load = useCallback(() => {
    api.planAction(actionId).then((a) => {
      setAction(a);
      if (a.lesson_id) {
        setLessonPending(true);
        api.lesson(a.lesson_id).then(setLesson).catch(() => setLesson(null)).finally(() => setLessonPending(false));
      }
    }).catch((e) => setError(e instanceof ApiError ? e.detail : (e as Error).message));
    api.classStudents(classroomId).then((r) => { setStudents(r.students); setClassName(r.name); }).catch(() => undefined);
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
      flash("taught");
      router.push(`/teacher/${classroomId}/checkin/${r.recheck.id}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.detail : (e as Error).message);
      setBusy(null);
    }
  }

  const subtitle = lessonPending ? "" : lesson
    ? fill(t(sameSkill ? "group.sub.same" : "group.sub.blocked"), { m: lesson.duration_min, skill: label(action.blocked) })
    : t(isTeacher ? "group.sub.nolesson" : "group.sub.nolesson.ro");   // H37 : pas « mark it as taught » sans le bouton

  const lessonTitle = lesson ? (useAr ? lesson.title_ar ?? lesson.title_en : lesson.title_en) : "";
  const steps = (lesson?.steps ?? []).map((st) => ({
    kind: t(`group.step.${st.kind}` as DictKey), body: useAr && st.body_ar ? st.body_ar : st.body_en,
    rtl: !!(useAr && st.body_ar), minutes: st.minutes, exit: st.kind === "exit",
  }));
  const statusPill = action.status === "proposed" ? <StatusPill tone="amber">{t("week.action.todo")}</StatusPill>
    : action.status === "done" ? <StatusPill tone="teal">{t("week.action.done")}</StatusPill>
    : <StatusPill>{t("week.action.dismissed")}</StatusPill>;

  return (
    <div>
      {/* H13 (retours test 2026-12) : vraie projection de la leçon, plein écran, gros caractères. */}
      {projecting && lesson && <LessonProjection title={lessonTitle} steps={steps} onExit={() => setProjecting(false)} />}
      {/* Feuille A4 : à l'impression seulement, sans aucun nom d'élève. */}
      {lesson && <LessonPrintSheet title={lessonTitle} minutes={lesson.duration_min} className={className} groupSize={active.length} steps={steps} />}

      <div className="flex flex-col gap-4 print:hidden">
        <div className="self-start"><BackLink href={`/teacher/${classroomId}/week`}>{t("week.title")}</BackLink></div>
        <div className="[&>div]:mb-1">
          <PageHeader
            guide="hello"
            eyebrow={<span className="inline-flex flex-wrap items-center gap-2">{fill(t("tl.group.eyebrow"), { n: action.rank })} · {statusPill}</span>}
            title={fill(t("group.headline"), { skill: label(action.root_cause), n: active.length })}
            subtitle={<>{subtitle}{action.root_cause.curriculum_mark && <span className="mt-1 block"><CurriculumMark mark={action.root_cause.curriculum_mark} /></span>}</>}
          />
        </div>

        <div className="flex flex-wrap items-start gap-5">
          {/* Groupe : des prénoms (G0), l'édition derrière « Edit group ». */}
          <section className="flex min-w-0 flex-[1_1_320px] flex-col gap-3 rounded-3xl border border-line bg-surface px-5 py-5 sm:px-6">
            <div className="flex items-center justify-between gap-3">
              <CardTitle>{editing ? t("group.edit.title") : t("group.title2")}</CardTitle>
              {editable && (
                editing
                  ? (
                    <span className="flex flex-wrap items-center justify-end gap-2">
                      <Button variant="text" size="sm" disabled={busy !== null} onClick={async () => {
                        const before = new Set(snapshot ?? []);
                        const now = new Set(active.map((m) => m.student_id));
                        const add = Array.from(before).filter((id) => !now.has(id));
                        const remove = Array.from(now).filter((id) => !before.has(id));
                        if (add.length || remove.length) await run("m", () => api.planActionMembers(action.id, add, remove));
                        setEditing(false);
                      }}>{t("common.cancel")}</Button>
                      <Button variant="secondary" size="sm" onClick={() => setEditing(false)}>{t("group.edit.done")}</Button>
                    </span>
                  )
                  : <Button variant="text" size="sm" onClick={() => { setSnapshot(active.map((m) => m.student_id)); setEditing(true); }}>{t("group.edit")}</Button>
              )}
            </div>
            <p className="text-ink-muted">
              {nEstimated > 0
                ? fill(t("tl.group.count"), { n: active.length, m: active.length - nEstimated, e: nEstimated })
                : fill(t("tl.group.count.measured"), { n: active.length })}
            </p>
            <ul>
              {active.map((m) => (
                <li key={m.student_id} className="flex min-h-[56px] items-center justify-between gap-3 border-t border-line py-2.5">
                  <div className="flex min-w-0 flex-col items-start gap-1.5">
                    <span className="flex flex-wrap items-center gap-2">
                      <NameChip estimated={m.root.state === "estimated"}>{name(m)}</NameChip>
                      {m.source === "teacher_added" && <span className="text-sm text-ink-muted">{t("group.added")}</span>}
                    </span>
                    {/* retours test 4 : le texte suit la mesure (hachure = niveau encore estimé) */}
                    {!m.observed_error && !editing && (
                      <p className="text-sm text-ink-muted">{t(m.root.state === "estimated" ? "group.observed.none" : "group.observed.measured")}</p>
                    )}
                    {m.observed_error && !editing && (
                      <p className="text-sm text-ink-muted">
                        {t("group.observed")} <span dir="ltr" className="tabular-nums text-ink">{m.observed_error.replace(/ of (\d+) items wrong$/, "/$1")}</span>
                      </p>
                    )}
                  </div>
                  {editing && (
                    <button type="button" aria-label={`${t("group.remove")} ${name(m)}`} disabled={busy !== null}
                      onClick={() => run("m", () => api.planActionMembers(action.id, [], [m.student_id]))}
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-ground hover:text-ink">
                      <Icon name="close" size={18} />
                    </button>
                  )}
                </li>
              ))}
              {editing && removed.map((m) => (
                <li key={m.student_id} className="flex min-h-[56px] items-center justify-between gap-3 border-t border-line py-2.5">
                  <p className="text-ink-muted">{name(m)} · {t("group.removed")}</p>
                  <Button variant="text" size="sm" disabled={busy !== null} onClick={() => run("m", () => api.planActionMembers(action.id, [m.student_id], []))}>
                    {t("group.restore")}
                  </Button>
                </li>
              ))}
            </ul>
            {editing && (
              <div className="border-t border-line pt-4">
                <label htmlFor="add-student" className="mb-1.5 block text-sm font-medium text-ink">{t("group.add")}</label>
                <div className="flex flex-wrap gap-3">
                  <select id="add-student" value={toAdd} onChange={(e) => setToAdd(e.target.value)}
                    className="min-h-[48px] min-w-0 flex-1 rounded-2xl border border-line bg-surface px-3.5 text-ink">
                    <option value="">{t("group.add.choose")}</option>
                    {candidates.map((s) => <option key={s.student_id} value={s.student_id}>{s.display_name}</option>)}
                  </select>
                  <Button variant="secondary" size="sm" disabled={!toAdd || busy !== null}
                    onClick={() => { const id = toAdd; setToAdd(""); run("add", () => api.planActionMembers(action.id, [id], [])); }}>
                    {t("group.add.button")}
                  </Button>
                </div>
              </div>
            )}
            {!editing && (
              <div className="flex flex-col gap-1 border-t border-line pt-3 text-[13px] text-ink-muted">
                {active.some((m) => m.observed_error) && <p>{t("group.observed")} {t("group.observed.legend")}</p>}
                {nEstimated > 0 && <p>{t("group.hatch.note")}</p>}
                {nEstimated > 0 && (
                  <p>{nEstimated === active.length ? fill(t("group.legend.all"), { n: active.length }) : fill(t("group.legend.some"), { k: nEstimated, n: active.length })}</p>
                )}
              </div>
            )}
          </section>

          {/* Mini-leçon. */}
          <section className="flex min-w-0 flex-[1.4_1_420px] flex-col gap-2 rounded-3xl border border-line bg-surface px-5 py-5 sm:px-6">
            {lesson ? (
              <>
                <CardTitle>{lessonTitle}</CardTitle>
                <p className="text-ink-muted">
                  {fill(t("week.row.lesson"), { m: lesson.duration_min })} ·{" "}
                  {/* H30 : une leçon de démo générique le dit ; une vraie leçon pas encore relue dit « not reviewed yet » */}
                  {lesson.key?.endsWith(".demo") ? `${t("group.lesson.demo")} · ${t(`group.lesson.state.${lesson.status}` as DictKey)}` : t(`group.lesson.state.${lesson.status}` as DictKey)}
                </p>
                {lang === "ar" && !useAr && <p className="text-sm text-ink-muted">{t("group.lesson.noar")}</p>}
                <ol className="mt-1">
                  {steps.map((st, i) => (
                    <li key={i} className="flex gap-3.5 border-t border-line py-3">
                      <RankBadge n={i + 1} />
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                          <span className="font-display font-semibold text-ink">{st.kind}</span>
                          <span className="text-sm text-ink-muted"><span className="tabular-nums">{st.minutes}</span> {t("group.lesson.min")}</span>
                        </p>
                        <p className="mt-0.5 leading-relaxed text-ink" dir={st.rtl ? "rtl" : "ltr"}>{st.body}</p>
                      </div>
                    </li>
                  ))}
                </ol>
                <div className="flex flex-wrap gap-3 pb-1 pt-2">
                  <Button variant="secondary" onClick={() => setProjecting(true)}>{t("group.lesson.project")}</Button>
                  <Button variant="secondary" onClick={() => window.print()}>{t("group.lesson.print")}</Button>
                </div>
              </>
            ) : lessonPending ? (
              <CardTitle><span role="status">{t("common.loading")}</span></CardTitle>
            ) : (
              <NoLesson classroomId={classroomId} competencyId={action.root_cause.competency_id} canRequest={isTeacher} />
            )}
          </section>
        </div>

        {/* Refonte E2 : exercices de l'école pour la compétence racine (hors mesure), repliés. */}
        <SchoolExercises competencyId={action.root_cause.competency_id} />
      </div>

      {/* Action principale : barre du bas, collante, sur toute la largeur (maquette EnsGroupeLecon). */}
      {isTeacher && (
        <div className="relative bottom-0 z-10 mt-6 bg-surface py-3.5 sm:sticky sm:-mb-12 shadow-[0_0_0_100vmax_var(--surface)] [clip-path:inset(0_-100vmax)] print:hidden">
          <span aria-hidden className="absolute inset-x-0 top-0 h-px bg-line shadow-[0_0_0_100vmax_var(--line)] [clip-path:inset(0_-100vmax)]" />
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 pb-[5px]">
            {action.status === "proposed" ? (
              <>
                <p className="min-w-0 flex-[1_1_260px] text-ink-muted">{t("group.taught.hint")}</p>
                <div className="flex flex-wrap items-center gap-3">
                  {/* F3 : la même étape manquante, à la maison, pour ce groupe */}
                  <Link href={`/teacher/${classroomId}/homework/new?competency=${action.root_cause.competency_id}&students=${active.map((m) => m.student_id).join(",")}`}
                    className={buttonClass("text", undefined, "sm")}>{t("hw.from.group")}</Link>
                  <Button variant="secondary" disabled={busy !== null} onClick={() => run("skip", () => api.planActionDismiss(action.id))}>{t("group.skip")}</Button>
                  <Button disabled={busy !== null || active.length === 0} onClick={taught}>{t("group.taught")}</Button>
                </div>
              </>
            ) : action.status === "done" ? (
              <>
                <StatusPill tone="teal">{fill(t("group.taught.on"), { d: formatDate(action.done_at, lang) })}</StatusPill>
                <Link href={`/teacher/${classroomId}/actions/${action.id}/proof`} className={buttonClass("primary")}>{t("group.proof")}</Link>
              </>
            ) : (
              <StatusPill>{t("week.action.dismissed")}</StatusPill>
            )}
          </div>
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
    <div className="flex flex-col items-center gap-2.5 py-3 text-center">
      <KitArtImage art="noLesson" />
      <CardTitle>{t("week.action.nolesson")}</CardTitle>
      <p className="max-w-md text-ink-muted">{t("lessonreq.body")}</p>
      <div className="mt-1.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-3">
        {requestedAt ? (
          <StatusPill tone="amber">{fill(t("lessonreq.done"), { d: formatDate(requestedAt, lang) })}</StatusPill>
        ) : canRequest && requestedAt === null ? (
          <Button variant="secondary" disabled={busy} onClick={async () => {
            setBusy(true);
            try { const r = await api.lessonRequest(classroomId, competencyId); setRequestedAt(r.requested_at); } finally { setBusy(false); }
          }}>{t("lessonreq.ask")}</Button>
        ) : null}
        <Link href={`/teacher/lessons/new?competency=${competencyId}`} className={buttonClass("text", undefined, "sm")}>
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
    <section className="rounded-3xl border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-x-3 px-5 py-3 sm:px-6">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} disabled={items.length === 0}
          className="flex min-h-[44px] items-center gap-2.5 text-start font-display text-[17px] font-semibold text-ink">
          {items.length > 0 && <Icon name="chevron-down" size={16} className={cx("text-action transition-transform", open && "rotate-180")} />}
          <span>{t("library.forskill")} · <span className="tabular-nums">{items.length}</span></span>
        </button>
        <Link href={`/teacher/lessons/new?competency=${competencyId}`} className={buttonClass("text", undefined, "sm")}>
          {t("library.forskill.write")}
        </Link>
      </div>
      {open && items.length > 0 && (
        <ul className="space-y-2 border-t border-line px-5 py-4 sm:px-6">
          {items.map((it) => <SchoolItemRow key={it.id} it={it} />)}
        </ul>
      )}
    </section>
  );
}
