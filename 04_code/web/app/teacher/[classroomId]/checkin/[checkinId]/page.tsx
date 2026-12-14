"use client";

import { flash } from "@/components/Flash";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BackLink } from "@/components/BackLink";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { fill } from "@/lib/i18n";
import Link from "next/link";
import { Button, ErrorPanel, Loading, PageHeader, buttonClass } from "@/components/ui";
import { ProjectionLayout, projectionButtonClass } from "@/components/ProjectionLayout";
import { api, ApiError } from "@/lib/api";
import type { CheckInInfo, CheckInProgress } from "@/lib/types";

// E2 · Check-in projeté (B5) — maquettes v3 « EnsCheckin » et « EnsCheckinFerme ». Progression anonyme, rafraîchie.
export default function CheckinPage({ params }: { params: { classroomId: string; checkinId: string } }) {
  return (
    <AppShell>
      <CheckinView classroomId={params.classroomId} checkinId={params.checkinId} />
    </AppShell>
  );
}

function CheckinView({ classroomId, checkinId }: { classroomId: string; checkinId: string }) {
  const { t } = useLang();
  const confirm = useConfirm();
  const me = useMe();
  const router = useRouter();
  // F2 : le super admin agit comme l'enseignant de la classe (l'API l'autorise, l'ouverture est journalisée).
  const isTeacher = (me?.roles.includes("teacher") && me.classrooms.some((c) => c.id === classroomId)) || !!me?.roles.includes("super_admin");
  const [info, setInfo] = useState<CheckInInfo | null>(null);
  const [progress, setProgress] = useState<CheckInProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  // Échap quitte la projection plein écran (retours test 2)
  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setFullscreen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreen]);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => {
    Promise.all([api.checkin(checkinId), api.checkinProgress(checkinId)])
      .then(([i, p]) => { setInfo(i); setProgress(p); })
      .catch((e) => setError(e instanceof ApiError ? e.detail : (e as Error).message));
  }, [checkinId]);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 4000);
    return () => clearInterval(id);
  }, [refresh]);

  async function start() {
    setBusy(true);
    try { await api.startCheckin(checkinId); refresh(); } finally { setBusy(false); }
  }

  async function close() {
    // Retours test 2 : prévenir avant de fermer un check-in complet où trop peu d'élèves ont répondu.
    if (progress && progress.kind === "full" && progress.has_plan && progress.enough_for_plan === false) {
      const ok = await confirm({
        title: t("checkin.close.few.title"),
        // retours test 4 : sans aucune réponse, pas de « leurs réponses sont gardées »
        body: fill(t((progress.counts.took_part ?? 0) === 0 ? "checkin.close.none.body" : "checkin.close.few.body"), { a: progress.counts.took_part ?? 0, n: progress.counts.expected, k: progress.counts.needed_for_plan ?? 0 }),
        confirmLabel: t("checkin.close.few.ok"), cancelLabel: t("checkin.close.few.wait"), safeDefault: true,
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      const r = await api.closeCheckin(checkinId);
      // retours test 3 : la semaine dit ce que la fermeture a changé
      if (r.plan_id || r.plan_kept) router.push(`/teacher/${classroomId}/week?closed=${r.plan_kept ? "kept" : "new"}`);
      else if (r.proof) router.push(`/teacher/${classroomId}/actions/${r.proof.action_id}/proof`);
      else refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.detail : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function undoTaught() {
    if (!info?.plan_action_id || !(await confirm({ body: t("checkin.undo.confirm") }))) return;
    setBusy(true);
    try {
      await api.planActionUndoDone(info.plan_action_id);
      flash("undo");
      router.push(`/teacher/${classroomId}/actions/${info.plan_action_id}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.detail : (e as Error).message);
      setBusy(false);
    }
  }

  if (error) return <ErrorPanel detail={error} />;
  if (!info) return <Loading label={t("common.loading")} />;

  const title = info.kind === "full" ? t("checkin.full") : t("checkin.targeted");
  // retours test 4 : la consigne « start it to get a code » est déjà dans le bloc du code
  const subtitle = info.status === "scheduled" ? t("department.effect.recheck_scheduled") : info.status === "closed" ? t("checkin.closed")
    : isTeacher ? (info.kind === "full" ? t("checkin.close.full") : t("checkin.close.targeted")) : undefined;
  // Titre projeté : la classe et le type de check-in, jamais un nom d'élève (invariant 5).
  const className = me?.classrooms.find((c) => c.id === classroomId)?.name;
  const projected = className ? `${fill(t("shell.class"), { name: className })} · ${title}` : title;
  return (
    <div className="flex flex-col gap-3">
      {/* H14/H35 : retour au groupe (re-check) ou à la semaine (check-in complet) */}
      <div className="self-start">
        <BackLink href={info.plan_action_id ? `/teacher/${classroomId}/actions/${info.plan_action_id}` : `/teacher/${classroomId}/week`}>
          {info.plan_action_id ? t("checkin.back.group") : t("nav.week")}
        </BackLink>
      </div>
      <div className="[&>div]:mb-1">
        <PageHeader guide="plan"
          title={title}
          subtitle={subtitle}
          actions={
            <>
              {info.status === "open" && <Button variant="secondary" onClick={() => setFullscreen(true)}>{t("checkin.project")}</Button>}
              {isTeacher && info.status === "scheduled" && info.plan_action_id && (
                <Button variant="text" onClick={undoTaught} disabled={busy}>{t("checkin.undo")}</Button>
              )}
              {isTeacher && info.status === "scheduled" && <Button onClick={start} disabled={busy}>{t("checkin.start")}</Button>}
              {isTeacher && info.status === "open" && <Button onClick={close} disabled={busy}>{t("checkin.close")}</Button>}
              {/* Fermé : un re-check mène à sa preuve (le check-in complet, à la semaine par le lien de retour). */}
              {info.status === "closed" && info.plan_action_id && (
                <Link href={`/teacher/${classroomId}/actions/${info.plan_action_id}/proof`} className={buttonClass("secondary")}>{t("group.proof")}</Link>
              )}
            </>
          }
        />
      </div>
      <ProjectionLayout code={info.code ?? null} progress={progress} fullscreen={fullscreen} open={info.status === "open"}
        closed={info.status === "closed"} title={projected}>
        {fullscreen && (
          <>
            <button type="button" onClick={() => setFullscreen(false)} className={projectionButtonClass("outline")}>{t("checkin.exit")}</button>
            {isTeacher && info.status === "open" && (
              <button type="button" onClick={close} disabled={busy} className={projectionButtonClass("solid")}>{t("checkin.close")}</button>
            )}
          </>
        )}
      </ProjectionLayout>
    </div>
  );
}
