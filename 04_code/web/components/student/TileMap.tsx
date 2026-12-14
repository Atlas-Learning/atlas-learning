"use client";

import { useLang } from "@/components/LanguageProvider";
import { dalilSrc } from "@/components/ds/Dalil";
import { cx } from "@/components/ui";
import { fill } from "@/lib/i18n";
import type { Trajectory } from "@/lib/types";
import type { StudentAge } from "./age";

/**
 * Carte en tuiles de l'accueil (maquette EleveAccueil), construite avec ce que la trajectoire de
 * l'élève donne vraiment :
 *  - teal « débloquée » : compétence maîtrisée ET mesurée (`mastered`) ;
 *  - ambre « prochaine » : compétences mesurées en cours (`closing_gaps`) et la prochaine étape
 *    (`next_step`), où se tient Dalil ;
 *  - hachurée « dans la brume » : estimée au-dessus du seuil, jamais vérifiée
 *    (`n_mastered_estimated`) — invariant 3, l'estimé n'est jamais peint comme du mesuré.
 * [À CLARIFIER] Les tuiles sable « pas explorées » de la maquette demandent le nombre total de
 * compétences de la matière, que la trajectoire ne donne pas : elles ne sont pas dessinées.
 *
 * Les tuiles sont les images du kit (`kit/V01/svg/tiles`), posées en nid d'abeille dans un SVG qui se met à
 * l'échelle. En arabe la carte se lit depuis la droite et Dalil prend son image `rtl`.
 */
type Kind = "mist" | "unlocked" | "next";
type Tile = { kind: Kind; label: string; current?: boolean };

const S = 132; // côté de l'image d'une tuile (maquette)
const DX = 86; // pas horizontal
const DY = 74; // pas vertical
const TOP = 34; // place pour Dalil au-dessus de la première rangée

export function tilesOf(tr: Trajectory, lang: "en" | "ar", mistLabel: string): Tile[] {
  const lbl = (x: { label_en: string; label_ar: string }) => (lang === "ar" ? x.label_ar : x.label_en);
  const next = tr.next_step;
  const nextEn = next?.skill_label_en;
  const tiles: Tile[] = [];
  for (let i = 0; i < (tr.n_mastered_estimated ?? 0); i++) tiles.push({ kind: "mist", label: mistLabel });
  for (const m of tr.mastered) tiles.push({ kind: "unlocked", label: lbl(m) });
  for (const g of tr.closing_gaps) if (g.label_en !== nextEn) tiles.push({ kind: "next", label: lbl(g) });
  if (next) tiles.push({ kind: "next", label: lang === "ar" ? next.skill_label_ar : next.skill_label_en, current: true });
  return tiles;
}

/** Rangées en nid d'abeille : elles alternent `cols - 1` et `cols` tuiles ; la dernière, incomplète,
 * est centrée sur la trame. */
function layout(n: number) {
  const cols = n <= 4 ? 2 : n <= 7 ? 3 : n <= 12 ? 4 : n <= 19 ? 5 : n <= 30 ? 6 : 7;
  const pos: { x: number; y: number }[] = [];
  let row = 0;
  let left = n;
  while (left > 0) {
    const cap = row % 2 === 0 ? cols - 1 : cols;
    const k = Math.min(cap, left);
    const start = Math.floor((cap - k) / 2);
    const offset = row % 2 === 0 ? DX / 2 : 0;
    for (let i = 0; i < k; i++) pos.push({ x: offset + (start + i) * DX, y: TOP + row * DY });
    left -= k;
    row++;
  }
  return { pos, width: (cols - 1) * DX + S, height: TOP + (row - 1) * DY + S };
}

export function TileMap({ trajectory, age = "middle", className }: { trajectory: Trajectory; age?: StudentAge; className?: string }) {
  const { t, lang, dir } = useLang();
  const tiles = tilesOf(trajectory, lang, t("ds.tile.mist"));
  if (tiles.length === 0) return null;
  const { pos, width, height } = layout(tiles.length);
  const x = (v: number, w: number) => (dir === "rtl" ? width - v - w : v);
  const count = (k: Kind) => tiles.filter((ti) => ti.kind === k).length;
  const cur = tiles.findIndex((ti) => ti.current);
  const aria = fill(t("stu.map.aria"), { n: tiles.length, a: count("unlocked"), b: count("next"), c: count("mist") });
  return (
    <svg viewBox={`0 0 ${width} ${height + (cur >= 0 && age !== "senior" ? 20 : 0)}`} role="img" aria-label={aria} className={cx("h-full w-full", className)} preserveAspectRatio="xMidYMid meet">
      {tiles.map((ti, i) => (
        <image key={i} href={`/kit/V01/svg/tiles/light/${ti.kind}.svg`} x={x(pos[i].x, S)} y={pos[i].y} width={S} height={S}>
          <title>{ti.label}</title>
        </image>
      ))}
      {/* Dalil se tient sur la prochaine tuile. Au lycée, aucun personnage : le repère blanc suffit. */}
      {cur >= 0 && age !== "senior" && (
        <image href={dalilSrc("hello", { dir, age: age === "young" ? "young" : "middle" })}
          // retours test 5 : Dalil se tient au pied de la tuile (la dernière de la carte), sous son repère
          x={x(pos[cur].x + 30, 72)} y={pos[cur].y + 78} width={72} height={72} />
      )}
    </svg>
  );
}

/** Légende : les trois états que la carte montre. « Estimé » se dit ici, une fois. */
export function TileLegend({ className }: { className?: string }) {
  const { t } = useLang();
  const items: { kind: Kind; label: string }[] = [
    { kind: "unlocked", label: t("ds.tile.unlocked") },
    { kind: "next", label: t("ds.tile.next") },
    { kind: "mist", label: t("ds.tile.mist") },
  ];
  return (
    <ul className={cx("flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-ink-muted", className)}>
      {items.map((it) => (
        <li key={it.kind} className="flex items-center gap-1.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/kit/V01/svg/tiles/light/${it.kind}.svg`} alt="" width={30} height={30} />
          {it.label}
        </li>
      ))}
    </ul>
  );
}
