// Captures produit du site vitrine (04_code/site/public/product/), prises sur la démo de l'app.
// Six écrans × EN/AR, mêmes données pour les douze images. Mode d'emploi : `make site-shots`
// (04_code/site/README.md). Usage direct : node e2e/site_shots.js [dossier_png_intermédiaires]
// Prérequis : démo en cours (API + front sur 127.0.0.1:3000, OIDC_DEV_LOGIN=1), Playwright installé
// sur le poste (comme e2e/beta_pass.js), dépendances du site installées (sharp vient avec Next).
const { chromium } = require("playwright");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createRequire } = require("module");

const BASE = "http://127.0.0.1:3000";
const SITE = path.join(__dirname, "..", "site");
const OUT = path.join(SITE, "public", "product");
const TMP = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), "atlas-site-shots-"));
const sharp = createRequire(path.join(SITE, "package.json"))("sharp");

// Libellés lus dans l'i18n de l'app : un texte renommé ne casse pas le script.
const LIB = path.join(__dirname, "..", "web", "lib");
const I18N = [path.join(LIB, "i18n.ts"), ...fs.readdirSync(path.join(LIB, "i18n-screens")).map((f) => path.join(LIB, "i18n-screens", f))]
  .map((f) => fs.readFileSync(f, "utf8")).join("\n");
function label(key, lang) {
  const m = I18N.match(new RegExp(`"${key.replace(".", "\\.")}":\\s*\\{\\s*en:\\s*"([^"]*)",\\s*ar:\\s*"([^"]*)"`));
  if (!m) throw new Error(`clé i18n introuvable : ${key}`);
  return lang === "en" ? m[1] : m[2];
}

// Les six écrans. `goto` : adresse calculée après connexion (la preuve d'une boucle fermée). `width` : largeur de l'image publiée (px) ; `crop` : recadrer sous le contenu.
const SHOTS = [
  { name: "teacher-week", who: "prof@demo.atlas", viewport: [1440, 900], width: 2000, crop: true, expect: /\/teacher\/[^/]+\/week$/ },
  { name: "teacher-class", who: "prof@demo.atlas", viewport: [1100, 825], width: 1200, click: "nav.class", expect: /\/teacher\/[^/]+$/ },
  { name: "student-question", who: null, viewport: [880, 660], width: 1200, click: "stu.practice", expect: /\/student$/ },
  { name: "proof", who: "prof@demo.atlas", viewport: [1100, 825], width: 1200, crop: true, goto: proofPath, expect: /\/teacher\/[^/]+\/actions\/[^/]+\/proof$/ },
  { name: "school-overview", who: "admin@demo.atlas", viewport: [1440, 900], width: 2000, crop: true, expect: /\/admin\/[^/]+$/ },
  { name: "parent", who: "parent1@demo.atlas", viewport: [390, 844], width: 780, expect: /\/parent\/[^/]+$/ },
];

async function token(email) {
  const r = await fetch(`${BASE}/api/dev/login`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }),
  });
  const j = await r.json();
  if (!j.token) throw new Error(`connexion ${email} : ${JSON.stringify(j)} (OIDC_DEV_LOGIN=1 ?)`);
  return j.token;
}

// Preuve la plus récente de la classe de l'enseignant : sa page « avant / après ».
async function proofPath(page, tok) {
  const cls = new URL(page.url()).pathname.split("/")[2];
  const r = await fetch(`${BASE}/api/classrooms/${cls}/proofs`, { headers: { authorization: `Bearer ${tok}` } });
  const first = ((await r.json()).proofs || [])[0];
  const id = first && (first.action_id || (first.action && first.action.id) || first.id);
  if (!id) throw new Error("aucune preuve calculée dans la classe de démo");
  return `/teacher/${cls}/actions/${id}/proof`;
}

