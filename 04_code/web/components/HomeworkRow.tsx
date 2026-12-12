"use client";

import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import type { HomeworkSummary } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { fill } from "@/lib/i18n";

/** F3 · Une ligne de devoir maison : compétences, échéance, avancement (fait sur assignés), réussite. */
export function HomeworkRow({ hw, classroomId }: { hw: HomeworkSummary; classroomId: string }) {
  const { t, lang } = useLang();
  const skills = hw.competencies.map((c) => (lang === "ar" ? c.label_ar : c.label_en)).join(" · ");
  const pct = hw.n_assigned ? Math.round((hw.n_done / hw.n_assigned) * 100) : 0;
  return (
    <li className="border-t border-sand-200 py-4 first:border-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <Link href={`/teacher/${classroomId}/homework/${hw.id}`} className="text-[15px] font-semibold text-brand-600 hover:underline">{skills}</Link>
          <p className="mt-0.5 text-sm text-sand-500">
            {[fill(t("hw.due"), { d: formatDate(hw.due_on, lang) }), fill(t("hw.questions"), { n: hw.n_questions }),
              hw.targeted ? t("hw.targeted") : t("hw.whole")].join(" · ")}
          </p>
        </div>
        <p className="text-[15px] tabular-nums text-sand-800">
          {fill(t("hw.done.of"), { a: hw.n_done, n: hw.n_assigned })}
          {hw.answered > 0 && <span className="text-sand-500"> · {fill(t("hw.correct.pct"), { p: Math.round((hw.correct / hw.answered) * 100) })}</span>}
        </p>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-sand-100" data-ltr aria-hidden>
        <span className="block h-full rounded-full bg-brand-600" style={{ width: `${pct}%` }} />
      </div>
    </li>
  );
}
