"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { TileMark, cx, type SwatchKind } from "@/components/ui";
import { Icon } from "@/components/ds/Icon";

// Pièces communes de la boucle hebdomadaire (maquettes v3 : TeacherWeek, EnsMaClasse, EnsGroupeLecon).

/** Rang d'une action, d'une priorité ou d'une étape de leçon : carré arrondi de 32 px, Rubik 700.
 * `lead` : la première action à mener, en navy plein. */
export function RankBadge({ n, lead, className }: { n: number; lead?: boolean; className?: string }) {
  return (
    <span className={cx(
      "grid h-8 w-8 shrink-0 place-items-center rounded-[12px] font-display text-[15px] font-bold tabular-nums",
      lead ? "bg-action text-white" : "bg-action-tint text-action", className,
    )}>
      {n}
    </span>
  );
}

/** Prénom en pastille. `estimated` : hachuré, contour en tirets (estimé jusqu'au prochain check-in). */
export function NameChip({ children, estimated, className }: { children: ReactNode; estimated?: boolean; className?: string }) {
  return (
    <span className={cx(
      "inline-flex min-h-[36px] items-center rounded-full border px-3.5 font-medium text-ink",
      estimated ? "hatch-sand border-dashed border-ink-muted" : "border-line bg-ground", className,
    )}>
      {/* sur la hachure, le prénom garde un fond uni pour rester lisible */}
      {estimated ? <span className="rounded-md bg-ground px-1">{children}</span> : children}
    </span>
  );
}

/** Carte-liste : blanche, 24 px de rayon, lignes séparées par un trait. */
export function ListCard({ as: Tag = "ul", children, className }: { as?: "ul" | "ol" | "div"; children: ReactNode; className?: string }) {
  return <Tag className={cx("rounded-3xl border border-line bg-surface", className)}>{children}</Tag>;
}

/** Lien d'une ligne : 44 px de haut ; `lead` le cercle d'un contour navy (une seule fois par liste). */
export function RowLink({ href, lead, children, className }: { href: string; lead?: boolean; children: ReactNode; className?: string }) {
  return (
    <Link href={href} className={cx(
      "inline-flex min-h-[44px] items-center rounded-[14px] text-action",
      lead ? "border-2 border-action px-4 font-semibold hover:bg-action-tint" : "font-medium hover:underline sm:px-4", className,
    )}>
      {children}
    </Link>
  );
}

/** Ligne de détail précédée d'une petite tuile du kit (preuve, estimé). */
export function TileNote({ kind, children, className }: { kind: SwatchKind; children: ReactNode; className?: string }) {
  return (
    <p className={cx("flex items-center gap-2 text-sm text-ink-muted", className)}>
      <TileMark kind={kind} />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/** Bouton « Show students / Hide students » d'une ligne dépliable. */
export function Disclosure({ open, onToggle, children, className }: { open: boolean; onToggle: () => void; children: ReactNode; className?: string }) {
  return (
    <button type="button" aria-expanded={open} onClick={onToggle}
      className={cx("inline-flex min-h-[44px] items-center gap-1.5 px-2.5 text-[15px] font-semibold text-action hover:underline", className)}>
      {children}
      <Icon name="chevron-down" size={14} className={cx("transition-transform", open && "rotate-180")} />
    </button>
  );
}

/** Titre de carte : Rubik 700, 20 px. */
export function CardTitle({ children, className }: { children: ReactNode; className?: string }) {
  return <h2 className={cx("font-display text-xl font-bold text-ink", className)}>{children}</h2>;
}
