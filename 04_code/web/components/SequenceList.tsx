"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { EmptyState, ErrorPanel, Loading, StatusPill, buttonClass } from "@/components/ui";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { fill } from "@/lib/i18n";
import type { SequenceSummary } from "@/lib/types";

// Phase I, I4 · onglet « Évaluations » de « Ma classe » : les séquences de l'enseignant, leur
// avancement et leur taux de réussite. Hors mesures Atlas (rappelé sous la liste).
export function SequenceList({ classroomId }: { classroomId: string }) {
  const { t, lang } = useLang();
  const [rows, setRows] = useState<SequenceSummary[] | null>(null);
  const [canAssign, setCanAssign] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.sequences(classroomId).then((r) => { setRows(r.sequences); setCanAssign(r.can_assign); }).catch((e) => setError(e.message));
  }, [classroomId]);
  if (error) return <ErrorPanel detail={error} />;
  if (!rows) return <Loading label={t("common.loading")} />;
  return (
    <section className="mt-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-sand-600">{t("seq.subtitle")}</p>
        {canAssign && <Link href={`/teacher/${classroomId}/assessments/new`} className={buttonClass("primary")}>{t("seq.new")}</Link>}
      </div>
      {rows.length === 0 ? (
        <EmptyState art="noExercise" title={t("seq.title")} body={t("seq.empty")} />
      ) : (
        <ul className="rounded-2xl bg-white px-6 ring-1 ring-sand-200">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-sand-100 py-4 last:border-0">
              <div className="min-w-0">
                <Link href={`/teacher/${classroomId}/assessments/${r.id}`} className="font-semibold text-brand-700 hover:underline">{r.title}</Link>
                <p className="mt-0.5 text-sm text-sand-500">
                  {fill(t("seq.questions"), { n: String(r.n_items) })}
                  {r.due_on ? ` · ${fill(t("seq.due"), { d: formatDate(r.due_on, lang) })}` : ""}
                  {r.targeted ? ` · ${t("seq.who.some")}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-3 text-sm text-sand-600">
                <span>{fill(t("seq.progress"), { done: String(r.n_done), n: String(r.n_assigned) })}</span>
                {r.pct_correct !== null && <span>· {fill(t("seq.correct"), { p: String(r.pct_correct) })}</span>}
                {r.status === "closed" && <StatusPill tone="neutral">{t("seq.status.closed")}</StatusPill>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
