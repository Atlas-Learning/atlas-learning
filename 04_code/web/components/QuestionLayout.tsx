"use client";

import { useEffect } from "react";
import { useLang } from "@/components/LanguageProvider";
import { MathText } from "@/components/MathText";
import { Figure } from "@/components/Figure";
import { cx } from "@/components/ui";
import { fill } from "@/lib/i18n";
import { sound } from "@/lib/sound";
import type { ItemFigure } from "@/lib/types";

/** Mise en page commune d'une question (session et question de sortie) : points de progression,
 * énoncé, grandes cibles, barre du bas. La réponse choisie est cochée ; après validation, elle reste
 * cochée et les autres passent en gris. Aucun « juste / faux » : la session mesure, elle ne note pas. */
export function QuestionLayout({
  answered, saved, stem, format, options, selected, onSelect, footer, eyebrow, dots = true, stemDir,
  maxItems, fixedLength, onPause, figure, optionFigures,
}: {
  answered: number; saved: boolean; stem: string; format?: string | null; options: string[] | null;
  selected: string; onSelect: (v: string) => void; footer: React.ReactNode; eyebrow?: React.ReactNode;
  dots?: boolean; stemDir?: "ltr" | "rtl"; maxItems?: number; fixedLength?: boolean; onPause?: () => void;
  figure?: ItemFigure | null; optionFigures?: (ItemFigure | null)[] | null;
}) {
  const { t } = useLang();
  // H9/H10 : autant de points que le maximum annoncé (15 en check-in, n en devoir) ; les points
  // suivent le sens de lecture (pas de data-ltr : en arabe, ils partent de la droite, H16).
  const current = saved ? answered : answered + 1;
  // tous les points si la longueur est fixe (devoir) ou courte (check-in, 15) ; sinon (entraînement
  // libre, 25 au plus) l'affichage compact, le texte donne le maximum
  const total = maxItems && maxItems > 0 && (fixedLength || maxItems <= 15) ? Math.max(maxItems, current) : Math.max(answered + 1, 6);
  // Points : répondues en plein, la suivante cerclée (maquettes v2 « question », « après validation »).
  return (
    <div className="mx-auto max-w-3xl py-8 sm:py-14">
      {dots && (
        <div className="mb-8">
        <div className="flex flex-wrap items-center gap-2.5" aria-hidden>
          {Array.from({ length: total }, (_, i) => (
            <span
              key={i}
              className={cx(
                "h-3 w-3 rounded-full",
                i < answered ? "bg-brand-600" : i === answered ? "bg-white ring-2 ring-inset ring-brand-600" : "bg-sand-200",
              )}
            />
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between gap-4">
          <p className="text-sm text-sand-500">
            {maxItems ? fill(t(fixedLength ? "session.position.fixed" : "session.position.max"), { k: current, n: maxItems })
              : `${t("session.progress")} ${current}`}
          </p>
          {onPause && <button onClick={onPause} className="text-sm font-semibold text-brand-600 hover:underline">{t("session.pause")}</button>}
        </div>
        </div>
      )}
      {eyebrow}
      <h1 className="text-2xl font-semibold leading-snug text-sand-800 sm:text-4xl" dir={stemDir ?? "auto"}>
        <MathText text={stem} />
      </h1>
      {/* Phase I : figure de l'énoncé (image déposée ou SVG généré) */}
      <Figure figure={figure} className="mt-6" />

      {format === "MCQ" && options && (
        <div className="mt-8 grid gap-4 sm:grid-cols-2" role="radiogroup">
          {options.map((opt, oi) => {
            const active = selected === opt;
            const ofig = optionFigures?.[oi] ?? null;
            return (
              <button
                key={opt}
                role="radio"
                aria-checked={active}
                disabled={saved}
                onClick={() => { sound.play("select"); onSelect(opt); }}
                className={cx(
                  "num flex min-h-[5.5rem] items-center justify-center gap-3 rounded-2xl border-2 px-5 py-5 text-2xl font-semibold transition-colors",
                  active ? "border-brand-600 bg-brand-50 text-sand-800" : "border-sand-300 bg-white",
                  !active && (saved ? "text-sand-500" : "text-sand-800 hover:border-brand-300"),
                )}
              >
                {active && <CheckDot />}
                {ofig ? <span className="flex flex-col items-center gap-2"><Figure figure={ofig} /><MathText text={opt} /></span> : <MathText text={opt} />}
              </button>
            );
          })}
        </div>
      )}

      {(format === "NUMERIC" || format === "SHORT") && (
        <div className="mt-8">
          <label className="mb-2 block text-[15px] font-semibold text-sand-800">{t("session.your.answer")}</label>
          <input
            value={selected}
            disabled={saved}
            autoFocus
            inputMode={format === "NUMERIC" ? "decimal" : "text"}
            onChange={(e) => onSelect(e.target.value)}
            className={cx(
              "num w-full rounded-2xl border-2 bg-white px-5 py-5 text-center text-2xl font-semibold outline-none sm:w-80",
              saved ? "border-brand-600 bg-brand-50 text-sand-800" : "border-sand-300 text-sand-800 focus:border-brand-600",
            )}
            data-ltr
          />
        </div>
      )}

      <div className="mt-10 flex flex-wrap items-center justify-between gap-4">{footer}</div>
    </div>
  );
}

function CheckDot() {
  return (
    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-600 text-white" aria-hidden>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </span>
  );
}

export function SavedNote() {
  const { t } = useLang();
  // En mesure, seul ce son confirme l'envoi : jamais de « juste / faux » (kit V02). Muet hors écran élève.
  useEffect(() => { sound.play("submit"); }, []);
  return (
    <p className="flex items-center gap-3 text-lg font-semibold text-sand-800" role="status">
      <span className="grid h-8 w-8 place-items-center rounded-full bg-teal-50 text-teal-700" aria-hidden>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </span>
      {t("session.saved")}
    </p>
  );
}

