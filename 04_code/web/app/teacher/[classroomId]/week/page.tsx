"use client";

import { FirstSteps, type StartState } from "@/components/individual/FirstSteps";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, EmptyState, ErrorPanel, Loading, PageHeader, StatusPill, buttonClass, cx } from "@/components/ui";
import { Icon } from "@/components/ds/Icon";
import { CardTitle, ListCard, RankBadge, RowLink, TileNote } from "@/components/teacher-loop/parts";
import { HomeworkRow } from "@/components/HomeworkRow";
import { api, ApiError, type HomeworkSummary } from "@/lib/api";
import { fill } from "@/lib/i18n";
import { formatDate } from "@/lib/format";
import type { CheckInInfo, ClassroomProofs, PlanAction, WeeklyPlan } from "@/lib/types";
import { CurriculumMark } from "@/components/CurriculumMark";

// E1 · Cette semaine — maquettes v3 « TeacherWeek » (et états : sans plan, check-in ouvert, terminé,
// lecture seule).
// Le titre est la conclusion (première action ouverte) ; une seule action pleine : le check-in.
export default function WeekPage({ params }: { params: { classroomId: string } }) {
  return (
    <AppShell>
      <WeekView classroomId={params.classroomId} />
    </AppShell>
  );
}

function WeekView({ classroomId }: { classroomId: string }) {
  const { t, lang } = useLang();
  const me = useMe();
  const router = useRouter();
  // F2 : le super admin agit comme l'enseignant de la classe (l'API l'autorise, l'ouverture est journalisée).
  const isTeacher = (me?.roles.includes("teacher") && me.classrooms.some((c) => c.id === classroomId)) || !!me?.roles.includes("super_admin");
  const [plan, setPlan] = useState<WeeklyPlan | null | undefined>(undefined);
  const [proofs, setProofs] = useState<ClassroomProofs | null>(null);
  const [checkins, setCheckins] = useState<CheckInInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // retours test 3 : message après la fermeture d'un check-in (?closed=kept|new)
  const [closed, setClosed] = useState<string | null>(null);
  useEffect(() => { setClosed(new URLSearchParams(window.location.search).get("closed")); }, []);

  // K5 : avant son premier check-in, l'enseignant individuel voit trois étapes de démarrage (B5).
  const [start, setStart] = useState<StartState | null>(null);
  useEffect(() => {
    if (me?.individual) api.meStart().then(setStart).catch(() => setStart(null));
  }, [me?.individual, classroomId]);

  const load = useCallback(() => {
    api.classroomPlan(classroomId).then(setPlan).catch((e) => {
      if (e instanceof ApiError && e.status === 404) setPlan(null);
      else setError(e instanceof ApiError ? e.detail : (e as Error).message);
    });
    api.classroomProofs(classroomId).then(setProofs).catch(() => setProofs(null));
    api.classroomCheckins(classroomId).then((r) => setCheckins(r.checkins)).catch(() => setCheckins([]));
  }, [classroomId]);

  useEffect(() => {
    load();
  }, [load]);

  async function launch() {
    setBusy(true);
    try {
      const ci = await api.openCheckin(classroomId, { kind: "full" });
      router.push(`/teacher/${classroomId}/checkin/${ci.id}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.detail : (e as Error).message);
      setBusy(false);
    }
  }

  if (error) return <ErrorPanel detail={error} />;
  if (plan === undefined) return <Loading label={t("common.loading")} />;

  const label = (c: { label_en: string; label_ar: string }) => (lang === "ar" ? c.label_ar : c.label_en);
  const open = checkins.find((c) => c.status === "open");
  const scheduled = checkins.filter((c) => c.status === "scheduled");
  // une preuve sans élève re-mesuré (« 0 of 0 ») ne dit rien : on montre la dernière qui en a
  const last = proofs?.proofs.find((p) => p.computed && p.header.rechecked > 0);
  const lead = plan?.actions.find((a) => a.status === "proposed");
  const anyEstimated = plan?.actions.some((a) => a.confidence !== "measured");

  // Matière sans question Atlas en mesure (ex. éducation islamique, relecture qualifiée en cours) :
  // l'écran le dit, au lieu d'un « plan terminé » trompeur et d'un check-in qui ne servirait rien.
  const noMeasure = me?.classrooms.find((c) => c.id === classroomId)?.measurable === false;
  const title = noMeasure ? t("week.nomeasure.title")
    : lead
    ? fill(t("week.headline"), { skill: label(lead.root_cause), n: lead.n_members })
    : plan ? t("week.headline.done") : t("week.title");
  // retours test 3 : un plan d'une semaine passée (pas de check-in cette semaine) le dit
  const thisMonday = (() => {
    const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  })();
  const eyebrow = plan
    ? (plan.week_start < thisMonday ? fill(t("week.from"), { d: formatDate(plan.week_start, lang) }) : `${t("week.title")} · ${formatDate(plan.week_start, lang)}`)
    : t("week.title");

  // Lecture seule (coordinateur, direction) : pas de bouton, une pastille le dit.
  const primary = isTeacher ? (
    <div className="flex flex-col items-start gap-2.5">
      {open ? (
        <Button onClick={() => router.push(`/teacher/${classroomId}/checkin/${open.id}`)}>
          {t("week.recheck.resume")} · {open.kind === "full" ? t("checkin.full") : t("checkin.targeted")}
        </Button>
      ) : (
        <Button onClick={launch} disabled={busy || noMeasure}>{t("week.checkin")}</Button>
      )}
      {open ? (
        <p className="text-[13px] text-ink-muted">
          {open.code ? <>{t("tl.week.open")} · <span data-ltr className="font-semibold tabular-nums text-ink">{open.code}</span></> : t("tl.week.open")}
        </p>
      ) : !noMeasure ? (
        <p className="text-[13px] text-ink-muted">{t("week.checkin.short")}</p>
      ) : null}
    </div>
  ) : <StatusPill>{t("tl.readonly")}</StatusPill>;

  if (isTeacher && start && !start.first_checkin && !plan && !open) {
    return (
      <FirstSteps start={start} eyebrow={eyebrow} busy={busy} noMeasure={noMeasure} onLaunch={launch}
        onHanded={() => api.cardsHanded().then(setStart).catch(() => undefined)} />
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* En-tête dans une carte, avec Dalil (maquette TeacherWeek) : le titre est la conclusion. */}
      <div className="[&>div]:mb-0">
        <PageHeader card guide="hello" eyebrow={eyebrow} title={title}
          subtitle={noMeasure ? t("week.nomeasure.body") : undefined} actions={primary} />
      </div>

      {/* retours test 3 : ce que la fermeture du check-in a changé (ou non) dans le plan */}
      {closed && (
        <p role="status" className="rounded-3xl bg-mastered-tint px-6 py-4 text-ink">
          {t(closed === "kept" ? "week.closed.kept" : "week.closed.new")}
        </p>
      )}

      {/* Une ligne de détail : boucles bouclées (enseignant seul) et dernière preuve. */}
      {!noMeasure && ((isTeacher && proofs) || last) ? (
        <TileNote kind="mastered">
          <span>
            {isTeacher && proofs && <span>{fill(t("week.loops.line"), { n: proofs.loops_closed })}</span>}
            {last && (
              <>
                {isTeacher && proofs && " · "}
                {fill(t("week.lastproof.line"), { u: last.header.unlocked, n: last.header.rechecked, skill: last.root_cause ? label(last.root_cause) : "" })}
                {" · "}
                <Link href={`/teacher/${classroomId}/actions/${last.action_id}/proof`} className="font-semibold text-action underline">
                  {t("week.lastproof.open")}
                </Link>
              </>
            )}
          </span>
        </TileNote>
      ) : null}

      {/* Re-check planifié : à démarrer (bandeau pastel, texte en encre, une action). */}
      {isTeacher && scheduled.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-action-tint px-6 py-4">
          <p className="text-ink">
            {t("week.recheck.scheduled")} · <span className="tabular-nums">{scheduled[0].n_members}</span> {t("week.action.members")}
          </p>
          <Button variant="secondary" size="sm" onClick={async () => {
            await api.startCheckin(scheduled[0].id);
            router.push(`/teacher/${classroomId}/checkin/${scheduled[0].id}`);
          }}>{t("week.recheck.start")}</Button>
        </div>
      )}

      {noMeasure ? null : !plan ? (
        <EmptyState art="planPending" title={t("week.empty.title")} body={t("week.empty.body")} />
      ) : (
        <>
          <ListCard as="ol">
            {plan.actions.map((a, i) => (
              <ActionRow key={a.id} action={a} classroomId={classroomId} lead={a.id === lead?.id} first={i === 0} />
            ))}
          </ListCard>
          {anyEstimated && <TileNote kind="hatch" className="text-[13px]">{t("week.legend.estimated")}</TileNote>}
        </>
      )}
      <HomeworkSection classroomId={classroomId} />
      <FamilyStatusLine classroomId={classroomId} />
    </div>
  );
}

/** H45 : l'enseignant sait si le message mensuel aux familles part, et quand. */
function FamilyStatusLine({ classroomId }: { classroomId: string }) {
  const { t, lang } = useLang();
  const [st, setSt] = useState<{ enabled: boolean; next_send_on: string | null; families_linked?: number; students?: number } | null>(null);
  useEffect(() => { api.familyStatus(classroomId).then(setSt).catch(() => setSt(null)); }, [classroomId]);
  if (!st) return null;
  return (
    <p className="flex items-center gap-2 text-sm text-ink-muted">
      <Icon name="message" size={18} className="shrink-0" />
      <span>
        {st.enabled ? fill(t("familystatus.on"), { d: formatDate(st.next_send_on, lang) }) : t("familystatus.off")}
        {st.enabled && st.students ? ` ${fill(t("familystatus.linked"), { n: st.families_linked ?? 0, m: st.students })}` : ""}
      </span>
    </p>
  );
}

/** F3 · Devoirs maison de la classe : les trois plus récents, et « Set homework ». */
function HomeworkSection({ classroomId }: { classroomId: string }) {
  const { t } = useLang();
  const [rows, setRows] = useState<HomeworkSummary[] | null>(null);
  const [canAssign, setCanAssign] = useState(false);
  useEffect(() => {
    api.classroomHomework(classroomId).then((r) => { setRows(r.homework); setCanAssign(r.can_assign); }).catch(() => setRows([]));
  }, [classroomId]);
  if (!rows) return null;
  return (
    <section className="mt-3">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <CardTitle>{t("hw.title")}</CardTitle>
        <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {rows.length > 3 && <Link href={`/teacher/${classroomId}/homework`} className={buttonClass("text", undefined, "sm")}>{fill(t("common.showAll"), { n: rows.length })}</Link>}
          {canAssign && <Link href={`/teacher/${classroomId}/homework/new`} className={buttonClass("secondary", undefined, "sm")}>{t("hw.set")}</Link>}
        </span>
      </div>
      <ListCard as="div" className="px-5 py-1 sm:px-6">
        {rows.length === 0 ? <p className="py-5 text-ink-muted">{t("hw.none")}</p> : (
          <ul>{rows.slice(0, 3).map((hw) => <HomeworkRow key={hw.id} hw={hw} classroomId={classroomId} />)}</ul>
        )}
      </ListCard>
    </section>
  );
}

/** Une action : rang, une phrase de sens, le détail sur une ligne, un seul lien. */
function ActionRow({ action, classroomId, lead, first }: { action: PlanAction; classroomId: string; lead: boolean; first: boolean }) {
  const { t, lang } = useLang();
  const label = (c: { label_en: string; label_ar: string }) => (lang === "ar" ? c.label_ar : c.label_en);
  const done = action.status === "done";
  const dismissed = action.status === "dismissed";
  const sameSkill = action.root_cause.competency_id === action.blocked.competency_id;
  const title = fill(t(sameSkill ? "week.row.practise" : "week.row.missing"), { n: action.n_members, skill: label(action.root_cause) });
  const detail = [
    sameSkill ? null : fill(t("week.row.shows"), { skill: label(action.blocked) }),
    action.lesson ? fill(t("week.row.lesson"), { m: action.lesson.duration_min }) : t("week.row.nolesson"),
  ].filter(Boolean).join(" · ");
  const href = done ? `/teacher/${classroomId}/actions/${action.id}/proof` : `/teacher/${classroomId}/actions/${action.id}`;
  const linkLabel = done ? t("group.proof") : action.lesson ? t("week.action.open") : t("week.action.opengroup");
  return (
    <li className={cx("flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-5 sm:px-6", !first && "border-t border-line")}>
      <div className="flex min-w-0 flex-[1_1_280px] items-start gap-4 sm:items-center">
        <RankBadge n={action.rank} lead={lead} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className={cx("font-display", lead ? "text-lg font-semibold" : "text-base font-medium", dismissed ? "text-ink-muted" : "text-ink")}>{title}</p>
          <p className="text-sm text-ink-muted">{detail}</p>
          <CurriculumMark mark={action.root_cause.curriculum_mark} className="mt-0.5" />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 ps-12 sm:ps-0">
        {done && <StatusPill tone="teal">{t("week.action.done")}</StatusPill>}
        {dismissed && <StatusPill>{t("week.action.dismissed")}</StatusPill>}
        {/* retours test 3 : chaque ligne dit où elle en est */}
        {!done && !dismissed && <StatusPill tone="amber">{t("week.action.todo")}</StatusPill>}
        {!dismissed && <RowLink href={href} lead={lead}>{linkLabel}</RowLink>}
      </div>
    </li>
  );
}
