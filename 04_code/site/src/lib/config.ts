// Design props from Atlas Site.dc.html — accentColor / defaultLang / showGridTexture
export const ACCENT = "#C99A3F";
export const DEFAULT_LANG: "en" | "ar" = "en";
export const SHOW_GRID = true;

export const SANS = "'IBM Plex Sans', 'IBM Plex Sans Arabic', system-ui, sans-serif";
export const ARABIC = "'IBM Plex Sans Arabic', sans-serif";
export const MONO = "'IBM Plex Mono', monospace";

export const DEMO_MAILTO =
  "mailto:contact@atlaslearning.ae?subject=Atlas%20Learning%20%E2%80%94%20Demo%20request";
export const PILOT_MAILTO =
  "mailto:contact@atlaslearning.ae?subject=Atlas%20Learning%20%E2%80%94%20Pilot%20request";

// L'app (connexion des écoles). Fixée au build : NEXT_PUBLIC_APP_URL dans Netlify pour une autre
// cible (préproduction…). `lang` est relu par l'app sur /login pour garder la langue choisie ici.
export const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://app.atlaslearning.ae").replace(/\/+$/, "");
export const appLoginUrl = (lang: "en" | "ar") => `${APP_URL}/login?lang=${lang}`;
