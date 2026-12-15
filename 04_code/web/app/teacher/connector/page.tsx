"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import Link from "next/link";
import { EmptyState, ErrorPanel, Loading, PageHeader, StatusPill, Toggle, cx } from "@/components/ui";
import { Dialog, Inline, LINK, TD, TH } from "@/components/atlas/kit";
import { fill, type DictKey } from "@/lib/i18n";
import { Abilities, Connections, ServerUrl } from "@/components/connector/kit";
import { api, ApiError } from "@/lib/api";
import type { ConnectorAssignment, ConnectorState } from "@/lib/types";

/**
 * J1 · Assistants connectés (pas de maquette : états selon `etats.md`). L'enseignant active le
 * connecteur pour son compte, copie l'adresse à coller dans son assistant, voit ses connexions et
 * les coupe. Sans l'accord de l'admin IT de son école, rien ne s'active ; un enseignant individuel
 * décide seul. Les outils du connecteur arrivent en J2.
 */
export default function AssistantsPage() {
  return <AppShell><View /></AppShell>;
}

const STATUS_TONE: Record<ConnectorAssignment["status"], "neutral" | "navy"> = {
  assigned: "navy", pending: "navy", declined: "neutral", cancelled: "neutral", closed: "neutral",
};

/** J3 · Ce que l'assistant a distribué ou demandé à distribuer, du plus récent au plus ancien. */
function Assignments({ rows }: { rows: ConnectorAssignment[] }) {
  const { t, lang } = useLang();
  if (rows.length === 0) return <p className="text-ink-muted">{t("cn.as.none")}</p>;
  const loc = lang === "ar" ? "ar-AE-u-nu-latn" : "en-GB";
  const day = (iso: string) => new Date(iso).toLocaleDateString(loc, { day: "numeric", month: "long" });
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead><tr className="border-b border-line">
          {(["cn.as.col.title", "cn.as.col.class", "cn.as.col.when", "cn.as.col.status"] as DictKey[]).map((k) => (
            <th key={k} scope="col" className={cx(TH, k === "cn.as.col.when" && "max-sm:hidden")}>{t(k)}</th>
          ))}
          <th scope="col" className={TH}><span className="sr-only">{t("cn.as.open")}</span></th>
        </tr></thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id} className="border-b border-line last:border-0">
              <td className={TD}><span className="font-semibold" dir="auto">{a.title}</span><br />
                <span className="text-sm text-ink-muted">{fill(t("cn.as.count"), { n: a.exercises })} · <bdi>{a.assistant}</bdi></span></td>
              <td className={TD}><bdi>{a.class_name}</bdi></td>
              <td className={cx(TD, "max-sm:hidden")}>{day(a.created_at)}</td>
              <td className={TD}><StatusPill tone={STATUS_TONE[a.status]}>{t(`cn.as.status.${a.status}` as DictKey)}</StatusPill></td>
              <td className={`${TD} text-end`}>
                <Link className={LINK} href={a.sequence_id ? `/teacher/${a.classroom_id}/assessments/${a.sequence_id}` : `/connect/assignments/${a.id}`}>
                  {t(a.status === "pending" ? "cn.as.review" : "cn.as.open")}
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Card = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="min-w-0 rounded-3xl border border-line bg-surface px-6 pb-4 pt-5">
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
    <div className="flex min-w-0 flex-col gap-4">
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
        <Abilities scope={st.scopes} />
        <p className="pt-4 text-sm text-ink-muted">{t("cn.terms")}</p>
      </Card>
      {st.usable && (
        <>
          <Card title={t("cn.mode.title")}>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <Toggle checked={st.approval || st.approval_forced} disabled={busy || st.approval_forced} label={t("cn.mode.switch")}
                onChange={async (next) => { setBusy(true); try { setSt(await api.setConnectorApproval(next)); } catch { setNote(t("cn.error")); } finally { setBusy(false); } }} />
              <div className="min-w-0">
                <p className="font-semibold text-ink">{t("cn.mode.switch")}</p>
                <p className="text-ink-muted">{t(st.approval_forced ? "cn.mode.forced" : st.approval ? "cn.mode.approval" : "cn.mode.direct")}</p>
              </div>
            </div>
          </Card>
          <Card title={t("cn.as.title")}><Assignments rows={st.assignments} /></Card>
          <Card title={t("cn.how.title")}>
            <ol className="flex list-decimal flex-col gap-2 ps-6 text-ink">
              <li>{t("cn.how.1")}</li>
              <li className="space-y-2"><span>{t("cn.how.2")}</span><ServerUrl url={st.server_url} /></li>
              <li>{t("cn.how.3")}</li>
            </ol>
            <p className="pt-3 text-sm text-ink-muted">{t("cn.how.note")}</p>
            <p className="pt-2"><Link href="/help/assistants" className={LINK}>{t("ah.link")}</Link></p>
            <p><Link href="/teacher/imports" className={LINK}>{t("cn.paste.fromconnector")}</Link></p>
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
