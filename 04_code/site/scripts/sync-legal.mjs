// Copie les textes juridiques de l'app (web/content/legal/) dans le site (src/content/legal/).
// Le site n'importe rien de `web/` : il garde sa copie, à l'identique. `npm run sync-legal` après
// chaque changement des textes ; `npm run check` refuse une copie qui a divergé.
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const FROM = join(ROOT, "..", "web", "content", "legal");
const TO = join(ROOT, "src", "content", "legal");
mkdirSync(TO, { recursive: true });
for (const f of readdirSync(FROM)) {
  copyFileSync(join(FROM, f), join(TO, f));
  console.log(`  ${f}`);
}
console.log("textes juridiques copiés dans src/content/legal/");
