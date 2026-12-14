"use client";

import { useLang } from "@/components/LanguageProvider";
import { cx } from "@/components/ui";
import { Icon } from "@/components/ds/Icon";
import { SUBJECT_STYLE } from "@/components/ds/subjects";

export type SubjectOption = { code: string; name_en: string; name_ar: string };

/** Point 13 : choix de la matière d'une vue d'école, d'une fiche élève ou de la page parent.
 * N'apparaît que s'il y a plusieurs matières. Au-delà de cinq (toutes les matières des Émirats,
 * 2026-12-13), une liste déroulante remplace les pastilles, qui prenaient trois lignes. */
export function SubjectTabs({ subjects, value, onChange, className }: {
  subjects?: SubjectOption[] | null; value: string; onChange: (code: string) => void; className?: string;
}) {
  const { t, lang } = useLang();
  if (!subjects || subjects.length < 2) return null;
  const name = (x: SubjectOption) => (lang === "ar" ? x.name_ar : x.name_en);
  if (subjects.length > 5) {
    return (
      <label className={cx("mb-6 flex items-center gap-3 text-[15px] font-semibold text-sand-800", className)}>
        {t("subject.pick")}
        <select value={value} onChange={(e) => onChange(e.target.value)}
          className="min-h-[44px] rounded-lg bg-white px-3 text-[15px] font-semibold text-sand-800 ring-1 ring-sand-200 focus:ring-brand-600">
          {subjects.map((x) => <option key={x.code} value={x.code}>{name(x)}</option>)}
        </select>
      </label>
    );
  }
  return (
    <div className={cx("mb-6 flex flex-wrap gap-2", className)} role="tablist" aria-label={t("subject.pick")}>
      {subjects.map((x) => (
        <button key={x.code} role="tab" aria-selected={x.code === value} onClick={() => onChange(x.code)}
          className={cx("inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 text-[15px] font-semibold ring-1",
            x.code === value ? "bg-brand-50 text-brand-600 ring-brand-600" : "bg-white text-sand-800 ring-sand-200 hover:bg-sand-50")}>
          {/* Une matière se reconnaît à son pictogramme d'abord (design system). */}
          {SUBJECT_STYLE[x.code] && <Icon name={SUBJECT_STYLE[x.code].icon} size={18} />}
          {name(x)}
        </button>
      ))}
    </div>
  );
}

/** Nom de la matière choisie, pour les sous-titres (« Arabic · last 90 days »). */
export function subjectName(subjects: SubjectOption[] | null | undefined, code: string, lang: string): string {
  const x = (subjects ?? []).find((o) => o.code === code);
  return x ? (lang === "ar" ? x.name_ar : x.name_en) : code;
}
