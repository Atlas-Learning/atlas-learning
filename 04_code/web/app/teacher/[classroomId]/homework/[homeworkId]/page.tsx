"use client";

import { flash } from "@/components/Flash";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { Button, ErrorPanel, Loading, PageHeader, StatRow, StatusPill, type StatusTone } from "@/components/ui";
import { Banner, Field, HeaderActions, FootNote, Panel, inputClass, linkClass } from "@/components/teacher-tools/kit";
import { BackLink } from "@/components/BackLink";
import { api, ApiError, type HomeworkDetail, type HomeworkStatus } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { fill, type DictKey } from "@/lib/i18n";

// F3 · Suivi d'un devoir : fait / en cours / pas commencé, et bonnes réponses, par élève.
export default function HomeworkDetailPage({ params }: { params: { classroomId: string; homeworkId: string } }) {
  return (
    <AppShell>
      <Detail classroomId={params.classroomId} homeworkId={params.homeworkId} />
    </AppShell>
  );
}

const TONE: Record<HomeworkStatus, StatusTone> = { done: "teal", in_progress: "amber", not_started: "neutral" };
const KEY: Record<HomeworkStatus, DictKey> = { done: "hw.status.done", in_progress: "hw.status.in_progress", not_started: "hw.status.not_started" };

function Detail({ classroomId, homeworkId }: { classroomId: string; homeworkId: string }) {
  const { t, lang } = useLang();
  const confirm = useConfirm();
  const router = useRouter();
  const [hw, setHw] = useState<HomeworkDetail | null>(null);
  const [canCancel, setCanCancel] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [due, setDue] = useState("");
  const [note, setNote] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.homeworkDetail(homeworkId).then(setHw).catch((e) => setError(e.message));
    api.classroomHomework(classroomId).then((r) => setCanCancel(r.can_assign)).catch(() => setCanCancel(false));
  }, [homeworkId, classroomId]);
  if (error) return <ErrorPanel detail={error} />;
  if (!hw) return <Loading label={t("common.loading")} />;
  const skills = hw.competencies.map((c) => (lang === "ar" ? c.label_ar : c.label_en)).join(" · ");
  async function cancel() {
    if (!(await confirm({ body: t("hw.cancel.confirm"), confirmLabel: t("hw.cancel"), cancelLabel: t("tt.keep"), danger: true }))) return;
    try {
      await api.homeworkCancel(homeworkId);
      flash("hw_cancelled");
      router.push(`/teacher/${classroomId}/homework`);
    } catch (e) {
      setError(e instanceof ApiError ? e.detail : (e as Error).message);
    }
  }
  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(e instanceof ApiError ? e.detail : (e as Error).message); } finally { setBusy(false); }
  }
  const plusWeek = () => {
    const d = new Date(`${hw.due_on}T00:00:00`); d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  };
  const pending = hw.n_assigned - hw.n_done;
  return (
    <div>
      <BackLink href={`/teacher/${classroomId}/homework`}>{t("hw.title")}</BackLink>
      <PageHeader
        eyebrow={[skills, fill(t("hw.due"), { d: formatDate(hw.due_on, lang) }), fill(t("hw.questions"), { n: hw.n_questions })].join(" · ")}
        title={fill(t("tt.hw.finished"), { a: hw.n_done, n: hw.n_assigned })}
        subtitle={hw.note ? <span dir="auto">{hw.note}</span> : undefined}
        actions={canCancel ? (
          <HeaderActions>
            <Button variant="secondary" disabled={busy} onClick={() => { setDue(hw.due_on); setNote(hw.note ?? ""); setEditing((e) => !e); }}>
              {t("hw.edit")}
            </Button>
            <Button variant="danger-text" onClick={cancel}>{t("hw.cancel")}</Button>
          </HeaderActions>
        ) : undefined}
      />
      {notice && <Banner tone="teal" className="mb-5">{notice}</Banner>}
      {editing && (
        <Panel as="form" className="mb-5 flex flex-col gap-[18px]"
          onSubmit={(e: React.FormEvent) => { e.preventDefault(); run(async () => {
            setHw(await api.homeworkUpdate(homeworkId, { due_on: due, note }));
            setEditing(false); setNotice(t("hw.edit.saved"));
          }); }}>
          <div className="flex flex-wrap gap-4">
            <div className="flex flex-[0_1_240px] flex-col">
              <Field label={t("hw.due.label")}>
                <input type="date" value={due} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setDue(e.target.value)} className={inputClass} />
              </Field>
              <button type="button" onClick={() => setDue(plusWeek())} className={linkClass + " self-start"}>
                {t("hw.extend.week")}
              </button>
            </div>
            <Field label={t("hw.note")} className="flex-[1_1_280px]">
              <input value={note} maxLength={280} dir="auto" onChange={(e) => setNote(e.target.value)} className={inputClass} />
            </Field>
          </div>
          <div className="flex flex-wrap justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setEditing(false)}>{t("common.cancel")}</Button>
            <Button type="submit" disabled={busy || !due}>{t("hw.edit.save")}</Button>
          </div>
        </Panel>
      )}
      <StatRow items={[
        { value: fill(t("evidence.of"), { a: hw.n_done, n: hw.n_assigned }), label: t("hw.stat.done") },
        { value: hw.n_started, label: t("hw.stat.started") },
        { value: hw.answered ? `${Math.round((hw.correct / hw.answered) * 100)}%` : "—", label: t("hw.stat.correct") },
      ]} />
      <Panel className="!pb-3 !pt-2">
        <table className="w-full text-[15px]">
          <thead>
            <tr className="text-sm text-ink-muted">
              <th className="py-3 pe-4 text-start font-normal">{t("proof.col.student")}</th>
              <th className="py-3 pe-4 text-start font-normal">{t("usage.col.status")}</th>
              <th className="py-3 text-end font-normal">{t("hw.col.correct")}</th>
            </tr>
          </thead>
          <tbody>
            {hw.students.map((s) => (
              <tr key={s.student_id} className="border-t border-line">
                <td className="py-3 pe-4">
                  <Link href={`/teacher/${classroomId}/s/${s.student_id}`} className="inline-flex min-h-[32px] items-center font-semibold text-ink hover:text-action hover:underline">{s.display_name}</Link>
                </td>
                <td className="py-3 pe-4"><StatusPill tone={TONE[s.status]}>{t(KEY[s.status])}</StatusPill></td>
                <td className="py-3 text-end tabular-nums text-ink">{s.answered ? fill(t("hw.cell.correct"), { a: s.correct, n: s.answered }) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {canCancel && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line pt-3">
            <p className="text-sm text-ink-muted">
              {hw.reminded_at ? fill(t("hw.reminded.on"), { d: formatDate(hw.reminded_at, lang) }) : ""}
            </p>
            <Button variant="secondary" size="sm" disabled={busy || pending === 0} onClick={() => run(async () => {
              const r = await api.homeworkRemind(homeworkId);
              setNotice(fill(t("hw.remind.done"), { n: r.reminded }));
              setHw(await api.homeworkDetail(homeworkId));
            })}>{t("hw.remind")}</Button>
          </div>
        )}
      </Panel>
      <FootNote>{t("hw.counts.note")}</FootNote>
    </div>
  );
}
