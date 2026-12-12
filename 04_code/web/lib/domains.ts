// Refonte G2 — regroupement d'AFFICHAGE des compétences de fractions par domaine (carte de la
// classe). Couche de présentation seulement : le moteur ne connaît que le graphe (invariant 1).
// [À CLARIFIER] multi-matières (F4) : ces domaines devront venir des données, pas du code.
import type { DictKey } from "@/lib/i18n";

const DOMAIN_OF: Record<string, string> = {
  EQUAL_SHARES: "parts", HALVES_QUARTERS: "parts", NAME_FRACTION_VISUAL: "parts", UNIT_FRACTION: "parts",
  FRACTION_AS_PART: "parts", FRACTION_OF_SET: "parts", WHOLE_AS_FRACTION: "parts",
  NUMBER_LINE_PLACE: "compare", COMPARE_SAME_DENOM: "compare", COMPARE_SAME_NUM: "compare",
  COMPARE_BENCHMARK: "compare", COMPARE_DIFF_DENOM: "compare",
  EQUIVALENCE_VISUAL: "equiv", EQUIVALENCE_COMPUTE: "equiv", SIMPLIFY_FRACTION: "equiv", COMMON_DENOM: "equiv",
  ADD_SAME_NOSIMP: "addsub", ADD_SAME_SIMPLIFY: "addsub", ADD_SAME_IMPROPER: "addsub", SUB_SAME_NOSIMP: "addsub",
  SUB_SAME_SIMPLIFY: "addsub", ADD_UNLIKE_SIMPLE: "addsub", ADD_UNLIKE_LCM: "addsub", ADD_UNLIKE_FULL: "addsub",
  SUB_UNLIKE_LCM: "addsub",
  MULT_FACTS: "facts", FACTORS: "facts", LCM: "facts", GCD: "facts",
  MIXED_TO_IMPROPER: "mixed", IMPROPER_TO_MIXED: "mixed", ADD_MIXED: "mixed",
};

export const DOMAIN_ORDER = ["parts", "compare", "equiv", "addsub", "facts", "mixed", "other"] as const;
export type Domain = (typeof DOMAIN_ORDER)[number];

export function domainOf(code: string): Domain {
  const suffix = code.split(".").slice(3).join(".") || code.split(".").pop() || code;
  return (DOMAIN_OF[suffix] as Domain) ?? "other";
}

export const domainKey = (d: Domain) => `domain.${d}` as DictKey;
