"use client";

import { useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { ErrorPanel, Loading, PageHeader, Toggle } from "@/components/ui";
import { Dialog, Inline } from "@/components/atlas/kit";
import { Connections } from "@/components/connector/kit";
import { api, ApiError } from "@/lib/api";
import type { SchoolConnector as State } from "@/lib/types";

/**
 * J1 · Connecteur d'assistants d'une école, pour l'admin IT : l'autoriser (désactivé par défaut),
 * voir les connexions ouvertes par les enseignants, en couper une. C'est un usage, jamais un
 * résultat d'élèves (invariant 4). Couper l'interrupteur déconnecte tout de suite.
 */
export function SchoolConnector({ schoolId, eyebrow }: { schoolId: string; eyebrow?: string }) {
  const { t } = useLang();
  const [st, setSt] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setSt(null); setError(null);
    api.schoolConnector(schoolId).then(setSt).catch((e) => setError(e instanceof ApiError ? e.detail : (e as Error).message));
  }, [schoolId]);
  if (error) return <ErrorPanel detail={error} />;
  if (!st) return <Loading label={t("common.loading")} />;
  const set = async (enabled: boolean) => {
    setBusy(true); setNote(null);
    try { setSt(await api.setSchoolConnector(schoolId, enabled)); setAsking(false); } catch { setNote(t("cn.error")); } finally { setBusy(false); }
  };
  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow={eyebrow} title={t("cn.it.title")} subtitle={t("cn.it.sub")} />
      {note && <Inline tone="error">{note}</Inline>}
      <section className="rounded-3xl border border-line bg-surface px-6 py-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Toggle checked={st.enabled} disabled={busy} label={t("cn.it.switch")}
            onChange={(next) => (next ? set(true) : st.connections.length ? setAsking(true) : set(false))} />
          <div className="min-w-0">
            <p className="font-semibold text-ink">{t("cn.it.switch")}</p>
            <p className="text-ink-muted">{t(st.enabled ? "cn.it.on" : "cn.it.off")}</p>
          </div>
        </div>
        {/* J3 : par défaut la distribution part de la conversation ; l'école peut imposer un clic dans Atlas */}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-4">
          <Toggle checked={st.requires_approval} disabled={busy || !st.enabled} label={t("cn.it.approval")}
            onChange={async (next) => { setBusy(true); setNote(null); try { setSt(await api.setSchoolConnectorApproval(schoolId, next)); } catch { setNote(t("cn.error")); } finally { setBusy(false); } }} />
          <div className="min-w-0">
            <p className="font-semibold text-ink">{t("cn.it.approval")}</p>
            <p className="text-ink-muted">{t(st.requires_approval ? "cn.it.approval.on" : "cn.it.approval.off")}</p>
          </div>
        </div>
        {/* J4 : bilan agrégé lu par les assistants (totaux, jamais un élève) : autorisé par défaut, l'école peut le couper */}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-4">
          <Toggle checked={st.results} disabled={busy || !st.enabled} label={t("cn.it.results")}
            onChange={async (next) => { setBusy(true); setNote(null); try { setSt(await api.setSchoolConnectorResults(schoolId, next)); } catch { setNote(t("cn.error")); } finally { setBusy(false); } }} />
          <div className="min-w-0 flex-1 basis-[260px]">
            <p className="font-semibold text-ink">{t("cn.it.results")}</p>
            <p className="text-ink-muted">{t(st.results ? "cn.it.results.on" : "cn.it.results.off")}</p>
          </div>
        </div>
        <p className="mt-4 border-t border-line pt-4 text-ink">{t("cn.it.notice")}</p>
      </section>
      <section className="rounded-3xl border border-line bg-surface px-6 pb-3 pt-5">
        <h2 className="pb-2 font-display text-xl font-bold text-ink">{t("cn.it.list.title")}</h2>
        <Connections rows={st.connections} withTeacher empty={t("cn.it.list.none")}
          onDisconnect={async (c) => { setSt(await api.disconnectTeacherAssistant(schoolId, c.id)); }} />
      </section>
      {asking && (
        <Dialog title={t("cn.it.off.title")} body={t("cn.it.off.body")} confirmLabel={t("cn.it.off.do")}
          onConfirm={() => set(false)} onClose={() => setAsking(false)} danger busy={busy} />
      )}
    </div>
  );
}
