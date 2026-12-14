"use client";

import { ButtonHTMLAttributes, ReactNode, RefObject, useEffect, forwardRef } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { fill, translate } from "@/lib/i18n";
import { Dalil, type DalilPose } from "@/components/ds/Dalil";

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
    <Tag className={cx("rounded-3xl border border-line bg-surface", className)}>
      {children}
    </Tag>
  );
}

export function SectionTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-4">
      <h2 className="font-display text-xl font-bold text-ink">{title}</h2>
      {subtitle && <p className="mt-0.5 text-sm text-ink-muted">{subtitle}</p>}
    </div>
  );
}

/**
 * Boutons (design system, « Une seule marque, trois publics ») : à tranche pleine pour tous les
 * publics, sans ombre floue, qui s'enfoncent à l'appui. Styles dans globals.css (`.btn`).
 * - primary : navy plein, UN seul par écran ;
 * - secondary : blanc, contour et tranche navy clair, pour l'action d'à côté ;
 * - text : lien navy, pour les actions rares (dans un menu si possible) ;
 * - danger : action irréversible (effacer, supprimer), en gris foncé (décision du 2026-12-14) ;
 *   danger-text : la même action dans une ligne, en lien, avant son dialogue de confirmation ;
 * - désactivé : gris, jamais bleu pâle.
 * `size="sm"` : 44 px, pour une action dans une ligne de tableau ou de liste.
 * `accent`, `outline` et `ghost` restent des alias (l'or ne sert pas aux boutons).
 */
export type Variant = "primary" | "secondary" | "text" | "danger" | "danger-text" | "accent" | "ghost" | "outline";

const BUTTON_STYLES: Record<Variant, string> = {
  primary: "btn-primary",
  secondary: "btn-secondary",
  text: "btn-text",
  danger: "btn-danger",
  "danger-text": "btn-text btn-text-danger",
  accent: "btn-primary",
  outline: "btn-secondary",
  ghost: "btn-text",
};

