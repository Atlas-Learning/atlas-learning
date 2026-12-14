"use client";

import { useEffect } from "react";
import { useLang } from "@/components/LanguageProvider";
import { MathText } from "@/components/MathText";
import { Figure } from "@/components/Figure";
import { Dalil } from "@/components/ds/Dalil";
import { Icon } from "@/components/ds/Icon";
import { FAMILY_CLASS, type SubjectFamily } from "@/components/ds/subjects";
import { SessionBar, StudentFrame } from "@/components/student/StudentShell";
import type { StudentAge } from "@/components/student/age";
import { cx } from "@/components/ui";
import { fill } from "@/lib/i18n";
import { sound } from "@/lib/sound";
import type { ItemFigure } from "@/lib/types";

/** Écran commun d'une question (séance, question de sortie, évaluation de l'enseignant), maquettes
 * v3 « Question », « QuestionFormats », « EleveQuestionMobile » : barre de séance (pause,
 * progression, son, compte) sur le pastel de la matière, énoncé en Rubik, grandes réponses à
 * tranche pleine, note et bouton en bas. La réponse choisie prend le contour navy ; après
 * validation, elle le garde et les autres s'effacent. Aucun « juste / faux » : la séance mesure,
 * elle ne note pas. `age` : `young` agrandit tout et pose Dalil à côté ; `senior` n'a aucun personnage. */
