"use client";

import { Fragment, useRef } from "react";
import { cx } from "@/components/ui";

/**
 * Saisie d'un code en cases (K3 : code à 6 chiffres reçu par e-mail). Une case par chiffre, avance
 * automatique, collage du code entier, retour arrière et flèches. Toujours de gauche à droite et en
 * chiffres occidentaux, y compris en arabe.
 * K4 : `alnum` accepte aussi les lettres (identifiant de carte « KXTP-23 », mis en majuscules),
 * `dashAfter` dessine le tiret de l'identifiant, `big` donne les cases de l'univers élève.
 */
export function CodeBoxes({ length = 6, value, onChange, label, invalid, autoFocus, onComplete, alnum, dashAfter, big }: {
  length?: number; value: string; onChange: (v: string) => void; label: string; invalid?: boolean; autoFocus?: boolean;
  onComplete?: (v: string) => void; alnum?: boolean; dashAfter?: number; big?: boolean;
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? "");

  function setFrom(index: number, raw: string) {
    const clean = alnum ? raw.replace(/[^A-Za-z0-9]/g, "").toUpperCase() : raw.replace(/\D/g, "");
    if (!clean) return;
    const next = (value.slice(0, index) + clean + value.slice(index + clean.length)).slice(0, length);
    onChange(next);
    refs.current[Math.min(index + clean.length, length - 1)]?.focus();
    if (next.length === length) onComplete?.(next);
  }

  function onKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace") {
      e.preventDefault();
      if (digits[index]) onChange(value.slice(0, index));
      else if (index > 0) { onChange(value.slice(0, index - 1)); refs.current[index - 1]?.focus(); }
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      refs.current[Math.max(0, Math.min(length - 1, index + (e.key === "ArrowLeft" ? -1 : 1)))]?.focus();
    }
  }

  return (
    <div dir="ltr" role="group" aria-label={label} className={cx("flex items-center gap-1.5", big ? "flex-wrap sm:gap-2.5" : "justify-between")}>
      {digits.map((d, i) => (
        <Fragment key={i}>
        {dashAfter === i && <span aria-hidden className="px-0.5 font-display text-2xl font-bold text-ink-muted">-</span>}
        <input
          ref={(el) => { refs.current[i] = el; }}
          value={d}
          onChange={(e) => setFrom(i, e.target.value)}
          onKeyDown={(e) => onKeyDown(i, e)}
          onPaste={(e) => { e.preventDefault(); setFrom(i, e.clipboardData.getData("text")); }}
          onFocus={(e) => e.target.select()}
          inputMode={alnum ? "text" : "numeric"}
          autoCapitalize={alnum ? "characters" : undefined}
          autoCorrect="off"
          spellCheck={false}
          autoComplete={i === 0 && !alnum ? "one-time-code" : "off"}
          name={`atlas-otp-${i}`}
          data-1p-ignore
          data-lpignore="true"
          maxLength={i === 0 ? length : 1}
          autoFocus={autoFocus && i === 0}
          aria-label={`${label} ${i + 1}`}
          aria-invalid={invalid || undefined}
          className={cx("num rounded-2xl border-2 bg-surface text-center font-display font-bold text-ink caret-transparent outline-none focus:border-action",
            big ? "h-[64px] w-[52px] text-[30px] sm:h-[76px] sm:w-[62px] sm:text-[36px]" : "h-[60px] min-w-0 flex-1 text-[28px]",
            invalid ? "border-progress" : "border-hatch")}
        />
        </Fragment>
      ))}
    </div>
  );
}
