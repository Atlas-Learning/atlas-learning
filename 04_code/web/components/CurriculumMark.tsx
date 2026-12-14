"use client";

import { useLang } from "@/components/LanguageProvider";
import { cx } from "@/components/ui";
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
    <span className={cx("flex flex-wrap items-center gap-2 text-[13px] font-normal text-ink-muted", className)} title={t("mark.help")}>
      <span>{t(`mark.country.${mark.country}` as DictKey)} · {where}</span>
      {/* texte en encre sur pastel (charte : jamais de texte coloré sur un fond de la même teinte) */}
      {mark.this_term && <span className="rounded-full bg-action-tint px-2 py-0.5 font-medium text-ink">{t("mark.this_term")}</span>}
    </span>
  );
}