export function QuestionLayout({
  answered, saved, stem, format, options, selected, onSelect, note, action, context, progress = true, stemDir,
  maxItems, fixedLength, leading, figure, optionFigures, family = "sky", age = "middle",
}: {
  answered: number; saved: boolean; stem: string; format?: string | null; options: string[] | null;
  selected: string; onSelect: (v: string) => void;
  /** Phrase sous les réponses (« No timer… ») ; remplacée par « Answer saved » après l'envoi. */
  note?: React.ReactNode;
  /** Le bouton plein de l'écran (Submit, Next question, Finish). */
  action: React.ReactNode;
  /** Pastille de contexte dans la barre : question de sortie, titre de l'évaluation. */
  context?: React.ReactNode;
  progress?: boolean; stemDir?: "ltr" | "rtl"; maxItems?: number; fixedLength?: boolean;
  /** Rond de début de barre : pause en séance, retour à l'accueil en évaluation. */
  leading?: React.ReactNode;
  figure?: ItemFigure | null; optionFigures?: (ItemFigure | null)[] | null;
  family?: SubjectFamily; age?: StudentAge;
}) {
  const { t } = useLang();
  const young = age === "young";
  // H9/H10 : la position vient du serveur ; le maximum annoncé est exact en devoir et en évaluation
  // (`fixedLength`), un plafond sinon (check-in : 15 ; entraînement libre : 25).
  const current = saved ? answered : answered + 1;
  const total = maxItems && maxItems > 0 ? Math.max(maxItems, current) : Math.max(answered + 1, 6);
  const label = !progress ? null
    : maxItems ? fill(t(fixedLength ? "stu.q.of" : "stu.q.ofmax"), { k: current, n: maxItems })
    : `${t("session.progress")} ${current}`;
  const aria = !progress ? undefined
    : maxItems ? fill(t(fixedLength ? "session.position.fixed" : "session.position.max"), { k: current, n: maxItems })
    : `${t("session.progress")} ${current}`;

  // Taille des réponses : un nombre ou un mot se lit en très grand, une phrase en plus petit.
  const longest = Math.max(0, ...(options ?? []).map((o) => o.length));
  const optText = longest <= 6 ? (young ? "text-[44px] sm:text-[64px]" : "text-[34px] sm:text-[40px]")
    : longest <= 14 ? (young ? "text-[30px] sm:text-[40px]" : "text-[26px] sm:text-[30px]")
    : longest <= 32 ? (young ? "text-[28px] sm:text-[34px]" : "text-xl sm:text-[22px]")
    // retours test 4 : chez les plus jeunes, même une réponse longue reste en grand
    : young ? "text-2xl leading-8 sm:text-[28px]" : "text-[17px] leading-6 sm:text-lg";
  const optHeight = young ? "min-h-[120px] sm:min-h-[168px]" : longest <= 14 ? "min-h-[96px] sm:min-h-[124px]" : "min-h-[84px] sm:min-h-[104px]";
  const stemSize = stem.length <= 80 ? (young ? "text-[32px] leading-[40px] sm:text-[48px] sm:leading-[56px]" : "text-[30px] leading-[38px] sm:text-[42px] sm:leading-[50px]")
    : stem.length <= 170 ? "text-[26px] leading-[34px] sm:text-[32px] sm:leading-[40px]"
    : "text-[22px] leading-[30px] sm:text-[26px] sm:leading-[34px]";

  return (
    <StudentFrame family={family}>
      <span data-in-session hidden />
      <SessionBar leading={leading} family={family} context={context}
        fraction={progress ? current / total : null} label={label} ariaLabel={aria}
        shortLabel={progress && maxItems ? `${current} / ${maxItems}` : null} />
      <main className={cx("mx-auto flex w-full flex-1 items-center gap-9 px-4 pb-5 pt-3 sm:px-8 sm:pb-10", young ? "max-w-[1000px]" : "max-w-[824px]")}>
        {young && <Dalil pose="hello" age="young" size={220} className="hidden md:block" />}
        <div className="flex min-w-0 flex-1 flex-col gap-[22px] self-stretch sm:justify-center sm:gap-8">
          <h1 className={cx("mt-3 font-display font-bold sm:mt-0", stemSize, stem.length <= 80 && !young && "sm:text-center")} dir={stemDir ?? "auto"}>
            <MathText text={stem} />
          </h1>
          {/* Phase I : figure de l'énoncé (image déposée ou SVG généré) */}
          <Figure figure={figure} />

          {format === "MCQ" && options && (
            <div className={cx("grid gap-x-3 gap-y-[18px] sm:grid-cols-2 sm:gap-x-4", longest <= 14 && "grid-cols-2")} role="radiogroup">
              {options.map((opt, oi) => {
                const active = selected === opt;
                const ofig = optionFigures?.[oi] ?? null;
                return (
                  <button
                    key={opt}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={saved}
                    onClick={() => { sound.play("select"); onSelect(opt); }}
                    className={cx(
                      "num flex items-center justify-center rounded-[22px] px-4 py-3 font-display font-bold sm:rounded-3xl",
                      optText, optHeight,
                      active ? "border-[3px] border-action bg-action-tint text-ink shadow-[0_6px_0_var(--brand-300)]"
                        : saved ? "border-2 border-line bg-surface text-ink-muted"
                        : "at-press border-2 border-hatch bg-surface text-ink shadow-[0_6px_0_var(--hatch)] hover:border-brand-300",
                    )}
                  >
                    {ofig ? <span className="flex flex-col items-center gap-2"><Figure figure={ofig} bare /><MathText text={opt} /></span> : <span><MathText text={opt} /></span>}
                  </button>
                );
              })}
            </div>
          )}

          {(format === "NUMERIC" || format === "SHORT") && (
            <label className={cx("mx-auto flex w-full flex-col gap-2 text-sm font-medium sm:max-w-[420px]", FAMILY_CLASS[family].text)}>
              {t("session.your.answer")}
              <input
                value={selected}
                disabled={saved}
                autoFocus
                inputMode={format === "NUMERIC" ? "decimal" : "text"}
                onChange={(e) => onSelect(e.target.value)}
                className={cx(
                  "num h-[76px] w-full rounded-[18px] border-2 bg-surface px-5 text-center font-display text-[28px] font-semibold text-ink outline-none focus-visible:outline-none",
                  saved ? "border-action bg-action-tint" : selected.trim() ? "border-action" : "border-hatch focus:border-action",
                )}
                data-ltr
              />
            </label>
          )}

          <div className="flex flex-col gap-3 pt-1.5 max-sm:mt-auto sm:flex-row sm:items-center sm:justify-between sm:gap-6">
            {saved ? <SavedNote /> : <p className={cx("text-sm max-sm:text-center sm:text-[15px]", FAMILY_CLASS[family].text)}>{note}</p>}
            {action}
          </div>
        </div>
      </main>
    </StudentFrame>
  );
}

export function SavedNote() {
  const { t } = useLang();
  // En mesure, seul ce son confirme l'envoi : jamais de « juste / faux » (kit V02). Muet hors écran élève.
  useEffect(() => { sound.play("submit"); }, []);
  return (
    <p className="at-pop flex w-fit items-center gap-3 rounded-full bg-surface py-1.5 pe-5 ps-1.5 font-display text-lg font-semibold text-ink max-sm:mx-auto" role="status">
      <span className="grid h-9 w-9 place-items-center rounded-full bg-action text-surface" aria-hidden>
        <Icon name="check" size={20} />
      </span>
      {t("session.saved")}
    </p>
  );
}
