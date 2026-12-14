"use client";

import { useLang } from "@/components/LanguageProvider";
import { cx } from "@/components/ui";
import { Icon } from "@/components/ds/Icon";
import { FAMILY_CLASS, SUBJECT_STYLE } from "@/components/ds/subjects";

export type SubjectOption = { code: string; name_en: string; name_ar: string };

/** Pastille de matière (côté adulte, la couleur d'une matière vit ici) : pictogramme au ton
 * profond de la famille sur son pastel, sur une surface blanche ; le nom reste en encre. */
export function SubjectBadge({ code, size = 32, className }: { code: string; size?: number; className?: string }) {
  const st = SUBJECT_STYLE[code];
  if (!st) return null;
  const fam = FAMILY_CLASS[st.family];
  return (
    <span aria-hidden className={cx("grid shrink-0 place-items-center", fam.bg, fam.text, className)}
      style={{ width: size, height: size, borderRadius: Math.round(size / 3) }}>
      <Icon name={st.icon} size={Math.round(size * 0.56)} />
    </span>
  );
}

/** Choix de la matière d'une vue d'école, d'une fiche élève ou de la page parent. N'apparaît que
 * s'il y a plusieurs matières. Jusqu'à cinq pastilles ; au-delà, les autres passent dans une liste
 * « More subjects » (la matière choisie reste toujours visible). */
export function SubjectTabs({ subjects, value, onChange, className }: {
  subjects?: SubjectOption[] | null; value: string; onChange: (code: string) => void; className?: string;
}) {
  const { t, lang } = useLang();
  if (!subjects || subjects.length < 2) return null;
  const name = (x: SubjectOption) => (lang === "ar" ? x.name_ar : x.name_en);
  let shown = subjects.slice(0, 5);
  if (subjects.length > 5 && !shown.some((x) => x.code === value)) {
    const cur = subjects.find((x) => x.code === value);
    if (cur) shown = [...subjects.slice(0, 4), cur];
  }
  const rest = subjects.filter((x) => !shown.includes(x));
  return (
    <div className={cx("mb-5 flex flex-wrap gap-2.5", className)} role="group" aria-label={t("subject.pick")}>
      {shown.map((x) => {
        const on = x.code === value;
        return (
          <button key={x.code} type="button" aria-pressed={on} onClick={() => onChange(x.code)}
            className={cx("flex min-h-[48px] items-center gap-2.5 rounded-2xl border-2 bg-surface pe-4 ps-2 font-display text-[15px] text-ink",
              on ? "border-action font-semibold" : "border-line font-medium hover:border-brand-200")}>
            <SubjectBadge code={x.code} />
            {name(x)}
          </button>
        );
      })}
      {rest.length > 0 && (
        <label className="relative flex min-h-[48px] items-center rounded-2xl border-2 border-line bg-surface font-display text-[15px] font-medium text-ink hover:border-brand-200">
          <span className="sr-only">{t("subject.more")}</span>
          <select value="" onChange={(e) => e.target.value && onChange(e.target.value)}
            className="h-full min-h-[44px] appearance-none rounded-2xl bg-transparent pe-9 ps-3.5 font-display text-[15px] font-medium text-ink">
            <option value="">{t("subject.more")}</option>
            {rest.map((x) => <option key={x.code} value={x.code}>{name(x)}</option>)}
          </select>
          <Icon name="chevron-down" size={14} className="pointer-events-none absolute end-3.5" />
        </label>
      )}
    </div>
  );
}

/** Nom de la matière choisie, pour les sous-titres (« Arabic · last 90 days »). */
export function subjectName(subjects: SubjectOption[] | null | undefined, code: string, lang: string): string {
  const x = (subjects ?? []).find((o) => o.code === code);
  return x ? (lang === "ar" ? x.name_ar : x.name_en) : code;
}
