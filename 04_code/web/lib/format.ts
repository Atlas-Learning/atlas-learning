// Refonte G2 : dates lisibles (« 7 December 2026 »), jamais le format technique 2026-12-07.
// Chiffres occidentaux en arabe aussi, comme le reste de l'interface.
export function formatDate(iso: string | null | undefined, lang: "en" | "ar"): string {
  if (!iso) return "";
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00Z`) : new Date(iso);
  return d.toLocaleDateString(lang === "ar" ? "ar-u-nu-latn" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}
