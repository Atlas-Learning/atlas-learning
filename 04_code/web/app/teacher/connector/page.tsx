"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { EmptyState, ErrorPanel, Loading, PageHeader, Toggle } from "@/components/ui";
import { Dialog, Inline } from "@/components/atlas/kit";
import { Abilities, Connections, ServerUrl } from "@/components/connector/kit";
import { api, ApiError } from "@/lib/api";
import type { ConnectorState } from "@/lib/types";

/**
 * J1 · Assistants connectés (pas de maquette : états selon `etats.md`). L'enseignant active le
 * connecteur pour son compte, copie l'adresse à coller dans son assistant, voit ses connexions et
 * les coupe. Sans l'accord de l'admin IT de son école, rien ne s'active ; un enseignant individuel
 * décide seul. Les outils du connecteur arrivent en J2.
 */
export default function AssistantsPage() {
  return <AppShell><View /></AppShell>;
}

const Card = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="rounded-3xl border border-line bg-surface px-6 pb-4 pt-5">
    <h2 className="pb-3 font-display text-xl font-bold text-ink">{title}</h2>
    {children}
  </section>
);

function View() {
  const { t } = useLang();
  const [st, setSt] = useState<ConnectorState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.connector().then(setSt).catch((e) => setError(e instanceof ApiError ? e.detail : (e as Error).message)); }, []);
  if (error) return <ErrorPanel detail={error} />;
  if (!st) return <Loading label={t("common.loading")} />;
  if (!st.teacher) return <EmptyState title={t("cn.na.title")} body={t("cn.na.body")} />;

  const set = async (enabled: boolean) => {
    setBusy(true); setNote(null);
    try { setSt(await api.setConnector(enabled)); setAsking(false); } catch { setNote(t("cn.error")); } finally { setBusy(false); }
  };
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("cn.title")} subtitle={t("cn.sub")} guide="present" />
      {note && <Inline tone="error">{note}</Inline>}
      <Card title={t("cn.switch")}>
        {!st.school_allowed ? <p className="text-ink">{t("cn.school.off")}</p> : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Toggle checked={st.self_enabled} disabled={busy} label={t("cn.switch")}
              onChange={(next) => (next ? set(true) : st.connections.length ? setAsking(true) : set(false))} />
            <p className="text-ink">{t(st.self_enabled ? "cn.switch.on" : "cn.switch.off")}</p>
          </div>
        )}
      </Card>
      <Card title={t("cn.rules")}>
        <Abilities scope={st.scopes.filter((x) => x === "exercises")} />
        <p className="pt-4 text-sm text-ink-muted">{t("cn.terms")}</p>
      </Card>
      {st.usable && (
        <>
          <Card title={t("cn.how.title")}>
            <ol className="flex list-decimal flex-col gap-2 ps-6 text-ink">
              <li>{t("cn.how.1")}</li>
              <li className="space-y-2"><span>{t("cn.how.2")}</span><ServerUrl url={st.server_url} /></li>
              <li>{t("cn.how.3")}</li>
            </ol>
            <p className="pt-3 text-sm text-ink-muted">{t("cn.how.note")}</p>
          </Card>
          <Card title={t("cn.list.title")}>
            <Connections rows={st.connections} empty={t("cn.list.none")}
              onDisconnect={async (c) => { setSt(await api.disconnectAssistant(c.id)); }} />
          </Card>
        </>
      )}
      {asking && (
        <Dialog title={t("cn.off.confirm.title")} body={t("cn.off.confirm.body")} confirmLabel={t("cn.off.confirm.do")}
          onConfirm={() => set(false)} onClose={() => setAsking(false)} danger busy={busy} />
      )}
    </div>
  );
}
