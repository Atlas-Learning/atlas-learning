"use client";

import { ButtonHTMLAttributes, ReactNode, RefObject, useEffect, forwardRef } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { fill } from "@/lib/i18n";

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

export function Card({
  children,
  className,
  as: Tag = "div",
}: {
  children: ReactNode;
  className?: string;
  as?: keyof JSX.IntrinsicElements;
}) {
  return (
    <Tag className={cx("rounded-2xl bg-white ring-1 ring-sand-200", className)}>
      {children}
    </Tag>
  );
}

export function SectionTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-lg font-semibold text-sand-800">{title}</h2>
      {subtitle && <p className="mt-0.5 text-sm text-sand-500">{subtitle}</p>}
    </div>
  );
}

/**
 * Boutons — refonte G1 (« Règles d'interface ») :
 * - primary : navy plein, UN seul par écran ;
 * - secondary : contour navy ;
 * - text : lien navy, pour les actions rares (dans un menu si possible) ;
 * - désactivé : gris, jamais bleu pâle.
 * `accent`, `outline` et `ghost` restent des alias (l'or ne sert plus aux boutons).
 */
type Variant = "primary" | "secondary" | "text" | "accent" | "ghost" | "outline";

const BUTTON_STYLES: Record<Variant, string> = {
  primary:
    "bg-brand-600 text-white hover:bg-brand-700 font-semibold disabled:bg-sand-100 disabled:text-sand-500",
  secondary:
    "bg-white text-brand-600 ring-1 ring-inset ring-brand-600 hover:bg-brand-50 font-semibold " +
    "disabled:text-sand-400 disabled:ring-sand-200 disabled:bg-white",
  text: "text-brand-600 hover:underline font-semibold disabled:text-sand-400 px-1",
  accent: "",
  ghost: "",
  outline: "",
};
BUTTON_STYLES.accent = BUTTON_STYLES.primary;
BUTTON_STYLES.outline = BUTTON_STYLES.secondary;
BUTTON_STYLES.ghost = BUTTON_STYLES.text;

export function buttonClass(variant: Variant = "primary", className?: string) {
  return cx(
    "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm",
    "transition-colors disabled:cursor-not-allowed",
    BUTTON_STYLES[variant],
    className,
  );
}

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }>(
  function Button({ variant = "primary", className, children, ...props }, ref) {
    return (
      <button ref={ref} className={buttonClass(variant, className)} {...props}>
        {children}
      </button>
    );
  });

export function Chip({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={cx("h-5 w-5 animate-spin text-brand-500", className)} viewBox="0 0 24 24" fill="none">
      <circle className="opacity-20" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
      <path className="opacity-90" d="M22 12a10 10 0 0 1-10 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-sand-500">
      <Spinner />
      <span className="text-sm">{label}</span>
    </div>
  );
}

/** Illustrations d'états vides et d'incidents du kit (lot C4), claires, retournées pour l'arabe. */
export type KitArt =
  | "denied" | "error" | "expired" | "maintenance" | "noCheckIn" | "noExercise" | "noLesson" | "noMessage"
  | "noResults" | "noStudents" | "notFound" | "offline" | "planPending" | "syncing" | "upToDate";

