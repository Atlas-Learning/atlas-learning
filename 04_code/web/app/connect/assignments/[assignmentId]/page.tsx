"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, EmptyState, Loading, PageHeader, buttonClass } from "@/components/ui";
import { Inline } from "@/components/atlas/kit";
import { api, ApiError } from "@/lib/api";
import { fill, type DictKey } from "@/lib/i18n";
import type { ConnectorAssignmentDetail } from "@/lib/types";

/**
 * J3 · Approuver une distribution demandée par son assistant. N'existe que si l'enseignant, ou
 * son école, a demandé d'approuver dans Atlas (par défaut, la distribution part de la
 * conversation). L'écran montre les exercices tels qu'ils partiront, réponses comprises.
 * Pas de maquette : états selon `etats.md`.
 */
export default function AssignmentPage() {
  return <AppShell><View /></AppShell>;
}

function View() {
  const { t, lang } = useLang();
  const { assignmentId } = useParams<{ assignmentId: string }>();
  const [a, setA] = useState<ConnectorAssignmentDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<DictKey | null>(null);
  useEffect(() => { api.connectorAssignment(assignmentId).then(setA).catch(() => setMissing(true)); }, [assignmentId]);
  if (missing) return <EmptyState art="notFound" title={t("cn.ap.missing")} />;
  if (!a) return <Loading label={t("common.loading")} />;

  const decide = async (approve: boolean) => {
    setBusy(true); setError(null);
    try {
      const r = await api.decideConnectorAssignment(a.id, approve);
      setA({ ...a, ...r });
    } catch (e) {
      setError(e instanceof ApiError && e.status === 409 ? "cn.ap.failed" : "cn.error");
    } finally { setBusy(false); }
  };
  const loc = lang === "ar" ? "ar-AE-u-nu-latn" : "en-GB";
  const due = a.due_on ? fill(t("cn.ap.due"), { date: new Date(`${a.due_on}T00:00:00`).toLocaleDateString(loc, { day: "numeric", month: "long", year: "numeric" }) }) : t("cn.ap.nodue");

  if (a.status !== "pending") {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader eyebrow={<bdi>{a.assistant}</bdi>} title={<bdi dir="auto">{a.title}</bdi>} />
        <section className="flex flex-col items-start gap-3 rounded-3xl border border-line bg-surface p-6">
          <p role="status" className="text-ink">{fill(t(`cn.ap.done.${a.status}` as DictKey), { cls: a.class_name })}</p>
          {a.status === "assigned" && a.sequence_id && (
            <Link className={buttonClass("primary")} href={`/teacher/${a.classroom_id}/assessments/${a.sequence_id}`}>{t("cn.ap.see")}</Link>
          )}
        </section>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow={due} title={fill(t("cn.ap.title"), { title: a.title, cls: a.class_name })}
        subtitle={fill(t("cn.ap.sub"), { assistant: a.assistant })} />
      {a.changed && <Inline tone="ok">{t("cn.ap.changed")}</Inline>}
      {a.note && <p className="rounded-2xl border border-line bg-surface px-4 py-3 text-ink" dir="auto">{a.note}</p>}
      <ol className="flex flex-col gap-3">
        {a.exercises_detail.map((e, i) => (
          <li key={i} className="rounded-3xl border border-line bg-surface p-5">
            <p className="font-semibold text-ink" dir="auto"><span className="num text-ink-muted">{i + 1}. </span>{e.question}</p>
            {e.question_ar && <p className="mt-1 text-ink" dir="rtl" lang="ar">{e.question_ar}</p>}
            {e.options.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-2">
                {e.options.map((o) => <li key={o} dir="auto" className="rounded-xl border border-line bg-ground px-3 py-1.5 text-ink">{o}</li>)}
              </ul>
            )}
            <p className="mt-3 text-ink"><span className="font-semibold">{t("cn.ap.answer")} : </span><bdi dir="auto">{e.answer}</bdi></p>
          </li>
        ))}
      </ol>
      <p className="text-ink">{t("cn.responsible")}</p>
      {error && <Inline tone="error">{t(error)}</Inline>}
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button onClick={() => decide(true)} disabled={busy || a.exercises_detail.length === 0}>{t("cn.ap.approve")}</Button>
        <Button variant="secondary" onClick={() => decide(false)} disabled={busy}>{t("cn.ap.decline")}</Button>
      </div>
    </div>
  );
}