export function buttonClass(variant: Variant = "primary", className?: string, size?: "sm") {
  return cx("btn", BUTTON_STYLES[variant], size === "sm" && "btn-sm", className);
}

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" }>(
  function Button({ variant = "primary", size, className, children, type = "button", ...props }, ref) {
    return (
      <button ref={ref} type={type} className={buttonClass(variant, className, size)} {...props}>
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
    <svg className={cx("h-5 w-5 animate-spin text-action", className)} viewBox="0 0 24 24" fill="none">
      <circle className="opacity-20" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
      <path className="opacity-90" d="M22 12a10 10 0 0 1-10 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** Chargement : la forme de la page en gris, jamais une roue seule (design system, états génériques). */
export function Loading({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="flex w-full flex-col gap-3.5 py-6">
      <span className="block h-3 w-2/5 max-w-[220px] animate-pulse rounded-full bg-unmeasured" />
      <span className="block h-[26px] w-[90%] max-w-[560px] animate-pulse rounded-full bg-unmeasured" />
      <span className="block h-[26px] w-[70%] max-w-[420px] animate-pulse rounded-full bg-unmeasured" />
      <span className="mt-2 block h-16 w-full animate-pulse rounded-3xl bg-unmeasured" />
      <span className="block h-16 w-full animate-pulse rounded-3xl bg-unmeasured" />
      <span className="sr-only">{label}</span>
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
  return <img src={`/kit/V02/C4/light/${dir}/${art}.svg`} alt="" className={cx("h-[150px] w-[150px]", className)} />;
}

/** État vide : l'illustration indiquée par `etats.md`, un titre, une phrase, une action au plus. */
export function EmptyState({ title, body, icon, art, action, className }: {
  title: string; body?: string; icon?: ReactNode; art?: KitArt; action?: ReactNode; className?: string;
}) {
  return (
    <div className={cx("flex flex-col items-center justify-center gap-2.5 rounded-3xl border border-line bg-surface px-6 py-7 text-center", className)}>
      {art ? <KitArtImage art={art} /> : icon ? <div className="text-brand-300">{icon}</div> : null}
      <h2 className="font-display text-xl font-bold text-ink">{title}</h2>
      {body && <p className="max-w-md text-ink-muted">{body}</p>}
      {action && <div className="mt-1.5">{action}</div>}
    </div>
  );
}

/** Erreur d'une page : jamais de rouge sur toute la page ; le texte dit ce qui s'est passé et quoi
 * faire. Une action pleine (réessayer), un retour à l'accueil du compte. */
export function ErrorPanel({ detail }: { detail: string }) {
  const { t } = useLang();
  // retours test 4 : un refus ou une page introuvable n'invite pas à « réessayer » ; la phrase suit
  // la langue choisie même si l'erreur est arrivée dans l'autre langue
  const key = (["error.forbidden", "error.notfound", "error.signin", "error.conflict", "error.server"] as const)
    .find((k) => detail === translate(k, "en") || detail === translate(k, "ar"));
  const noRetry = key === "error.forbidden" || key === "error.notfound" || key === "error.signin";
  const title = key === "error.notfound" ? t("error.notfound.title") : key === "error.forbidden" ? t("error.forbidden.title") : t("error.title");
  return (
    <div className="mx-auto mt-10 flex max-w-lg flex-col items-center gap-2.5 rounded-3xl border border-line bg-surface px-6 py-7 text-center" role="alert">
      {/* retours test 5 : une page introuvable dans l'app reprend l'image de la page 404 */}
      <KitArtImage art={key === "error.notfound" ? "notFound" : "error"} />
      <h2 className="font-display text-xl font-bold text-ink">{title}</h2>
      <p className="text-ink-muted" dir="auto">{key ? t(key) : detail}</p>
      <div className="mt-1.5 flex flex-wrap items-center justify-center gap-3">
        {noRetry ? (
          <Link href={key === "error.signin" ? "/login" : "/"} className={buttonClass("primary")}>{t(key === "error.signin" ? "nav.signin" : "error.home")}</Link>
        ) : (
          <>
            <Button onClick={() => window.location.reload()}>{t("error.retry")}</Button>
            <Link href="/" className={buttonClass("text")}>{t("error.home")}</Link>
          </>
        )}
      </div>
    </div>
  );
}



// ---------- Refonte G1 : composants communs (« Règles d'interface ») ----------

/**
 * En-tête de page : sur-titre, titre (la conclusion de l'écran, en Rubik 700), sous-titre, actions.
 * `guide` pose Dalil à côté du titre : une fois par écran adulte, toujours détouré (charte).
 * `card` met l'en-tête dans une carte blanche (écran « Cette semaine »).
 */
export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
  guide,
  card,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  guide?: DalilPose;
  card?: boolean;
}) {
  return (
    <div className={cx("mb-5 flex flex-wrap items-center gap-x-6 gap-y-3", card && "rounded-3xl border border-line bg-surface px-6 py-6 sm:px-7")}>
      {guide && <Dalil pose={guide} size={96} className="hidden sm:block" />}
      <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-1.5">
        {eyebrow && <p className="text-sm text-ink-muted">{eyebrow}</p>}
        <h1 className="text-balance font-display text-[24px] font-bold leading-[30px] text-ink sm:text-[30px] sm:leading-[37px]">{title}</h1>
        {subtitle && <p className="text-ink-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex max-w-full flex-wrap items-center gap-3">{actions}</div>}
    </div>
  );
}

export type MasteryState = "mastered" | "next" | "unmeasured";

const PILL_STATE: Record<MasteryState, string> = {
  mastered: "bg-mastered-tint text-mastered-text",
  next: "bg-progress-tint text-progress-text",
  unmeasured: "bg-unmeasured text-ink",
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

export type StatusTone = "neutral" | "teal" | "amber" | "navy" | "danger";

const STATUS_DOT: Record<StatusTone, string> = {
  neutral: "bg-hatch",
  teal: "bg-mastered",
  amber: "bg-progress",
  navy: "bg-action",
  danger: "bg-danger",
};

/** Étiquette de statut (proposé, planifié, fait, écarté…) : pastille blanche, point de couleur,
 * texte en encre. Jamais pour une note. `danger` : état du système seulement (clé invalide). */
export function StatusPill({ tone = "neutral", children, className }: { tone?: StatusTone; children: ReactNode; className?: string }) {
  return (
    <span data-system-error={tone === "danger" ? "" : undefined}
      className={cx("inline-flex min-h-[32px] items-center gap-2 whitespace-nowrap rounded-full border border-line bg-surface px-3 text-sm font-medium text-ink", className)}>
      <span aria-hidden className={cx("h-2.5 w-2.5 shrink-0 rounded-full", STATUS_DOT[tone])} />
      {children}
    </span>
  );
}

export type SwatchKind = "mastered" | "next" | "unmeasured" | "hatch" | "hatch-teal" | "hatch-amber";

const SWATCH: Record<SwatchKind, string> = {
  mastered: "bg-mastered",
  next: "bg-progress",
  unmeasured: "bg-unmeasured ring-1 ring-inset ring-line",
  hatch: "hatch-sand",
  "hatch-teal": "hatch-teal",
  "hatch-amber": "hatch-amber",
};

export function Swatch({ kind, className }: { kind: SwatchKind; className?: string }) {
  return <span aria-hidden className={cx("inline-block h-3.5 w-3.5 shrink-0 rounded-[4px]", SWATCH[kind], className)} />;
}

const LEGEND_TILE: Record<SwatchKind, string> = {
  mastered: "unlocked",
  next: "next",
  unmeasured: "unknown",
  hatch: "mist",
  "hatch-teal": "mist",
  "hatch-amber": "mist",
};

/** Petite tuile du kit (V01, comme la légende des maquettes) : maîtrisé, prochaine étape, non mesuré, estimé (« dans la brume »). */
export function TileMark({ kind, size = 28, className }: { kind: SwatchKind; size?: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/kit/V01/svg/tiles/light/${LEGEND_TILE[kind]}.svg`} alt="" width={size} height={size} className={cx("shrink-0", className)} />;
}

/** Légende : « estimé » se dit une fois par écran, ici, jamais sur chaque ligne. */
export function Legend({ items, className }: { items: { kind: SwatchKind; label: ReactNode }[]; className?: string }) {
  return (
    <ul className={cx("flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-ink", className)}>
      {items.map((it, i) => (
        <li key={i} className="inline-flex items-center gap-1.5">
          <TileMark kind={it.kind} />
          {it.label}
        </li>
      ))}
    </ul>
  );
}

/** Onglets dans la page : un seul actif, souligné en navy ; le compteur vit dans une pastille. */
export function Tabs<K extends string>({
  tabs,
  active,
  onChange,
  className,
  label,
}: {
  tabs: { key: K; label: ReactNode; count?: number }[];
  active: K;
  onChange: (key: K) => void;
  className?: string;
  label?: string;
}) {
  return (
    <div role="tablist" aria-label={label} className={cx("mb-6 flex gap-1 overflow-x-auto border-b border-line", className)}>
      {tabs.map((tb) => {
        const on = tb.key === active;
        return (
          <button
            key={tb.key}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(tb.key)}
            className={cx(
              "flex min-h-[48px] items-center gap-2 whitespace-nowrap px-3.5 font-display text-[15px] transition-colors",
              on ? "font-semibold text-action shadow-[inset_0_-3px_0_var(--action)]" : "font-medium text-ink-muted hover:text-ink",
            )}
          >
            {tb.label}
            {tb.count != null && (
              <span className={cx("min-w-[22px] rounded-full px-1.5 text-center font-sans text-xs font-semibold tabular-nums",
                on ? "bg-action text-white" : "bg-unmeasured text-ink")}>{tb.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Cinq éléments, puis « Show all N ». */
export function ShowAll({
  total,
  of,
  expanded,
  onToggle,
  className,
}: {
  total: number;
  /** retours test 4 : vrai total quand la liste chargée n'en montre qu'une partie */
  of?: number;
  expanded: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const { t } = useLang();
  return (
    <Button variant="text" onClick={onToggle} className={className}>
      {expanded ? t("common.showLess") : of && of > total ? fill(t("common.showLatest"), { n: total, m: of }) : fill(t("common.showAll"), { n: total })}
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
          "relative h-8 w-[52px] shrink-0 rounded-full transition-colors",
          checked ? "bg-action" : "bg-sand-400",
        )}
      >
        <span
          className={cx(
            "absolute top-1 h-6 w-6 rounded-full bg-white transition-all",
            checked ? "start-6" : "start-1",
          )}
        />
      </button>
      <span className="text-sm text-ink">{checked ? t("common.on") : t("common.off")}</span>
    </label>
  );
}

/** Chiffres clés : une carte par chiffre (valeur en Rubik, libellé, périmètre du chiffre en détail). */
export function StatRow({ items }: { items: { value: ReactNode; label: ReactNode; sub?: ReactNode }[] }) {
  return (
    <div className="mb-5 flex flex-wrap gap-4">
      {items.map((it, i) => (
        <div key={i} className="flex-[1_1_150px] min-w-0 rounded-3xl border border-line bg-surface px-5 py-[18px]">
          <p className="font-display text-[34px] font-bold leading-10 text-ink tabular-nums">{it.value}</p>
          <p className="font-semibold text-ink">{it.label}</p>
          {it.sub && <p className="text-sm text-ink-muted">{it.sub}</p>}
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
