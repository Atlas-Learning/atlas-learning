"use client";

import { Logo } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { cx } from "@/components/ui";
import { fill } from "@/lib/i18n";
import type { ProjectedStep } from "@/components/teacher-loop/LessonProjection";

/**
 * Feuille A4 de la mini-leçon (maquette v3 « ImpressionLecon ») : visible à l'impression seulement.
 * Noir sur blanc, aucun nom d'élève ; chaque étape a une place pour écrire. L'étape de sortie
 * (`exit`) est sur fond sable, sans cadre.
 */
export function LessonPrintSheet({ title, minutes, className, groupSize, steps }: {
  title: string; minutes: number; className: string; groupSize: number; steps: (ProjectedStep & { exit?: boolean })[];
}) {
  const { t } = useLang();
  return (
    <section className="hidden bg-white text-base leading-normal text-ink print:block">
      <div className="flex items-center justify-between gap-4 border-b-2 border-ink pb-3.5">
        <span className="flex items-center gap-2.5 font-display text-lg font-semibold"><Logo size={32} />{t("app.name")}</span>
        <span className="text-sm">{fill(t("tl.print.kicker"), { m: minutes })}</span>
      </div>
      <div className="mt-[18px]">
        <p className="text-sm">{fill(t("tl.print.meta"), { name: className, n: groupSize })}</p>
        <h1 className="mt-1 font-display text-[34px] font-bold leading-10">{title}</h1>
      </div>
      <ol className="mt-[18px] flex flex-col gap-[18px]">
        {steps.map((st, i) => (
          <li key={i} className={cx("flex break-inside-avoid gap-3.5 rounded-[14px] px-4 py-3.5", st.exit ? "bg-ground" : "border-2 border-ink")}
            style={{ printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}>
            <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[10px] bg-ink font-display font-bold text-white"
              style={{ printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}>{i + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-lg font-semibold">
                {st.kind} <span className="font-sans text-sm font-normal">· <span className="tabular-nums">{st.minutes}</span> {t("group.lesson.min")}</span>
              </p>
              <p className="mt-0.5" dir={st.rtl ? "rtl" : "ltr"}>{st.body}</p>
              {!st.exit && <div className="mt-2 h-14 border-y border-hatch" />}
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-6 border-t border-hatch pt-3 text-[13px]">{t("tl.print.footer")}</p>
    </section>
  );
}
