import { fill, type DictKey } from "@/lib/i18n";

/** « Grade 4 », et « KG » pour la maternelle (niveau 0) au lieu de « Grade 0 » (retours test 2). */
export function gradeLabel(t: (k: DictKey) => string, g: number | null | undefined): string {
  if (g == null) return "";
  return g === 0 ? t("banks.grade.kg") : fill(t("profile.grade"), { g });
}
