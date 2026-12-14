"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { BackLink } from "@/components/BackLink";
import { Button, ErrorPanel, Loading, PageHeader, StatusPill } from "@/components/ui";
import { ProofCard } from "@/components/ProofCard";
import { api, ApiError } from "@/lib/api";
import { fill } from "@/lib/i18n";
import type { ProofCardData } from "@/lib/types";

// E4 · Carte de preuve — maquettes v3 « TeacherProof » et « TeacherProofAttente ».
export default function ProofPage({ params }: { params: { classroomId: string; actionId: string } }) {
  return (
    <AppShell>
      <ProofView classroomId={params.classroomId} actionId={params.actionId} />
    </AppShell>
  );
}

function ProofView({ classroomId, actionId }: { classroomId: string; actionId: string }) {
  const { t, lang } = useLang();
  const me = useMe();
  const router = useRouter();
  // F2 : le super admin agit comme l'enseignant de la classe (l'API l'autorise, l'ouverture est journalisée).
  const isTeacher = (me?.roles.includes("teacher") && me.classrooms.some((c) => c.id === classroomId)) || !!me?.roles.includes("super_admin");
  const [proof, setProof] = useState<ProofCardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    api.planActionProof(actionId).then(setProof).catch((e) => setError(e instanceof ApiError ? e.detail : (e as Error).message));
  }, [actionId]);

  if (error) return <ErrorPanel detail={error} />;
  if (!proof) return <Loading label={t("common.loading")} />;

  const recheck = proof.recheck;
  const skill = proof.root_cause ? (lang === "ar" ? proof.root_cause.label_ar : proof.root_cause.label_en) : "";
  const h = proof.header;
  const pendingRecheck = isTeacher && recheck && recheck.status !== "closed";
  return (
    <div className="flex flex-col gap-4">
      {/* retours test 3 : le coordinateur revient à la classe (lecture seule), pas à « This week » */}
      <div className="self-start">{isTeacher
        ? <BackLink href={`/teacher/${classroomId}/week`}>{t("week.title")}</BackLink>
        : <BackLink href={`/teacher/${classroomId}`}>{t("nav.class")}</BackLink>}</div>
      {/* En-tête dans une carte : Dalil fête une preuve qui débloque, salue sinon. */}
      <div className="[&>div]:mb-0">
        <PageHeader
          card
          guide={proof.computed && h.rechecked > 0 && h.unlocked * 2 >= h.rechecked ? "celebrate" : proof.computed ? "proof" : "hello"}
          eyebrow={`${t("proof.title")} · ${skill}`}
          title={proof.computed ? fill(t("proof.headline"), { x: h.unlocked, y: h.rechecked }) : t("proof.pending.title")}
          subtitle={
            <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
              {proof.loop_closed && <StatusPill tone="teal">{t("proof.loop")}</StatusPill>}
              {proof.computed ? t("proof.header.hint") : t("proof.pending")}
            </span>
          }
          actions={!isTeacher ? <StatusPill>{t("tl.readonly")}</StatusPill> : (
            // l'en-tête du socle ne laisse pas ses actions passer à la ligne : on borne leur largeur ici
            <div className="flex max-w-[calc(100vw-5.5rem)] flex-wrap items-center gap-3">
              {pendingRecheck && (
                <Button onClick={async () => {
                  if (recheck!.status === "scheduled") await api.startCheckin(recheck!.id);
                  router.push(`/teacher/${classroomId}/checkin/${recheck!.id}`);
                }}>
                  {recheck!.status === "scheduled" ? t("week.recheck.start") : t("week.recheck.resume")}
                </Button>
              )}
              <Button variant="secondary" onClick={() => { navigator.clipboard?.writeText(window.location.href); setCopied(true); }}>
                {copied ? t("proof.shared") : t("proof.share")}
              </Button>
            </div>
          )}
        />
      </div>
      <ProofCard proof={proof} />
    </div>
  );
}
