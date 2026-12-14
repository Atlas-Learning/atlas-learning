"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { Button, ErrorPanel, Loading, PageHeader, StatRow, StatusPill, type StatusTone } from "@/components/ui";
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

const TONE: Record<HomeworkStatus, StatusTone> = { done: "teal", in_progress: "navy", not_started: "neutral" };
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
    if (!(await confirm({ body: t("hw.cancel.confirm"), danger: true }))) return;
    try {
      await api.homeworkCancel(homeworkId);
      router.push(`/teacher/${classroomId}/homework?done=hw_cancelled`);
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
        eyebrow={[fill(t("hw.due"), { d: formatDate(hw.due_on, lang) }), fill(t("hw.questions"), { n: hw.n_questions })].join(" · ")}
        title={skills}
        subtitle={hw.note ? <span dir="auto">{hw.note}</span> : undefined}
        actions={canCancel ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" disabled={busy || pending === 0} onClick={() => run(async () => {
              const r = await api.homeworkRemind(homeworkId);
              setNotice(fill(t("hw.remind.done"), { n: r.reminded }));
              setHw(await api.homeworkDetail(homeworkId));
            })}>{t("hw.remind")}</Button>
            <Button variant="secondary" disabled={busy} onClick={() => { setDue(hw.due_on); setNote(hw.note ?? ""); setEditing((e) => !e); }}>
              {t("hw.edit")}
            </Button>
          </div>
        ) : undefined}
      />
      {notice && <p className="-mt-4 mb-6 text-[15px] text-teal-700" role="status">{notice}</p>}
      {hw.reminded_at && !notice && (
        <p className="-mt-4 mb-6 text-[15px] text-sand-500">{fill(t("hw.reminded.on"), { d: formatDate(hw.reminded_at, lang) })}</p>
      )}
      {editing && (
        <form className="mb-8 grid gap-4 rounded-2xl bg-white p-6 ring-1 ring-sand-200 sm:grid-cols-[14rem_1fr]"
          onSubmit={(e) => { e.preventDefault(); run(async () => {
            setHw(await api.homeworkUpdate(homeworkId, { due_on: due, note }));
            setEditing(false); setNotice(t("hw.edit.saved"));
          }); }}>
          <label className="text-[15px] font-semibold text-sand-800">
            {t("hw.due.label")}
            <input type="date" value={due} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setDue(e.target.value)}
              className="mt-2 block min-h-[44px] w-full rounded-xl bg-white px-3 ring-1 ring-sand-300" />
            <button type="button" onClick={() => setDue(plusWeek())} className="mt-2 text-sm font-semibold text-brand-600 hover:underline">
              {t("hw.extend.week")}
            </button>
          </label>
          <label className="text-[15px] font-semibold text-sand-800">
            {t("hw.note")}
            <input value={note} maxLength={280} onChange={(e) => setNote(e.target.value)}
              className="mt-2 block min-h-[44px] w-full rounded-xl bg-white px-3 ring-1 ring-sand-300" />
          </label>
          <div className="flex justify-end gap-3 sm:col-span-2">
            <Button type="button" variant="text" onClick={() => setEditing(false)}>{t("common.cancel")}</Button>
            <Button type="submit" disabled={busy || !due}>{t("hw.edit.save")}</Button>
          </div>
        </form>
      )}
      <StatRow items={[
        { value: fill(t("evidence.of"), { a: hw.n_done, n: hw.n_assigned }), label: t("hw.stat.done") },
        { value: hw.n_started, label: t("hw.stat.started") },
        { value: hw.answered ? `${Math.round((hw.correct / hw.answered) * 100)}%` : "—", label: t("hw.stat.correct") },
      ]} />
      <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
        <table className="w-full text-[15px]">
          <thead>
            <tr className="text-sm text-sand-500">
              <th className="py-2 pe-4 text-start font-semibold">{t("proof.col.student")}</th>
              <th className="py-2 pe-4 text-start font-semibold">{t("usage.col.status")}</th>
              <th className="py-2 text-end font-semibold">{t("hw.col.correct")}</th>
            </tr>
          </thead>
          <tbody>
            {hw.students.map((s) => (
              <tr key={s.student_id} className="border-t border-sand-200">
                <td className="py-3 pe-4 font-semibold">
                  <Link href={`/teacher/${classroomId}/s/${s.student_id}`} className="text-brand-600 hover:underline">{s.display_name}</Link>
                </td>
                <td className="py-3 pe-4"><StatusPill tone={TONE[s.status]}>{t(KEY[s.status])}</StatusPill></td>
                <td className="py-3 text-end tabular-nums text-sand-800">{s.answered ? fill(t("hw.cell.correct"), { a: s.correct, n: s.answered }) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-4 text-sm text-sand-500">{t("hw.counts.note")}</p>
      </section>
      {canCancel && (
        <div className="mt-8 border-t border-sand-200 pt-6">
          <Button variant="secondary" onClick={cancel}>{t("hw.cancel")}</Button>
        </div>
      )}
    </div>
  );
}
