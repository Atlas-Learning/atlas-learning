"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, EmptyState, ErrorPanel, Legend, Loading, PageHeader, StatusPill, buttonClass, cx } from "@/components/ui";
import { HomeworkRow } from "@/components/HomeworkRow";
import { api, ApiError, type HomeworkSummary } from "@/lib/api";
import { fill } from "@/lib/i18n";
import { formatDate } from "@/lib/format";
import type { CheckInInfo, ClassroomProofs, PlanAction, WeeklyPlan } from "@/lib/types";
import { CurriculumMark } from "@/components/CurriculumMark";

// E1 · Cette semaine — refonte G2, maquette v2 « Enseignant · Cette semaine ».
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

  const primary = isTeacher ? (
    <div className="text-end">
      {open ? (
        <Button onClick={() => router.push(`/teacher/${classroomId}/checkin/${open.id}`)}>
          {t("week.recheck.resume")} · {open.kind === "full" ? t("checkin.full") : t("checkin.targeted")}
        </Button>
      ) : (
        <Button onClick={launch} disabled={busy || noMeasure}>{t("week.checkin")}</Button>
      )}
      {!noMeasure && <p className="mt-2 text-sm text-sand-500">{t("week.checkin.short")}</p>}
    </div>
  ) : null;

  return (
    <div>
      <PageHeader eyebrow={eyebrow} title={title} actions={primary} />
      {closed && (
        <p role="status" className="-mt-2 mb-6 rounded-xl bg-teal-50 px-4 py-3 text-[15px] text-teal-800">
          {t(closed === "kept" ? "week.closed.kept" : "week.closed.new")}
        </p>
      )}
      {noMeasure && <p className="-mt-4 mb-8 max-w-2xl text-[15px] text-sand-500">{t("week.nomeasure.body")}</p>}

      {/* Une ligne de détail : boucles bouclées (enseignant seul) et dernière preuve. */}
      {!noMeasure && ((isTeacher && proofs) || last) ? (
        <p className="-mt-4 mb-8 text-[15px] text-sand-500">
          {isTeacher && proofs && <span>{fill(t("week.loops.line"), { n: proofs.loops_closed })}</span>}
          {last && (
            <>
              {isTeacher && proofs && " · "}
              {fill(t("week.lastproof.line"), { u: last.header.unlocked, n: last.header.rechecked, skill: last.root_cause ? label(last.root_cause) : "" })}
              {" · "}
              <Link href={`/teacher/${classroomId}/actions/${last.action_id}/proof`} className="font-semibold text-brand-600 underline">
                {t("week.lastproof.open")}
              </Link>
            </>
          )}
        </p>
      ) : null}

      {/* Re-check planifié : à démarrer (rare, discret). */}
      {isTeacher && scheduled.length > 0 && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white px-6 py-4 ring-1 ring-sand-200">
          <p className="text-[15px] text-sand-800">
            {t("week.recheck.scheduled")} · <span className="tabular-nums">{scheduled[0].n_members}</span> {t("week.action.members")}
          </p>
          <Button variant="secondary" onClick={async () => {
            await api.startCheckin(scheduled[0].id);
            router.push(`/teacher/${classroomId}/checkin/${scheduled[0].id}`);
          }}>{t("week.recheck.start")}</Button>
        </div>
      )}

      {noMeasure ? null : !plan ? (
        <EmptyState title={t("week.empty.title")} body={t("week.empty.body")} />
      ) : (
        <>
          <ol className="overflow-hidden rounded-2xl bg-white ring-1 ring-sand-200">
            {plan.actions.map((a, i) => (
              <ActionRow key={a.id} action={a} classroomId={classroomId} lead={a.id === lead?.id} first={i === 0} />
            ))}
          </ol>
          {anyEstimated && <Legend className="mt-5" items={[{ kind: "hatch", label: t("week.legend.estimated") }]} />}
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
    <p className="mt-8 text-[15px] text-sand-500">
      {st.enabled ? fill(t("familystatus.on"), { d: formatDate(st.next_send_on, lang) }) : t("familystatus.off")}
      {st.enabled && st.students ? ` ${fill(t("familystatus.linked"), { n: st.families_linked ?? 0, m: st.students })}` : ""}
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
    <section className="mt-10">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-sand-800">{t("hw.title")}</h2>
        <span className="flex items-center gap-5">
          {rows.length > 3 && <Link href={`/teacher/${classroomId}/homework`} className="text-[15px] font-semibold text-brand-600 hover:underline">{fill(t("common.showAll"), { n: rows.length })}</Link>}
          {canAssign && <Link href={`/teacher/${classroomId}/homework/new`} className={buttonClass("secondary")}>{t("hw.set")}</Link>}
        </span>
      </div>
      <div className="rounded-2xl bg-white px-6 py-2 ring-1 ring-sand-200">
        {rows.length === 0 ? <p className="py-5 text-[15px] text-sand-500">{t("hw.none")}</p> : (
          <ul>{rows.slice(0, 3).map((hw) => <HomeworkRow key={hw.id} hw={hw} classroomId={classroomId} />)}</ul>
        )}
      </div>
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
    <li className={cx("flex flex-wrap items-center gap-x-5 gap-y-3 px-6 py-5", !first && "border-t border-sand-200", dismissed && "opacity-60")}>
      <span className={cx(
        "grid h-9 w-9 shrink-0 place-items-center rounded-full text-[15px] font-semibold tabular-nums",
        lead ? "bg-brand-600 text-white" : "bg-brand-50 text-brand-600",
      )}>
        {action.rank}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-lg font-semibold text-sand-800">{title}</p>
        <p className="mt-1 text-[15px] text-sand-500">{detail}</p>
        <CurriculumMark mark={action.root_cause.curriculum_mark} className="mt-1" />
      </div>
      {done && <StatusPill tone="teal">{t("week.action.done")}</StatusPill>}
      {dismissed && <StatusPill>{t("week.action.dismissed")}</StatusPill>}
      {/* retours test 3 : chaque ligne dit où elle en est */}
      {!done && !dismissed && <StatusPill tone="amber">{t("week.action.todo")}</StatusPill>}
      {!dismissed && (
        lead ? (
          <Link href={href} className="inline-flex min-h-[44px] items-center rounded-xl bg-white px-4 text-sm font-semibold text-brand-600 ring-1 ring-inset ring-brand-600 hover:bg-brand-50">
            {linkLabel}
          </Link>
        ) : (
          <Link href={href} className="text-[15px] font-semibold text-brand-600 hover:underline">{linkLabel}</Link>
        )
      )}
    </li>
  );
}
