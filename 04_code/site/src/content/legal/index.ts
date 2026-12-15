// Textes juridiques : mentions légales, CGU, CGV, confidentialité. L'original est français ;
// l'anglais et l'arabe sont des traductions de courtoisie, à faire relire avec l'original.
export type LegalDocKey = "notice" | "terms" | "sales" | "privacy";
export type LegalDocs = Record<LegalDocKey, string>;
export type LegalLang = "fr" | "en" | "ar";

export const LEGAL_VERSION = "2026-12-14";      // même valeur que TERMS_VERSION côté serveur
export const LEGAL_DOCS: LegalDocKey[] = ["terms", "sales", "privacy", "notice"];

export async function loadLegal(lang: LegalLang): Promise<LegalDocs> {
  if (lang === "fr") return (await import("./fr")).FR;
  if (lang === "ar") return (await import("./ar")).AR;
  return (await import("./en")).EN;
}
