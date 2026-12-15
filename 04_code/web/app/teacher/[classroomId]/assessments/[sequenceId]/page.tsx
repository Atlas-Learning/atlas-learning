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
import { Button, ErrorPanel, Loading, PageHeader, StatusPill, type StatusTone } from "@/components/ui";
import { HeaderActions, Panel, PanelTitle } from "@/components/teacher-tools/kit";
import { Icon } from "@/components/ds/Icon";
import { api, ApiError } from "@/lib/api";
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
  const [sumNote, setSumNote] = useState<DictKey | null>(null);
  const load = () => api.sequence(sequenceId).then(setD).catch((e) => setError(e.message));
  useEffect(() => { load(); }, [sequenceId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <ErrorPanel detail={error} />;
  if (!d) return <Loading label={t("common.loading")} />;
  const back = `/teacher/${classroomId}?tab=assessments`;
  const sub = [fill(t("seq.questions"), { n: String(d.n_items) }),
    d.due_on ? fill(t("seq.due"), { d: formatDate(d.due_on, lang) }) : null,
    fill(t("seq.progress"), { done: String(d.n_done), n: String(d.n_assigned) }),
    d.pct_correct !== null ? fill(t("seq.correct"), { p: String(d.pct_correct) }) : null].filter(Boolean).join(" · ");

  const manage = d.can_manage && d.status === "open";
  return (
    <div>
      <BackLink href={back}>{t("seq.title")}</BackLink>
      <PageHeader
        eyebrow={<span className="flex flex-wrap items-center gap-x-2 gap-y-1">{sub}
          <StatusPill tone={d.status === "closed" ? "neutral" : "navy"}>{t(d.status === "closed" ? "seq.status.closed" : "seq.status.open")}</StatusPill></span>}
        title={<span dir="auto">{d.title}</span>}
        actions={manage ? (
          <HeaderActions>
            <Button variant="secondary" onClick={async () => { if (await confirm({ body: t("seq.close.confirm"), confirmLabel: t("seq.close") })) { await api.sequenceClose(sequenceId); load(); } }}>
              {t("seq.close")}
            </Button>
            <Button variant="danger-text"
              onClick={async () => { if (await confirm({ body: t("seq.cancel.confirm"), confirmLabel: t("seq.cancel"), danger: true })) { await api.sequenceCancel(sequenceId); router.push(back); } }}>
              {t("seq.cancel")}
            </Button>
          </HeaderActions>
        ) : undefined}
      />

      {/* J5 : le bilan agrégé à coller dans son assistant (mêmes totaux que l'outil du connecteur) */}
      {d.can_manage && (
        <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1">
          <Button variant="secondary" onClick={async () => {
            setSumNote(null);
            try {
              const { text } = await api.sequenceAssistantSummary(sequenceId);
              await navigator.clipboard.writeText(text);
              setSumNote("cn.sum.copied");
            } catch (e) { setSumNote(e instanceof ApiError && e.reason === "school_off" ? "cn.sum.off" : "cn.error"); }
          }}>{t("cn.sum.copy")}</Button>
          <p role="status" className="text-sm text-ink-muted">{t(sumNote ?? "cn.sum.note")}</p>
        </div>
      )}

      <Panel className="!px-0 !pb-2 !pt-1">
        <div className="overflow-x-auto px-5 sm:px-6">
          <table className="w-full text-[15px]">
            <thead>
              <tr className="text-sm text-ink-muted">
                <th className="py-3 pe-4 text-start font-normal">{t("seq.detail.students")}</th>
                <th className="py-3 pe-4 text-start font-normal"><span className="sr-only">{t("usage.col.status")}</span></th>
                {d.items.map((it) => (
                  <th key={it.item_id} className="whitespace-nowrap px-2 py-3 text-center font-normal">
                    <span data-ltr>Q{it.position}</span>
                    {it.suspect && <span className="ms-1 inline-block h-2 w-2 rounded-full bg-progress align-middle" title={t("suspect.title")} aria-label={t("suspect.title")} />}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.students.map((st) => (
                <tr key={st.student_id} className="border-t border-line">
                  <td className="py-2.5 pe-4">
                    <Link href={`/teacher/${classroomId}/s/${st.student_id}`} className="font-semibold text-ink hover:text-action hover:underline"><bdi>{st.display_name}</bdi></Link>
                    <div className="whitespace-nowrap text-sm text-ink-muted">{st.n_answered ? fill(t("seq.detail.answers"), { c: String(st.n_correct), n: String(d.n_items) }) : t("seq.detail.noanswer")}</div>
                  </td>
                  <td className="py-2.5 pe-4"><StatusPill tone={TONE[st.status]}>{t(`seq.st.${st.status}` as DictKey)}</StatusPill></td>
                  {st.answers.map((a, i) => (
                    <td key={i} className="px-2 py-2.5 text-center"><Mark value={a} /></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      {/* réussi : coche teal ; à revoir : anneau ambre ; sans réponse : tiret (jamais de rouge, jamais de note) */}
      <ul className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 px-1 text-sm text-ink">
        <li className="inline-flex items-center gap-2"><Mark value={true} decorative />{t("tt.seq.right")}</li>
        <li className="inline-flex items-center gap-2"><Mark value={false} decorative />{t("tt.seq.notyet")}</li>
        <li className="inline-flex items-center gap-2"><Mark value={null} decorative />{t("tt.seq.noanswer")}</li>
        <li className="min-w-0 flex-[1_1_280px] text-ink-muted">{t("seq.not_mastery")}</li>
      </ul>

      <Panel className="mt-5 !pb-2">
        <PanelTitle>{t("seq.detail.items")}</PanelTitle>
        <ol className="mt-2">
          {d.items.map((it) => (
            <li key={it.item_id} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line py-3 first:border-t-0">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-action-tint font-display text-[15px] font-semibold tabular-nums text-ink">{it.position}</span>
              <span className="min-w-0 flex-[1_1_240px] font-semibold text-ink" dir="ltr"><MathText text={it.stem} /></span>
              <span className="text-sm text-ink-muted">{it.pct_correct === null ? t("seq.detail.noanswer") : fill(t("seq.correct"), { p: String(it.pct_correct) })}</span>
              {it.suspect && (
                <div className="w-full">
                  <SuspectNote sig={it.suspect}>
                    {it.source === "atlas" && <p className="mt-1 text-sm text-ink-muted">{t("suspect.atlas")}</p>}
                  </SuspectNote>
                </div>
              )}
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}

/** Une case de la matrice : coche teal (réussi), anneau ambre (pas encore), tiret (sans réponse). */
function Mark({ value, decorative }: { value: boolean | null; decorative?: boolean }) {
  const { t } = useLang();
  const label = decorative ? undefined : t(value === null ? "tt.seq.noanswer" : value ? "tt.seq.right" : "tt.seq.notyet");
  const a11y = decorative ? { "aria-hidden": true } : { role: "img", "aria-label": label };
  if (value === null) return <span {...a11y} className="inline-grid h-[26px] w-[26px] place-items-center align-middle"><span className="block h-[3px] w-4 rounded-full bg-hatch" /></span>;
  if (value) return <span {...a11y} className="inline-grid h-[26px] w-[26px] place-items-center rounded-full bg-mastered align-middle text-white"><Icon name="check" size={15} /></span>;
  return <span {...a11y} className="inline-block h-[26px] w-[26px] rounded-full border-[3px] border-progress align-middle" />;
}
