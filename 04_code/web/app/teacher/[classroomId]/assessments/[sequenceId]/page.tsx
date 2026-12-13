"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { BackLink } from "@/components/BackLink";
import { MathText } from "@/components/MathText";
import { SuspectNote } from "@/components/SuspectNote";
import { Button, ErrorPanel, Loading, PageHeader, StatusPill, cx, type StatusTone } from "@/components/ui";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { fill, type DictKey } from "@/lib/i18n";
import type { SequenceDetail } from "@/lib/types";

// Phase I, I4 · résultats d'une évaluation de l'enseignant : par élève (avancement, bonnes
// réponses, réponse par question) et par exercice (taux de réussite). Hors mesures Atlas.
export default function SequenceDetailPage() {
  return (
    <AppShell>
      <Detail />
    </AppShell>
  );
}

const TONE: Record<string, StatusTone> = { done: "teal", in_progress: "amber", not_started: "neutral" };

function Detail() {
  const { t, lang } = useLang();
  const confirm = useConfirm();
  const router = useRouter();
  const { classroomId, sequenceId } = useParams<{ classroomId: string; sequenceId: string }>();
  const [d, setD] = useState<SequenceDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => api.sequence(sequenceId).then(setD).catch((e) => setError(e.message));
  useEffect(() => { load(); }, [sequenceId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <ErrorPanel detail={error} />;
  if (!d) return <Loading label={t("common.loading")} />;
  const back = `/teacher/${classroomId}?tab=assessments`;
  const sub = [fill(t("seq.questions"), { n: String(d.n_items) }),
    d.due_on ? fill(t("seq.due"), { d: formatDate(d.due_on, lang) }) : null,
    fill(t("seq.progress"), { done: String(d.n_done), n: String(d.n_assigned) }),
    d.pct_correct !== null ? fill(t("seq.correct"), { p: String(d.pct_correct) }) : null].filter(Boolean).join(" · ");

  return (
    <div className="max-w-5xl">
      <BackLink href={back}>{t("seq.title")}</BackLink>
      <PageHeader title={d.title} subtitle={sub}
        actions={d.status === "closed" ? <StatusPill tone="neutral">{t("seq.status.closed")}</StatusPill> : undefined} />
      <p className="-mt-2 mb-6 text-sm text-sand-500">{t("seq.not_mastery")}</p>

      <h2 className="text-lg font-semibold text-sand-800">{t("seq.detail.students")}</h2>
      <div className="mt-3 overflow-x-auto rounded-2xl bg-white ring-1 ring-sand-200">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-sand-200 text-sand-500">
              <th className="px-4 py-3 text-start font-semibold">{t("seq.detail.students")}</th>
              <th className="px-4 py-3 text-start font-semibold" />
              {d.items.map((it) => <th key={it.item_id} className="px-2 py-3 text-center font-semibold">{it.position}</th>)}
            </tr>
          </thead>
          <tbody>
            {d.students.map((st) => (
              <tr key={st.student_id} className="border-b border-sand-100 last:border-0">
                <td className="px-4 py-3">
                  <Link href={`/teacher/${classroomId}/s/${st.student_id}`} className="font-semibold text-brand-700 hover:underline"><bdi>{st.display_name}</bdi></Link>
                  <div className="text-xs text-sand-500">{st.n_answered ? fill(t("seq.detail.answers"), { c: String(st.n_correct), n: String(d.n_items) }) : t("seq.detail.noanswer")}</div>
                </td>
                <td className="px-4 py-3"><StatusPill tone={TONE[st.status]}>{t(`seq.st.${st.status}` as DictKey)}</StatusPill></td>
                {st.answers.map((a, i) => (
                  <td key={i} className="px-2 py-3 text-center">
                    {/* réussi : coche teal ; à revoir : point ambre (jamais de rouge, invariant 9) */}
                    <span aria-label={a === null ? "—" : a ? "✓" : "·"} className={cx("inline-grid h-6 w-6 place-items-center rounded-full text-xs font-bold",
                      a === null ? "text-sand-300" : a ? "bg-teal-50 text-teal-700" : "bg-gold-50 text-gold-700")}>
                      {a === null ? "—" : a ? "✓" : "•"}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="mt-8 text-lg font-semibold text-sand-800">{t("seq.detail.items")}</h2>
      <ol className="mt-3 rounded-2xl bg-white px-5 ring-1 ring-sand-200">
        {d.items.map((it) => (
          <li key={it.item_id} className="flex flex-wrap items-center justify-between gap-3 border-b border-sand-100 py-3 last:border-0">
            <span className="flex min-w-0 items-center gap-3">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-semibold text-brand-700">{it.position}</span>
              <span className="min-w-0 text-sand-800" dir="ltr"><MathText text={it.stem} /></span>
            </span>
            <span className="text-sm text-sand-600">{it.pct_correct === null ? t("seq.detail.noanswer") : fill(t("seq.correct"), { p: String(it.pct_correct) })}</span>
            {it.suspect && (
              <div className="w-full">
                <SuspectNote sig={it.suspect}>
                  {it.source === "atlas" && <p className="mt-1 text-xs text-sand-600">{t("suspect.atlas")}</p>}
                </SuspectNote>
              </div>
            )}
          </li>
        ))}
      </ol>

      {d.can_manage && d.status === "open" && (
        <div className="mt-8 flex flex-wrap gap-4">
          <Button variant="secondary" onClick={async () => { if (await confirm({ body: t("seq.close.confirm") })) { await api.sequenceClose(sequenceId); load(); } }}>
            {t("seq.close")}
          </Button>
          <button type="button" className="text-sm font-semibold text-sand-600 hover:underline"
            onClick={async () => { if (await confirm({ body: t("seq.cancel.confirm"), danger: true })) { await api.sequenceCancel(sequenceId); router.push(back); } }}>
            {t("seq.cancel")}
          </button>
        </div>
      )}
    </div>
  );
}
