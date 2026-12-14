"use client";

import { useId } from "react";

export type TileState = "mastered" | "next" | "unmeasured";

const FILL: Record<TileState, string> = {
  mastered: "var(--mastered)",
  next: "var(--progress)",
  unmeasured: "var(--unmeasured)",
};
const TINT: Record<TileState, string> = {
  mastered: "var(--mastered-tint)",
  next: "var(--progress-tint)",
  unmeasured: "var(--ground)",
};

/**
 * Tuile de compétence de l'univers élève, hexagonale comme le symbole.
 * Teal : débloquée. Ambre : la prochaine (`current` pose le repère blanc). Sable : pas explorée.
 * `estimated` la met « dans la brume » : hachurée dans la couleur de l'état (invariant 3).
 * La couleur ne porte jamais seule l'état : `label` est obligatoire, c'est lui que lit un lecteur
 * d'écran. La couleur de la matière va sur le fond de la carte, jamais sur la tuile.
 */
export function HexTile({
  state = "unmeasured",
  estimated,
  current,
  size = 56,
  label,
  className,
}: {
  state?: TileState;
  estimated?: boolean;
  current?: boolean;
  size?: number;
  label: string;
  className?: string;
}) {
  const id = useId();
  const c = size / 2;
  const r = c - 5;
  const points = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 180) * (30 + 60 * i);
    return `${(c + r * Math.cos(a)).toFixed(1)},${(c + r * Math.sin(a)).toFixed(1)}`;
  }).join(" ");
  const stroke = estimated && state === "unmeasured" ? "var(--hatch)" : FILL[state];
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} className={className}>
      {estimated && (
        <defs>
          <pattern id={id} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width={6} height={6} fill={TINT[state]} />
            <rect width={2.4} height={6} fill={stroke} />
          </pattern>
        </defs>
      )}
      <polygon
        points={points}
        fill={estimated ? `url(#${id})` : FILL[state]}
        stroke={estimated ? "var(--sand-100)" : FILL[state]}
        strokeWidth={6}
        strokeLinejoin="round"
      />
      {current && <circle cx={c} cy={c} r={r * 0.28} fill="var(--surface)" />}
    </svg>
  );
}
