"use client";

import { ReactNode } from "react";
import { MathText } from "@/components/MathText";
import { cx } from "@/components/ui";

/** « What the student sees » (planche « Dialogues ») : l'énoncé en Rubik sur le pastel de l'univers
 * élève, les réponses en cartes blanches. Aperçu seulement : rien n'est cliquable. `correct` marque
 * la réponse attendue d'une coche teal (vue enseignant). */
export function StudentPreview({ stem, options, correct, figure, className, children }: {
  stem: string; options?: (string | number)[]; correct?: string | number | null; figure?: ReactNode; className?: string; children?: ReactNode;
}) {
  return (
    <div className={cx("rounded-[20px] bg-sky-tint p-4 sm:p-[18px]", className)}>
      <p className="font-display text-xl font-bold leading-7 text-ink" dir="auto"><MathText text={stem} /></p>
      {figure && <div className="mt-3 overflow-hidden rounded-[14px] bg-surface p-2">{figure}</div>}
      {options && options.length > 0 && (
        <ul className="mt-3 grid grid-cols-2 gap-2">
          {options.map((o, i) => {
            const ok = correct != null && String(o) === String(correct);
            return (
              <li key={i} className={cx("num flex min-h-[56px] items-center justify-center rounded-[14px] border-2 bg-surface px-3 py-2 text-center font-display text-lg font-bold text-ink",
                ok ? "border-mastered" : "border-hatch")}>
                <MathText text={String(o)} />
              </li>
            );
          })}
        </ul>
      )}
      {children}
    </div>
  );
}
