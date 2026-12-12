import type { Config } from "tailwindcss";

/**
 * Design tokens — Atlas Learning.
 * Parti pris (Brief §5) : crédible, calme, premium. Bleu profond/teal (institution),
 * accent ambre/or (accomplissement, résonance GCC), neutres chauds, généreux en clair.
 * Sémantiques : vert = maîtrisé, ambre = en cours, gris = non mesuré. Pas de rouge pour les lacunes.
 */
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Refonte G1 — « Règles d'interface » (docs/refonte/maquettes/v2) : une couleur, un sens.
        // Navy = l'action (un seul bouton plein par écran, liens, élément actif).
        brand: {
          50: "#eef2f9",
          100: "#d9e1f0",
          200: "#b3c3e0",
          300: "#8aa2cc",
          400: "#4f6fa6",
          500: "#2f528f",
          600: "#1f3f77",
          700: "#1a3566",
          800: "#152b53",
          900: "#0e1d38",
        },
        // Teal = maîtrisé, débloqué (texte sur fond clair : 700).
        teal: {
          50: "#e9f6f4",
          100: "#cfece7",
          300: "#86cbc1",
          500: "#2a9d8f",
          600: "#22857a",
          700: "#17665d",
        },
        // Ambre = prochaine étape, en cours (texte : 700). L'or ne sert plus aux boutons.
        gold: {
          50: "#fcf3e3",
          100: "#f8e3bf",
          200: "#f1cb85",
          300: "#e8b35a",
          400: "#e09a2b",
          500: "#c4821c",
          600: "#9c6410",
          700: "#7a4b00",
        },
        // Neutres : fond #F5F3EE, sable #E6E1D7 (non mesuré, piste des barres), trait #E0DCD3,
        // hachure #BDB5A6, gris #5C5852 (détail, désactivé), encre #1B1A17 (texte).
        sand: {
          25: "#faf9f6",
          50: "#f5f3ee",
          100: "#e6e1d7",
          200: "#e0dcd3",
          300: "#bdb5a6",
          400: "#8f887c",
          500: "#5c5852",
          600: "#4a4742",
          700: "#34322e",
          800: "#1b1a17",
          900: "#12110f",
        },
        // Sémantiques de maîtrise (pas de rouge pour une lacune).
        mastered: "#2a9d8f",
        progress: "#e09a2b",
        unmeasured: "#e6e1d7",
        hatch: "#bdb5a6",
        danger: "#b4452f", // erreurs SYSTÈME uniquement
      },
      fontFamily: {
        sans: ["var(--font-plex-sans)", "system-ui", "sans-serif"],
        ar: ["var(--font-plex-ar)", "var(--font-plex-sans)", "sans-serif"],
      },
      borderRadius: {
        xl: "10px",
        "2xl": "16px",
      },
      boxShadow: {
        // Surfaces plates : blanc + trait 1 px ; l'ombre ne porte plus la hiérarchie.
        card: "0 1px 2px rgba(27,26,23,0.03)",
        lift: "0 8px 30px rgba(15,34,56,0.12)",
      },
    },
  },
  plugins: [],
};

export default config;
