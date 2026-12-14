#!/usr/bin/env node
// Capture d'un écran de l'app pour un persona de la démo (make demo-up, ou API + front lancés).
//   node e2e/shot.js --as prof@demo.atlas --path /teacher/lessons --out /tmp/x.png
// Options : --lang en|ar (défaut en) · --size 1280x900 · --full (page entière) · --me (affiche /me :
// classes, écoles, élève) · --click "Texte" (répétable : clique un bouton, lien ou onglet par son
// nom, dans l'ordre) · --wait 1500 (ms après chargement) · --public (sans connexion) ·
// --reduced (mouvement réduit). `--path /` suit la redirection vers l'accueil du rôle.
// Affiche l'adresse finale et les erreurs de console : une capture sans erreur n'est pas une preuve
// que l'écran est juste, il faut la regarder.
const { chromium } = require("playwright");

const BASE = process.env.SHOT_BASE || "http://localhost:3000";
const API = process.env.SHOT_API || "http://localhost:8000";
const args = process.argv.slice(2);
const opt = { lang: "en", size: "1280x900", clicks: [], wait: 1200, path: "/" };
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--as") opt.as = args[++i];
  else if (a === "--path") opt.path = args[++i];
  else if (a === "--out") opt.out = args[++i];
  else if (a === "--lang") opt.lang = args[++i];
  else if (a === "--size") opt.size = args[++i];
  else if (a === "--wait") opt.wait = Number(args[++i]);
  else if (a === "--click") opt.clicks.push(args[++i]);
  else if (a === "--full") opt.full = true;
  else if (a === "--me") opt.me = true;
  else if (a === "--public") opt.public = true;
  else if (a === "--reduced") opt.reduced = true;
}

(async () => {
  let token = null;
  if (!opt.public) {
    if (!opt.as) throw new Error("--as <email> ou --public");
    const r = await fetch(`${API}/dev/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: opt.as }) });
    const j = await r.json();
    token = j.token || j.access_token;
    if (!token) throw new Error(`connexion ${opt.as} : ${JSON.stringify(j)}`);
    if (opt.me) {
      const me = await (await fetch(`${API}/me`, { headers: { authorization: `Bearer ${token}` } })).json();
      console.log(JSON.stringify(me, null, 1));
    }
  }
  if (!opt.out) return;
  const [w, h] = opt.size.split("x").map(Number);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: opt.reduced ? "reduce" : "no-preference" });
  await ctx.addInitScript(([t, l]) => {
    if (t) localStorage.setItem("atlas.token", t);
    localStorage.setItem("atlas.lang", l);
  }, [token, opt.lang]);
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 300)); });
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
  await page.goto(BASE + opt.path, { waitUntil: "networkidle", timeout: 120000 });
  await page.waitForTimeout(opt.wait);
  for (const name of opt.clicks) {
    const loc = page.getByRole("button", { name, exact: true }).or(page.getByRole("link", { name, exact: true }))
      .or(page.getByRole("tab", { name, exact: true })).or(page.getByRole("radio", { name, exact: true })).or(page.getByText(name, { exact: true }));
    await loc.first().click({ timeout: 15000 });
    await page.waitForLoadState("networkidle").catch(() => undefined);
    await page.waitForTimeout(opt.wait);
  }
  await page.screenshot({ path: opt.out, fullPage: !!opt.full });
  console.log("url:", page.url());
  console.log(errors.length ? "erreurs console:\n" + errors.join("\n") : "aucune erreur console");
  await browser.close();
})().catch((e) => { console.error(String(e)); process.exit(1); });