/** Image décorative : le titre et le texte portent le message (`alt` vide). */
export function KitArtImage({ art, className }: { art: KitArt; className?: string }) {
  const { dir } = useLang();
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/kit/V02/C4/light/${dir}/${art}.svg`} alt="" className={cx("h-32 w-auto", className)} />;
}

export function EmptyState({ title, body, icon, art }: { title: string; body: string; icon?: ReactNode; art?: KitArt }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-sand-300 bg-sand-25 px-6 py-14 text-center">
      {art ? <KitArtImage art={art} /> : <div className="text-brand-300">{icon ?? <DotsIcon />}</div>}
      <h3 className="text-base font-semibold text-sand-700">{title}</h3>
      <p className="max-w-sm text-sm text-sand-500">{body}</p>
    </div>
  );
}

/** Erreur d'une page (retours test 2) : phrase claire, ton neutre (pas de rouge), retour à
 * l'accueil du compte. */
export function ErrorPanel({ detail }: { detail: string }) {
  return (
    <div className="mx-auto mt-10 max-w-lg rounded-2xl bg-white px-6 py-6 text-center ring-1 ring-sand-200" role="alert">
      <ErrorPanelBody detail={detail} />
    </div>
  );
}

function ErrorPanelBody({ detail }: { detail: string }) {
  const { t } = useLang();
  return (
    <>
      <KitArtImage art="error" className="mx-auto mb-4" />
      <h2 className="text-lg font-semibold text-sand-800">{t("error.title")}</h2>
      <p className="mt-2 text-[15px] text-sand-600">{detail}</p>
      <Link href="/" className={cx(buttonClass("secondary"), "mt-5")}>{t("error.home")}</Link>
    </>
  );
}

function DotsIcon() {
  return (
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
      <circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" />
    </svg>
  );
}


// ---------- Refonte G1 : composants communs (« Règles d'interface ») ----------

/** Trois niveaux de texte : la réponse (titre = conclusion), les actions, le détail. */
export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0 max-w-3xl">
        {eyebrow && <p className="mb-2 text-sm text-sand-500">{eyebrow}</p>}
        <h1 className="text-[28px] font-semibold leading-tight text-sand-800 sm:text-[32px]">{title}</h1>
        {subtitle && <p className="mt-2 text-base text-sand-500">{subtitle}</p>}
      </div>
      {actions && <div className="ms-auto flex shrink-0 flex-wrap items-center gap-3">{actions}</div>}
    </div>
  );
}

export type MasteryState = "mastered" | "next" | "unmeasured";

const PILL_STATE: Record<MasteryState, string> = {
  mastered: "bg-teal-50 text-teal-700",
  next: "bg-gold-50 text-gold-700",
  unmeasured: "bg-sand-100 text-sand-800",
};

/** Pastille d'état de maîtrise. `estimated` : même teinte, avec la hachure dans la couleur de l'état. */
export function MasteryPill({
  state,
  estimated,
  children,
  className,
}: {
  state: MasteryState;
  estimated?: boolean;
  children: ReactNode;
  className?: string;
}) {
  if (estimated) {
    return (
      <span
        className={cx(
          "inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold",
          PILL_STATE[state],
          className,
        )}
      >
        <Swatch kind={state === "mastered" ? "hatch-teal" : state === "next" ? "hatch-amber" : "hatch"} />
        {children}
      </span>
    );
  }
  return (
    <span className={cx("inline-flex items-center rounded-full px-3 py-1 text-sm font-semibold", PILL_STATE[state], className)}>
      {children}
    </span>
  );
}

export type StatusTone = "neutral" | "teal" | "amber" | "navy";

const STATUS_TONE: Record<StatusTone, string> = {
  neutral: "bg-sand-100 text-sand-800",
  teal: "bg-teal-50 text-teal-700",
  amber: "bg-gold-50 text-gold-700",
  navy: "bg-brand-50 text-brand-700",
};

/** Étiquette de statut (brouillon, actif, en attente…) — jamais pour une note. */
export function StatusPill({ tone = "neutral", children, className }: { tone?: StatusTone; children: ReactNode; className?: string }) {
  return (
    <span className={cx("inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", STATUS_TONE[tone], className)}>
      {children}
    </span>
  );
}

export type SwatchKind = "mastered" | "next" | "unmeasured" | "hatch" | "hatch-teal" | "hatch-amber";

const SWATCH: Record<SwatchKind, string> = {
  mastered: "bg-teal-500",
  next: "bg-gold-400",
  unmeasured: "bg-sand-100 ring-1 ring-inset ring-sand-200",
  hatch: "hatch-sand",
  "hatch-teal": "hatch-teal",
  "hatch-amber": "hatch-amber",
};

export function Swatch({ kind, className }: { kind: SwatchKind; className?: string }) {
  return <span aria-hidden className={cx("inline-block h-3.5 w-3.5 shrink-0 rounded-[4px]", SWATCH[kind], className)} />;
}

/** Légende : « estimé » se dit une fois par écran, ici, jamais sur chaque ligne. */
export function Legend({ items, className }: { items: { kind: SwatchKind; label: ReactNode }[]; className?: string }) {
  return (
    <ul className={cx("flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-sand-500", className)}>
      {items.map((it, i) => (
        <li key={i} className="inline-flex items-center gap-2">
          <Swatch kind={it.kind} />
          {it.label}
        </li>
      ))}
    </ul>
  );
}

/** Onglets dans la page : un seul actif, souligné en navy. */
export function Tabs<K extends string>({
  tabs,
  active,
  onChange,
  className,
}: {
  tabs: { key: K; label: ReactNode; count?: number }[];
  active: K;
  onChange: (key: K) => void;
  className?: string;
}) {
  return (
    <div role="tablist" className={cx("mb-6 flex gap-1 overflow-x-auto border-b border-sand-200", className)}>
      {tabs.map((tb) => {
        const on = tb.key === active;
        return (
          <button
            key={tb.key}
            role="tab"
            aria-selected={on}
            onClick={() => onChange(tb.key)}
            className={cx(
              "-mb-px min-h-[44px] whitespace-nowrap border-b-2 px-4 text-base font-semibold transition-colors",
              on ? "border-brand-600 text-brand-600" : "border-transparent text-sand-500 hover:text-sand-800",
            )}
          >
            {tb.label}
            {tb.count != null && <span className="tabular-nums"> · {tb.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Cinq éléments, puis « Show all N ». */
export function ShowAll({
  total,
  expanded,
  onToggle,
  className,
}: {
  total: number;
  expanded: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const { t } = useLang();
  return (
    <Button variant="secondary" onClick={onToggle} className={className}>
      {expanded ? t("common.showLess") : fill(t("common.showAll"), { n: total })}
    </Button>
  );
}

export const SHOW_FIRST = 5;

/** Interrupteur (réglage on/off) — remplace les boutons On/Off pleins. */
export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  const { t } = useLang();
  return (
    <label className={cx("inline-flex min-h-[44px] items-center gap-3", disabled ? "opacity-60" : "cursor-pointer")}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx(
          "relative h-6 w-11 shrink-0 rounded-full transition-colors",
          checked ? "bg-brand-600" : "bg-sand-400",
        )}
      >
        <span
          className={cx(
            "absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all",
            checked ? "start-[22px]" : "start-0.5",
          )}
        />
      </button>
      <span className="text-sm text-sand-800">{checked ? t("common.on") : t("common.off")}</span>
    </label>
  );
}

/** Chiffres clés sur une ligne, séparés par un trait (direction, groupe, pilotes). */
export function StatRow({ items }: { items: { value: ReactNode; label: ReactNode }[] }) {
  return (
    <div className="mb-8 grid overflow-hidden rounded-2xl bg-white ring-1 ring-sand-200 sm:grid-flow-col sm:auto-cols-fr">
      {items.map((it, i) => (
        <div key={i} className={cx("px-6 py-5", i > 0 && "border-t border-sand-200 sm:border-s sm:border-t-0")}>
          <p className="text-[32px] font-semibold leading-tight text-sand-800 tabular-nums">{it.value}</p>
          <p className="mt-1 text-sm text-sand-500">{it.label}</p>
        </div>
      ))}
    </div>
  );
}


/** H11 (retours test 2026-12) : un menu ouvert se ferme avec Échap ou un clic à côté. */
export function useDismiss(ref: RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [ref, open, close]);
}
