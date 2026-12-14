// Refonte G2 : dates lisibles (« 7 December 2026 »), jamais le format technique 2026-12-07.
// Chiffres occidentaux en arabe aussi, comme le reste de l'interface.
export function formatDate(iso: string | null | undefined, lang: "en" | "ar"): string {
  if (!iso) return "";
  // Une date seule (« 2026-12-07 », semaine d'un plan) se lit telle quelle ; un instant (demande,
  // quiz, check-in) se lit à l'heure locale de l'utilisateur (retours test 3 : « 13 décembre »
  // affiché pour une action faite le 14 à 00:43, heure des Émirats).
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(iso);
  // un instant sans fuseau (base SQLite de démo) est en UTC : on le dit au navigateur
  const withTz = !dateOnly && !/(Z|[+-]\d{2}:?\d{2})$/.test(iso) ? `${iso}Z` : iso;
  const d = dateOnly ? new Date(`${iso}T00:00:00Z`) : new Date(withTz);
  return d.toLocaleDateString(lang === "ar" ? "ar-u-nu-latn" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    ...(dateOnly ? { timeZone: "UTC" } : {}),
  });
}

/** Un instant de l'API (avec ou sans fuseau : sans, c'est de l'UTC) en Date du navigateur. */
export function instant(iso: string): Date {
  return new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(iso) || /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : `${iso}Z`);
}
