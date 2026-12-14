"use client";

import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { Button, cx, useDismiss } from "@/components/ui";
import { Icon } from "@/components/ds/Icon";

/**
 * Briques de l'espace « linguiste et équipe Atlas » (écrans 45 à 60, maquettes v3) : carte blanche
 * à titre, lignes séparées d'un trait, filtres en pastilles, champs de formulaire, bandeau,
 * menu d'actions et dialogue à motif. Le comportement reste dans les pages ; ici, la présentation.
 */

/** Carte blanche à titre (Rubik 20) : la brique de tous les écrans de l'espace. */
export function Panel({ title, sub, action, children, className, as: Tag = "section" }: {
  title?: ReactNode; sub?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; as?: "section" | "div" | "form" | "li";
}) {
  return (
    <Tag className={cx("min-w-0 rounded-3xl border border-line bg-surface px-5 pb-4 pt-[18px] sm:px-6", className)}>
      {(title || action) && (
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 pb-2">
          <div className="min-w-0 flex-1">
            {title && <h2 className="font-display text-xl font-bold text-ink">{title}</h2>}
            {sub && <p className="mt-0.5 text-sm text-ink-muted">{sub}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </Tag>
  );
}

/** Liste de lignes séparées d'un trait (52 px au moins). */
export function Rows({ children, className }: { children: ReactNode; className?: string }) {
  return <ul className={cx("divide-y divide-line", className)}>{children}</ul>;
}

export function Row({ children, className }: { children: ReactNode; className?: string }) {
  return <li className={cx("flex min-h-[52px] flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2", className)}>{children}</li>;
}

/** Titre d'une ligne (600) et son détail (14 px, encre atténuée). */
export function RowText({ title, sub, className }: { title: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cx("min-w-0 flex-1", className)}>
      <p className="font-semibold text-ink">{title}</p>
      {sub && <p className="text-sm text-ink-muted">{sub}</p>}
    </div>
  );
}

/** Paire libellé / valeur dans une carte (fiche d'organisation, d'école, de personne). */
export function Fact({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-[52px] flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="text-end font-semibold text-ink">{children}</dd>
    </div>
  );
}

/** Filtres en pastilles : un seul actif (contour navy), compteur éventuel. */
export function Pills<K extends string>({ items, active, onChange, label, className }: {
  items: { key: K; label: ReactNode; count?: number; lead?: ReactNode }[]; active: K | null; onChange: (k: K) => void; label?: string; className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cx("mb-5 flex flex-wrap gap-2", className)}>
      {items.map((it) => {
        const on = it.key === active;
        return (
          <button key={it.key} type="button" aria-pressed={on} onClick={() => onChange(it.key)}
            className={cx("inline-flex min-h-[44px] items-center gap-2 rounded-full border-2 bg-surface text-start text-[15px] text-ink",
              it.lead ? "pe-4 ps-1.5" : "px-4",
              on ? "border-action font-semibold" : "border-line font-medium hover:border-brand-200")}>
            {it.lead}
            {it.label}
            {it.count != null && (
              <span className={cx("min-w-[22px] rounded-full px-1.5 text-center text-xs font-semibold tabular-nums", on ? "bg-action text-white" : "bg-unmeasured text-ink")}>{it.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Champ de formulaire : 48 px, contour sable, coins de 12 px (planche « Dialogues »). */
export const INPUT = "min-h-[48px] w-full rounded-xl border border-hatch bg-surface px-3.5 text-base text-ink outline-none placeholder:text-ink-muted focus:border-action disabled:bg-ground disabled:text-ink-muted";
export const TEXTAREA = cx(INPUT, "py-3");
/** Champ dans une ligne de tableau : 44 px. */
export const INPUT_SM = "min-h-[44px] w-full rounded-xl border border-hatch bg-surface px-3 text-[15px] text-ink outline-none placeholder:text-ink-muted focus:border-action";
/** Lien d'action dans une ligne : navy, 44 px de cible. */
export const LINK = "inline-flex min-h-[44px] items-center font-semibold text-action hover:underline";

export function Field({ label, hint, children, className }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx("flex flex-col gap-1.5 font-semibold text-ink", className)}>
      <span>{label}</span>
      {children}
      {hint && <span className="text-sm font-normal text-ink-muted">{hint}</span>}
    </label>
  );
}

/** Bandeau : `info` (ambre clair, une information à connaître), `ok` (fait), `error` (le système
 * a refusé : trait danger, texte en encre — jamais pour une lacune). */
export function Notice({ tone = "info", children, className }: { tone?: "info" | "ok" | "error"; children: ReactNode; className?: string }) {
  return (
    <p role={tone === "error" ? "alert" : "status"} dir="auto"
      className={cx("rounded-2xl border px-4 py-3 text-ink",
        tone === "info" && "border-gold-200 bg-progress-tint",
        tone === "ok" && "border-teal-100 bg-mastered-tint",
        tone === "error" && "border-danger bg-surface",
        className)}>
      {children}
    </p>
  );
}

/** Message d'une ligne sous un formulaire : enregistré (point teal) ou refusé (point danger). */
export function Inline({ tone, children }: { tone: "ok" | "error"; children: ReactNode }) {
  return (
    <span role={tone === "error" ? "alert" : "status"} dir="auto" className="inline-flex items-center gap-2 text-[15px] text-ink">
      <span aria-hidden className={cx("h-2.5 w-2.5 shrink-0 rounded-full", tone === "ok" ? "bg-mastered" : "bg-danger")} />
      {children}
    </span>
  );
}

/** Menu d'actions secondaires (planche « Menus ») : se ferme avec Échap ou un clic à côté. */
export function ActionMenu({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, open, useCallback(() => setOpen(false), []));
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="inline-flex min-h-[44px] items-center gap-2 px-3 text-[15px] font-semibold text-action hover:underline">
        {label}
        <Icon name="chevron-down" size={14} />
      </button>
      {open && (
        <div role="menu" aria-label={label} onClick={() => setOpen(false)}
          className="absolute start-0 top-12 z-20 flex w-72 max-w-[80vw] flex-col gap-0.5 rounded-[18px] border border-line bg-surface p-2 shadow-[0_12px_32px_rgba(14,29,56,0.14)]">
          {children}
        </div>
      )}
    </div>
  );
}

export function ActionMenuItem({ children, onClick, disabled }: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button role="menuitem" type="button" disabled={disabled} onClick={onClick}
      className="flex min-h-[48px] w-full items-center rounded-xl px-3 py-1.5 text-start text-[15px] font-medium text-ink hover:bg-action-tint disabled:text-ink-muted">
      {children}
    </button>
  );
}

/**
 * Dialogue dans la page (planche « Dialogues ») : titre en Rubik, texte, champs, annulation à côté
 * de l'action. Sur téléphone, il monte du bas. Échap ou un clic à côté l'annule (sauf `busy`).
 */
export function Dialog({ title, body, children, onClose, confirmLabel, onConfirm, confirmDisabled, danger, busy, error }: {
  title: string; body?: ReactNode; children?: ReactNode; onClose: () => void;
  confirmLabel: string; onConfirm: () => void; confirmDisabled?: boolean; danger?: boolean; busy?: boolean; error?: string | null;
}) {
  const { t } = useLang();
  const box = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const first = box.current?.querySelector<HTMLElement>("textarea, input, select");
    (first ?? box.current)?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-night/45 p-4 sm:items-center" onClick={() => { if (!busy) onClose(); }}>
      <form ref={box} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}
        onSubmit={(e) => { e.preventDefault(); if (!confirmDisabled && !busy) onConfirm(); }} onClick={(e) => e.stopPropagation()}
        className="at-rise flex max-h-[90vh] w-full max-w-[460px] flex-col gap-3 overflow-y-auto rounded-3xl bg-surface p-6 text-start shadow-[0_12px_32px_rgba(14,29,56,0.18)] outline-none">
        <h2 className="font-display text-[22px] font-bold leading-7 text-ink">{title}</h2>
        {body && <p className="text-sand-700" dir="auto">{body}</p>}
        {children}
        {error && <Inline tone="error">{error}</Inline>}
        <div className="flex flex-wrap justify-end gap-3 pt-2">
          {/* retours test 4 : pour une action irréversible, l'option sans risque est le bouton principal */}
          {danger ? (
            <>
              <Button type="submit" variant="danger-text" data-confirm="ok" disabled={busy || confirmDisabled}>{confirmLabel}</Button>
              <Button type="button" onClick={onClose} disabled={busy}>{t("dialog.keep")}</Button>
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={onClose} disabled={busy}>{t("common.cancel")}</Button>
              <Button type="submit" variant="primary" data-confirm="ok" disabled={busy || confirmDisabled}>{confirmLabel}</Button>
            </>
          )}
        </div>
      </form>
    </div>
  );
}

/** En-tête de colonne et cellule d'un tableau de données dans une carte. */
export const TH = "py-2.5 pe-4 text-start text-sm font-semibold text-ink-muted";
export const TD = "py-3 pe-4 text-ink";
