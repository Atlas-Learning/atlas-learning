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
    <li className="border-t border-line py-4 first:border-0">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0 flex-[1_1_280px]">
          <Link href={`/teacher/${classroomId}/homework/${hw.id}`}
            className="inline-flex min-h-[44px] items-center font-display text-base font-semibold text-ink hover:text-action hover:underline sm:min-h-0">
            {skills}
          </Link>
          <p className="text-sm text-ink-muted">
            {[fill(t("hw.due"), { d: formatDate(hw.due_on, lang) }), fill(t("hw.questions"), { n: hw.n_questions }),
              hw.targeted ? t("hw.targeted") : t("hw.whole")].join(" · ")}
          </p>
        </div>
        <p className="text-[15px] tabular-nums text-ink">
          {fill(t("hw.done.of"), { a: hw.n_done, n: hw.n_assigned })}
          {hw.answered > 0 && <span className="text-ink-muted"> · {fill(t("hw.correct.pct"), { p: Math.round((hw.correct / hw.answered) * 100) })}</span>}
        </p>
      </div>
      {/* Avancement (rendus), pas une maîtrise : navy sur la piste sable. */}
      <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-unmeasured" aria-hidden>
        <span className="block h-full rounded-full bg-action" style={{ width: `${pct}%` }} />
      </div>
    </li>
  );
}
