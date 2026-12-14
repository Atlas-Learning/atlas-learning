"use client";

import type { ReactNode } from "react";
import { TileMark, cx } from "@/components/ui";

/**
 * Briques de l'espace direction, département, groupe et IT (maquettes v3, modèle `CoqueSide`) :
 * carte blanche à coins de 24 px, tableau dans sa carte (en-têtes discrets, lignes séparées par
 * un trait, défilement horizontal dans la carte sur téléphone), ligne de réglage, bandeau.
 */

/** Champ de saisie et liste déroulante : 48 px, contour sable, coins de 12 px. */
export const FIELD =
  "block min-h-[48px] w-full rounded-xl border border-hatch bg-surface px-3.5 text-base text-ink placeholder:text-ink-muted focus:border-action focus:outline-none";

/** Carte de section : titre en Rubik 700, détail, élément à droite du titre (pastille, lien). */
export function Section({ title, sub, aside, children, className, id, label }: {
  title?: ReactNode; sub?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string; id?: string; label?: string;
}) {
  return (
    <section id={id} aria-label={label} className={cx("rounded-3xl border border-line bg-surface px-5 pb-4 pt-[18px] sm:px-6", className)}>
      {(title || aside) && (
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 pb-2">
          <div className="min-w-0 flex-[1_1_240px]">
            {title && <h2 className="font-display text-xl font-bold text-ink">{title}</h2>}
            {sub && <p className="mt-0.5 text-sm text-ink-muted">{sub}</p>}
          </div>
          {aside && <div className="shrink-0">{aside}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

/** Tableau : défile dans sa carte quand l'écran est étroit. `min` = largeur minimale du tableau. */
export function DataTable({ children, min = 560, className }: { children: ReactNode; min?: number; className?: string }) {
  return (
    <div className={cx("overflow-x-auto", className)}>
      <table className="w-full border-separate border-spacing-0 text-[15px] text-ink" style={{ minWidth: min }}>{children}</table>
    </div>
  );
}

type Align = "start" | "end" | "center";
const ALIGN: Record<Align, string> = { start: "text-start", end: "text-end", center: "text-center" };

/** En-tête de colonne discret : 13 px, graisse 500, gris. */
export function Th({ children, align = "start", className }: { children?: ReactNode; align?: Align; className?: string }) {
  return <th scope="col" className={cx("py-2 pe-3 text-[13px] font-medium text-ink-muted last:pe-0", ALIGN[align], className)}>{children}</th>;
}

/** Cellule : un trait au-dessus de chaque ligne. */
export function Td({ children, align = "start", className, colSpan }: { children?: ReactNode; align?: Align; className?: string; colSpan?: number }) {
  return <td colSpan={colSpan} className={cx("border-t border-line py-3 pe-3 align-middle last:pe-0", ALIGN[align], className)}>{children}</td>;
}

/** Première cellule d'une ligne : son intitulé, en gras. */
export function RowTh({ children, className }: { children?: ReactNode; className?: string }) {
  return <th scope="row" className={cx("border-t border-line py-3 pe-3 text-start align-middle font-semibold text-ink", className)}>{children}</th>;
}

/** Phrase de bas de page ou de carte : 14 px, gris. */
export function Note({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cx("text-sm text-ink-muted", className)}>{children}</p>;
}

/** « Estimé » se dit une fois par écran, avec la tuile « dans la brume » (invariant 3). */
export function EstimatedNote({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cx("flex items-center gap-2.5 text-[13px] text-ink-muted", className)}>
      <TileMark kind="hatch" size={26} />
      <span>{children}</span>
    </p>
  );
}

/** Bandeau : ambre = quelque chose attend l'école, navy = information. Texte en encre sur pastel. */
export function Banner({ tone = "amber", children, action, alert, className }: {
  tone?: "amber" | "navy" | "teal"; children: ReactNode; action?: ReactNode; alert?: boolean; className?: string;
}) {
  return (
    <div
      role={alert ? "alert" : "status"}
      className={cx(
        "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl border px-[18px] py-3 text-ink",
        tone === "amber" ? "border-progress/50 bg-progress-tint" : tone === "teal" ? "border-mastered/40 bg-mastered-tint" : "border-action/20 bg-action-tint",
        className,
      )}
    >
      <div className="min-w-0 flex-[1_1_260px]">{children}</div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/** Ligne de réglage : intitulé en gras, détail en gris, action à droite ; un trait entre les lignes. */
export function SettingRow({ title, sub, children, first, className }: {
  title: ReactNode; sub?: ReactNode; children?: ReactNode; first?: boolean; className?: string;
}) {
  return (
    <div className={cx("flex min-h-[52px] flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5", !first && "border-t border-line", className)}>
      <div className="min-w-0 flex-[1_1_220px]">
        <p className="font-semibold text-ink">{title}</p>
        {sub && <p className="text-sm text-ink-muted">{sub}</p>}
      </div>
      {children && <div className="flex shrink-0 flex-wrap items-center gap-3">{children}</div>}
    </div>
  );
}

/** Erreur d'une action (système) : phrase courte, annoncée, dans un bandeau. */
export function ActionError({ children, className }: { children: ReactNode; className?: string }) {
  return <Banner alert className={className}>{children}</Banner>;
}

/** Barre de part : fond sable (non mesuré), remplissage teal (maîtrisé). */
export function ShareBar({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cx("block h-2.5 overflow-hidden rounded-full bg-unmeasured", className)}>
      <span className="block h-full rounded-full bg-mastered" style={{ width: `${Math.round(value * 100)}%` }} />
    </span>
  );
}
