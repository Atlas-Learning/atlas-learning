"use client";

import { useLang } from "@/components/LanguageProvider";
import { fill, type DictKey } from "@/lib/i18n";
import { gradeLabel } from "@/lib/grade";
import type { CurriculumMark as Mark } from "@/lib/types";

// Repère de programme sous une compétence : « UAE curriculum · Grade 4 · Term 1 », et « This term »
// quand elle se travaille dans cette classe au trimestre en cours. Indicatif (infobulle) ;
// jamais de titre de leçon d'une source tierce.
export function CurriculumMark({ mark, className }: { mark?: Mark | null; className?: string }) {
  const { t } = useLang();
  if (!mark) return null;
  const where = mark.term ? `${gradeLabel(t, mark.grade)} · ${fill(t("mark.term"), { t: mark.term })}` : gradeLabel(t, mark.grade);
  return (
    <span className={`flex flex-wrap items-center gap-2 text-xs font-normal text-sand-500 ${className ?? ""}`} title={t("mark.help")}>
      <span>{t(`mark.country.${mark.country}` as DictKey)} · {where}</span>
      {mark.this_term && <span className="rounded-full bg-brand-50 px-2 py-0.5 font-semibold text-brand-700">{t("mark.this_term")}</span>}
    </span>
  );
}
