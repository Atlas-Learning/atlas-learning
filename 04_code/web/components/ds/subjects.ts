/**
 * Les quatorze matières (codes de `data/subjects/<CODE>.json`) rangées en cinq familles de couleur.
 * Une famille a un pastel (`tint`, fond de tuile ou d'insigne) et un ton profond (`deep`, texte et
 * pictogramme). Ces couleurs disent la matière, jamais un état : teal et ambre restent réservés à
 * la maîtrise. Une matière se reconnaît à son pictogramme d'abord, à la couleur ensuite.
 */
export type SubjectFamily = "sky" | "lilac" | "rose" | "lime" | "coral";

export const SUBJECT_STYLE: Record<string, { family: SubjectFamily; icon: string; kit: string }> = {
  MATH: { family: "sky", icon: "math", kit: "math" },
  ICT: { family: "sky", icon: "technology", kit: "technology" },
  SCI: { family: "lilac", icon: "science", kit: "science" },
  BIO: { family: "lilac", icon: "biology", kit: "biology" },
  CHE: { family: "lilac", icon: "chemistry", kit: "chemistry" },
  PHY: { family: "lilac", icon: "physics", kit: "physics" },
  HSC: { family: "lilac", icon: "health", kit: "health" },
  ARA: { family: "rose", icon: "arabic", kit: "arabic" },
  ENG: { family: "rose", icon: "english", kit: "english" },
  SOC: { family: "lime", icon: "social", kit: "social" },
  ISL: { family: "lime", icon: "islamic", kit: "islamic" },
  BUS: { family: "lime", icon: "business", kit: "business" },
  ART: { family: "coral", icon: "arts", kit: "arts" },
  PE: { family: "coral", icon: "sport", kit: "sport" },
};

/** Classes Tailwind complètes (jamais construites par concaténation : le JIT doit les voir). */
export const FAMILY_CLASS: Record<SubjectFamily, { bg: string; text: string }> = {
  sky: { bg: "bg-sky-tint", text: "text-sky-deep" },
  lilac: { bg: "bg-lilac-tint", text: "text-lilac-deep" },
  rose: { bg: "bg-rose-tint", text: "text-rose-deep" },
  lime: { bg: "bg-lime-tint", text: "text-lime-deep" },
  coral: { bg: "bg-coral-tint", text: "text-coral-deep" },
};

export function subjectStyle(code: string) {
  return SUBJECT_STYLE[code] ?? SUBJECT_STYLE.MATH;
}

/**
 * Chemin d'une image du kit (`public/kit/`). Les images existent en clair et en `night`, et déjà
 * retournées pour l'arabe : choisir la variante, ne jamais retourner une image `rtl` une seconde fois.
 */
export function kitAsset(path: string, opts: { theme?: "light" | "night"; dir?: "ltr" | "rtl" } = {}) {
  return `/kit/${path.replace("{theme}", opts.theme ?? "light").replace("{dir}", opts.dir ?? "ltr")}`;
}
