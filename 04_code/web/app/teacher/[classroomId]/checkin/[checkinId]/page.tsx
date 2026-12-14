"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BackLink } from "@/components/BackLink";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { fill } from "@/lib/i18n";
import { Button, ErrorPanel, Loading, PageHeader } from "@/components/ui";
import { ProjectionLayout } from "@/components/ProjectionLayout";
import { api, ApiError } from "@/lib/api";
import type { CheckInInfo, CheckInProgress } from "@/lib/types";

// E2 · Check-in projeté (B5) — maquette Checkin.dc.html. Progression anonyme, rafraîchie.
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
        body: fill(t("checkin.close.few.body"), { a: progress.counts.took_part ?? 0, n: progress.counts.expected, k: progress.counts.needed_for_plan ?? 0 }),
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
      router.push(`/teacher/${classroomId}/actions/${info.plan_action_id}?done=undo`);
    } catch (e) {
      setError(e instanceof ApiError ? e.detail : (e as Error).message);
      setBusy(false);
    }
  }

  if (error) return <ErrorPanel detail={error} />;
  if (!info) return <Loading label={t("common.loading")} />;

  const title = info.kind === "full" ? t("checkin.full") : t("checkin.targeted");
  const subtitle = info.status === "scheduled" ? t("checkin.scheduled") : info.status === "closed" ? t("checkin.closed")
    : isTeacher ? (info.kind === "full" ? t("checkin.close.full") : t("checkin.close.targeted")) : undefined;
  return (
    <div>
      {/* H14/H35 : retour au groupe (re-check) ou à la semaine (check-in complet) */}
      <div className="mb-4">
        <BackLink href={info.plan_action_id ? `/teacher/${classroomId}/actions/${info.plan_action_id}` : `/teacher/${classroomId}/week`}>
          {info.plan_action_id ? t("checkin.back.group") : t("nav.week")}
        </BackLink>
      </div>
      <PageHeader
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
          </>
        }
      />
      <ProjectionLayout code={info.code ?? null} progress={progress} fullscreen={fullscreen} open={info.status === "open"}>
        {fullscreen && (
          <div className="mt-10 flex flex-wrap justify-end gap-4">
            <button onClick={() => setFullscreen(false)}
              className="min-h-[52px] rounded-xl px-6 text-lg font-semibold text-white ring-1 ring-inset ring-white hover:bg-white/10">
              {t("checkin.exit")}
            </button>
            {isTeacher && info.status === "open" && (
              <button onClick={close} disabled={busy}
                className="min-h-[52px] rounded-xl bg-white px-6 text-lg font-semibold text-brand-800 hover:bg-brand-50 disabled:opacity-60">
                {t("checkin.close")}
              </button>
            )}
          </div>
        )}
      </ProjectionLayout>
    </div>
  );
}
