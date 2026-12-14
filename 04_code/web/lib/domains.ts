// Refonte G2 — regroupement d'AFFICHAGE des compétences de fractions par domaine (carte de la
// classe). Couche de présentation seulement : le moteur ne connaît que le graphe (invariant 1).
// Les banques de matières donnent leur propre domaine (`domainFor`).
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

/** Retours test 3 : domaine d'une compétence pour la carte de la classe — celui de la banque
 * quand l'API le donne (« algorithms »), sinon le regroupement des fractions ci-dessus. */
export function domainFor(c: { code: string; domain?: string | null }): string {
  return c.domain ? `bank:${c.code.split(".")[0]}:${c.domain}` : domainOf(c.code);
}

/** Libellé d'un domaine (fractions ou banque), jamais une clé brute. */
export function domainLabel(t: (k: DictKey) => string, d: string, has: (k: string) => boolean): string {
  if (!d.startsWith("bank:")) return t(domainKey(d as Domain));
  const [, subject, domain] = d.split(":");
  for (const k of [`banks.domain.${subject}.${domain}`, `banks.domain.${domain}`]) if (has(k)) return t(k as DictKey);
  return domain.replace(/_/g, " ").replace(/^./, (m) => m.toUpperCase());
}
