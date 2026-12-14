"use client";

import { ReactNode, SelectHTMLAttributes, useEffect, useRef, useState, useCallback } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { cx, useDismiss } from "@/components/ui";
import { Icon } from "@/components/ds/Icon";

// Habillage commun des outils de l'enseignant (maquettes v3, écrans 11 à 21) : cartes, champs,
// choix en cartes, barre d'actions du bas, dialogue, menu « … », bandeau. Aucune logique ici.

/** Champ de saisie du design system : 48 px, contour sable, rayon 12 px. */
export const inputClass =
  "box-border block min-h-[48px] w-full rounded-[12px] border border-hatch bg-surface px-3.5 text-base font-normal text-ink outline-none placeholder:text-ink-muted focus:border-action focus:ring-1 focus:ring-action disabled:bg-ground disabled:text-ink-muted";
export const textareaClass = cx(inputClass, "py-3");
/** Libellé de champ (en encre, 600). */
export const labelClass = "font-semibold text-ink";
/** Lien navy dans une ligne ou sous un champ (cible de 44 px). */
export const linkClass = "inline-flex min-h-[44px] items-center gap-1.5 font-semibold text-action hover:underline";

/** Page de formulaire : colonne de 696 px, comme les maquettes « Donner un devoir », « Écrire ». */
export function FormColumn({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("mx-auto w-full max-w-[696px]", className)}>{children}</div>;
}

/** Carte blanche d'un outil : rayon 24 px, trait 1 px, marges 22 / 24 px. */
export function Panel({ children, className, as: Tag = "section", ...rest }: {
  children: ReactNode; className?: string; as?: "section" | "div" | "form" | "fieldset" | "li";
} & Record<string, unknown>) {
  const T = Tag as "section";
  return <T className={cx("rounded-3xl border border-line bg-surface px-5 py-[22px] sm:px-6", className)} {...rest}>{children}</T>;
}

/** Titre d'une carte : Rubik 700, 20 px. */
export function PanelTitle({ children, sub, className, id }: { children: ReactNode; sub?: ReactNode; className?: string; id?: string }) {
  return (
    <div className={className}>
      <h2 id={id} className="font-display text-xl font-bold leading-7 text-ink">{children}</h2>
      {sub && <p className="mt-1 text-ink-muted">{sub}</p>}
    </div>
  );
}

/** Champ : libellé au-dessus, aide en dessous. */
export function Field({ label, hint, children, className, htmlFor }: {
  label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string; htmlFor?: string;
}) {
  const body = (
    <>
      <span className={labelClass}>{label}</span>
      {children}
      {hint && <span className="text-sm font-normal text-ink-muted">{hint}</span>}
    </>
  );
  if (htmlFor) return <div className={cx("flex flex-col gap-1.5", className)}><label htmlFor={htmlFor} className={labelClass}>{label}</label>{children}{hint && <span className="text-sm text-ink-muted">{hint}</span>}</div>;
  return <label className={cx("flex flex-col gap-1.5", className)}>{body}</label>;
}

/** Choix en carte (radio ou case) : contour navy et fond pastel quand il est retenu. */
export function ChoiceCard({ checked, onChange, type = "radio", name, title, sub, disabled, className }: {
  checked: boolean; onChange: () => void; type?: "radio" | "checkbox"; name?: string; title: ReactNode; sub?: ReactNode;
  disabled?: boolean; className?: string;
}) {
  return (
    <label className={cx("flex min-h-[52px] items-center gap-3 rounded-[14px] border-2 px-3.5 py-1.5",
      checked ? "border-action bg-action-tint" : "border-line bg-surface hover:border-brand-200",
      disabled ? "opacity-60" : "cursor-pointer", className)}>
      <input type={type} name={name} checked={checked} disabled={disabled} onChange={onChange} className="h-5 w-5 shrink-0 accent-action" />
      <span className="min-w-0">
        <span className="block font-semibold text-ink">{title}</span>
        {sub && <span className="block text-sm text-ink-muted">{sub}</span>}
      </span>
    </label>
  );
}

/** Pastille à cocher ou à choisir (compétence, nombre de questions) : 44 px, pastel quand retenue. */
export function pillClass(on: boolean) {
  return cx("relative inline-flex min-h-[44px] cursor-pointer items-center rounded-full border-2 px-4 text-[15px]",
    on ? "border-action bg-action-tint font-semibold text-ink" : "border-line bg-surface font-medium text-ink hover:border-brand-200");
}

