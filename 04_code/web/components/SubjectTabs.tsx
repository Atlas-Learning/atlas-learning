"use client";

import { useLang } from "@/components/LanguageProvider";
import { cx } from "@/components/ui";

export type SubjectOption = { code: string; name_en: string; name_ar: string };

/** Point 13 : choix de la matière d'une vue d'école, d'une fiche élève ou de la page parent.
 * N'apparaît que s'il y a plusieurs matières. */
export function SubjectTabs({ subjects, value, onChange, className }: {
  subjects?: SubjectOption[] | null; value: string; onChange: (code: string) => void; className?: string;
}) {
  const { t, lang } = useLang();
  if (!subjects || subjects.length < 2) return null;
  return (
    <div className={cx("mb-6 flex flex-wrap gap-2", className)} role="tablist" aria-label={t("subject.pick")}>
      {subjects.map((x) => (
        <button key={x.code} role="tab" aria-selected={x.code === value} onClick={() => onChange(x.code)}
          className={cx("min-h-[44px] rounded-full px-4 text-[15px] font-semibold ring-1",
            x.code === value ? "bg-brand-50 text-brand-600 ring-brand-600" : "bg-white text-sand-800 ring-sand-200 hover:bg-sand-50")}>
          {lang === "ar" ? x.name_ar : x.name_en}
        </button>
      ))}
    </div>
  );
}