async function open(browser, email, lang, viewport) {
  const tok = await token(email);
  const ctx = await browser.newContext({ viewport: { width: viewport[0], height: viewport[1] }, deviceScaleFactor: 2 });
  await ctx.addInitScript(([t, l]) => {
    localStorage.setItem("atlas.token", t);
    localStorage.setItem("atlas.lang", l);
  }, [tok, lang]);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/`, { waitUntil: "networkidle", timeout: 120000 });
  await settled(page);
  return { ctx, page, tok };
}

// Attend la fin du chargement : la page montre d'abord sa forme en gris (composant Loading).
async function settled(page) {
  // stable = même adresse et aucun gris de chargement pendant trois contrôles de suite : en `next
  // dev`, une route compilée à la demande garde l'ancienne page à l'écran quelques secondes
  let calm = 0, last = "";
  for (let i = 0; i < 160 && calm < 4; i++) {
    await page.waitForTimeout(500);
    const busy = await page.evaluate(() => !!document.querySelector('[role="status"] .animate-pulse'));
    calm = !busy && page.url() === last ? calm + 1 : 0;
    last = page.url();
  }
}

async function clickLabel(page, key, lang) {
  const name = label(key, lang);
  await page.getByRole("button", { name, exact: true }).or(page.getByRole("link", { name, exact: true })).first().click();
  await page.waitForLoadState("networkidle");
  await settled(page);
}

// Élève dont la première question a quatre réponses (une grille 2 × 2 sans trou).
async function pickStudent(browser) {
  for (let i = 3; i <= 26; i++) {
    const email = `eleve${String(i).padStart(2, "0")}@demo.atlas`;
    const { ctx, page } = await open(browser, email, "en", [880, 660]);
    try {
      await page.goto(`${BASE}/student`, { waitUntil: "networkidle" });
      await clickLabel(page, "stu.practice", "en");
      // boutons de réponse seulement (ni « Pause » ni « Submit »)
      const choices = await page.locator('[role="radiogroup"] [role="radio"]').count();
      if (choices === 4) return email;
    } finally {
      await ctx.close();
    }
  }
  throw new Error("aucun élève de la démo n'a une première question à quatre réponses");
}

async function shoot(browser, shot, email, lang) {
  const { ctx, page, tok } = await open(browser, email, lang, shot.viewport);
  try {
    if (shot.goto) {
      await page.goto(BASE + (await shot.goto(page, tok)), { waitUntil: "networkidle" });
      await settled(page);
    }
    if (shot.name === "student-question") await page.goto(`${BASE}/student`, { waitUntil: "networkidle" });
    if (shot.click) await clickLabel(page, shot.click, lang);
    const url = new URL(page.url()).pathname;
    if (!shot.expect.test(url)) throw new Error(`${shot.name} ${lang} : page inattendue ${url}`);
    // ni survol ni focus visibles sur la capture
    await page.mouse.move(1, 1);
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.waitForTimeout(400);
    let clip;
    if (shot.crop) {
      const bottom = await page.evaluate(() =>
        Math.max(...[...document.querySelectorAll("main *")].map((e) => e.getBoundingClientRect().bottom)));
      clip = { x: 0, y: 0, width: shot.viewport[0], height: Math.min(shot.viewport[1], Math.ceil(bottom) + 40) };
    }
    const png = path.join(TMP, `${shot.name}-${lang}.png`);
    await page.screenshot({ path: png, clip });
    const webp = path.join(OUT, `${shot.name}-${lang}.webp`);
    const info = await sharp(png).resize({ width: shot.width, withoutEnlargement: true }).webp({ quality: 84 }).toFile(webp);
    console.log(`  ${path.relative(SITE, webp)}  ${info.width}×${info.height}  ${Math.round(info.size / 1024)} Ko`);
  } finally {
    await ctx.close();
  }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  try {
    const student = await pickStudent(browser); // sa session reste ouverte : EN et AR montrent la même question
    console.log(`élève retenu : ${student}`);
    for (const lang of ["en", "ar"]) {
      for (const shot of SHOTS) await shoot(browser, shot, shot.who || student, lang);
    }
  } finally {
    await browser.close();
  }
  console.log(`captures : ${OUT}\nPNG intermédiaires : ${TMP}\nÀ relire à l'œil, EN et AR, avant de committer.`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
