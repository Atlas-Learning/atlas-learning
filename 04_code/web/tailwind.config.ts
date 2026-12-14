import type { Config } from "tailwindcss";
import tokens from "./design-system/tokens.json";

/**
 * Design tokens — Atlas Learning.
 * Source unique : `design-system/tokens.json` (design system Atlas, kit V02). Les mêmes valeurs
 * sont exposées en variables CSS par `design-system/tokens.css` ; ne pas réécrire un hex ici.
 * Parti pris : crédible, calme, premium. Une couleur, un sens :
 * navy = l'action, teal = maîtrisé, ambre = prochaine étape, sable = non mesuré, hachure = estimé.
 * Pas de rouge pour une lacune (invariant 9). Mode d'emploi : docs/refonte/15-design-system.md.
 */
const RAW: Record<string, string> = {};
for (const tk of tokens.color.tokens as { name: string; value: string }[]) RAW[tk.name] = tk.value;
/** Valeur finale d'un jeton (les alias `{brand-600}` sont suivis). */
function hex(name: string): string {
  const v = RAW[name];
  const m = /^\{(.+)\}$/.exec(v ?? "");
  return m ? hex(m[1]) : v;
}
/** Une échelle (`brand`, `teal`, `gold`, `sand`) : tous les jetons `nom-<nombre>`. */
function scale(prefix: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of Object.keys(RAW)) {
    const m = new RegExp(`^${prefix}-(\\d+)$`).exec(name);
    if (m) out[m[1]] = hex(name);
  }
  return out;
}
/** Famille de matières (univers élève) : pastel de fond + ton profond pour texte et pictogramme. */
const family = (name: string) => ({ tint: hex(`${name}-tint`), deep: hex(`${name}-deep`) });
const fontSize: Record<string, [string, { lineHeight: string; fontWeight: string }]> = {};
for (const g of tokens.type.groups as { styles: { name: string; fontSize: string; lineHeight: string; fontWeight: number }[] }[]) {
  for (const st of g.styles) fontSize[st.name] = [st.fontSize, { lineHeight: st.lineHeight, fontWeight: String(st.fontWeight) }];
}

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Échelles brutes. Navy = l'action (un seul bouton plein par écran, liens, élément actif).
        brand: scale("brand"),
        // Teal = maîtrisé, débloqué (texte sur fond clair : 700).
        teal: scale("teal"),
        // Ambre = prochaine étape, en cours (texte : 700). L'or ne sert pas aux boutons.
        gold: scale("gold"),
        // Neutres chauds : fond 50, sable 100 (non mesuré), trait 200, hachure 300, détail 500, encre 800.
        sand: scale("sand"),
        // Jetons sémantiques : à préférer aux échelles dans tout nouvel écran.
        action: { DEFAULT: hex("action"), hover: hex("action-hover"), tint: hex("action-tint"), depth: hex("action-depth") },
        ground: hex("ground"),
        surface: hex("surface"),
        ink: { DEFAULT: hex("ink"), muted: hex("ink-muted") },
        line: hex("line"),
        mastered: { DEFAULT: hex("mastered"), text: hex("mastered-text"), tint: hex("mastered-tint"), depth: hex("mastered-depth") },
        progress: { DEFAULT: hex("progress"), text: hex("progress-text"), tint: hex("progress-tint"), depth: hex("progress-depth") },
        unmeasured: hex("unmeasured"),
        hatch: hex("hatch"),
        danger: hex("danger"), // erreurs SYSTÈME uniquement
        // Univers élève : la couleur dit la matière, jamais un état de maîtrise.
        sky: family("sky"),
        lilac: family("lilac"),
        rose: family("rose"),
        lime: family("lime"),
        coral: family("coral"),
        night: hex("night"),
      },
      fontFamily: {
        sans: ["var(--font-plex-sans)", "system-ui", "sans-serif"],
        ar: ["var(--font-plex-ar)", "var(--font-plex-sans)", "sans-serif"],
        // Rubik : titres de l'univers élève uniquement (classes text-play-*).
        display: ["var(--font-rubik)", "var(--font-plex-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-plex-mono)", "ui-monospace", "monospace"],
      },
      // Styles de texte du design system : text-display, text-title, text-heading, text-subheading,
      // text-action-line, text-body-large, text-body, text-small, text-caption, text-play-*.
      fontSize,
      borderRadius: {
        xl: "10px", // radius-md : blocs imbriqués dans une carte
        "2xl": "16px", // radius-lg : cartes et surfaces
        "3xl": "24px", // radius-xl : univers élève, cartes et grandes réponses
      },
      boxShadow: {
        // Surfaces plates : blanc + trait 1 px ; l'ombre ne porte pas la hiérarchie.
        card: "0 1px 2px rgba(27,26,23,0.03)",
        lift: "0 8px 30px rgba(15,34,56,0.12)",
        // Univers élève : tranche pleine de 4 px sous un bouton, sans flou (classe at-press).
        "depth-action": `0 4px 0 ${hex("action-depth")}`,
        "depth-mastered": `0 4px 0 ${hex("mastered-depth")}`,
        "depth-progress": `0 4px 0 ${hex("progress-depth")}`,
      },
    },
  },
  plugins: [],
};

export default config;
