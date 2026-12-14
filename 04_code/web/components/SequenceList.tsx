"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { EmptyState, ErrorPanel, Loading, StatusPill, buttonClass } from "@/components/ui";
import { ListRow, Panel } from "@/components/teacher-tools/kit";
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
  const newLink = canAssign ? <Link href={`/teacher/${classroomId}/assessments/new`} className={buttonClass("secondary")}>{t("seq.new")}</Link> : undefined;
  return (
    <section>
      {rows.length === 0 ? (
        <EmptyState art="noExercise" title={t("seq.title")} body={t("seq.empty")} action={newLink} />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-2xl flex-[1_1_320px] text-ink-muted">{t("seq.subtitle")}</p>
            {newLink}
          </div>
          <Panel className="!py-1.5">
            <ul>
              {rows.map((r) => (
                <ListRow key={r.id} href={`/teacher/${classroomId}/assessments/${r.id}`} title={r.title}
                  detail={<>
                    {fill(t("seq.questions"), { n: String(r.n_items) })}
                    {r.due_on ? ` · ${fill(t("seq.due"), { d: formatDate(r.due_on, lang) })}` : ""}
                    {r.targeted ? ` · ${t("seq.who.some")}` : ""}
                  </>}
                  end={<>
                    <span>{fill(t("seq.progress"), { done: String(r.n_done), n: String(r.n_assigned) })}</span>
                    {r.pct_correct !== null && <span className="text-ink-muted">{fill(t("seq.correct"), { p: String(r.pct_correct) })}</span>}
                    <StatusPill tone={r.status === "closed" ? "neutral" : "navy"}>{t(r.status === "closed" ? "seq.status.closed" : "seq.status.open")}</StatusPill>
                  </>} />
              ))}
            </ul>
          </Panel>
        </>
      )}
    </section>
  );
}
