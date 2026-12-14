import { fill, type DictKey } from "@/lib/i18n";
import type { SchoolItemCheck } from "@/lib/types";

// Texte d'un contrôle automatique d'exercice (formulaire E7 et chaîne de dépôt I3).
export function checkText(c: SchoolItemCheck, t: (k: DictKey) => string): string {
  const d = c.detail ?? "";
  if (c.key === "answer_computed" || c.key === "mcq_single_correct") {
    const detail = c.key === "answer_computed" ? d.split(": ").pop() ?? d : d;
    return fill(t(`builder.check.${c.key}.${c.status}` as DictKey), { d: detail });
  }
  if (c.key === "required") {
    // retours test 3 : dire précisément ce qui manque
    if (d.startsWith("answer")) return t("builder.missing.answer");
    if (d.startsWith("question")) return t("builder.check.required.stem");
  }
  if (c.key === "arabic") return t(`builder.check.arabic.${c.detail === "provided" ? "provided" : "missing"}` as DictKey);
  return t(`builder.check.${c.key}` as DictKey);
}
