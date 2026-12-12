"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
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
  const router = useRouter();
  const [hw, setHw] = useState<HomeworkDetail | null>(null);
  const [canCancel, setCanCancel] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.homeworkDetail(homeworkId).then(setHw).catch((e) => setError(e.message));
    api.classroomHomework(classroomId).then((r) => setCanCancel(r.can_assign)).catch(() => setCanCancel(false));
  }, [homeworkId, classroomId]);
  if (error) return <ErrorPanel detail={error} />;
  if (!hw) return <Loading label={t("common.loading")} />;
  const skills = hw.competencies.map((c) => (lang === "ar" ? c.label_ar : c.label_en)).join(" · ");
  async function cancel() {
    if (!window.confirm(t("hw.cancel.confirm"))) return;
    try {
      await api.homeworkCancel(homeworkId);
      router.push(`/teacher/${classroomId}/homework`);
    } catch (e) {
      setError(e instanceof ApiError ? e.detail : (e as Error).message);
    }
  }
  return (
    <div>
      <BackLink href={`/teacher/${classroomId}/homework`}>{t("hw.title")}</BackLink>
      <PageHeader
        eyebrow={[fill(t("hw.due"), { d: formatDate(hw.due_on, lang) }), fill(t("hw.questions"), { n: hw.n_questions })].join(" · ")}
        title={skills}
        subtitle={hw.note ?? undefined}
        actions={canCancel ? <Button variant="text" onClick={cancel}>{t("hw.cancel")}</Button> : undefined}
      />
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
                <td className="py-3 text-end tabular-nums text-sand-800">{s.answered ? fill(t("evidence.of"), { a: s.correct, n: s.answered }) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-4 text-sm text-sand-500">{t("hw.counts.note")}</p>
      </section>
    </div>
  );
}
