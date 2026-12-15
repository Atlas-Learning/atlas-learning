// Contrôles du site vitrine (npm run check), lancés en CI. Ils reprennent les règles du produit
// (CLAUDE.md, « Site vitrine ») qu'un build Next ne voit pas :
//  1. chiffres occidentaux 0-9 partout, jamais de chiffres arabes orientaux (relecture-arabe.md) ;
//  2. chaque image référencée existe dans public/, en version EN et AR quand elle suit la langue ;
//  4. les textes juridiques du site sont la copie exacte de ceux de l'app ;
//  3. aucune promesse d'efficacité chiffrée (invariant 10 : la validation est encore synthétique).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const SRC = join(ROOT, "src");
const PUBLIC = join(ROOT, "public");
const errors = [];

function files(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}
const sources = files(SRC).filter((p) => /\.(tsx?|css)$/.test(p));
const where = (p, text, idx) => `${relative(ROOT, p)}:${text.slice(0, idx).split("\n").length}`;

// 1. chiffres arabes orientaux (U+0660-0669) et persans (U+06F0-06F9)
for (const p of sources) {
  const text = readFileSync(p, "utf8");
  for (const m of text.matchAll(/[٠-٩۰-۹]+/g)) {
    errors.push(`${where(p, text, m.index)} chiffres orientaux « ${m[0]} » : écrire 0-9`);
  }
}

// 2. images : chemins littéraux, et gabarits `/dossier/nom-${ar ? "ar" : "en"}.ext`
//    (nom littéral, ou champ `img: "nom"` d'une liste de cartes du même fichier)
for (const p of sources) {
  const text = readFileSync(p, "utf8");
  const wanted = new Set();
  for (const m of text.matchAll(/["'`](\/[\w./-]+\.(?:webp|jpe?g|png|svg|ico))["'`]/g)) wanted.add(m[1]);
  for (const m of text.matchAll(/`(\/[\w/-]*?\/)([\w-]*)\$\{[^}]*\}-\$\{\s*ar\s*\?\s*"ar"\s*:\s*"en"\s*\}(\.\w+)`/g)) {
    const names = [...text.matchAll(/\bimg:\s*"([\w-]+)"/g)].map((x) => x[1]);
    if (names.length === 0) errors.push(`${where(p, text, m.index)} gabarit d'image sans champ img: "…"`);
    for (const n of names) for (const l of ["en", "ar"]) wanted.add(`${m[1]}${m[2]}${n}-${l}${m[3]}`);
  }
  for (const m of text.matchAll(/`(\/[\w/-]+)-\$\{\s*ar\s*\?\s*"ar"\s*:\s*"en"\s*\}(\.\w+)`/g)) {
    for (const l of ["en", "ar"]) wanted.add(`${m[1]}-${l}${m[2]}`);
  }
  for (const w of wanted) {
    if (!existsSync(join(PUBLIC, w))) errors.push(`${relative(ROOT, p)} image manquante : public${w}`);
  }
}

// 3. promesses d'efficacité chiffrées (« 30% faster », « improves scores by 2x »…)
const CLAIM =
  /\b\d+(?:[.,]\d+)?\s?(?:%|x|×)\s+(?:more|faster|better|higher|improvement|gain|increase|boost)|\b(?:improv\w*|increas\w*|boost\w*|rais\w*|gain\w*)\s+(?:\w+\s+){0,3}(?:by|of)\s+\d/gi;
for (const p of sources) {
  const text = readFileSync(p, "utf8");
  for (const m of text.matchAll(CLAIM)) {
    errors.push(`${where(p, text, m.index)} promesse chiffrée « ${m[0]} » : interdite tant que la validation est synthétique`);
  }
}

// 4. textes juridiques : la copie du site est identique à celle de l'app (npm run sync-legal)
const LEGAL_APP = join(ROOT, "..", "web", "content", "legal");
const LEGAL_SITE = join(SRC, "content", "legal");
if (existsSync(LEGAL_APP)) {
  for (const f of readdirSync(LEGAL_APP)) {
    const copy = join(LEGAL_SITE, f);
    if (!existsSync(copy) || readFileSync(copy, "utf8") !== readFileSync(join(LEGAL_APP, f), "utf8")) {
      errors.push(`src/content/legal/${f} diffère de web/content/legal/${f} : lancer npm run sync-legal`);
    }
  }
}

if (errors.length) {
  console.error(`check-copy : ${errors.length} problème(s)\n` + errors.map((e) => `  - ${e}`).join("\n"));
  process.exit(1);
}
console.log(`check-copy : OK (${sources.length} fichiers source)`);