/** Barre d'actions collée en bas d'un formulaire : fond blanc d'un bord à l'autre de la page. */
export function StickyBar({ children, note, className }: { children: ReactNode; note?: ReactNode; className?: string }) {
  return (
    <>
      {note && <p className="mt-3 text-sm text-ink-muted sm:hidden">{note}</p>}
      <div className={cx("sticky bottom-0 z-10 mt-6 [border-image:linear-gradient(var(--line)_1px,var(--surface)_1px)_fill_0/0/0_100vmax]", className)}>
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2 pb-[19px] pt-3.5">
          {note && <div className="hidden min-w-0 flex-[1_1_220px] text-sm text-ink-muted sm:block">{note}</div>}
          {children}
        </div>
      </div>
    </>
  );
}

export type BannerTone = "amber" | "teal" | "navy" | "neutral";
const BANNER: Record<BannerTone, string> = {
  amber: "bg-progress-tint", teal: "bg-mastered-tint", navy: "bg-action-tint", neutral: "bg-unmeasured",
};

/** Bandeau : fond pastel, texte en encre, une action au plus (etats.md). */
export function Banner({ tone = "navy", title, children, action, className, role = "status" }: {
  tone?: BannerTone; title?: ReactNode; children?: ReactNode; action?: ReactNode; className?: string; role?: "status" | "alert" | "note";
}) {
  return (
    <div role={role} className={cx("flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl px-4 py-3 text-ink", BANNER[tone], className)}>
      <div className="min-w-0 flex-[1_1_240px]">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={cx(!!title && "mt-0.5", "text-[15px]")}>{children}</div>}
      </div>
      {action}
    </div>
  );
}

/** Erreur d'un formulaire : sous le champ ou sous la barre, texte en encre sur pastel ambre (pas de
 * rouge : ce n'est pas une panne du système, c'est une saisie à reprendre). */
export function FormError({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p role="alert" className={cx("flex items-start gap-2 rounded-[12px] bg-progress-tint px-3.5 py-2.5 text-[15px] text-ink", className)}>
      <Icon name="info" size={18} className="mt-0.5" />
      <span className="min-w-0" dir="auto">{children}</span>
    </p>
  );
}

/** Note sous une carte (« Homework is practice… »). */
export function FootNote({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cx("mt-3 text-sm text-ink-muted", className)}>{children}</p>;
}

/** Ligne d'une liste dans une carte : titre, détail, et à droite l'état et l'action. */
export function ListRow({ title, href, detail, end, className, children }: {
  title: ReactNode; href?: string; detail?: ReactNode; end?: ReactNode; className?: string; children?: ReactNode;
}) {
  return (
    <li className={cx("border-t border-line py-4 first:border-t-0", className)}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-[1_1_260px]">
          {href
            ? <Link href={href} className="font-display text-[17px] font-semibold leading-6 text-ink hover:text-action hover:underline" dir="auto">{title}</Link>
            : <p className="font-display text-[17px] font-semibold leading-6 text-ink" dir="auto">{title}</p>}
          {detail && <p className="mt-0.5 text-sm text-ink-muted">{detail}</p>}
        </div>
        {end && <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[15px] text-ink">{end}</div>}
      </div>
      {children}
    </li>
  );
}

/** Dialogue (planche « Dialogues ») : carte centrée sur ordinateur, feuille basse sur téléphone.
 * Se ferme avec Échap ou un clic à côté. */
export function Dialog({ title, sub, onClose, children, footer, wide, labelledBy = "tt-dialog-title" }: {
  title: ReactNode; sub?: ReactNode; onClose: () => void; children?: ReactNode; footer?: ReactNode; wide?: boolean; labelledBy?: string;
}) {
  const { dir } = useLang();
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Échap ne ferme que le dialogue du dessus (un signalement ouvert depuis un autre dialogue).
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const all = document.querySelectorAll("[data-tt-dialog]");
      if (all[all.length - 1] === card.current) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-night/45 sm:items-center sm:p-4" onClick={onClose} dir={dir}>
      <div ref={card} data-tt-dialog role="dialog" aria-modal="true" aria-labelledby={labelledBy}
        className={cx("at-rise flex max-h-[92vh] w-full flex-col gap-3 overflow-y-auto [&>*]:shrink-0 rounded-t-3xl bg-surface p-6 shadow-[0_12px_32px_rgba(14,29,56,0.18)] sm:rounded-3xl",
          wide ? "sm:max-w-[640px]" : "sm:max-w-[488px]")}
        onClick={(e) => e.stopPropagation()}>
        <div>
          <h2 id={labelledBy} className="font-display text-[22px] font-bold leading-7 text-ink">{title}</h2>
          {sub && <p className="mt-1.5 text-ink">{sub}</p>}
        </div>
        {children}
        {footer && <div className="flex flex-wrap items-center justify-end gap-3 pt-2">{footer}</div>}
      </div>
    </div>
  );
}

