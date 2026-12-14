import { KIT, SHAPES, type Shape } from "./icon-data";

/**
 * Icône du design system Atlas : un seul langage, 165 dessins (interface, matières, domaines
 * nommés `matière-domaine`). Grille de 24, trait de 2, couleur du texte voisin (`currentColor`).
 *
 * Une icône ne porte jamais seule une information : un mot l'accompagne, ou `label` la nomme.
 * Les icônes qui indiquent un sens (flèches, chevrons, déconnexion) se retournent en arabe.
 */
export const ICON_NAMES: string[] = [...Object.keys(SHAPES), ...Object.keys(KIT)];

/** Dessins directionnels : retournés en RTL par la classe `rtl-flip` (globals.css). */
const DIRECTIONAL = new Set(["chevron-right", "chevron-left", "arrow-right", "logout"]);

function shape(s: Shape, i: number) {
  switch (s[0]) {
    case "path":
      return <path key={i} d={s[1]} />;
    case "circle":
      return <circle key={i} cx={s[1][0]} cy={s[1][1]} r={s[1][2]} />;
    case "ellipse":
      return (
        <ellipse key={i} cx={s[1][0]} cy={s[1][1]} rx={s[1][2]} ry={s[1][3]}
          transform={`rotate(${s[1][4]} ${s[1][0]} ${s[1][1]})`} />
      );
    case "text":
      return (
        <text key={i} x={s[1][0]} y={s[1][1]} fontSize={s[1][2]} fontWeight={700} textAnchor="middle"
          fill="currentColor" stroke="none">{s[1][3]}</text>
      );
    default:
      return <circle key={i} cx={s[1][0]} cy={s[1][1]} r={s[1][2]} fill="currentColor" stroke="none" />;
  }
}

export function Icon({
  name,
  size = 20,
  label,
  className,
}: {
  name: string;
  size?: number;
  /** Nom lisible quand l'icône est seule ; sans `label`, elle est décorative. */
  label?: string;
  className?: string;
}) {
  const cls = [DIRECTIONAL.has(name) ? "rtl-flip" : "", "shrink-0", className].filter(Boolean).join(" ");
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className: cls,
    ...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true }),
  };
  const kit = KIT[name];
  // Contenu statique livré avec le kit (aucune donnée d'utilisateur).
  if (kit) return <svg {...common} dangerouslySetInnerHTML={{ __html: kit }} />;
  return <svg {...common}>{(SHAPES[name] ?? []).map(shape)}</svg>;
}
