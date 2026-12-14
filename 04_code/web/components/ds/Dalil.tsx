"use client";

import { useLang } from "@/components/LanguageProvider";

/**
 * Dalil (دليل), le guide. Toujours détouré, posé sur le fond de la page, en `img` (jamais un SVG
 * collé : identifiants en double). Un seul par écran adulte, à côté du titre. Au lycée, aucun
 * personnage en séance. Les images existent en clair et en nuit, et déjà retournées pour l'arabe :
 * on choisit la variante, on ne retourne jamais une image `rtl` une seconde fois.
 */
const EXPRESSIONS = ["bye", "celebrate", "curious", "encourage", "focus", "hello", "joy", "listen", "neutral", "notYet", "proud", "rest", "surprise", "think"] as const;
const POSES = ["flag", "holdTile", "jump", "present", "read", "sit", "walk", "welcomeBack"] as const;
const ADULT = ["plan", "proof", "letter", "shield", "report", "tools"] as const;

export type DalilPose = (typeof EXPRESSIONS)[number] | (typeof POSES)[number] | (typeof ADULT)[number];

export function dalilSrc(pose: DalilPose, opts: { dir: "ltr" | "rtl"; theme?: "light" | "night"; age?: "young" | "middle" }) {
  const theme = opts.theme ?? "light";
  const age = opts.age ?? "middle";
  if ((ADULT as readonly string[]).includes(pose)) return `/kit/V02/A4/${theme}/${opts.dir}/middle/${pose}.svg`;
  if ((POSES as readonly string[]).includes(pose)) return `/kit/V02/A3/${theme}/${opts.dir}/${age}/${pose}.svg`;
  return `/kit/V01/svg/guide/${theme}/${opts.dir}/${age}/${pose}.svg`;
}

export function Dalil({ pose = "hello", size = 96, theme, age, className }: {
  pose?: DalilPose; size?: number; theme?: "light" | "night"; age?: "young" | "middle"; className?: string;
}) {
  const { dir } = useLang();
  // Image décorative : le titre voisin porte le message.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={dalilSrc(pose, { dir, theme, age })} alt="" width={size} height={size} className={["shrink-0", className].filter(Boolean).join(" ")} />;
}
