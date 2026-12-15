// Palette et polices du site : les valeurs de la charte v3 de l'app (kit V02), recopiées ici car
// le site n'importe rien de `web/` (projet indépendant). Une couleur de matière ou de fond ne dit
// jamais un état ; aucun rouge, aucun teal ni ambre pour autre chose que la maîtrise.
export const C = {
  ground: "#f5f3ee", surface: "#ffffff", ink: "#1b1a17", body: "#34322e", muted: "#5c5852", line: "#e0dcd3",
  action: "#1f3f77", actionDeep: "#152b53", actionEdge: "#b3c3e0", night: "#0e1d38", nightText: "#dfe6f3", nightMuted: "#8aa2cc",
  sky: "#d6ecfa", skyDeep: "#1f5f8f", sand: "#fcf3e3", sandDeep: "#7a4b00", lilac: "#e7dbf7", lilacDeep: "#5d3f9c", mint: "#e9f6f4",
} as const;

export const DEFAULT_LANG: "en" | "ar" = "en";
export const SANS = "var(--font-sans), var(--font-arabic), system-ui, sans-serif";
export const DISPLAY = "var(--font-display), var(--font-arabic), var(--font-sans), system-ui, sans-serif";

export const CONTACT = "contact@atlaslearning.ae";
export const DEMO_MAILTO = `mailto:${CONTACT}?subject=Atlas%20Learning%20%E2%80%94%20School%20demo`;
/** Page « Book a school demo » (L3). */
export const DEMO_URL = "/demo";
/** Visite en images (L4). */
export const TOUR_URL = "/tour";
// Lien de l'événement Calendly. Autre événement : variable du dépôt NEXT_PUBLIC_CALENDLY_URL, lue au build.
// Seule une adresse https://calendly.com/… est acceptée ; sans elle, la page propose l'e-mail.
// L'événement dure 30 minutes et la page en annonce 20 : marge voulue (décision du 2026-12-14).
const CAL = (process.env.NEXT_PUBLIC_CALENDLY_URL || "https://calendly.com/nassimboughazi/30min").trim();
export const CALENDLY_URL = /^https:\/\/calendly\.com\/[\w./-]+(\?[\w=&%.-]*)?$/.test(CAL) ? CAL : "";

// L'app. Fixée au build : NEXT_PUBLIC_APP_URL dans Netlify pour une autre cible (préproduction…).
// `lang` est relu par l'app pour garder la langue choisie ici.
export const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://app.atlaslearning.ae").replace(/\/+$/, "");
export const appLoginUrl = (lang: "en" | "ar") => `${APP_URL}/login?lang=${lang}`;
/** Entrée des élèves : par carte ; l'écran renvoie aussi vers le compte de l'école. */
export const appStudentUrl = (lang: "en" | "ar") => `${APP_URL}/enter?lang=${lang}`;
/** Inscription libre d'un enseignant (offre Atlas One). */
export const appSignupUrl = (lang: "en" | "ar") => `${APP_URL}/signup?lang=${lang}`;