export type MenuItem = { label: ReactNode; onSelect?: () => void; href?: string; icon?: string; danger?: boolean; disabled?: boolean; hint?: ReactNode };

/** Menu « … » d'une ligne (planche « Menus ») : les actions rares, l'irréversible en dernier. */
export function MoreMenu({ label, items, className }: { label: string; items: MenuItem[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, open, useCallback(() => setOpen(false), []));
  if (items.length === 0) return null;
  return (
    <div ref={ref} className={cx("relative", className)}>
      <button type="button" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="grid h-11 w-11 place-items-center rounded-full border border-line bg-surface text-ink hover:bg-ground">
        <Icon name="more" size={18} />
      </button>
      {open && (
        <div role="menu" className="absolute end-0 top-12 z-20 w-60 rounded-[20px] border border-line bg-surface p-2 shadow-[0_12px_32px_rgba(14,29,56,0.14)]">
          {items.map((it, i) => {
            const cls = cx("flex min-h-[44px] w-full items-center gap-3 rounded-[12px] px-3 py-2 text-start text-[15px] font-medium",
              it.disabled ? "cursor-not-allowed text-ink-muted" : it.danger ? "text-ink hover:bg-ground" : "text-ink hover:bg-ground");
            const body = (
              <>
                {it.icon && <Icon name={it.icon} size={18} />}
                <span className="min-w-0">
                  <span className="block">{it.label}</span>
                  {it.hint && <span className="block text-sm font-normal text-ink-muted">{it.hint}</span>}
                </span>
              </>
            );
            if (it.href && !it.disabled) return <Link key={i} role="menuitem" href={it.href} className={cls} onClick={() => setOpen(false)}>{body}</Link>;
            return (
              <button key={i} type="button" role="menuitem" disabled={it.disabled} className={cls}
                onClick={() => { setOpen(false); it.onSelect?.(); }}>{body}</button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Zone en pointillés : dépôt d'un fichier, cadre d'écriture, recadrage (planche « Dialogues »). */
export const dropZoneClass = "rounded-2xl border-2 border-dashed border-brand-200 bg-ground";

/** Liste déroulante du design system : même champ que `inputClass`, chevron à la fin. */
export function Select({ className, wrapClassName, children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { wrapClassName?: string }) {
  return (
    <span className={cx("relative block", wrapClassName)}>
      <select {...props} className={cx(inputClass, "appearance-none pe-10", className)}>{children}</select>
      <Icon name="chevron-down" size={16} className="pointer-events-none absolute end-3.5 top-1/2 -translate-y-1/2 text-ink-muted" />
    </span>
  );
}

/** Choix exclusif en segments (format de réponse) : fond sable, segment retenu en blanc. */
export function Segmented<K extends string>({ options, value, onChange, label, disabled }: {
  options: { key: K; label: ReactNode }[]; value: K; onChange: (k: K) => void; label: string; disabled?: (k: K) => boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1 rounded-[14px] bg-unmeasured p-1">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <button key={o.key} type="button" role="radio" aria-checked={on} disabled={disabled?.(o.key)} onClick={() => onChange(o.key)}
            className={cx("min-h-[44px] flex-[1_1_auto] whitespace-nowrap rounded-[10px] px-3.5 text-[15px] disabled:cursor-not-allowed disabled:opacity-50",
              on ? "bg-surface font-semibold text-ink shadow-[0_1px_2px_rgba(27,26,23,0.12)]" : "font-medium text-ink hover:bg-surface/60")}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Ligne d'un contrôle automatique : coche teal (réussi), repère ambre (à corriger), point sable
 * (information). Le texte reste en encre. */
export function CheckLine({ status, children }: { status: "ok" | "fail" | "info" | string; children: ReactNode }) {
  return (
    <li className="flex items-start gap-2.5 text-[15px] text-ink">
      {status === "ok"
        ? <span aria-hidden className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-mastered text-white"><Icon name="check" size={12} /></span>
        : status === "fail"
          ? <span aria-hidden className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-progress text-xs font-bold text-ink">!</span>
          : <span aria-hidden className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center"><span className="block h-2 w-2 rounded-full bg-hatch" /></span>}
      <span className="min-w-0">{children}</span>
    </li>
  );
}

/** Actions d'un en-tête quand il y en a plusieurs : elles passent à la ligne sur téléphone (le
 * conteneur d'actions de `PageHeader` ne rétrécit pas). */
export function HeaderActions({ children }: { children: ReactNode }) {
  return <div className="flex max-w-[calc(100vw-2rem)] flex-wrap items-center gap-3">{children}</div>;
}
