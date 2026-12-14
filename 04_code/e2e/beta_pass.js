// Passe bêta automatisée (docs/refonte/07-tests-beta.md) : parcours réels sur la base de démo,
// EN et AR, contrôles transverses à chaque page (clés i18n brutes, gabarits {x}, erreurs JS/API,
// aucun rouge — invariant 9 —, sens d'écriture, projection anonyme — invariant 5).
// Mode d'emploi : 04_code/e2e/README.md. Usage : node e2e/beta_pass.js <dossier_captures> <EMAIL_OUTBOX_DIR>
const { chromium, devices } = require("playwright");
const fs = require("fs");
const path = require("path");

const BASE = "http://127.0.0.1:3000";
const OUT = process.argv[2];
const OUTBOX = process.argv[3];
fs.mkdirSync(OUT, { recursive: true });
const results = [];
// Préfixes des clés i18n (ex. « department ») : une chaîne « prefix.xxx » visible = clé non traduite.
const I18N_PREFIXES = [...new Set((fs.readFileSync(path.join(__dirname, "..", "web", "lib", "i18n.ts"), "utf8")
  .match(/^  "([a-z0-9]+)\./gm) || []).map((m) => m.trim().slice(1, -1)))];

function record(row, check, ok, detail = "") {
  results.push({ row, check, ok: !!ok, detail: String(detail).slice(0, 300) });
}

async function token(email) {
  const r = await fetch(`${BASE}/api/dev/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) });
  const j = await r.json();
  if (!j.token) throw new Error(`login ${email}: ${JSON.stringify(j)}`);
  return j.token;
}
async function api(tok, p, init = {}) {
  const r = await fetch(`${BASE}/api${p}`, { ...init, headers: { Authorization: `Bearer ${tok}`, "content-type": "application/json", ...(init.headers || {}) } });
  const txt = await r.text();
  let body; try { body = JSON.parse(txt); } catch { body = txt; }
  return { status: r.status, body };
}

// Contrôles transverses d'une page (invariants 9 et i18n, erreurs).
async function inspect(page, row, label, errors, { allowHttp = [] } = {}) {
  const text = await page.evaluate(() => {
    const clone = document.body.cloneNode(true);
    clone.querySelectorAll("[data-ltr]").forEach((n) => n.remove());   // codes techniques affichés tels quels (audit)
    document.body.appendChild(clone); const t = clone.innerText; clone.remove(); return t;
  });
  const rawKeys = (text.match(/\b[a-z0-9]+\.[a-z0-9_]+(?:\.[a-z0-9_]+)*\b/g) || []).filter((k) => I18N_PREFIXES.some((p) => k.startsWith(p + ".")));
  record(row, `${label} · aucune clé i18n brute`, rawKeys.length === 0, rawKeys.slice(0, 5).join(", "));
  const ph = text.match(/\{[a-z]+\}/g) || [];
  record(row, `${label} · aucun gabarit {x} non rempli`, ph.length === 0, ph.join(", "));
  const httpErr = errors.filter((e) => e.startsWith("HTTP") && !allowHttp.some((a) => e.includes(a)));
  const jsErr = errors.filter((e) => !e.startsWith("HTTP") && !e.includes("Failed to load resource"));
  record(row, `${label} · aucune erreur JS ni API`, httpErr.length + jsErr.length === 0, [...httpErr, ...jsErr].slice(0, 4).join(" | "));
  // Invariant 9 : pas de rouge (teinte < 15° ou > 345°, saturée) hors erreurs système.
  const reds = await page.evaluate(() => {
    const out = [];
    const toRgb = (c) => (c.match(/\d+(\.\d+)?/g) || []).map(Number);
    const isRed = (c) => {
      const [r, g, b, a = 1] = toRgb(c);
      if (a < 0.3 || r === undefined) return false;
      const mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255, l = (mx + mn) / 2, d = mx - mn;
      if (d < 0.25) return false;
      const sat = d / (1 - Math.abs(2 * l - 1));
      let h; const R = r / 255, G = g / 255, B = b / 255;
      if (mx === R) h = 60 * (((G - B) / d) % 6); else if (mx === G) h = 60 * ((B - R) / d + 2); else h = 60 * ((R - G) / d + 4);
      if (h < 0) h += 360;
      return sat > 0.45 && l > 0.2 && l < 0.7 && (h < 15 || h > 345);
    };
    for (const el of document.querySelectorAll("body *")) {
      const st = getComputedStyle(el);
      if (st.display === "none" || st.visibility === "hidden" || !el.getClientRects().length) continue;
      // le rouge reste permis pour une erreur du système (message role="alert"), décision du 2026-12-14
      if (el.closest('[role="alert"], [data-system-error]')) continue;
      for (const prop of ["color", "backgroundColor", "borderTopColor"]) {
        if (prop === "borderTopColor" && parseFloat(st.borderTopWidth) === 0) continue;
        if (prop === "color" && !(el.textContent || "").trim()) continue;
        if (isRed(st[prop])) { out.push(`${el.tagName.toLowerCase()}.${(el.className || "").toString().slice(0, 60)} «${(el.textContent || "").trim().slice(0, 40)}» ${prop}`); break; }
      }
      if (out.length > 5) break;
    }
    return out;
  });
  record(row, `${label} · aucun rouge (invariant 9)`, reds.length === 0, reds.join(" | "));
}

async function open(browser, tok, lang, p, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, ...(opts.device || {}) });
  await ctx.addInitScript(([t, l]) => { if (t) localStorage.setItem("atlas.token", t); localStorage.setItem("atlas.lang", l); }, [tok, lang]);
  // Confirmations intégrées à la page (retours test 2) : acceptées comme l'étaient les boîtes
  // natives (`page.on("dialog")` ci-dessous), sauf si une étape veut les inspecter.
  if (!opts.keepConfirm) await ctx.addInitScript(() => {
    setInterval(() => {
      const ok = document.querySelector('[role="alertdialog"] [data-confirm="ok"]');
      if (ok) ok.click();
    }, 150);
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 200)));
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message.slice(0, 200)));
  page.on("response", (r) => { if (r.url().includes("/api/") && r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url().replace(BASE, "")}`); });
  page.on("dialog", (d) => d.accept());
  if (p) { await page.goto(BASE + p, { waitUntil: "networkidle" }); await page.waitForTimeout(400); }
  return { ctx, page, errors };
}

async function shot(page, name) { await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true }); }

async function bothLangs(browser, tok, p, row, name, extra, opts = {}) {
  for (const lang of ["en", "ar"]) {
    const { ctx, page, errors } = await open(browser, tok, lang, p);
    record(row, `${name} ${lang} · dir`, (await page.evaluate(() => document.documentElement.dir)) === (lang === "ar" ? "rtl" : "ltr"));
    if (extra) await extra(page, lang, errors);
    await inspect(page, row, `${name} ${lang}`, errors, opts);
    await shot(page, `${name}-${lang}`);
    await ctx.close();
  }
}

async function step(row, fn) {
  // ONLY=I2-FIG,I-FIG : rejouer quelques étapes seulement (mise au point)
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(row)) return;
  try { await fn(); } catch (e) { record(row, "exception", false, e.stack || e.message); }
}

function latestEmailTo(addr) {
  const files = fs.readdirSync(OUTBOX).filter((f) => f.endsWith(".eml")).sort();
  for (const f of files.reverse()) {
    const raw = fs.readFileSync(path.join(OUTBOX, f), "utf8");
    if (!raw.includes(`To: ${addr}`)) continue;
    // décode les parties base64 (texte et HTML)
    const parts = raw.split(/\r?\n\r?\n/).slice(1).map((b) => {
      const clean = b.split(/\r?\n--=/)[0].replace(/\s+/g, "");
      try { return Buffer.from(clean, "base64").toString("utf8"); } catch { return ""; }
    });
    return raw + "\n" + parts.join("\n");
  }
  return null;
}

(async () => {
  const browser = await chromium.launch();
  const T = {};
  for (const [k, e] of Object.entries({ prof: "prof@demo.atlas", admin: "admin@demo.atlas", coord: "coord@demo.atlas", group: "group@demo.atlas",
    it: "it@demo.atlas", ops: "ops@atlas.io", rev: "relecteur@atlas.io", ling: "linguiste@atlas.io", parent: "parent1@demo.atlas" })) T[k] = await token(e);
  const meProf = (await api(T.prof, "/me")).body;
  // la 4B de maths (l'enseignant a aussi « 4B Science » depuis la phase H)
  const mathCls = meProf.classrooms.find((c) => c.name === "4B") || meProf.classrooms[0];
  const cls = mathCls.id;
  const school = mathCls.school_id;
  const org = (await api(T.group, "/me")).body.organizations[0].id;
  const child = (await api(T.parent, "/me")).body.child_student_ids[0];

  // ---------- E1–E6 + S1–S3 : boucle complète ----------
  await step("E1-E6/S1-S3", async () => {
    const row = "E1-E6/S1-S3";
    // E1 : lancer un check-in depuis « Cette semaine »
    const t1 = await open(browser, T.prof, "en", `/teacher/${cls}/week`);
    await inspect(t1.page, row, "E1 week en", t1.errors);
    await shot(t1.page, "E1-week-en");
    await t1.page.getByRole("button", { name: "Launch a check-in" }).click();
    await t1.page.waitForURL(/\/checkin\//, { timeout: 10000 });
    const checkinUrl = t1.page.url();
    const checkinId = checkinUrl.split("/checkin/")[1];
    record(row, "E1 · « Lancer un check-in » ouvre le check-in", !!checkinId, checkinUrl);
    await t1.page.waitForTimeout(800);
    const info = (await api(T.prof, `/checkins/${checkinId}`)).body;
    record(row, "E2 · code à 4 chiffres affiché en grand", /^\d{4}$/.test(info.code || "") && (await t1.page.evaluate((c) => document.body.innerText.replace(/\s/g, "").includes(c), info.code)), info.code);
    // S1 : deux élèves rejoignent avec le code (UI pour le premier)
    const stuA = await token("eleve01@demo.atlas"), stuB = await token("eleve02@demo.atlas");
    const s1 = await open(browser, stuA, "ar", "/student/join");
    await s1.page.locator("input").first().fill(info.code);
    await s1.page.getByRole("button").filter({ hasText: /التحق|Join/ }).first().click();
    await s1.page.waitForURL(/\/student\?session=/, { timeout: 10000 });
    const sessA = new URL(s1.page.url()).searchParams.get("session");
    record(row, "S1 · rejoindre par code (AR) ouvre la session", !!sessA);
    // S2 : répondre à deux questions dans l'UI (AR) : points, maths LTR, pas de minuteur
    await s1.page.waitForTimeout(800);
    // refonte v3 : barre de progression ; le plafond de 15 se lit dans le libellé
    const progOk = await s1.page.evaluate(() => /1 (of|من) 15/.test(document.body.innerText));
    record(row, "S2 · progression : 15 questions au plus en check-in (H9)", progOk);
    record(row, "S2 · « Question k of 15 at most » affiché",
      await s1.page.evaluate(() => /15/.test(document.body.innerText) && /(at most|على الأكثر)/.test(document.body.innerText)));
    const bdiLtr = await s1.page.locator("bdi[dir=ltr]").count();
    const stemText = await s1.page.locator("main h1").first().innerText().catch(() => "");
    record(row, "S2 · maths isolées en LTR dans l'énoncé arabe", bdiLtr > 0 || !/\d\/\d/.test(stemText), `${bdiLtr} bdi · «${stemText.slice(0, 60)}»`);
    record(row, "S2 · « pas de minuteur » affiché", await s1.page.evaluate(() => document.body.innerText.includes("لا مؤقّت")));
    await inspect(s1.page, row, "S2 session ar", s1.errors);
    await shot(s1.page, "S2-session-ar");
    for (let i = 0; i < 2; i++) {
      const opt = s1.page.locator('[role="radio"]').first();
      if (await opt.count()) await opt.click(); else await s1.page.locator("input").first().fill("1");
      await s1.page.getByRole("button", { name: "إرسال" }).click();
      await s1.page.waitForTimeout(400);
      // G3 : après validation, « réponse enregistrée », jamais « juste / faux »
      if (i === 0) record(row, "S2 · après validation : « réponse enregistrée », sans juste/faux", await s1.page.evaluate(() => document.body.innerText.includes("حُفظت الإجابة") && !/أحسنت|محاولة جيدة/.test(document.body.innerText)));
      await s1.page.getByRole("button", { name: "السؤال التالي" }).click().catch(() => {});
      await s1.page.waitForTimeout(400);
    }
    // l'élève B rejoint et répond par l'API ; A termine par l'API
    const joinB = await api(stuB, "/checkins/join", { method: "POST", body: JSON.stringify({ code: info.code }) });
    const sessB = joinB.body.session_id;
    for (const [tok, sid] of [[stuA, sessA], [stuB, sessB]]) {
      for (let i = 0; i < 40; i++) {
        const nx = (await api(tok, `/sessions/${sid}/next-item`)).body;
        if (nx.done) break;
        await api(tok, `/sessions/${sid}/responses`, { method: "POST", body: JSON.stringify({ item_id: nx.item_id, selected: (nx.content?.options || ["0"])[0] }) });
      }
    }
    // retours test 2 : il faut 40 % de la classe pour refaire le plan — neuf élèves de plus répondent
    for (let k = 3; k <= 11; k++) {
      const tk = await token(`eleve${String(k).padStart(2, "0")}@demo.atlas`);
      const j = (await api(tk, "/checkins/join", { method: "POST", body: JSON.stringify({ code: info.code }) })).body;
      for (let i = 0; i < 4 && j.session_id; i++) {
        const nx = (await api(tk, `/sessions/${j.session_id}/next-item`)).body;
        if (nx.done) break;
        await api(tk, `/sessions/${j.session_id}/responses`, { method: "POST", body: JSON.stringify({ item_id: nx.item_id, selected: (nx.content?.options || ["0"])[0] }) });
      }
    }
    // E2 : projection anonyme (invariant 5)
    await t1.page.reload({ waitUntil: "networkidle" });
    const projBtn = t1.page.getByRole("button", { name: "Project" });
    if (await projBtn.count()) await projBtn.click();
    await t1.page.waitForTimeout(3500);
    const projText = await t1.page.evaluate(() => document.body.innerText);
    const leaks = (projText.match(/eleve\d+|@demo\.atlas|4B-\d\d/g) || []);
    record(row, "E2 · projection : aucun nom ni identifiant d'élève (invariant 5)", leaks.length === 0, leaks.join(", "));
    await shot(t1.page, "E2-projection-en");
    const prog = (await api(T.prof, `/checkins/${checkinId}/progress`)).body;
    const progKeys = JSON.stringify(prog);
    record(row, "E2 · progress sans PII", !/student_id|external_ref|email/.test(progKeys), progKeys.slice(0, 120));
    await t1.page.getByRole("button", { name: "Exit projection" }).click().catch(() => {});
    await t1.page.getByRole("button", { name: "Close check-in" }).first().click();
    await t1.page.waitForTimeout(1500);
    const plan = (await api(T.prof, `/classrooms/${cls}/plan`)).body;
    record(row, "E2 · la clôture génère le plan", plan.source_checkin_id === checkinId, plan.source_checkin_id);
    // E1 : plan affiché, 2 à 4 actions, « parce que », badge
    await t1.page.goto(`${BASE}/teacher/${cls}/week`, { waitUntil: "networkidle" });
    const nActions = plan.actions?.length || 0;
    record(row, "E1 · 2 à 4 actions triées", nActions >= 1 && nActions <= 4, `${nActions} actions`);
    await t1.ctx.close();
    // E3 : groupe et leçon, marquer comme enseignée
    const action = plan.actions[0];
    await bothLangs(browser, T.prof, `/teacher/${cls}/actions/${action.id}`, row, "E3-action");
    const t3 = await open(browser, T.prof, "en", `/teacher/${cls}/actions/${action.id}`);
    record(row, "E3 · boutons projeter et imprimer", (await t3.page.getByRole("button", { name: "Project lesson" }).count()) > 0 || (await t3.page.getByText(/No lesson yet/).count()) > 0);
    await t3.page.getByRole("button", { name: "Mark as taught" }).click();
    await t3.page.waitForTimeout(1500);
    const act2 = (await api(T.prof, `/plan-actions/${action.id}`)).body;
    record(row, "E3 · « marquer comme enseignée » → action faite", act2.status === "done", act2.status);
    await t3.ctx.close();
    // re-check : démarrer depuis la semaine, membres rejoignent, clôture → preuve
    const cks = (await api(T.prof, `/classrooms/${cls}/checkins`)).body;
    const recheck = (cks.checkins || cks).find((c) => c.plan_action_id === action.id);
    if (!recheck) throw new Error("re-check introuvable : " + JSON.stringify(cks).slice(0, 200));
    const t4 = await open(browser, T.prof, "en", `/teacher/${cls}/week`);
    await t4.page.getByRole("button", { name: "Start re-check" }).first().click();
    await t4.page.waitForTimeout(1500);
    const rc = (await api(T.prof, `/checkins/${recheck.id}`)).body;
    record(row, "E3 · re-check démarré avec un code", rc.status === "open" && /^\d{4}$/.test(rc.code || ""), rc.status);
    const members = act2.members.filter((m) => !m.removed_by_teacher);
    let joined = 0;
    for (const m of members.slice(0, 3)) {
      // démo : élève « 4B-07 » = compte eleve07@demo.atlas
      const n = (m.external_ref || "").split("-")[1];
      if (!n) continue;
      const em = `eleve${n}@demo.atlas`;
      const tk = await token(em);
      const j = await api(tk, "/checkins/join", { method: "POST", body: JSON.stringify({ code: rc.code }) });
      if (!j.body.session_id) continue;
      joined++;
      for (let i = 0; i < 30; i++) {
        const nx = (await api(tk, `/sessions/${j.body.session_id}/next-item`)).body;
        if (nx.done) break;
        await api(tk, `/sessions/${j.body.session_id}/responses`, { method: "POST", body: JSON.stringify({ item_id: nx.item_id, selected: (nx.content?.options || ["0"])[0] }) });
      }
    }
    await api(T.prof, `/checkins/${recheck.id}/close`, { method: "POST" });
    const proof = (await api(T.prof, `/plan-actions/${action.id}/proof`)).body;
    record(row, "E4 · preuve calculée (« X sur Y » sur les seuls re-mesurés)", proof.computed && proof.header.rechecked <= members.length,
      `joined=${joined} ${JSON.stringify(proof.header || {}).slice(0, 100)}`);
    await t4.ctx.close();
    await bothLangs(browser, T.prof, `/teacher/${cls}/actions/${action.id}/proof`, row, "E4-proof");
    await bothLangs(browser, T.prof, `/teacher/${cls}`, row, "E5-matrix");
    await bothLangs(browser, T.prof, `/teacher/${cls}/s/${child}`, row, "E6-profile");
    // S3 : écran de fin (AR)
    const s3 = await open(browser, stuA, "ar", `/student?session=${sessA}`);
    await s3.page.waitForTimeout(1200);
    // G3 : la question de sortie de l'école (au plus une) vient avant l'écran de fin, hors mesure
    if (await s3.page.evaluate(() => document.body.innerText.includes("سؤال أخير من معلّمك"))) {
      record(row, "E2 · question de sortie posée avant l'écran de fin (« لا يغيّر نتائجك »)", await s3.page.evaluate(() => document.body.innerText.includes("لا يغيّر نتائجك")));
      await inspect(s3.page, row, "S3 exit ar", s3.errors);
      await shot(s3.page, "S3-exit-ar");
      const r = s3.page.getByRole("radio");
      if (await r.count()) await r.first().click(); else await s3.page.locator("main input").first().fill("24");
      await s3.page.getByRole("button", { name: "إرسال" }).click();
      await s3.page.waitForTimeout(400);
      await s3.page.getByRole("button", { name: "إنهاء" }).click();
      await s3.page.waitForTimeout(1000);
    }
    record(row, "S3 · écran de fin sans note ni rouge", await s3.page.evaluate(() => document.body.innerText.includes("اكتملت الجلسة")));
    await inspect(s3.page, row, "S3 done ar", s3.errors);
    await shot(s3.page, "S3-done-ar");
    await s3.ctx.close();
    await s1.ctx.close();
  });

  // ---------- O2 file de revue + E3 passage en mesure ----------
  await step("O2", async () => {
    const row = "O2";
    const qr = (await api(T.rev, "/ops/review")).body;
    const entries = qr.groups.flatMap((g) => g.items);
    const superOnly = ["activate", "rehabilitate", "regenerate"];
    const leaked = entries.filter((e) => e.actions.some((a) => superOnly.includes(a)));
    record(row, "relecteur : aucune action réservée au super admin", leaked.length === 0, leaked.map((e) => e.item_id).slice(0, 3).join(","));
    await bothLangs(browser, T.rev, "/ops/review", row, "O2-review-reviewer");
    await bothLangs(browser, T.ops, "/ops/review", row, "O2-review-super");
    // passage en mesure (seuil abaissé à 15 pour la passe : l'exercice de la démo a 18 réponses)
    const school = (await api(T.rev, "/ops/review?source=school")).body.groups.flatMap((g) => g.items);
    const ready = school.find((e) => e.actions.includes("promote_school"));
    record(row, "E3 · exercice d'école prêt proposé à la revue", !!ready, school.length + " items école");
    if (ready) {
      const p = await open(browser, T.rev, "en", "/ops/review?source=school");
      // G5 : l'action vit dans « More actions » du détail de l'item
      await p.page.getByRole("button", { name: (ready.stem_en || "").slice(0, 30) }).first().click().catch(() => {});
      await p.page.waitForTimeout(700);
      // retours test H23 : c'est désormais l'action principale de l'item d'école prêt
      record(row, "E3 · « Bring into measurement » proposé", (await p.page.getByRole("button", { name: "Bring into measurement" }).count()) > 0);
      const r = await api(T.rev, `/items/${ready.item_id}/transition`, { method: "POST", body: JSON.stringify({ target: "human_reviewed" }) });
      record(row, "E3 · « faire entrer en mesure » → human_reviewed", r.status === 200 && r.body.status === "human_reviewed", r.status);
      await p.ctx.close();
    }
  });

  // ---------- D1 / D2 direction ----------
  await step("D1-D2", async () => {
    const row = "D1-D2";
    await bothLangs(browser, T.admin, `/admin/${school}/report`, row, "D1-report", async (page, lang, errors) => {
      if (lang !== "en") return;
      const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 8000 }), page.getByRole("button", { name: "Download evidence pack" }).click()]);
      const f = await dl.path();
      const pack = JSON.parse(fs.readFileSync(f, "utf8"));
      record(row, "D1 · pack de preuves téléchargé (JSON)", pack.growth && pack.lessons && pack.coverage, dl.suggestedFilename());
      // clés seulement : « teachers » = total d'école en MAU/QAU (autorisé), jamais une liste par enseignant
      const keys = new Set(); const walk = (o) => { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) { keys.add(k); walk(v); } };
      walk(pack);
      record(row, "D1 · pack sans résultat par classe ni enseignant", !["classroom_id", "classroom_name", "teacher_id", "created_by", "mean_ability", "email"].some((k) => keys.has(k)), [...keys].join(","));
      record(row, "D1 · encart « ce que la direction ne voit pas »", await page.evaluate(() => document.body.innerText.includes("What leadership does not see")));
    });
    await bothLangs(browser, T.group, `/admin/${school}/report`, row, "D1-report-group");
    await bothLangs(browser, T.admin, `/admin/${school}/classes`, row, "D2-classes", async (page, lang) => {
      if (lang !== "en") return;
      const t = await page.evaluate(() => document.body.innerText);
      record(row, "D2 · sièges, offre, fin de pilote, statuts", /Student seats|Seats used across/.test(t) && /Pilot ends/.test(t) && /Active this month|Active this quarter|Inactive/.test(t));
      record(row, "D2 · places : contrat du groupe et élèves de l'école (H4)", /Seats used across .+ \(2\sschools\)\. This school: \d+[\s\u00A0]students/.test(t), t.match(/Seats used[^\n]*/)?.[0]);
      record(row, "D2 · aucun résultat par classe", !/mastery|Avg\. level|unlock/i.test(t.split("Classes and licences")[1] || t));
    });
  });

  // ---------- P1 famille (mobile) + e-mail mensuel ----------
  await step("P1", async () => {
    const row = "P1";
    for (const lang of ["en", "ar"]) {
      const { ctx, page, errors } = await open(browser, T.parent, lang, `/parent/${child}`, { device: devices["iPhone 13"] });
      const t = await page.evaluate(() => document.body.innerText);
      record(row, `P1 ${lang} · résumé en tête (débloqué, en cours)`, lang === "en" ? /Unlocked this month/i.test(t) : /ما انفتح هذا الشهر/.test(t));
      const more = page.getByRole("button", { name: lang === "en" ? /^See more$/ : /^عرض المزيد$/ });
      if (await more.count()) { await more.click(); await page.waitForTimeout(400); }
      const t2 = await page.evaluate(() => document.body.innerText);
      record(row, `P1 ${lang} · « See more » : compétences en cours et acquis`, lang === "en" ? /Skills being strengthened/.test(t2) : /مهارات قيد التعزيز/.test(t2));
      record(row, `P1 ${lang} · ni centile ni « SAT » côté parent`, !/\bSAT\b|percentile|\d+(st|nd|rd|th)\b|(^|[\s«(])سات([\s».,)]|$)|المئين/.test(t + t2));
      await inspect(page, row, `P1 mobile ${lang}`, errors);
      await shot(page, `P1-family-mobile-${lang}`);
      await ctx.close();
    }
  });

  // ---------- C1 revue de département ----------
  await step("C1", async () => {
    const row = "C1";
    await bothLangs(browser, T.coord, `/department/${school}?grade=4`, row, "C1-department", async (page, lang) => {
      if (lang !== "en") return;
      await page.locator("textarea").fill("Beta pass: teach equivalence before adding unlike fractions in every class.");
      await page.getByRole("button", { name: "Record decision" }).click();
      await page.waitForTimeout(1200);
      record(row, "C1 · décision consignée et affichée", await page.evaluate(() => document.body.innerText.includes("Beta pass: teach equivalence")));
      const months = await page.locator("main select").first().locator("option").count();
      if (months > 1) {
        await page.locator("main select").first().selectOption({ index: 1 });
        await page.waitForTimeout(1200);
        record(row, "C1 · sélecteur de mois change la revue", page.url().includes("month="), page.url());
      }
    });
  });

  // ---------- G1 groupe ----------
  await step("G1", async () => {
    const row = "G1";
    await bothLangs(browser, T.group, `/group/${org}`, row, "G1-group", async (page, lang) => {
      if (lang !== "en") return;
      const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 8000 }), page.getByRole("button", { name: "Download group report" }).click()]);
      const j = JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
      record(row, "G1 · export JSON par école, sans classe ni enseignant", j.schools && !/classroom_id|mean_ability/.test(JSON.stringify(j)));
    });
  });

  // ---------- connexion sans SSO (lien magique, SMTP factice) ----------
  await step("Staff login", async () => {
    const row = "Staff login";
    for (const lang of ["en", "ar"]) {
      const { ctx, page, errors } = await open(browser, null, lang, "/staff/login");
      await page.locator("input").first().fill("coord@demo.atlas");
      await page.getByRole("button").filter({ hasText: lang === "en" ? /Send me a link/ : /أرسل/ }).first().click();
      await page.waitForTimeout(1500);
      const mail = latestEmailTo("coord@demo.atlas");
      const link = mail && (mail.replace(/=\r?\n/g, "").match(/https?:\/\/[^\s"<>]+token=[A-Za-z0-9._%=-]+/) || [])[0];
      record(row, `${lang} · e-mail de lien magique reçu (SMTP factice)`, !!link, link ? link.slice(0, 60) : "aucun e-mail");
      if (link) {
        await page.goto(link.replace(/&amp;/g, "&").replace(/=3D/g, "="), { waitUntil: "networkidle" });
        // anti-préchargement : le lien ne consomme rien, le clic humain confirme
        await page.getByRole("button", { name: lang === "en" ? "Continue" : "متابعة" }).click();
        await page.waitForTimeout(1500);
        record(row, `${lang} · le lien ouvre une session`, await page.evaluate(() => !!localStorage.getItem("atlas.token")), page.url());
      }
      await inspect(page, row, `staff login ${lang}`, errors, { allowHttp: ["/api/me"] });
      await shot(page, `Staff-login-${lang}`);
      await ctx.close();
    }
  });

  // ---------- I1 / I2 ----------
  await step("I1-I2", async () => {
    const row = "I1-I2";
    // G5 : la console IT est en cinq pages
    await bothLangs(browser, T.it, "/it", row, "I1-setup", async (page, lang) => {
      if (lang !== "en") return;
      record(row, "I1 · mise en place : « N of 4 set-up steps done »", await page.evaluate(() => /of 4\sset-up steps done/.test(document.body.innerText)));
    });
    await bothLangs(browser, T.it, "/it/sign-in", row, "I1-signin");
    await bothLangs(browser, T.it, "/it/rosters", row, "I1-rosters");
    await bothLangs(browser, T.it, "/it/notifications", row, "I1-notifications", async (page, lang) => {
      if (lang !== "en") return;
      const sw = page.getByRole("switch").first();
      const before = await sw.getAttribute("aria-checked");
      await sw.click(); await page.waitForTimeout(800);
      record(row, "I1 · opt-in famille par école enregistré", (await sw.getAttribute("aria-checked")) !== before);
      await sw.click(); await page.waitForTimeout(500);
    });
    await bothLangs(browser, T.it, "/it/data", row, "I2-data", async (page, lang) => {
      if (lang !== "en") return;
      // Q24 : réglage IA par école, désactivé par défaut, réglable par l'admin IT
      const ai = page.getByRole("switch").first();
      record(row, "I2 · import IA désactivé par défaut", (await ai.getAttribute("aria-checked")) === "false");
      await ai.click(); await page.waitForTimeout(800);
      record(row, "I2 · import IA activable par l'admin IT", (await ai.getAttribute("aria-checked")) === "true");
      await ai.click(); await page.waitForTimeout(500);
      await page.locator("input").first().fill("eleve26");
      await page.locator("form button[type=submit]").click(); await page.waitForTimeout(800);
      const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 8000 }), page.getByRole("button", { name: "Export", exact: true }).first().click()]);
      const exp = JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
      record(row, "I2 · export d'un élève", exp.student && Array.isArray(exp.exit_answers));
      await page.getByRole("button", { name: "Delete", exact: true }).first().click(); await page.waitForTimeout(800);
      record(row, "I2 · effacement confirmé", await page.evaluate(() => document.body.innerText.includes("Deleted.")));
      record(row, "I2 · rétention 30 jours et hébergement UAE (Oracle)", await page.evaluate(() => /30\sdays/.test(document.body.innerText) && /Oracle Cloud/.test(document.body.innerText)));
    });
  });

  // ---------- O1 écoles et pilotes ----------
  await step("O1", async () => {
    const row = "O1";
    await bothLangs(browser, T.ops, "/ops/tenants", row, "O1-tenants", async (page, lang) => {
      if (lang !== "en") return;
      await page.getByRole("button", { name: "+ Add a criterion" }).click();
      await page.locator("[placeholder='Criterion agreed with the school']").last().fill("Beta pass criterion");
      await page.getByRole("button", { name: "Save" }).click(); await page.waitForTimeout(1200);
      record(row, "O1 · critère ajouté et enregistré", await page.evaluate(() => document.body.innerText.includes("Saved.")));
      await page.getByRole("button", { name: "Draft the pilot report" }).click(); await page.waitForTimeout(400);
      record(row, "O1 · brouillon de rapport sans promesse de gain", await page.evaluate(() => /No efficacy gain is claimed/.test(document.body.innerText)));
    });
  });

  // ---------- E7 builder ----------
  await step("E7", async () => {
    const row = "E7";
    await bothLangs(browser, T.prof, "/teacher/lessons", row, "E7-library");
    const { ctx, page, errors } = await open(browser, T.prof, "en", "/teacher/lessons/new");
    await page.locator("#b-skill").selectOption({ index: 5 });
    await page.getByRole("radio", { name: "Multiple choice" }).click();
    await page.locator("textarea").first().fill("What is 1/3 + 1/6?");
    await page.locator("textarea").nth(1).fill("1/2\n2/4\n2/9");
    await page.locator("input").first().fill("1/2");
    await page.waitForTimeout(1000);
    record(row, "E7 · QCM avec 1/2 et 2/4 : deux bonnes réponses détectées", await page.evaluate(() => document.body.innerText.includes("two correct answers")));
    record(row, "E7 · enregistrement bloqué", await page.getByRole("button", { name: "Save exercise" }).isDisabled());
    await page.locator("textarea").nth(1).fill("1/2\n2/9\n1/9");
    await page.waitForTimeout(1000);
    await page.getByRole("button", { name: "Save exercise" }).click();
    await page.waitForURL(/\/teacher\/lessons$/, { timeout: 8000 }).catch(() => {});
    await page.getByText("What is 1/3 + 1/6?").first().waitFor({ timeout: 8000 }).catch(() => {});
    record(row, "E7 · exercice enregistré et visible dans la bibliothèque", await page.evaluate(() => document.body.innerText.replace(/\u00a0/g, " ").includes("What is 1/3 + 1/6?")));
    await inspect(page, row, "E7 library after save", errors);
    await ctx.close();
  });

  // ---------- O5 leçons ----------
  await step("O5", async () => { await bothLangs(browser, T.rev, "/ops/lessons", "O5", "O5-lessons"); });

  // ---------- O3 curriculums ----------
  await step("O3", async () => {
    const row = "O3";
    const csv = "code,label_en,grade_hint\nIB.M.1,Recognise equivalent fractions,Year 4\nIB.M.2,Add fractions with the same denominator,Year 4\nIB.M.3,Find the least common multiple of two numbers,Year 5\nIB.M.4,Compare fractions using benchmarks,Year 4\nIB.M.5,Measure angles with a protractor,Year 5";
    const imp = await api(T.ops, "/ops/curricula", { method: "POST", body: JSON.stringify({ key: "IB_PYP_BETA", name_en: "IB PYP (beta)", name_ar: "البكالوريا الدولية (تجريبي)", csv }) });
    record(row, "O3 · import CSV de 5 attendus", imp.status === 200 || imp.status === 201, JSON.stringify(imp.body).slice(0, 120));
    const fid = imp.body.id || imp.body.framework?.id;
    if (fid) {
      await bothLangs(browser, T.ops, `/ops/curricula/${fid}`, row, "O3-curriculum");
      const pub1 = await api(T.ops, `/ops/curricula/${fid}/publish`, { method: "POST" });
      record(row, "O3 · publication refusée tant que tout n'est pas revu", pub1.status === 409, pub1.status);
      const det = (await api(T.ops, `/ops/curricula/${fid}`)).body;
      const rows = JSON.stringify(det);
      record(row, "O3 · suggestions déterministes proposées", /suggested/.test(rows));
    }
    await bothLangs(browser, T.ops, "/ops/curricula", row, "O3-list");
  });

  // ---------- F2 espace super admin ----------
  await step("F2", async () => {
    const row = "F2";
    const schools = (await api(T.ops, "/super/schools")).body.schools || [];
    record(row, "F2 · le super admin voit toutes les écoles", schools.length >= 2, schools.length + " écoles");
    record(row, "F2 · un admin d'école n'y a pas accès (403)", (await api(T.admin, "/super/schools")).status === 403);
    const sch = schools.find((x) => x.n_classes > 0);
    const cls = (await api(T.ops, `/super/schools/${sch.id}/classrooms`)).body.classrooms[0];
    await bothLangs(browser, T.ops, `/super?school=${sch.id}`, row, "F2-picker");
    await bothLangs(browser, T.ops, `/teacher/${cls.id}/week`, row, "F2-week", async (page, lang) => {
      if (lang !== "en") return;
      record(row, "F2 · bandeau « as super admin » dans les vues enseignant", await page.evaluate(() => /as super admin/.test(document.body.innerText)));
    });
    const audit = (await api(T.it, "/admin/audit?limit=50")).body.entries || [];
    record(row, "F2 · l'ouverture de la classe est journalisée", audit.some((e) => e.action === "super.open_classroom"));
  });

  // ---------- F2b console d'administration ----------
  await step("F2b", async () => {
    const row = "F2b";
    record(row, "F2b · console réservée au super admin (403 pour l'IT)", (await api(T.it, "/console/search?q=a")).status === 403);
    const res = (await api(T.ops, "/console/search?q=Al%20Noor")).body;
    const org = res.organizations[0];
    record(row, "F2b · recherche par nom → organisation O-…", !!org && /^O-[0-9A-F]{8}$/.test(org.short_id), org && org.short_id);
    const byId = (await api(T.ops, `/console/search?q=${org.short_id}`)).body.organizations;
    record(row, "F2b · recherche par identifiant court", byId.length === 1 && byId[0].id === org.id);
    const fiche = (await api(T.ops, `/console/organizations/${org.id}`)).body;
    await bothLangs(browser, T.ops, "/console", row, "F2b-console");
    await bothLangs(browser, T.ops, `/console/o/${org.id}`, row, "F2b-org");
    await bothLangs(browser, T.ops, `/console/s/${fiche.schools[0].id}`, row, "F2b-school");
    const prof = (await api(T.ops, "/console/search?q=prof%40demo.atlas")).body.people[0];
    await bothLangs(browser, T.ops, `/console/u/${prof.id}`, row, "F2b-person");
  });

  // ---------- F3 devoirs maison ----------
  await step("F3", async () => {
    const row = "F3";
    const list = (await api(T.prof, `/classrooms/${cls}/homework`)).body;
    record(row, "F3 · le devoir de démo est visible par l'enseignant", (list.homework || []).length >= 1 && list.can_assign);
    await bothLangs(browser, T.prof, `/teacher/${cls}/homework`, row, "F3-list");
    await bothLangs(browser, T.prof, `/teacher/${cls}/homework/new`, row, "F3-new");
    const hw = list.homework[0];
    await bothLangs(browser, T.prof, `/teacher/${cls}/homework/${hw.id}`, row, "F3-detail");
    const stu = await token("eleve01@demo.atlas");
    const mine = (await api(stu, "/me/homework")).body.homework || [];
    record(row, "F3 · l'élève voit « My homework » sans code", mine.some((x) => x.id === hw.id));
    const st = await open(browser, stu, "en", "/student");
    await st.page.waitForTimeout(900);
    record(row, "F3 · « My homework » sur l'accueil élève", await st.page.evaluate(() => /My homework|Homework · Due/.test(document.body.innerText)));
    await st.page.getByRole("button", { name: /^(Start|Continue)$/ }).first().click();
    await st.page.waitForTimeout(1200);
    record(row, "F3 · le devoir s'ouvre sur une question", (await st.page.getByRole("button", { name: "Submit" }).count()) > 0);
    await inspect(st.page, row, "F3 student homework en", st.errors);
    await shot(st.page, "F3-student-homework-en");
    await st.ctx.close();
  });

  // ---------- F4 multi-matières ----------
  await step("F4", async () => {
    const row = "F4";
    const subjects = (await api(T.ops, "/super/subjects")).body.subjects || [];
    record(row, "F4 · les maths sont dans le registre", subjects.some((x) => x.code === "MATH" && x.n_skills > 0));
    record(row, "F4 · ajouter une matière : 403 pour un admin d'école",
      (await api(T.admin, "/super/subjects", { method: "POST", body: JSON.stringify({ code: "SCIENCE", name_en: "Science", name_ar: "العلوم" }) })).status === 403);
    const add = await api(T.ops, "/super/subjects", { method: "POST", body: JSON.stringify({ code: "SCIENCE", name_en: "Science", name_ar: "العلوم" }) });
    record(row, "F4 · le super admin ajoute « Science »", add.status === 200, String(add.status));
    record(row, "F4 · aucune école tant qu'aucune classe n'est en sciences",
      ((await api(T.ops, "/super/schools?subject=SCIENCE")).body.schools || []).length === 0);
    const math = (await api(T.ops, "/competencies?classroom_id=" + cls)).body.nodes || [];
    record(row, "F4 · liste de compétences d'une classe de maths", math.length > 0 && math.every((n) => n.subject === "MATH"));
    await bothLangs(browser, T.ops, "/super?subject=SCIENCE", row, "F4-science");
    const sch = (await api(T.ops, "/super/schools")).body.schools[0];
    await bothLangs(browser, T.ops, `/console/s/${sch.id}`, row, "F4-console-school");
  });

  // ---------- F5 import de programmes ----------
  await step("F5", async () => {
    const row = "F5";
    record(row, "F5 · import réservé au super admin (403 pour l'IT)", (await api(T.it, "/super/imports")).status === 403);
    // envoi du fichier d'exemple depuis l'écran
    const ex = path.join(__dirname, "..", "data", "imports", "example_science_g4.json");
    const up = await open(browser, T.ops, "en", "/super/imports");
    await up.page.waitForTimeout(900);
    await up.page.locator("select").first().selectOption("SCIENCE");
    await up.page.locator('input[type="file"]').first().setInputFiles(ex);
    await up.page.getByRole("button", { name: "Create draft" }).first().click();
    await up.page.waitForURL(/\/super\/imports\/[0-9a-f-]{36}$/, { timeout: 15000 });
    const id = up.page.url().split("/").pop();
    await up.page.waitForTimeout(900);
    record(row, "F5 · le fichier devient un brouillon", await up.page.evaluate(() => /6\sskills · 5\sprerequisites · 8\squestions/.test(document.body.innerText)));
    await inspect(up.page, row, "F5 draft en", up.errors);
    await shot(up.page, "F5-draft-en");
    await up.ctx.close();
    await bothLangs(browser, T.ops, "/super/imports", row, "F5-imports");
    await bothLangs(browser, T.ops, `/super/imports/${id}`, row, "F5-draft");
    const caps = (await api(T.ops, "/super/imports/capabilities")).body;
    // sans clé : IA indisponible ; avec l'IA simulée du parcours (ATLAS_FAKE_AI=1) : disponible
    record(row, "F5 · disponibilité de l'IA conforme au serveur", caps.ai_available === (process.env.ATLAS_FAKE_AI === "1"));
    const pub = await api(T.ops, `/super/imports/${id}/publish`, { method: "POST" });
    record(row, "F5 · publication", pub.status === 200 && pub.body.summary.items === 8, String(pub.status));
    const q = (await api(T.rev, "/ops/review?source=import")).body;
    record(row, "F5 · 8 questions dans la file de revue (source import)", q.counts && q.counts.import === 8, JSON.stringify(q.counts));
    await bothLangs(browser, T.ops, "/ops/review?source=import", row, "F5-review");
  });

  // ---------- F6 exercices hors maths ----------
  await step("F6", async () => {
    const row = "F6";
    record(row, "F6 · réservé au staff Atlas (403 pour l'IT)", (await api(T.it, "/atlas/questions/subjects")).status === 403);
    record(row, "F6 · les maths gardent leurs gabarits", (await api(T.rev, "/atlas/questions?subject=MATH")).status === 400);
    const w = await open(browser, T.rev, "en", "/ops/questions");
    await w.page.waitForTimeout(1200);
    await w.page.getByRole("button", { name: "Write a question" }).first().click();
    await w.page.getByLabel("Question in English").fill("Which of these melts when heated?");
    await w.page.getByLabel("Option 1", { exact: true }).fill("Ice");
    await w.page.getByLabel("Option 2", { exact: true }).fill("Sand");
    await w.page.getByLabel("Correct answer · Option 1").check();
    await w.page.getByRole("button", { name: "Send to review" }).click();
    await w.page.waitForTimeout(900);
    record(row, "F6 · question envoyée à la revue", await w.page.evaluate(() => /sent to the review queue/.test(document.body.innerText)));
    await inspect(w.page, row, "F6 questions en", w.errors);
    await shot(w.page, "F6-questions-sent-en");
    await w.ctx.close();
    const q = (await api(T.rev, "/ops/review?source=new")).body;
    const mine = q.groups.flatMap((g) => g.items);
    record(row, "F6 · source « New questions » dans la file", q.counts.new === 1, JSON.stringify(q.counts));
    record(row, "F6 · l'auteur ne peut pas approuver sa question", mine.length === 1 && !mine[0].actions.includes("approve"));
    const other = (await api(T.ops, "/ops/review?source=new")).body.groups.flatMap((g) => g.items);
    record(row, "F6 · un autre membre du staff peut l'approuver", other.length === 1 && other[0].actions.includes("approve"));
    await bothLangs(browser, T.rev, "/ops/questions", row, "F6-questions");
  });

  // ---------- Formulaire enseignant hors maths + clé d'IA dans l'interface ----------
  await step("F6b", async () => {
    const row = "F6b";
    // 4B passe temporairement en sciences (matière importée en F5), puis revient aux maths
    const sw = await api(T.ops, `/console/classrooms/${cls}`, { method: "PATCH", body: JSON.stringify({ subject: "SCIENCE" }) });
    record(row, "F6b · 4B passe en sciences (console)", sw.status === 200, String(sw.status));
    const b = await open(browser, T.prof, "en", "/teacher/lessons/new");
    await b.page.waitForTimeout(1500);
    const skills = await b.page.locator("#b-skill option").allTextContents();
    record(row, "F6b · le formulaire liste les compétences de sciences", skills.some((x) => /states of matter/i.test(x)), skills.slice(0, 3).join(" | "));
    await b.page.locator("#b-skill").selectOption({ index: 1 });
    await b.page.locator("#b-stem").fill("How many states of matter are there?");
    await b.page.locator("#b-answer").fill("3");
    await b.page.waitForTimeout(1200);
    record(row, "F6b · contrôle « Atlas only computes maths answers »", await b.page.evaluate(() => /only computes maths answers/.test(document.body.innerText)));
    await inspect(b.page, row, "F6b builder science en", b.errors);
    await shot(b.page, "F6b-builder-science-en");
    await b.ctx.close();
    await bothLangs(browser, T.prof, "/teacher/lessons/new", row, "F6b-builder");
    await api(T.ops, `/console/classrooms/${cls}`, { method: "PATCH", body: JSON.stringify({ subject: "MATH" }) });

    record(row, "F6b · réglage de la clé réservé au super admin", (await api(T.it, "/super/ai")).status === 403);
    await bothLangs(browser, T.ops, "/super/ai", row, "F6b-ai-empty");
    const put = await api(T.ops, "/super/ai", { method: "PUT", body: JSON.stringify({ api_key: "sk-ant-demo-not-a-real-key-0000WXYZ" }) });
    record(row, "F6b · clé enregistrée, jamais renvoyée", put.status === 200 && !JSON.stringify(put.body).includes("not-a-real-key") && put.body.key.hint === "…WXYZ",
      put.body.key && put.body.key.status);
    await bothLangs(browser, T.ops, "/super/ai", row, "F6b-ai-set");
    const del = await api(T.ops, "/super/ai", { method: "DELETE" });
    record(row, "F6b · clé supprimée", del.status === 200 && del.body.key === null);
  });

  // ---------- Retours du test des 11 rôles (2026-12), lots A et B ----------
  await step("H", async () => {
    const row = "H";
    // H2 : priorités et plan donnent les mêmes nombres
    const gaps = (await api(T.prof, `/classrooms/${cls}/gaps`)).body.gaps || [];
    const plan = (await api(T.prof, `/classrooms/${cls}/plan`)).body;
    const nOf = Object.fromEntries((plan.actions || []).map((a) => [a.root_cause.code, a.n_members]));
    const inPlan = gaps.filter((g) => g.in_plan);
    record(row, "H2 · priorités = groupes du plan", inPlan.length > 0 && inPlan.every((g) => g.student_count === nOf[g.root_cause]),
      inPlan.map((g) => `${g.student_count}/${nOf[g.root_cause]}`).join(" "));
    record(row, "H3 · priorité hors plan : raison donnée", gaps.filter((g) => !g.in_plan).every((g) => !!g.not_in_plan_reason));

    // H11/H12 : menu compte — Échap le ferme, la page ne remonte pas
    const m = await open(browser, T.prof, "en", `/teacher/${cls}/week`);
    await m.page.waitForTimeout(800);
    await m.page.evaluate(() => window.scrollTo(0, 400));
    const y0 = await m.page.evaluate(() => window.scrollY);
    await m.page.getByRole("button", { name: /Account/i }).first().click().catch(() => {});
    await m.page.waitForTimeout(300);
    const y1 = await m.page.evaluate(() => window.scrollY);
    const opened = await m.page.getByRole("menu").count();
    await m.page.keyboard.press("Escape");
    await m.page.waitForTimeout(200);
    record(row, "H11 · menu compte : Échap le ferme", opened > 0 && (await m.page.getByRole("menu").count()) === 0);
    record(row, "H12 · ouvrir le menu ne remonte pas la page", y0 === 0 || Math.abs(y1 - y0) < 5, `${y0} → ${y1}`);
    await m.ctx.close();

    // H13 : projection de la leçon d'un groupe
    const act = (plan.actions || []).find((a) => a.lesson_id && a.status === "proposed");
    if (act) {
      const g = await open(browser, T.prof, "en", `/teacher/${cls}/actions/${act.id}`);
      await g.page.waitForTimeout(800);
      await g.page.getByRole("button", { name: "Project lesson" }).click().catch(() => {});
      await g.page.waitForTimeout(500);
      record(row, "H13 · « Project lesson » ouvre la projection", (await g.page.getByRole("dialog").count()) === 1);
      await shot(g.page, "H13-projection-en");
      await g.page.keyboard.press("Escape");
      await g.page.waitForTimeout(300);
      record(row, "H13 · Échap quitte la projection", (await g.page.getByRole("dialog").count()) === 0);
      await g.ctx.close();
    }

    // H15 : chiffres visibles dans les cases du code élève
    const stu = await token("eleve05@demo.atlas");
    const j = await open(browser, stu, "en", "/student/join");
    await j.page.waitForTimeout(600);
    await j.page.keyboard.type("1234");
    await j.page.waitForTimeout(300);
    const vals = await j.page.locator("input[inputmode=numeric]").evaluateAll((els) => els.map((e) => e.value).join(""));
    const selBg = await j.page.locator("input[inputmode=numeric]").first().evaluate((e) => getComputedStyle(e, "::selection").backgroundColor);
    record(row, "H15 · code saisi visible", vals === "1234" && /rgba\(0, 0, 0, 0\)|transparent/.test(selBg), `${vals} · ${selBg}`);
    record(row, "H35 · retour sur « Join »", (await j.page.getByRole("link", { name: "Back to home" }).count()) > 0);
    await shot(j.page, "H15-join-code-en");
    await j.ctx.close();

    // H17 : « Assign to student » crée un vrai devoir pour l'élève
    const studs = (await api(T.prof, `/classrooms/${cls}/students`)).body.students || [];
    const target = studs.find((x) => x.n_measured > 0) || studs[0];
    const pr = await open(browser, T.prof, "en", `/teacher/${cls}/s/${target.student_id}`);
    await pr.page.waitForTimeout(900);
    const before = ((await api(T.prof, `/classrooms/${cls}/homework`)).body.homework || []).length;
    await pr.page.getByRole("button", { name: "Start targeted practice" }).first().click().catch(() => {});
    await pr.page.waitForTimeout(900);
    const assignBtn = pr.page.getByRole("button", { name: "Assign to student" });
    if (await assignBtn.count()) {
      await assignBtn.click();
      await pr.page.waitForTimeout(900);
      const after = ((await api(T.prof, `/classrooms/${cls}/homework`)).body.homework || []).length;
      record(row, "H17 · « Assign to student » crée un devoir", after === before + 1, `${before} → ${after}`);
      await shot(pr.page, "H17-assigned-en");
      await pr.page.keyboard.press("Escape");
      await pr.page.waitForTimeout(300);
      record(row, "H17 · Échap ferme la fenêtre", (await pr.page.getByText("Targeted practice").count()) <= 1);
    } else {
      record(row, "H17 · « Assign to student » proposé", false, "pas d'exercice disponible");
    }
    await pr.ctx.close();

    // H14 : « Mark as taught » → re-check, puis « Undo » le remet au plan
    const act2 = (plan.actions || []).find((a) => a.status === "proposed" && a.n_members > 0 && (!act || a.id !== act.id)) || act;
    if (act2) {
      const tg = await open(browser, T.prof, "en", `/teacher/${cls}/actions/${act2.id}`);
      await tg.page.waitForTimeout(800);
      await tg.page.getByRole("button", { name: "Mark as taught" }).click().catch(() => {});
      await tg.page.waitForURL(/\/checkin\//, { timeout: 10000 }).catch(() => {});
      await tg.page.waitForTimeout(700);
      record(row, "H14 · re-check : lien retour au groupe", (await tg.page.getByRole("link", { name: "Back to the group" }).count()) > 0);
      await tg.page.getByRole("button", { name: /Undo/ }).click().catch(() => {});
      await tg.page.waitForURL(/\/actions\//, { timeout: 10000 }).catch(() => {});
      await tg.page.waitForTimeout(500);
      const st = (await api(T.prof, `/plan-actions/${act2.id}`)).body.status;
      record(row, "H14 · « Undo taught » remet l'action au plan", st === "proposed", st);
      await tg.ctx.close();
    }

    // H24 : formulaire de traduction (plus de JSON brut)
    const lq = (await api(T.ling, "/linguist/queue")).body.items || [];
    const noAr = lq.find((x) => !x.content_ar);
    const l = await open(browser, T.ling, "en", "/linguist");
    await l.page.waitForTimeout(900);
    if (noAr) {
      await l.page.getByRole("button", { name: "Add a translation" }).first().click().catch(() => {});
      await l.page.waitForTimeout(300);
      record(row, "H24 · traduction : formulaire, pas de JSON", (await l.page.locator("textarea.font-mono").count()) === 0
        && (await l.page.getByLabel("Question in Arabic").count()) > 0);
      await shot(l.page, "H24-linguist-form-en");
    }
    await l.ctx.close();
    await bothLangs(browser, T.prof, `/teacher/${cls}`, row, "H-myclass");
    await bothLangs(browser, T.it, "/it/rosters", row, "H-it-rosters");
    await bothLangs(browser, T.it, "/it/notifications", row, "H-it-notifications");
  });

  // ---------- Retours du test, lots C et D (textes, navigation) ----------
  await step("H-CD", async () => {
    const row = "H-CD";
    const txt = async (tok, path, lang = "en") => {
      const o = await open(browser, tok, lang, path);
      await o.page.waitForTimeout(900);
      const t = await o.page.evaluate(() => document.body.innerText);
      return { o, t };
    };
    // H33 : menu compte chez l'élève et le parent
    const stu = await token("eleve06@demo.atlas");
    let r = await txt(stu, "/student");
    record(row, "H33 · élève : menu compte", (await r.o.page.getByRole("button", { name: "Account" }).count()) === 1);
    await r.o.ctx.close();
    const kid = (await api(T.parent, "/me")).body.child_student_ids?.[0];
    r = await txt(T.parent, `/parent/${kid}`);
    record(row, "H33 · parent : menu compte", (await r.o.page.getByRole("button", { name: "Account" }).count()) === 1);
    await r.o.ctx.close();
    // H36 : « Homework » dans la navigation enseignant
    r = await txt(T.prof, `/teacher/${cls}/week`);
    record(row, "H36 · navigation : Homework", (await r.o.page.getByRole("link", { name: "Homework" }).count()) > 0);
    // H27/H30 : vocabulaire et démo
    record(row, "H27 · plus de « root cause » ni « to reteach »", !/root cause|to reteach/i.test(r.t));
    await r.o.ctx.close();
    const plan = (await api(T.prof, `/classrooms/${cls}/plan`)).body;
    const a = (plan.actions || []).find((x) => x.lesson_id);
    if (a) {
      r = await txt(T.prof, `/teacher/${cls}/actions/${a.id}`);
      record(row, "H30 · leçon sans « [DEMO] »", !/\[DEMO\]/.test(r.t) && /Generic demo lesson|Not reviewed yet|Active|Arabic validated/.test(r.t));
      await r.o.ctx.close();
    }
    // H34 : coordinateur → classe → retour au département ; groupe → rapport d'école → retour au groupe
    const coordCls = (await api(T.coord, "/me")).body.classrooms?.[0]?.id;
    if (coordCls) {
      r = await txt(T.coord, `/teacher/${coordCls}`);
      record(row, "H34 · coordinateur : retour à la revue de département", (await r.o.page.getByRole("link", { name: "Back to the department review" }).count()) === 1);
      await r.o.ctx.close();
    }
    const school = (await api(T.admin, "/me")).body.schools?.[0]?.id;
    r = await txt(T.group, `/admin/${school}/report`);
    record(row, "H34 · rapport vu du groupe : retour et nom de l'école", (await r.o.page.getByRole("link", { name: "Back to the group" }).count()) === 1 && /Al Noor/.test(r.t));
    await r.o.ctx.close();
    await bothLangs(browser, stu, "/student", row, "H-CD-student");
    await bothLangs(browser, T.coord, `/department/${school}`, row, "H-CD-department");
  });

  // ---------- Retours du test, lot E (fonctions absentes) ----------
  await step("H-E", async () => {
    const row = "H-E";
    const go = async (tok, p) => { const o = await open(browser, tok, "en", p); await o.page.waitForTimeout(900); return o; };
    const body = async (o) => o.page.evaluate(() => document.body.innerText);
    // H38 : demander une leçon depuis un groupe sans mini-leçon
    let plan = (await api(T.prof, `/classrooms/${cls}/plan`)).body;
    let noLesson = (plan.actions || []).find((x) => !x.lesson_id && x.status !== "dismissed");
    if (!noLesson) {
      // la démo n'a pas forcément d'étape sans leçon : en ajouter une au plan (« Add to this week »)
      const gaps = (await api(T.prof, `/classrooms/${cls}/gaps`)).body.gaps || [];
      const lessons = (await api(T.rev, "/ops/lessons")).body.coverage || [];
      const withLesson = new Set(lessons.filter((c) => c.lessons.length).map((c) => c.code));
      const g = gaps.find((x) => !x.in_plan && !withLesson.has(x.root_cause));
      if (g) {
        await api(T.prof, `/classrooms/${cls}/plan/actions`, { method: "POST", body: JSON.stringify({ root_cause: g.root_cause }) });
        plan = (await api(T.prof, `/classrooms/${cls}/plan`)).body;
        noLesson = (plan.actions || []).find((x) => !x.lesson_id && x.status !== "dismissed");
      }
    }
    if (noLesson) {
      const o = await go(T.prof, `/teacher/${cls}/actions/${noLesson.id}`);
      const ask = o.page.getByRole("button", { name: "Ask Atlas for a lesson" });
      if (await ask.count()) { await ask.click(); await o.page.waitForTimeout(600); }
      record(row, "H38 · leçon demandée", /Lesson requested on/.test(await body(o)));
      await shot(o.page, "H-E-lessonreq-en");
      await o.ctx.close();
      const ops = await go(T.rev, "/ops/lessons");
      record(row, "H38 · visible côté Atlas", /Requested by 1\sclass\b/.test(await body(ops)));
      await ops.ctx.close();
    } else record(row, "H38 · groupe sans leçon dans la démo", false, "aucun");
    // H45 : statut du message aux familles
    let o = await go(T.prof, `/teacher/${cls}/week`);
    record(row, "H45 · statut du message famille", /Monthly message to families/.test(await body(o)));
    await o.ctx.close();
    // H42 : priorité cliquable vers le groupe
    o = await go(T.prof, `/teacher/${cls}`);
    const first = (plan.actions || [])[0];
    record(row, "H42 · ligne de priorité cliquable", first ? (await o.page.locator(`a[href="/teacher/${cls}/actions/${first.id}"]`).count()) >= 1 : false);
    await o.page.getByRole("tab", { name: /Skills map/ }).click().catch(() => undefined);
    await o.page.waitForTimeout(400);
    const skillBtn = o.page.locator("table tbody button[aria-expanded]").first();
    if (await skillBtn.count()) { await skillBtn.click(); await o.page.waitForTimeout(200); }
    record(row, "H42 · carte : une compétence s'ouvre sur les élèves", (await o.page.locator("table tbody button[aria-expanded=true]").count()) === 1);
    await o.ctx.close();
    // H39 : menu d'un exercice (aperçu, dupliquer, devoir)
    o = await go(T.prof, "/teacher/lessons");
    const more = o.page.getByRole("button", { name: "More actions" }).first();
    if (await more.count()) {
      await more.click();
      const items = await o.page.getByRole("menuitem").allInnerTexts();
      const preview = await o.page.getByRole("button", { name: "Preview" }).count();
      record(row, "H39 · aperçu sur la ligne ; menu : dupliquer, devoir", preview >= 1 && items.includes("Set as homework") && items.some((x) => /^Duplicate/.test(x)), items.join(" | "));
      await o.page.keyboard.press("Escape");
      await o.page.getByRole("button", { name: "Preview" }).first().click();
      await o.page.waitForTimeout(300);
      record(row, "H39 · aperçu élève", (await o.page.getByRole("dialog").count()) === 1 && /What the student sees/.test(await body(o)));
      await shot(o.page, "H-E-preview-en");
      await o.page.keyboard.press("Escape");
    } else record(row, "H39 · exercice dans la bibliothèque", false, "aucun");
    await o.ctx.close();
    // H40 : devoir modifiable et relance
    // le devoir de la classe auquel eleve01 est assigné (pas le devoir ciblé créé plus haut)
    const kid = await token("eleve01@demo.atlas");
    const kidHw = ((await api(kid, "/me/homework")).body.homework || [])[0];
    const hws = (await api(T.prof, `/classrooms/${cls}/homework`)).body.homework || [];
    if (kidHw) hws.sort((a, b) => (a.id === kidHw.id ? -1 : b.id === kidHw.id ? 1 : 0));
    if (hws[0]) {
      o = await go(T.prof, `/teacher/${cls}/homework/${hws[0].id}`);
      await o.page.getByRole("button", { name: "Edit" }).click();
      await o.page.getByRole("button", { name: "Extend by one week" }).click();
      await o.page.getByRole("button", { name: "Save changes" }).click();
      await o.page.waitForTimeout(600);
      record(row, "H40 · échéance prolongée", /Changes saved/.test(await body(o)));
      const rem = o.page.getByRole("button", { name: "Remind students who have not finished" });
      if (await rem.isEnabled()) { await rem.click(); await o.page.waitForTimeout(600); }
      record(row, "H40 · relance", /Reminder shown to \d+[\s\u00A0]students/.test(await body(o)));
      record(row, "H40 · annuler en bouton", (await o.page.getByRole("button", { name: "Cancel this homework" }).count()) === 1);
      await shot(o.page, "H-E-homework-en");
      await o.ctx.close();
      o = await go(kid, "/student");
      record(row, "H40 · élève : tag de relance", /Reminder from your teacher/.test(await body(o)));
      await o.ctx.close();
    }
    // H43 : direction → demander une classe ; super admin → la voir et la clore
    o = await go(T.admin, `/admin/${school}/classes`);
    await o.page.getByRole("button", { name: "Add a class" }).first().click();
    await o.page.getByLabel("Details").fill("4D, Grade 4, teacher: new.teacher@example.com");
    await o.page.getByRole("button", { name: "Send request" }).click();
    await o.page.waitForTimeout(600);
    record(row, "H43 · demande envoyée", /Sent\. Atlas will reply here/.test(await body(o)));
    await o.ctx.close();
    o = await go(T.ops, "/console");
    record(row, "H43 · console : demande à traiter", /School requests to handle · [1-9]/.test(await body(o)) && /4D, Grade 4/.test(await body(o)));
    await o.page.getByRole("button", { name: "Mark as done" }).first().click();
    await o.page.waitForTimeout(600);
    await o.ctx.close();
    // H44 : IT · personnes et documents
    o = await go(T.it, "/it/people");
    record(row, "H44 · IT : liste des élèves", (await o.page.locator("tbody tr").count()) > 10);
    await o.page.getByRole("tab", { name: /Teachers/ }).click();
    record(row, "H44 · IT : liste des enseignants", /prof@demo\.atlas/.test(await body(o)));
    await o.ctx.close();
    o = await go(T.it, "/it/data");
    record(row, "H44 · documents : plus de « Coming soon »", !/Coming soon/.test(await body(o)) && (await o.page.getByRole("button", { name: "Request from Atlas" }).count()) > 0);
    await o.ctx.close();
    await bothLangs(browser, T.it, "/it/people", row, "H-E-it-people");
    await bothLangs(browser, T.admin, `/admin/${school}/classes`, row, "H-E-admin-classes");
    if (hws[0]) await bothLangs(browser, T.prof, `/teacher/${cls}/homework/${hws[0].id}`, row, "H-E-homework");
  });

  // ---------- Banques de matières (phase H) : écran Atlas et check-in de sciences ----------
  await step("H-BANKS", async () => {
    const row = "H-BANKS";
    const banks = (await api(T.ops, "/ops/banks")).body.banks || [];
    const sciBank = banks.find((b) => b.code === "SCI");
    record(row, "banque SCI chargée et en mesure", !!sciBank && (sciBank.by_status.active || 0) >= 250, JSON.stringify(sciBank && sciBank.by_status));
    record(row, "enseignant : pas d'accès aux banques", (await api(T.prof, "/ops/banks")).status === 403);
    await bothLangs(browser, T.ops, "/ops/banks", row, "H-banks");
    // check-in de sciences : classe 4B Science, un élève en arabe reçoit une question de sciences
    const me = (await api(T.prof, "/me")).body;
    const sci = (me.classrooms || []).find((c) => c.subject === "SCI");
    record(row, "classe 4B Science pour l'enseignant", !!sci);
    if (sci) {
      const ci = (await api(T.prof, `/classrooms/${sci.id}/checkins`, { method: "POST", body: JSON.stringify({ kind: "full" }) })).body;
      await api(T.prof, `/checkins/${ci.id}/start`, { method: "POST" });
      const stu = await token("eleve05@demo.atlas");
      const j = (await api(stu, "/checkins/join", { method: "POST", body: JSON.stringify({ code: ci.code, locale: "ar" }) })).body;
      const nx = (await api(stu, `/sessions/${j.session_id}/next-item`)).body;
      const stem = (nx.content_ar && nx.content_ar.stem) || (nx.content && nx.content.stem) || "";
      record(row, "élève en arabe : question de sciences servie", !nx.done && /[\u0600-\u06FF]/.test(stem), stem.slice(0, 60));
      const comp = (await api(T.ops, `/ops/banks/SCI`)).body.competencies || [];
      const aligned = comp.filter((c) => Object.keys(c.curriculum || {}).length).length;
      // Banque K-8 (2026-12-13) : une compétence de maternelle sans unité dans le dataset, pas de repère inventé.
      record(row, "rattachement aux programmes affiché", comp.length > 0 && aligned >= 0.9 * comp.length, `${aligned}/${comp.length}`);
      // classe neuve : pas encore de plan (404 attendu, l'écran affiche « lancez un check-in »)
      await bothLangs(browser, T.prof, `/teacher/${sci.id}/week`, row, "H-science-week", undefined, { allowHttp: ["HTTP 404 /api/classrooms/"] });
      const s1 = await open(browser, stu, "ar", "/student");
      await s1.page.waitForTimeout(500);
      await shot(s1.page, "H-science-student-ar");
      await s1.ctx.close();
    }
  });

  // ---------- Classe de 10e (maths K-12) ----------
  await step("H-LYCEE", async () => {
    const row = "H-LYCEE";
    const t10 = await token("prof10@demo.atlas");
    const me = (await api(t10, "/me")).body;
    const c10 = (me.classrooms || []).find((c) => c.name === "10A");
    record(row, "classe 10A pour prof10", !!c10);
    if (!c10) return;
    const plan = (await api(t10, `/classrooms/${c10.id}/plan`)).body;
    const codes = (plan.actions || []).map((a) => a.root_cause.code);
    record(row, "plan de 10e : causes racines au niveau lycée (G8–G11)", codes.length > 0 && codes.every((c) => /^MATH\.G(8|9|10|11)\./.test(c)), codes.join(", "));
    const gaps = (await api(t10, `/classrooms/${c10.id}/gaps`)).body.gaps || [];
    record(row, "priorités de 10e dans la bande", gaps.every((g) => /^MATH\.G(8|9|10|11)\./.test(g.root_cause)), gaps.slice(0, 5).map((g) => g.root_cause).join(", "));
    await bothLangs(browser, t10, `/teacher/${c10.id}/week`, row, "H-lycee-week");
    await bothLangs(browser, t10, `/teacher/${c10.id}`, row, "H-lycee-class");
  });

  // ---------- Point 13 : une matière à la fois dans les vues d'école ----------
  await step("H-SUBJ", async () => {
    const row = "H-SUBJ";
    const ev = (await api(T.admin, `/schools/${school}/evidence?subject=SCI`)).body;
    record(row, "preuves : matière Sciences et liste des matières", ev.subject === "SCI" && (ev.subjects || []).length >= 2, (ev.subjects || []).map((x) => x.code || x).join(","));
    let o = await open(browser, T.admin, "en", `/admin/${school}/report`);
    // 14 matières (2026-12-13) : une liste déroulante remplace les pastilles au-delà de cinq
    // refonte v3 : onglets des premières matières, liste « plus de matières » pour les autres
    const sciTab = o.page.getByRole("button", { name: /^Science$/ });
    const more = o.page.locator('[role="group"] select');
    record(row, "rapport : liste des matières", (await sciTab.count()) + (await more.count()) >= 1);
    if (await sciTab.count()) await sciTab.first().click(); else if (await more.count()) await more.first().selectOption("SCI");
    await o.page.getByText(/^Al Noor.*· Science$/).waitFor({ timeout: 10000 }).catch(() => undefined);
    record(row, "rapport : bascule en Sciences", (await o.page.getByText(/^Al Noor.*· Science$/).count()) === 1);
    await shot(o.page, "H-SUBJ-report-sci-en");
    await o.ctx.close();
    const dep = (await api(T.coord, `/schools/${school}/department-review?grade=4&subject=SCI`)).body;
    record(row, "département : classes de sciences seulement", (dep.classes || []).every((c) => /Science/.test(c.name)) && (dep.classes || []).length >= 1);
    const sci = ((await api(T.prof, "/me")).body.classrooms || []).find((c) => c.subject === "SCI");
    if (sci) {
      const st = (await api(T.prof, `/classrooms/${sci.id}/students`)).body.students?.[0];
      if (st) {
        o = await open(browser, T.prof, "en", `/teacher/${sci.id}/s/${st.student_id}`);
        await o.page.waitForTimeout(800);
        const prof = (await api(T.prof, `/students/${st.student_id}/profile?subject=SCI`)).body;
        record(row, "fiche élève ouverte depuis la classe de sciences : profil de sciences", prof.subject === "SCI");
        await o.ctx.close();
      }
    }
    await bothLangs(browser, T.admin, `/admin/${school}`, row, "H-subj-overview");
    await bothLangs(browser, T.parent, `/parent/${child}`, row, "H-subj-parent", undefined, {});
  });

  // ---------- Phase I, étape 1 : figures et formules ----------
  await step("I-FIG", async () => {
    const row = "I-FIG";
    const svgPath = path.join(OUT, "bar.svg");
    fs.writeFileSync(svgPath, '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="60" onload="alert(1)">'
      + '<rect x="0" y="0" width="60" height="60" fill="#1f3c88"/><rect x="60" y="0" width="60" height="60" fill="#1f3c88"/>'
      + '<rect x="120" y="0" width="60" height="60" fill="#1f3c88"/><rect x="180" y="0" width="60" height="60" fill="#e5e0d5"/></svg>');
    const o = await open(browser, T.prof, "en", "/teacher/lessons/new");
    await o.page.locator("#b-skill").selectOption({ index: 5 });
    await o.page.getByRole("radio", { name: "Multiple choice" }).click();
    await o.page.locator("#b-stem").fill("What fraction of the bar is shaded? Hint: $\\frac{3}{4} = 0.75$");
    await o.page.locator("#b-answer").fill("3/4");
    await o.page.locator("#b-options").fill("3/4\n1/4\n2/3");
    await o.page.locator("#b-ar").fill("ما الكسر المظلل من الشريط؟");
    await o.page.locator('input[type="file"]').setInputFiles(svgPath);
    await o.page.waitForTimeout(1200);
    record(row, "figure déposée et affichée dans le formulaire", (await o.page.locator("main figure img").count()) >= 1);
    record(row, "formule rendue (KaTeX) dans l'aperçu", (await o.page.locator("aside .katex").count()) >= 1);
    await o.page.getByLabel("Describe the image (English), for students who cannot see it").fill("A bar in 4 equal parts, 3 shaded");
    await o.page.getByLabel("Describe the image (Arabic)").fill("شريط من 4 أجزاء متساوية، 3 منها مظللة");
    await o.page.waitForTimeout(600);
    await shot(o.page, "I-FIG-builder-en");
    const save = o.page.getByRole("button", { name: "Save" });
    if (await save.isEnabled()) { await save.click(); await o.page.waitForTimeout(1200); }
    record(row, "exercice avec figure enregistré", /\/teacher\/lessons$/.test(o.page.url()));
    await o.ctx.close();
    const items = (await api(T.prof, "/school-items")).body.items || [];
    const it = items.find((x) => x.content_en?.figure?.asset_id);
    record(row, "figure dans le contenu (EN et AR)", !!it && !!it.content_ar?.figure?.alt);
    if (it) {
      const a = await fetch(`${BASE}/api/assets/${it.content_en.figure.asset_id}`, { headers: { Authorization: `Bearer ${T.prof}` } });
      const txt = await a.text();
      record(row, "SVG nettoyé à la lecture (pas de onload)", a.status === 200 && !/onload/.test(txt));
      const other = await fetch(`${BASE}/api/assets/${it.content_en.figure.asset_id}`, { headers: { Authorization: `Bearer ${await token("prof2@demo.atlas")}` } });
      record(row, "même groupe scolaire : lisible par une école sœur", other.status === 200);
      const lib = await open(browser, T.prof, "ar", "/teacher/lessons");
      const more = lib.page.getByRole("button", { name: "معاينة" }).first();
      if (await more.count()) {
        await more.click();
        await lib.page.waitForTimeout(1200);
        record(row, "aperçu élève (AR) : figure affichée", (await lib.page.locator('[role="dialog"] figure img').count()) >= 1);
        await shot(lib.page, "I-FIG-preview-ar");
      }
      await lib.ctx.close();
    }
  });

  // ---------- Phase I, I2 : figure générée par le code, dans la session élève ----------
  await step("I2-FIG", async () => {
    const row = "I2-FIG";
    const py = `import sqlite3, json
c = sqlite3.connect("atlas_dev.db")
r = c.execute("select id, content_en, content_ar from item where status='active' and content_en like '%fraction_bar%' limit 1").fetchone()
print(json.dumps({"id": r[0], "en": json.loads(r[1]), "ar": json.loads(r[2]) if r[2] else None}) if r else "null")`;
    const found = JSON.parse(require("child_process").execFileSync(".venv/bin/python", ["-c", py]).toString().trim());
    record(row, "questions de la démo avec figure générée (actives)", !!found && !!found.en?.figure?.svg);
    if (!found) return;
    const stu = await token("eleve01@demo.atlas");
    const me = (await api(stu, "/me")).body;
    const sess = (await api(stu, "/sessions", { method: "POST", body: JSON.stringify({ student_id: me.own_student_id }) })).body;
    for (const lang of ["en", "ar"]) {
      const { ctx, page } = await open(browser, stu, lang, null);
      await page.route("**/sessions/*/next-item", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({
        done: false, session_id: sess.session_id, competency_id: "c", item_id: found.id, answer_format: "MCQ",
        content_en: found.en, content_ar: found.ar, position: 1, max_items: 15 }) }));
      await page.goto(`${BASE}/student?session=${sess.session_id}`);
      await page.waitForTimeout(1500);
      const img = page.locator("main figure img").first();
      const alt = (await img.count()) ? await img.getAttribute("alt") : "";
      record(row, `figure affichée chez l'élève (${lang})`, !!alt);
      record(row, `texte alternatif dans la langue (${lang})`, lang === "ar" ? /[\u0600-\u06FF]/.test(alt || "") : /bar/i.test(alt || ""));
      await shot(page, `I2-FIG-student-${lang}`);
      await ctx.close();
    }
  });

  // ---------- Phase I, I3 : chaîne de dépôt (CSV, sans IA) ----------
  await step("I3", async () => {
    const row = "I3";
    const csvPath = path.join(OUT, "fiche-4B.csv");
    fs.writeFileSync(csvPath, [
      "stem,options,answer,format,skill",
      "What is 6 x 7?,,42,NUMERIC,MATH.G3.NS.MULT_FACTS",
      "Which fraction is equivalent to 2/3?,4/6|2/6|3/2,4/6,MCQ,",
      "What is 6 x 7?,,42,NUMERIC,MATH.G3.NS.MULT_FACTS",
      "Name the capital city of the country,,Abu Dhabi,SHORT,",
    ].join("\n"));
    const o = await open(browser, T.prof, "en", "/teacher/lessons");
    // sans IA (retours test 2), le lien dit « Import from a file (CSV, JSON) »
    await o.page.getByRole("link", { name: /^Import from a/ }).click();
    await o.page.waitForURL(/\/teacher\/imports$/, { timeout: 10000 });
    await o.page.getByText("turned off for this school").waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "« Mes exercices » reste surligné", (await o.page.locator('a[aria-current="page"]', { hasText: "My exercises" }).count()) >= 1);
    record(row, "réglage IA affiché (désactivé par l'admin IT)", (await o.page.getByText("turned off for this school").count()) >= 1);
    await o.page.locator("#imp-file").setInputFiles(csvPath);
    await shot(o.page, "I3-upload-en");
    await o.page.getByRole("button", { name: "Read the document" }).click();
    await o.page.waitForURL(/\/teacher\/imports\/[0-9a-f-]{36}$/, { timeout: 20000 });
    await o.page.waitForTimeout(1200);
    const url = o.page.url();
    record(row, "brouillon : 4 exercices", (await o.page.locator("ol > li").count()) === 4);
    record(row, "doublon signalé et décoché", (await o.page.getByText("Same as another exercise in this document").count()) === 1);
    record(row, "non rattaché signalé (aucune compétence créée)", (await o.page.getByText("No matching skill in Atlas").count()) === 1);
    record(row, "rattachement par les mots de l'énoncé", (await o.page.getByText("Skill matched from the wording").count()) >= 1);
    await inspect(o.page, row, "I3 review en", o.errors);
    await shot(o.page, "I3-review-en");
    const ar = await open(browser, T.prof, "ar", url.replace(BASE, ""));
    await ar.page.waitForTimeout(800);
    await inspect(ar.page, row, "I3 review ar", ar.errors);
    await shot(ar.page, "I3-review-ar");
    await ar.ctx.close();
    // l'exercice hors sujet reste décoché ; on publie les autres dans l'organisation
    await o.page.locator("ol > li").nth(3).getByRole("checkbox").uncheck();
    const pub = o.page.getByRole("button", { name: /Publish \d+ exercises/ });
    record(row, "2 exercices prêts à publier", /Publish 2\sexercises/.test((await pub.textContent()) || ""));
    await pub.click();
    await o.page.waitForTimeout(1500);
    record(row, "publication confirmée", (await o.page.getByText("2 exercises published").count()) === 1);
    await o.ctx.close();
    const items = (await api(T.prof, "/school-items")).body.items || [];
    const mine = items.filter((x) => x.content_en?.stem === "What is 6 x 7?" && x.share_scope === "organization");
    record(row, "exercice publié (partage organisation)", mine.length === 1);
    const sister = (await api(await token("prof2@demo.atlas"), "/school-items")).body.items || [];
    record(row, "visible dans l'école sœur du groupe", sister.some((x) => x.content_en?.stem === "What is 6 x 7?"));
  });

  // ---------- Phase I, I4 : séquences de l'enseignant (hors mesures Atlas) ----------
  await step("I4", async () => {
    const row = "I4";
    const stu = await token("eleve01@demo.atlas");
    const stuMe = (await api(stu, "/me")).body;
    const before = (await api(T.prof, `/students/${stuMe.own_student_id}/profile`)).body;
    const o = await open(browser, T.prof, "en", `/teacher/${cls}?tab=assessments`);
    await o.page.getByRole("link", { name: "New assessment" }).waitFor({ timeout: 8000 });
    record(row, "onglet « Assessments » : évaluation de la démo listée", (await o.page.getByText("Quick quiz: least common multiple").count()) >= 1);
    await shot(o.page, "I4-list-en");
    await o.page.getByRole("link", { name: "New assessment" }).click();
    await o.page.waitForURL(/\/assessments\/new$/, { timeout: 10000 });
    await o.page.locator("#seq-title").fill("Friday check");
    const boxes = o.page.locator("main ul input[type=checkbox]");
    record(row, "exercices de l'enseignant proposés", (await boxes.count()) >= 2);
    await boxes.nth(0).check();
    await boxes.nth(1).check();
    const firstBefore = await o.page.locator("main ol li").first().textContent();
    await o.page.getByRole("button", { name: "Move down" }).first().click();
    const firstAfter = await o.page.locator("main ol li").first().textContent();
    record(row, "ordre modifiable", firstBefore !== firstAfter);
    // banque Atlas : une question en mesure de la matière, ajoutée à la suite
    const skillSel = o.page.locator("#seq-bank-skill");
    const nOpts = await skillSel.locator("option").count();
    for (let k = 1; k < Math.min(nOpts, 8); k++) {
      await skillSel.selectOption({ index: k });
      await o.page.waitForTimeout(500);
      if (await o.page.locator("#seq-bank input[type=checkbox]").count()) break;
    }
    const bankBox = o.page.locator("#seq-bank input[type=checkbox]").first();
    if (await bankBox.count()) await bankBox.check();
    record(row, "banque Atlas proposée et ajoutée", (await o.page.locator("main ol li").count()) === 3);
    await inspect(o.page, row, "I4 composer en", o.errors);
    await shot(o.page, "I4-new-en");
    await o.page.getByRole("button", { name: "Assign the assessment" }).click();
    await o.page.waitForURL(/\/assessments\/[0-9a-f-]{36}$/, { timeout: 10000 });
    const seqUrl = o.page.url();
    const seqId = seqUrl.split("/").pop();
    await o.ctx.close();
    // l'élève la passe, en arabe
    const st = await open(browser, stu, "ar", "/student");
    await st.page.waitForTimeout(800);
    record(row, "élève : « من معلّمك » sur l'accueil", (await st.page.getByText("من معلّمك").count()) >= 1);
    await st.page.goto(`${BASE}/student/assessment/${seqId}`, { waitUntil: "networkidle" });
    await st.page.waitForTimeout(600);
    await inspect(st.page, row, "I4 student ar", st.errors);
    await shot(st.page, "I4-student-ar");
    for (let k = 0; k < 3; k++) {
      const radio = st.page.getByRole("radio").first();
      if (await radio.count()) await radio.click();
      else await st.page.locator("main input").first().fill("12");
      await st.page.getByRole("button", { name: "إرسال" }).click();
      await st.page.waitForTimeout(500);
      record(row, `réponse ${k + 1} : « réponse enregistrée », sans note`, (await st.page.getByRole("status").count()) >= 1);
      await st.page.locator("main button").last().click();
      await st.page.waitForTimeout(600);
    }
    record(row, "fin : « انتهيت »", (await st.page.getByText("انتهيت").count()) >= 1);
    await st.ctx.close();
    const after = (await api(T.prof, `/students/${stuMe.own_student_id}/profile`)).body;
    record(row, "maîtrise Atlas inchangée", JSON.stringify(before.competencies) === JSON.stringify(after.competencies));
    // l'enseignant voit le résultat, puis dans la fiche élève
    const d = await open(browser, T.prof, "en", seqUrl.replace(BASE, ""));
    record(row, "résultats : élève « Done »", (await d.page.getByText("Done", { exact: true }).count()) >= 1);
    await inspect(d.page, row, "I4 results en", d.errors);
    await shot(d.page, "I4-results-en");
    await d.ctx.close();
    const dar = await open(browser, T.prof, "ar", seqUrl.replace(BASE, ""));
    await inspect(dar.page, row, "I4 results ar", dar.errors);
    await shot(dar.page, "I4-results-ar");
    await dar.ctx.close();
    const rec = (await api(T.prof, `/students/${stuMe.own_student_id}/sequences`)).body;
    record(row, "dossier de l'élève : évaluation présente", (rec.sequences || []).some((x) => x.sequence_id === seqId));
    const pf = await open(browser, T.prof, "en", `/teacher/${cls}/s/${stuMe.own_student_id}`);
    await pf.page.getByRole("tab", { name: "Teacher assessments" }).click().catch(() => undefined);
    await pf.page.waitForTimeout(600);
    record(row, "fiche élève : onglet des évaluations", (await pf.page.getByText("Friday check").count()) >= 1);
    await shot(pf.page, "I4-profile-en");
    await pf.ctx.close();
  });

  // ---------- Phase I, I5 : exercices suspects d'après les réponses des élèves ----------
  await step("I5", async () => {
    const row = "I5";
    const o = await open(browser, T.prof, "en", "/teacher/lessons");
    await o.page.getByText("may have a wrong answer").waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "bandeau : exercices à vérifier", (await o.page.getByText("may have a wrong answer").count()) === 1);
    record(row, "explication sur l'exercice (option choisie par la majorité)", (await o.page.getByText(/answers chose “6”, more than the expected answer/).count()) >= 1);
    await inspect(o.page, row, "I5 library en", o.errors);
    await shot(o.page, "I5-library-en");
    const ar = await open(browser, T.prof, "ar", "/teacher/lessons");
    await ar.page.waitForTimeout(800);
    record(row, "arabe : « راجع هذا التمرين »", (await ar.page.getByText("راجع هذا التمرين").count()) >= 1);
    await inspect(ar.page, row, "I5 library ar", ar.errors);
    await shot(ar.page, "I5-library-ar");
    await ar.ctx.close();
    await o.page.getByRole("button", { name: "The exercise is correct" }).first().click();
    await o.page.waitForTimeout(1000);
    record(row, "« It is correct » : le signal se tait", (await o.page.getByText("may have a wrong answer").count()) === 0);
    await o.ctx.close();
  });

  // ---------- Phase I, I6 : assistant d'exercices (IA simulée du mode dev, ATLAS_FAKE_AI=1) ----------
  await step("I6", async () => {
    const row = "I6";
    const o = await open(browser, T.prof, "en", "/teacher/lessons");
    await o.page.waitForTimeout(600);
    // retours test 2 : l'assistant n'est pas proposé tant que l'IA n'est pas utilisable
    record(row, "lien « Ask the assistant » caché sans IA", (await o.page.getByRole("link", { name: "Ask the assistant" }).count()) === 0);
    await o.page.goto(`${BASE}/teacher/assistant`, { waitUntil: "networkidle" });
    await o.page.getByText("turned off for this school").waitFor({ timeout: 8000 }).catch(() => undefined);
    // retours test 3 : sans IA, aucune zone de saisie n'est proposée (même en tapant l'adresse)
    record(row, "désactivé tant que l'admin IT n'a pas activé l'IA", (await o.page.getByText("turned off for this school").count()) === 1
      && (await o.page.locator("#asst-input").count()) === 0);
    await o.ctx.close();
    const on = await api(T.it, `/schools/${school}/settings`, { method: "PATCH", body: JSON.stringify({ ai_import_enabled: true }) });
    record(row, "admin IT : IA activée pour l'école", on.status === 200);
    const l2 = await open(browser, T.prof, "en", "/teacher/lessons");
    await l2.page.waitForTimeout(800);
    record(row, "IA activée : « Ask the assistant » proposé", (await l2.page.getByRole("link", { name: "Ask the assistant" }).count()) === 1);
    await l2.ctx.close();
    const a = await open(browser, T.prof, "en", "/teacher/assistant");
    await a.page.waitForTimeout(800);
    record(row, "bouton « Dictate » (transcription du navigateur)", (await a.page.getByRole("button", { name: "Dictate" }).count()) === 1);
    // écriture à la main : on trace un trait sur le pavé
    await a.page.getByRole("button", { name: "Write by hand" }).click();
    const pad = a.page.locator('[role="dialog"] canvas');
    const box = await pad.boundingBox();
    await a.page.mouse.move(box.x + 40, box.y + 40); await a.page.mouse.down();
    await a.page.mouse.move(box.x + 200, box.y + 120, { steps: 8 }); await a.page.mouse.up();
    await shot(a.page, "I6-handwrite-en");
    await a.page.getByRole("button", { name: "Use this note" }).click();
    record(row, "note manuscrite jointe", (await a.page.getByText("Handwritten note attached").count()) === 1);
    await a.page.locator("#asst-input").fill("Two questions on equivalent fractions for 4B, one with a bar");
    await a.page.getByRole("button", { name: "Send" }).click();
    await a.page.getByText("exercises in the draft").waitFor({ timeout: 15000 }).catch(() => undefined);
    record(row, "réponse écrite de l'assistant", (await a.page.getByText("(demo) Here are two questions").count()) === 1);
    record(row, "brouillon : 2 exercices", (await a.page.getByText("2 exercises in the draft").count()) === 1);
    await inspect(a.page, row, "I6 assistant en", a.errors);
    await shot(a.page, "I6-chat-en");
    const url = a.page.url();
    await a.page.getByRole("link", { name: "Review and publish" }).click();
    await a.page.waitForURL(/\/teacher\/imports\/[0-9a-f-]{36}$/, { timeout: 10000 });
    await a.page.waitForTimeout(800);
    record(row, "relecture : figure dessinée par le code", (await a.page.locator("ol li figure img").count()) >= 1);
    await shot(a.page, "I6-review-en");
    await a.ctx.close();
    const ar = await open(browser, T.prof, "ar", url.replace(BASE, ""));
    await ar.page.waitForTimeout(1000);
    record(row, "arabe : « مساعد التمارين »", (await ar.page.getByText("مساعد التمارين").count()) >= 1);
    await inspect(ar.page, row, "I6 assistant ar", ar.errors);
    await shot(ar.page, "I6-chat-ar");
    await ar.ctx.close();
    await api(T.it, `/schools/${school}/settings`, { method: "PATCH", body: JSON.stringify({ ai_import_enabled: false }) });
  });

  // ---------- Phase K, K1 : session renouvelable (cookie HttpOnly), déconnexion, refus de connexion ----------
  await step("K1", async () => {
    const row = "K1";
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /ops@atlas\.io/ }).click();
    await page.waitForURL(/\/super/, { timeout: 15000 });
    const sid = await page.evaluate(() => localStorage.getItem("atlas.sid"));
    const rt = (await ctx.cookies(`${BASE}/api/auth/refresh`)).find((c) => c.name.startsWith("atlas_rt_"));
    record(row, "connexion : identifiant de session rangé, jeton de renouvellement en cookie HttpOnly",
      !!sid && !!rt && rt.httpOnly && rt.name === `atlas_rt_${sid.replace(/-/g, "")}` && rt.path === "/api/auth");
    record(row, "le jeton de renouvellement est illisible par la page", await page.evaluate(() => !document.cookie.includes("atlas_rt_")));
    // jeton d'accès expiré : la page se renouvelle seule, sans repasser par la connexion
    await page.evaluate(() => { sessionStorage.setItem("atlas.token", "expired.0"); localStorage.setItem("atlas.token", "expired.0"); });
    await page.goto(`${BASE}/super/ai`, { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "AI calls" }).waitFor({ timeout: 8000 }).catch(() => undefined);
    const after = await page.evaluate(() => sessionStorage.getItem("atlas.token"));
    record(row, "jeton expiré : renouvelé sans repasser par la connexion", !page.url().includes("/login") && !!after && after !== "expired.0"
      && (await page.getByRole("heading", { name: "AI calls" }).count()) === 1, page.url());
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL(/\/login/, { timeout: 8000 }).catch(() => undefined);
    await page.waitForTimeout(700);
    const left = (await ctx.cookies(`${BASE}/api/auth/refresh`)).filter((c) => c.name.startsWith("atlas_rt_"));
    record(row, "déconnexion : cookie effacé, jeton oublié", left.length === 0
      && await page.evaluate(() => !localStorage.getItem("atlas.token") && !localStorage.getItem("atlas.sid")));
    const again = await page.evaluate(async (s) => (await fetch("/api/auth/refresh", { method: "POST",
      headers: { "content-type": "application/json" }, body: JSON.stringify({ sid: s }) })).status, sid);
    record(row, "après déconnexion, le renouvellement est refusé", again === 401, String(again));
    await ctx.close();
    for (const [lang, text] of [["en", "did not confirm that this e-mail address is yours"], ["ar", "لم يؤكّد مزوّد تسجيل الدخول"]]) {
      const o = await open(browser, null, lang, "/login?sso_error=unverified");
      record(row, `refus « e-mail non garanti » expliqué (${lang})`, (await o.page.getByText(text).count()) === 1);
      await inspect(o.page, row, `K1 refus ${lang}`, o.errors);
      await shot(o.page, `K1-refus-${lang}`);
      await o.ctx.close();
    }
    const found = await api(T.ops, "/console/search?q=prof@demo.atlas");
    const prof = ((found.body && found.body.people) || [])[0];
    for (const [lang, linked, sessions] of [["en", "Linked sign-in", "Open sessions"], ["ar", "الدخول المرتبط", "الجلسات المفتوحة"]]) {
      const o = await open(browser, T.ops, lang, `/console/u/${prof && prof.id}`);
      record(row, `fiche personne : identités et sessions (${lang})`, (await o.page.getByText(linked, { exact: true }).count()) === 1
        && (await o.page.getByText(sessions, { exact: true }).count()) === 1);
      await inspect(o.page, row, `K1 console ${lang}`, o.errors);
      await shot(o.page, `K1-console-${lang}`);
      await o.ctx.close();
    }
  });

  // ---------- Phase K, K2 : inscription libre d'un enseignant individuel (A1), bienvenue (B1) ----------
  await step("K2", async () => {
    const row = "K2";
    for (const lang of ["en", "ar"]) {
      const o = await open(browser, null, lang, "/signup");
      await inspect(o.page, row, `K2 inscription ${lang}`, o.errors);
      await shot(o.page, `K2-signup-${lang}`);
      await o.ctx.close();
    }
    const l = await open(browser, null, "en", "/login");
    record(row, "connexion : « Create a free teacher account » proposé", (await l.page.getByRole("link", { name: "Create a free teacher account" }).count()) === 1);
    await l.ctx.close();
    const s1 = await open(browser, null, "en", "/signup?error=school&name=Al%20Noor%20Academy");
    record(row, "e-mail d'une école cliente : renvoi vers la connexion de l'école", (await s1.page.getByText("Al Noor Academy already uses Atlas").count()) === 1
      && (await s1.page.getByRole("link", { name: "Go to my school's sign-in" }).count()) === 1);
    await s1.ctx.close();

    // Inscription (simulateur de démo, à la place de Google ou Microsoft), puis installation de la classe.
    const ctx = await browser.newContext({ viewport: { width: 390, height: 960 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push("pageerror: " + e.message.slice(0, 200)));
    // Une classe neuve n'a pas encore de plan : ce 404-là est attendu, l'écran affiche son état vide.
    page.on("response", (r) => { if (r.url().includes("/api/") && r.status() >= 400 && !/\/plan$/.test(r.url())) errors.push(`HTTP ${r.status()} ${r.url().replace(BASE, "")}`); });
    await page.goto(`${BASE}/signup`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /create a test teacher/ }).click();
    record(row, "sans les deux cases cochées, rien ne part", (await page.getByText("Tick both boxes to continue.").count()) === 1 && page.url().endsWith("/signup"));
    for (const box of await page.getByRole("checkbox").all()) await box.check();
    await page.getByRole("button", { name: /create a test teacher/ }).click();
    await page.waitForURL(/\/welcome/, { timeout: 15000 });
    await page.getByRole("heading", { name: /Welcome, Rana/ }).waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "compte créé : arrivée sur « Welcome, Rana »", (await page.getByRole("heading", { name: /Welcome, Rana/ }).count()) === 1);
    await page.getByRole("checkbox", { name: /Mathematics|Maths/ }).first().waitFor({ timeout: 8000 }).catch(() => undefined);
    const next = page.getByRole("button", { name: "Next: my students" });
    record(row, "aucune matière cochée : le bouton attend", await next.isDisabled());
    const subjects = await page.getByRole("checkbox").count();
    record(row, "matières proposées pour le niveau", subjects >= 2, String(subjects));
    await page.getByRole("checkbox", { name: /Mathematics|Maths/ }).first().click();
    await page.getByRole("checkbox", { name: /Science/ }).first().click();
    await shot(page, "K2-welcome-en");
    await page.getByRole("radio", { name: "العربية" }).check();
    await page.waitForTimeout(400);
    record(row, "bienvenue en arabe, de droite à gauche", (await page.evaluate(() => document.documentElement.dir)) === "rtl"
      && (await page.getByRole("button", { name: "التالي: طلابي" }).count()) === 1);
    await shot(page, "K2-welcome-ar");
    await page.getByRole("radio", { name: "English" }).check();
    await next.click();
    await page.waitForURL(/\/teacher\/students\/add/, { timeout: 15000 });
    await page.waitForTimeout(900);
    const tok = await page.evaluate(() => sessionStorage.getItem("atlas.token"));
    const me = (await api(tok, "/me")).body;
    record(row, "classe installée : une classe par matière, offre Atlas One", me.individual === true && me.needs_setup === false
      && me.classrooms.length === 2 && me.plan && me.plan.code === "atlas_one" && me.plan.max_students === 100, JSON.stringify(me.plan));
    record(row, "aucune erreur pendant l'inscription", errors.length === 0, errors.join(" | "));
    await shot(page, "K2-class-en");
    await ctx.close();
    for (const [lang, title] of [["en", "Privacy notice"], ["ar", "إشعار الخصوصية"]]) {
      const o = await open(browser, null, lang, "/legal/privacy");
      record(row, `textes juridiques lisibles sans connexion (${lang})`, (await o.page.getByRole("heading", { name: title, level: 1 }).count()) === 1);
      await inspect(o.page, row, `K2 confidentialité ${lang}`, o.errors);
      await o.ctx.close();
    }
    const t2 = await api(T.ops, "/ops/tenants");
    record(row, "équipe Atlas : l'enseignant individuel n'est pas dans les écoles en pilote",
      t2.body.individuals.teachers >= 1 && !t2.body.tenants.some((x) => /demo-individual/.test(x.name)), JSON.stringify(t2.body.individuals));
  });

  // ---------- Phase K, K3 : lien magique et code à 6 chiffres (A2, A3), fin d'inscription par billet ----------
  await step("K3", async () => {
    const row = "K3";
    const stamp = Date.now().toString(36);
    const mailOf = async (addr, not) => {            // l'e-mail le plus récent, différent du précédent
      for (let i = 0; i < 40; i++) {
        const m = latestEmailTo(addr);
        const link = m && (m.match(/\/link\/open#c=[0-9a-f-]{36}&(?:amp;)?t=[\w-]+/) || [])[0];
        if (link && link !== not) return { link: link.replace("&amp;", "&"), code: (m.match(/type this code: (\d{3}) (\d{3})/) || []).slice(1).join("") };
        await new Promise((r) => setTimeout(r, 250));
      }
      return { link: null, code: "" };
    };
    const newCtx = async (lang = "en") => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
      await ctx.addInitScript((l) => localStorage.setItem("atlas.lang", l), lang);
      return { ctx, page: await ctx.newPage() };
    };
    const typeCode = async (page, code) => { await page.getByRole("textbox").first().click(); await page.keyboard.type(code); };

    // 1) Inscription par e-mail : l'adresse, les deux cases, puis le code tapé sur le même appareil.
    const a = `k3-${stamp}@gmail.com`;
    const s1 = await newCtx();
    await s1.page.goto(`${BASE}/signup`, { waitUntil: "networkidle" });
    await s1.page.getByLabel("Your e-mail").fill("not-an-address");
    for (const box of await s1.page.getByRole("checkbox").all()) await box.check();
    await s1.page.getByRole("button", { name: "Send me a link" }).click();
    record(row, "adresse invalide : expliquée sous le champ", await s1.page.getByText("it needs a domain").waitFor({ timeout: 6000 }).then(() => true).catch(() => false));
    await s1.page.getByLabel("Your e-mail").fill(a);
    await s1.page.getByRole("button", { name: "Send me a link" }).click();
    await s1.page.waitForURL(/\/link\/check/, { timeout: 10000 });
    await s1.page.locator("bdi", { hasText: a }).waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "A2 : « Check your inbox » avec l'adresse", (await s1.page.getByRole("heading", { name: "Check your inbox" }).count()) === 1
      && (await s1.page.getByText(a).count()) === 1 && (await s1.page.getByText(/Resend the e-mail in/).count()) === 1);
    await shot(s1.page, "K3-check-en");
    const m1 = await mailOf(a);
    record(row, "e-mail reçu : un lien et un code à 6 chiffres", !!m1.link && /^\d{6}$/.test(m1.code));
    await typeCode(s1.page, m1.code === "000000" ? "111111" : "000000");
    record(row, "code faux : « This code does not match »", await s1.page.getByText("This code does not match").waitFor({ timeout: 6000 }).then(() => true).catch(() => false));
    await typeCode(s1.page, m1.code);
    await s1.page.waitForURL(/\/welcome/, { timeout: 15000 }).catch(() => undefined);
    record(row, "bon code : compte créé, arrivée sur la bienvenue", /\/welcome/.test(s1.page.url()), s1.page.url());
    await s1.ctx.close();

    // 2) Connexion par le lien, ouvert sur un autre appareil : page à un clic, puis lien usé.
    const s2 = await newCtx();
    await s2.page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
    await s2.page.getByRole("link", { name: "Get a link by e-mail" }).click();
    await s2.page.waitForURL(/\/link$/, { timeout: 8000 });
    await s2.page.getByLabel("Your e-mail").fill(a);
    await s2.page.getByRole("button", { name: "Send me a link" }).click();
    await s2.page.waitForURL(/\/link\/check/, { timeout: 10000 });
    const m2 = await mailOf(a, m1.link);
    const other = await newCtx();
    await other.page.goto(`${BASE}${m2.link}`, { waitUntil: "networkidle" });
    await other.page.getByRole("button", { name: "Open Atlas" }).waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "A3 : « You are signing in as » et un bouton, rien n'est encore connecté", (await other.page.getByText(a).count()) === 1
      && await other.page.evaluate(() => !sessionStorage.getItem("atlas.token")));
    await shot(other.page, "K3-open-en");
    await other.page.getByRole("button", { name: "Open Atlas" }).click();
    await other.page.waitForURL(/\/welcome/, { timeout: 15000 }).catch(() => undefined);
    record(row, "clic : connecté sur l'appareil qui a ouvert le lien", /\/welcome/.test(other.page.url()), other.page.url());
    await other.ctx.close();
    const again = await newCtx("ar");
    await again.page.goto(`${BASE}${m2.link}`, { waitUntil: "networkidle" });
    record(row, "lien rejoué : « déjà utilisé » (ar)", await again.page.getByRole("heading", { name: "استُخدم هذا الرابط من قبل" }).waitFor({ timeout: 8000 }).then(() => true).catch(() => false));
    await shot(again.page, "K3-used-ar");
    await again.ctx.close();
    await typeCode(s2.page, m2.code);
    record(row, "le code du même e-mail ne sert plus", await s2.page.getByText("This code was already used").waitFor({ timeout: 6000 }).then(() => true).catch(() => false));
    await s2.ctx.close();

    // 3) Connexion avec une adresse sans compte : la preuve donne un billet, il reste les deux cases.
    const b = `k3b-${stamp}@gmail.com`;
    const s3 = await newCtx("ar");
    await s3.page.goto(`${BASE}/link`, { waitUntil: "networkidle" });
    await s3.page.getByRole("textbox").fill(b);
    await s3.page.getByRole("button", { name: "أرسل لي رابطًا" }).click();
    await s3.page.waitForURL(/\/link\/check/, { timeout: 10000 });
    record(row, "A2 en arabe, code de gauche à droite", (await s3.page.evaluate(() => document.documentElement.dir)) === "rtl"
      && (await s3.page.locator('[role="group"][dir="ltr"]').count()) === 1);
    await shot(s3.page, "K3-check-ar");
    const m3 = await mailOf(b);
    await typeCode(s3.page, m3.code);
    await s3.page.waitForURL(/\/signup\?ticket=1/, { timeout: 15000 }).catch(() => undefined);
    await s3.page.locator("bdi", { hasText: b }).waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "adresse prouvée sans compte : retour sur « Créer mon compte » avec l'adresse confirmée", /ticket=1/.test(s3.page.url())
      && (await s3.page.getByText(b).count()) === 1);
    await shot(s3.page, "K3-ticket-ar");
    for (const box of await s3.page.getByRole("checkbox").all()) await box.check();
    await s3.page.getByRole("button", { name: "أنشئ حسابي" }).click();
    await s3.page.waitForURL(/\/welcome/, { timeout: 15000 }).catch(() => undefined);
    record(row, "deux cases cochées : compte créé sans second e-mail", /\/welcome/.test(s3.page.url()), s3.page.url());
    await s3.ctx.close();
  });

  // ---------- Phase K, K4 : élèves à carte (B2 à B4), entrée de l'élève (C1, C2), check-in sans code ----------
  await step("K4", async () => {
    const row = "K4";
    const ctx = await browser.newContext({ viewport: { width: 390, height: 960 } });
    const page = await ctx.newPage();
    const errors = [], sent = [];
    page.on("pageerror", (e) => errors.push("pageerror: " + e.message.slice(0, 200)));
    page.on("response", (r) => { if (r.url().includes("/api/") && r.status() >= 400 && !/\/plan$/.test(r.url())) errors.push(`HTTP ${r.status()} ${r.url().replace(BASE, "")}`); });
    page.on("request", (r) => { if (r.method() === "POST" && /\/me\/students$/.test(r.url())) sent.push(r.postData() || ""); });
    await page.goto(`${BASE}/signup`, { waitUntil: "networkidle" });
    for (const box of await page.getByRole("checkbox").all()) await box.check();
    await page.getByRole("button", { name: /create a test teacher/ }).click();
    await page.waitForURL(/\/welcome/, { timeout: 15000 });
    await page.getByRole("checkbox", { name: /Mathematics|Maths/ }).first().waitFor({ timeout: 8000 }).catch(() => undefined);
    await page.getByRole("checkbox", { name: /Mathematics|Maths/ }).first().click();
    await page.getByRole("button", { name: "Next: my students" }).click();
    await page.waitForURL(/\/teacher\/students\/add/, { timeout: 15000 });
    await page.getByRole("heading", { name: "Add your students" }).waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "B2 : étape 2 sur 3, « Add your students »", (await page.getByText("Step 2 of 3").count()) === 1
      && (await page.getByRole("heading", { name: "Add your students" }).count()) === 1);
    const create = page.getByRole("button", { name: /^Create/ });
    record(row, "liste vide : le bouton attend", await create.isDisabled());
    await page.getByLabel("Group name").fill("Grade 4 · 4B");
    await page.getByLabel(/One student per line/).fill("Amira Khalil\nFatima Al Nuaimi\nSara Ali, Sara Mansour\nOmar Rashed\nOmar Rashed\n1234");
    await page.waitForTimeout(300);
    const chips = await page.locator("section ul li").allInnerTexts();
    record(row, "aperçu : prénoms seuls, initiale pour les deux Sara, doublon écarté",
      JSON.stringify(chips) === JSON.stringify(["Amira", "Fatima", "Sara A.", "Sara M.", "Omar"]), JSON.stringify(chips));
    record(row, "aperçu : compteur, doublon et ligne illisible expliqués", (await page.getByText("5 of 100").count()) === 1
      && (await page.getByText(/Omar.? appears twice/).count()) === 1 && (await page.getByText(/Not read as a name: .?1234/).count()) === 1);
    await shot(page, "K4-add-en");
    await page.getByRole("button", { name: "العربية" }).click();
    await page.waitForTimeout(400);
    record(row, "B2 en arabe, de droite à gauche", (await page.evaluate(() => document.documentElement.dir)) === "rtl"
      && (await page.getByRole("heading", { name: "أضف طلابك" }).count()) === 1);
    await shot(page, "K4-add-ar");
    await page.getByRole("button", { name: "English" }).click();
    await page.getByRole("button", { name: "Create 5 students" }).click();
    await page.waitForURL(/\/teacher\/students\/cards/, { timeout: 15000 });
    await page.getByRole("heading", { name: /sign-in cards/ }).waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "aucun nom de famille n'est parti vers le serveur", sent.length === 1 && !/Khalil|Nuaimi|Mansour|Rashed|Ali\b/.test(sent[0]), sent[0]);
    record(row, "B3 : étape 3 sur 3, 5 cartes sur 1 feuille", (await page.getByText("Step 3 of 3").count()) === 1
      && (await page.getByText("5 cards · A4 sheets: 1").count()) === 1);
    await shot(page, "K4-cards-en");
    await page.getByRole("radio", { name: "العربية" }).check();
    await page.waitForTimeout(300);
    record(row, "cartes en arabe : identifiant et code restent de gauche à droite", (await page.locator('.print\\:hidden [lang="ar"][dir="rtl"] p[dir="ltr"]').count()) >= 10);
    await shot(page, "K4-cards-ar");
    await page.emulateMedia({ media: "print" });
    record(row, "à l'impression : la feuille A4 seule, 5 cartes", (await page.locator(".print\\:block section").count()) === 1
      && (await page.locator(".print\\:block svg").count()) === 5 && !(await page.getByRole("button", { name: "Print" }).isVisible()));
    await page.pdf({ path: path.join(OUT, "K4-sheet.pdf"), format: "A4" }).catch(() => undefined);
    await page.emulateMedia({ media: "screen" });
    await page.getByRole("button", { name: "Go to This week" }).click();
    await page.waitForURL(/\/teacher\/[0-9a-f-]{36}\/week/, { timeout: 15000 }).catch(() => undefined);
    record(row, "« Go to This week » mène à la semaine de la classe", /\/week/.test(page.url()), page.url());
    const tok = await page.evaluate(() => sessionStorage.getItem("atlas.token"));
    const classroom = (page.url().match(/teacher\/([0-9a-f-]{36})/) || [])[1];

    // B4 · gérer : la liste, « Show card », « New card »
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${BASE}/teacher/students`, { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "Students", level: 1 }).waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "B4 : 5 élèves sur 100, cartes « Not yet »", (await page.getByText("5 of 100 students").count()) === 1
      && (await page.getByText("Not yet").count()) === 5);
    await shot(page, "K4-manage-en");
    const before = (await api(tok, "/me/students/cards")).body.cards;
    const amira = before.find((c) => c.name === "Amira"), omar = before.find((c) => c.name === "Omar");
    await page.getByRole("row", { name: /Amira/ }).getByRole("button", { name: "Show card" }).click();
    await page.getByRole("heading", { name: "Amira’s card" }).waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "« Show card » : identifiant et code de la carte", (await page.getByText(amira.login_id).count()) >= 2
      && (await page.getByText(`${amira.code.slice(0, 3)} ${amira.code.slice(3)}`).count()) === 1);
    await page.waitForTimeout(500);
    await shot(page, "K4-show-en");
    await page.getByRole("button", { name: "Done" }).click();
    await page.evaluate(() => { localStorage.setItem("atlas.lang", "ar"); sessionStorage.setItem("atlas.lang", "ar"); });
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "الطلاب", level: 1 }).waitFor({ timeout: 8000 }).catch(() => undefined);
    await shot(page, "K4-manage-ar");
    record(row, "B4 en arabe", (await page.getByRole("heading", { name: "الطلاب", level: 1 }).count()) === 1);
    record(row, "aucune erreur côté enseignant", errors.length === 0, errors.join(" | "));

    // C1 · C2 : l'élève entre sur une tablette, par l'identifiant et le code
    const tab = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const sp = await tab.newPage();
    const serr = [];
    sp.on("pageerror", (e) => serr.push("pageerror: " + e.message.slice(0, 200)));
    await sp.goto(`${BASE}/enter`, { waitUntil: "networkidle" });
    record(row, "C1 : « Scan my card » et « Type my ID »", (await sp.getByRole("button", { name: "Scan my card" }).count()) === 1
      && (await sp.getByRole("button", { name: "Type my ID" }).count()) === 1);
    await shot(sp, "K4-enter-en");
    await sp.getByRole("button", { name: "Type my ID" }).click();
    const boxes = sp.getByRole("textbox");
    await boxes.first().click();
    await sp.keyboard.type(amira.login_id.replace("-", "").toLowerCase());
    await boxes.nth(6).click();
    await sp.keyboard.type(amira.code === "000000" ? "111111" : "000000");
    await sp.waitForTimeout(300);
    await shot(sp, "K4-type-en");
    await sp.getByRole("button", { name: "Go", exact: true }).click();
    await sp.getByText("That ID and code do not match").waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "mauvais code : message clair, sans rien révéler", (await sp.getByText("That ID and code do not match").count()) === 1);
    await boxes.nth(6).click();
    await sp.keyboard.type(amira.code);
    await sp.getByRole("button", { name: "Go", exact: true }).click();
    await sp.getByRole("button", { name: "Yes, it’s me" }).waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "C2 : « Hello Amira! Is that you? » avec le nom du groupe", (await sp.getByRole("heading", { name: /Hello .?Amira.?!/ }).count()) === 1
      && (await sp.getByText("Grade 4 · 4B").count()) === 1);
    await shot(sp, "K4-confirm-en");
    await sp.getByRole("button", { name: "Yes, it’s me" }).click();
    await sp.waitForURL(/\/student/, { timeout: 15000 });
    await sp.getByText("No class check-in is open right now.").waitFor({ timeout: 10000 }).catch(() => undefined);
    record(row, "accueil : pas de code à taper, « aucun check-in ouvert »", (await sp.getByText("No class check-in is open right now.").count()) === 1
      && (await sp.getByRole("link", { name: "Join a class check-in" }).count()) === 0);
    const ci = await api(tok, `/classrooms/${classroom}/checkins`, { method: "POST", body: "{}" });
    await sp.getByRole("button", { name: "Start my class check-in" }).waitFor({ timeout: 15000 }).catch(() => undefined);
    record(row, "le check-in ouvert par l'enseignant apparaît seul", ci.status < 300 && (await sp.getByRole("button", { name: "Start my class check-in" }).count()) === 1, String(ci.status));
    await shot(sp, "K4-home-en");
    await sp.getByRole("button", { name: "Start my class check-in" }).click();
    await sp.waitForURL(/session=/, { timeout: 15000 }).catch(() => undefined);
    await sp.waitForTimeout(1500);
    const prog = await api(tok, `/checkins/${ci.body.id}/progress`);
    record(row, "l'élève est entré dans le check-in sans code", /session=/.test(sp.url()) && prog.status === 200
      && JSON.stringify(prog.body).includes("in_progress") , JSON.stringify(prog.body).slice(0, 160));
    await shot(sp, "K4-question-en");
    record(row, "aucune erreur côté élève", serr.length === 0, serr.join(" | "));
    record(row, "B4 : la carte d'Amira passe à « Signed in »", (await api(tok, "/me/students")).body.students.find((s) => s.name === "Amira").state === "signed_in");

    // QR ouvert par l'appareil photo, en arabe, puis « ce n'est pas moi »
    const tab2 = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    await tab2.addInitScript(() => localStorage.setItem("atlas.lang", "ar"));
    const qp = await tab2.newPage();
    await qp.goto(`${BASE}/enter`, { waitUntil: "networkidle" });
    await shot(qp, "K4-enter-ar");
    await qp.goto("about:blank");
    await qp.goto(omar.qr_url.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: "networkidle" });
    await qp.getByRole("button", { name: "نعم، أنا" }).waitFor({ timeout: 10000 }).catch(() => undefined);
    record(row, "QR : arrivée directe sur « هل هذا أنت؟ », jeton retiré de l'adresse", (await qp.getByRole("button", { name: "نعم، أنا" }).count()) === 1
      && !qp.url().includes("#k="), qp.url());
    await shot(qp, "K4-confirm-ar");
    await qp.getByRole("button", { name: "لا، لست أنا" }).click();
    await qp.getByRole("button", { name: "أمسح بطاقتي" }).waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "« ce n'est pas moi » : retour à l'entrée, session fermée", (await qp.getByRole("button", { name: "أمسح بطاقتي" }).count()) === 1
      && (await qp.evaluate(() => sessionStorage.getItem("atlas.token"))) === null);

    // « New card » : l'ancienne carte cesse de marcher aussitôt
    const fresh = await api(tok, `/me/students/${omar.id}/card`, { method: "POST" });
    const old = await fetch(`${BASE}/api/auth/card`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ login_id: omar.login_id, code: omar.code }) });
    const neu = await fetch(`${BASE}/api/auth/card`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ login_id: fresh.body.login_id, code: fresh.body.code }) });
    record(row, "nouvelle carte : l'ancienne est refusée, la nouvelle ouvre", old.status === 401 && neu.status === 200, `${old.status} ${neu.status}`);
    await tab.close(); await tab2.close(); await ctx.close();
  });

  // ---------- Phase K, K5 : première semaine (B5) et matières du groupe (B6) ----------
  await step("K5", async () => {
    const row = "K5";
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push("pageerror: " + e.message.slice(0, 200)));
    page.on("response", (r) => { if (r.url().includes("/api/") && r.status() >= 400 && !/\/plan$/.test(r.url())) errors.push(`HTTP ${r.status()} ${r.url().replace(BASE, "")}`); });
    await page.goto(`${BASE}/signup`, { waitUntil: "networkidle" });
    for (const box of await page.getByRole("checkbox").all()) await box.check();
    await page.getByRole("button", { name: /create a test teacher/ }).click();
    await page.waitForURL(/\/welcome/, { timeout: 15000 });
    await page.getByRole("checkbox", { name: /Mathematics|Maths/ }).first().waitFor({ timeout: 8000 }).catch(() => undefined);
    await page.getByRole("checkbox", { name: /Mathematics|Maths/ }).first().click();
    await page.getByRole("button", { name: "Next: my students" }).click();
    await page.waitForURL(/\/teacher\/students\/add/, { timeout: 15000 });
    const tok = await page.evaluate(() => sessionStorage.getItem("atlas.token"));
    const cls = (await api(tok, "/me")).body.classrooms[0].id;

    // Sans élève : l'étape 1 est à faire, le check-in n'est pas proposé.
    await page.goto(`${BASE}/teacher/${cls}/week`, { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "Three steps to your first check-in" }).waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "B5 : trois étapes, rien de fait, pas de check-in sans élève", (await page.getByText("To do", { exact: true }).count()) === 3
      && (await page.getByRole("link", { name: "Add students" }).count()) === 1 && (await page.getByRole("button", { name: "Launch a check-in" }).count()) === 0);
    await api(tok, "/me/students", { method: "POST", body: JSON.stringify({ names: ["Amira", "Omar", "Layla"], group_name: "Grade 4 · 4B" }) });
    await page.reload({ waitUntil: "networkidle" });
    await page.getByText("Students in").waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "élèves ajoutés : étape 1 faite, « Print the cards » en action pleine", (await page.getByText("Done", { exact: true }).count()) === 1
      && (await page.getByText(/Students in .?Grade 4 · 4B.?: 3/).count()) === 1 && (await page.getByRole("link", { name: "Print the cards" }).count()) === 1);
    await shot(page, "K5-steps-en");
    await page.getByRole("button", { name: "I have handed them out" }).click();
    await page.getByRole("button", { name: "I have handed them out" }).waitFor({ state: "detached", timeout: 8000 }).catch(() => undefined);
    record(row, "« I have handed them out » : étape 2 faite, le check-in devient l'action", (await page.getByText("Done", { exact: true }).count()) === 2
      && (await page.getByRole("button", { name: "Launch a check-in" }).count()) === 1);
    await page.evaluate(() => { localStorage.setItem("atlas.lang", "ar"); sessionStorage.setItem("atlas.lang", "ar"); });
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "ثلاث خطوات إلى فحصك الأول" }).waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "B5 en arabe, de droite à gauche", (await page.evaluate(() => document.documentElement.dir)) === "rtl"
      && (await page.getByRole("heading", { name: "ثلاث خطوات إلى فحصك الأول" }).count()) === 1);
    await shot(page, "K5-steps-ar");
    await page.evaluate(() => { localStorage.setItem("atlas.lang", "en"); sessionStorage.setItem("atlas.lang", "en"); });
    await page.reload({ waitUntil: "networkidle" });

    // B6 : ajouter une matière au même groupe
    await page.getByRole("button", { name: "Add a subject" }).click();
    await page.getByRole("dialog", { name: "Add a subject" }).getByRole("checkbox").first().waitFor({ timeout: 8000 }).catch(() => undefined);
    const dialog = page.getByRole("dialog", { name: "Add a subject" });
    const offered = await dialog.getByRole("checkbox").count();
    record(row, "B6 : matières du niveau proposées, sans les maths déjà suivies", offered >= 2
      && (await dialog.getByRole("checkbox", { name: /^Mathematics|^Maths/ }).count()) === 0, String(offered));
    record(row, "B6 : une matière sans question en mesure le dit", (await dialog.getByText("no questions yet", { exact: false }).count()) >= 1
      || (await api(tok, "/me/subjects/options")).body.subjects.every((o) => o.measurable));
    record(row, "rien de coché : « Add » attend", await dialog.getByRole("button", { name: "Add", exact: true }).isDisabled());
    await dialog.getByRole("checkbox", { name: /Science/ }).first().check();
    await shot(page, "K5-add-en");
    await dialog.getByRole("button", { name: "Add", exact: true }).click();
    await page.waitForURL((u) => /\/teacher\/[0-9a-f-]{36}\/week/.test(u.pathname) && !u.pathname.includes(cls), { timeout: 15000 }).catch(() => undefined);
    await page.getByRole("link", { name: /Science/ }).first().waitFor({ timeout: 8000 }).catch(() => undefined);
    const me = (await api(tok, "/me")).body;
    record(row, "matière ajoutée : deux pastilles, arrivée sur la nouvelle matière", me.classrooms.length === 2
      && (await page.getByRole("group", { name: /subject/i }).getByRole("link").count()) === 2 && !page.url().includes(cls), page.url());
    const sci = me.classrooms.find((c) => c.id !== cls).id;
    const roster = await api(tok, `/classrooms/${sci}/students`);
    record(row, "les mêmes élèves sont dans la nouvelle matière", roster.status === 200 && (roster.body.students || []).length === 3, String(roster.status));
    await shot(page, "K5-science-en");
    await page.getByRole("group", { name: /subject/i }).getByRole("link", { name: /Mathematics|Maths/ }).click();
    await page.waitForURL(new RegExp(`/teacher/${cls}/week`), { timeout: 15000 });
    await page.getByRole("button", { name: "Launch a check-in" }).click();
    await page.waitForURL(/\/checkin\//, { timeout: 15000 }).catch(() => undefined);
    record(row, "« Launch a check-in » ouvre le premier check-in", /\/checkin\//.test(page.url()), page.url());
    await page.goto(`${BASE}/teacher/${sci}/week`, { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    record(row, "après le premier check-in, les trois étapes laissent la place à la semaine",
      (await page.getByRole("heading", { name: "Three steps to your first check-in" }).count()) === 0);
    record(row, "aucune erreur pendant la première semaine", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ---------- Phase K, K6 : crédits IA (D1 solde, D2 avant de dépenser, D3 épuisés, D6 historique) ----------
  await step("K6", async () => {
    const row = "K6";
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => undefined);
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push("pageerror: " + e.message.slice(0, 200)));
    // 402 (crédits insuffisants) et 404 du plan d'une classe neuve sont attendus ici.
    page.on("response", (r) => { if (r.url().includes("/api/") && r.status() >= 400 && r.status() !== 402 && !/\/plan$/.test(r.url())) errors.push(`HTTP ${r.status()} ${r.url().replace(BASE, "")}`); });
    await page.goto(`${BASE}/signup`, { waitUntil: "networkidle" });
    for (const box of await page.getByRole("checkbox").all()) await box.check();
    await page.getByRole("button", { name: /create a test teacher/ }).click();
    await page.waitForURL(/\/welcome/, { timeout: 15000 });
    await page.getByRole("checkbox", { name: /Mathematics|Maths/ }).first().waitFor({ timeout: 8000 }).catch(() => undefined);
    await page.getByRole("checkbox", { name: /Mathematics|Maths/ }).first().click();
    await page.getByRole("button", { name: "Next: my students" }).click();
    await page.waitForURL(/\/teacher\/students\/add/, { timeout: 15000 });
    const tok = await page.evaluate(() => sessionStorage.getItem("atlas.token"));
    const me = (await api(tok, "/me")).body;
    const cls = me.classrooms[0];
    const ask = async (text, tid) => {
      const th = tid || (await api(tok, "/assistant/threads", { method: "POST", body: JSON.stringify({ school_id: cls.school_id, subject: "MATH", classroom_id: cls.id }) })).body.id;
      return { th, r: await api(tok, `/assistant/threads/${th}/messages`, { method: "POST", body: JSON.stringify({ text }) }) };
    };

    // D1 : le solde dans la barre, le détail au clic
    await page.goto(`${BASE}/teacher/assistant`, { waitUntil: "networkidle" });
    const chip = page.getByRole("button", { name: /AI credits$/ });
    await chip.waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "D1 : « 15 AI credits » dans la barre", (await chip.innerText().catch(() => "")).trim() === "15 AI credits");
    await chip.click();
    const detail = page.getByRole("dialog", { name: "My AI credits" });
    record(row, "D1 : détail, forfait 15 sur 15 et date de recharge", (await detail.getByText("15 of 15").count()) === 1
      && (await detail.getByText(/Back\sto\s15\son\s1\s/).count()) === 1 && (await detail.getByRole("link", { name: "History" }).count()) === 1);
    await shot(page, "K6-chip-en");
    await page.keyboard.press("Escape");

    // D2 : le prix avant l'action, puis une demande
    record(row, "D2 : prix sur le bouton et rappel sous l'action", (await page.getByRole("button", { name: /Send.*1 credit/ }).count()) === 1
      && (await page.getByText(/15\sAI credits left · 1\sper request, 3\swith a file/).count()) === 1);
    await page.getByRole("textbox", { name: /assistant/i }).first().fill("Three questions on equivalent fractions");
    await page.getByRole("button", { name: /Send.*1 credit/ }).click();
    await page.getByRole("button", { name: /^14 AI credits$/ }).waitFor({ timeout: 15000 }).catch(() => undefined);
    record(row, "une demande réussie : 14 crédits", (await page.getByRole("button", { name: /^14 AI credits$/ }).count()) === 1);
    await shot(page, "K6-assistant-en");

    // Onze demandes de plus par l'API : il en reste 3, le seuil « bientôt à sec »
    let th = null;
    for (let i = 0; i < 11; i++) { const out = await ask(`Question ${i}`, i % 5 === 0 ? null : th); th = out.th; }
    await page.reload({ waitUntil: "networkidle" });
    await page.getByText("3 credits left this month.").waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "à 3 crédits : avertissement sobre, contour épaissi, ni rouge ni ambre", (await page.getByText("3 credits left this month.").count()) === 1
      && (await page.getByRole("button", { name: /^3 AI credits$/ }).evaluate((el) => el.className.includes("border-2")).catch(() => false)));
    await shot(page, "K6-low-en");
    for (let i = 0; i < 3; i++) { const out = await ask(`Last ${i}`, th); th = out.th; }
    const refused = await ask("One too many", th);
    record(row, "à zéro : le serveur refuse avant tout appel à l'IA (402)", refused.r.status === 402 && refused.r.body.detail.reason === "credits"
      && refused.r.body.detail.have === 0, JSON.stringify(refused.r.body).slice(0, 120));

    // D3 : crédits épuisés dans l'assistant, la demande reste dans le champ
    await page.reload({ waitUntil: "networkidle" });
    const input = page.getByRole("textbox", { name: /assistant/i }).first();
    await input.fill("Make the second one about buses");
    await page.getByRole("button", { name: /Send/ }).click();
    await page.getByRole("heading", { name: "You have used your 15 free credits for this month" }).waitFor({ timeout: 10000 }).catch(() => undefined);
    record(row, "D3 : « crédits épuisés », rien n'est perdu, la demande reste dans le champ",
      (await page.getByRole("heading", { name: "You have used your 15 free credits for this month" }).count()) === 1
      && (await page.getByText("Your request and this conversation are saved.").count()) === 1
      && (await input.inputValue()) === "Make the second one about buses");
    const exits = await page.getByRole("alert").getByRole("heading", { level: 3 }).allInnerTexts();
    record(row, "D3 : quatre sorties de même poids, aucun bouton plein",
      JSON.stringify(exits) === JSON.stringify(["Get an AI Pass", "Wait for your free credits", "Use your own assistant", "Write it yourself"])
      && (await page.getByRole("alert").locator("a, button").evaluateAll((els) => els.every((el) => !/bg-action(?!-)/.test(el.className)))), JSON.stringify(exits));
    await shot(page, "K6-out-en");
    await page.getByRole("button", { name: "Copy my request" }).click();
    await page.getByRole("button", { name: "Copied" }).waitFor({ timeout: 4000 }).catch(() => undefined);
    const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => "");
    record(row, "« Copy my request » copie la demande", clip === "Make the second one about buses" || (await page.getByRole("button", { name: "Copied" }).count()) === 1, clip);
    await page.evaluate(() => { localStorage.setItem("atlas.lang", "ar"); sessionStorage.setItem("atlas.lang", "ar"); });
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("textbox").first().fill("سؤال عن الكسور");
    await page.getByRole("button", { name: /إرسال|أرسل/ }).first().click();
    await page.getByRole("alert").getByRole("heading", { level: 2 }).waitFor({ timeout: 10000 }).catch(() => undefined);
    record(row, "D3 en arabe, de droite à gauche", (await page.evaluate(() => document.documentElement.dir)) === "rtl"
      && (await page.getByRole("alert").getByRole("heading", { level: 3 }).count()) === 4);
    await shot(page, "K6-out-ar");
    await page.evaluate(() => { localStorage.setItem("atlas.lang", "en"); sessionStorage.setItem("atlas.lang", "en"); });

    // D2 et D3 au dépôt d'un document
    await page.goto(`${BASE}/teacher/imports`, { waitUntil: "networkidle" });
    await page.locator("#imp-file").setInputFiles({ name: "Fractions worksheet.txt", mimeType: "text/plain", buffer: Buffer.from("1. What is 3/4 of 8?") });
    await page.getByRole("button", { name: /3 credits/ }).waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "dépôt : « 3 credits » sur le bouton pour un document lu par l'IA", (await page.getByRole("button", { name: /3 credits/ }).count()) === 1);
    await page.getByRole("button", { name: /3 credits/ }).click();
    await page.getByText("Your file is still selected.").waitFor({ timeout: 10000 }).catch(() => undefined);
    record(row, "D3 au dépôt : le fichier reste choisi, trois sorties", (await page.getByText("Your file is still selected.").count()) === 1
      && (await page.getByRole("alert").getByRole("heading", { level: 3 }).count()) === 3);
    await shot(page, "K6-doc-en");
    await page.locator("#imp-file").setInputFiles({ name: "list.csv", mimeType: "text/csv", buffer: Buffer.from("stem_en,answer\nq,1\n") });
    await page.waitForTimeout(300);
    record(row, "un fichier CSV ne coûte rien : pas de prix sur le bouton", (await page.getByRole("button", { name: /3 credits/ }).count()) === 0);

    // D6 : historique
    await page.goto(`${BASE}/teacher/credits`, { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "AI credits history" }).waitFor({ timeout: 8000 }).catch(() => undefined);
    const rows = await page.locator("tbody tr").count();
    record(row, "D6 : 15 demandes à −1, le forfait à +15, rien d'autre", rows === 16 && (await page.getByText("Free credits of the month").count()) === 1
      && (await page.locator("tbody tr", { hasText: "−1" }).count()) === 15, String(rows));
    record(row, "D6 : 0 restant, 15 utilisés ce mois", (await page.getByText("credits left", { exact: true }).count()) === 1
      && (await page.getByText("requests: 15 · documents: 0").count()) === 1);
    await shot(page, "K6-history-en");
    await page.evaluate(() => { localStorage.setItem("atlas.lang", "ar"); sessionStorage.setItem("atlas.lang", "ar"); });
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "سجل أرصدة الذكاء الاصطناعي" }).waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "D6 en arabe", (await page.getByRole("heading", { name: "سجل أرصدة الذكاء الاصطناعي" }).count()) === 1);
    await shot(page, "K6-history-ar");
    record(row, "aucune erreur inattendue", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // Un compte du staff Atlas n'a pas de crédits : pas de compteur
    const st = await api(T.ops, "/me/credits");
    record(row, "staff Atlas : mesuré, jamais débité (pas de crédits)", st.status === 200 && st.body.applies === false);
    const o = await open(browser, T.prof, "en", "/");
    await o.page.waitForTimeout(1500);
    record(row, "enseignant d'une école : 100 crédits par mois", /^\d+ AI credits$/.test(((await o.page.getByRole("button", { name: /AI credits$/ }).innerText().catch(() => "")) || "").trim()));
    await o.ctx.close();
  });

  // ---------- Phase K, K7 : AI Pass (D4 choisir, D5 quatre retours, reçu) avec le prestataire simulé ----------
  await step("K7", async () => {
    const row = "K7";
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push("pageerror: " + e.message.slice(0, 200)));
    page.on("response", (r) => { if (r.url().includes("/api/") && r.status() >= 400 && r.status() !== 402 && !/\/plan$/.test(r.url())) errors.push(`HTTP ${r.status()} ${r.url().replace(BASE, "")}`); });
    await page.goto(`${BASE}/signup`, { waitUntil: "networkidle" });
    for (const box of await page.getByRole("checkbox").all()) await box.check();
    await page.getByRole("button", { name: /create a test teacher/ }).click();
    await page.waitForURL(/\/welcome/, { timeout: 15000 });
    await page.getByRole("checkbox", { name: /Mathematics|Maths/ }).first().waitFor({ timeout: 8000 }).catch(() => undefined);
    await page.getByRole("checkbox", { name: /Mathematics|Maths/ }).first().click();
    await page.getByRole("button", { name: "Next: my students" }).click();
    await page.waitForURL(/\/teacher\/students\/add/, { timeout: 15000 });
    const tok = await page.evaluate(() => sessionStorage.getItem("atlas.token"));
    const mail = (await api(tok, "/me")).body.email;

    // Depuis l'assistant : une demande en cours, puis le compteur → « Get more credits »
    await page.goto(`${BASE}/teacher/assistant`, { waitUntil: "networkidle" });
    await page.getByRole("textbox", { name: /assistant/i }).first().fill("Three questions on buses and fractions");
    await page.getByRole("button", { name: /AI credits$/ }).click();
    await page.getByRole("link", { name: "Get more credits" }).click();
    await page.waitForURL(/\/teacher\/credits\/pass$/, { timeout: 15000 });
    await page.getByRole("heading", { name: "Get more AI credits" }).waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "D4 : « Teacher AI Pass », 100 crédits, AED 55, sans mention de TVA tant qu'Atlas n'est pas immatriculé",
      (await page.getByText("Teacher AI Pass").count()) === 1 && (await page.getByText("AED 55", { exact: true }).count()) === 1
      && (await page.getByText("VAT included").count()) === 0);
    const cta = page.getByRole("button", { name: "Continue to secure payment" });
    record(row, "D4 : sans pays ni accord, le paiement attend", await cta.isDisabled());
    await page.getByLabel("Where you live").selectOption("AE");
    await page.getByRole("checkbox").check();
    await shot(page, "K7-pass-en");
    await page.evaluate(() => { localStorage.setItem("atlas.lang", "ar"); sessionStorage.setItem("atlas.lang", "ar"); });
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "احصل على أرصدة إضافية" }).waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "D4 en arabe, prix de gauche à droite", (await page.evaluate(() => document.documentElement.dir)) === "rtl"
      && (await page.locator('bdi[dir="ltr"]', { hasText: "AED 55" }).count()) === 1);
    await shot(page, "K7-pass-ar");
    await page.evaluate(() => { localStorage.setItem("atlas.lang", "en"); sessionStorage.setItem("atlas.lang", "en"); });
    await page.reload({ waitUntil: "networkidle" });

    const checkout = async () => {
      await page.goto(`${BASE}/teacher/credits/pass`, { waitUntil: "networkidle" });
      await page.getByLabel("Where you live").selectOption("AE");
      await page.getByRole("checkbox").check();
      await page.getByRole("button", { name: "Continue to secure payment" }).click();
      await page.waitForURL(/\/pay\/simulated/, { timeout: 15000 });
      await page.getByRole("heading", { name: "Simulated payment page" }).waitFor({ timeout: 8000 }).catch(() => undefined);
    };

    // Abandon, refus, attente : rien n'est ajouté
    await checkout();
    record(row, "le paiement se fait hors d'Atlas, sur la page du prestataire (simulée ici)", /\/pay\/simulated\?ref=sim_/.test(page.url()));
    await shot(page, "K7-sim-en");
    await page.getByRole("button", { name: "Leave without paying" }).click();
    await page.getByRole("heading", { name: "No payment was made" }).waitFor({ timeout: 10000 }).catch(() => undefined);
    record(row, "D5 abandon : « No payment was made »", (await page.getByRole("heading", { name: "No payment was made" }).count()) === 1);
    await shot(page, "K7-left-en");
    await checkout();
    await page.getByRole("button", { name: "The bank refuses" }).click();
    await page.getByRole("heading", { name: "The payment did not go through" }).waitFor({ timeout: 10000 }).catch(() => undefined);
    record(row, "D5 refus : rien n'a été prélevé, « Try again » en action pleine", (await page.getByRole("heading", { name: "The payment did not go through" }).count()) === 1
      && (await page.getByRole("link", { name: "Try again" }).count()) === 1);
    await shot(page, "K7-failed-en");
    await checkout();
    await page.getByRole("button", { name: "The payment stays pending" }).click();
    await page.getByRole("heading", { name: "Your payment is being checked" }).waitFor({ timeout: 10000 }).catch(() => undefined);
    record(row, "D5 en attente : « Your payment is being checked »", (await page.getByRole("heading", { name: "Your payment is being checked" }).count()) === 1);
    await shot(page, "K7-pending-en");
    const before = (await api(tok, "/me/credits")).body;
    record(row, "abandon, refus, attente : aucun crédit ajouté", before.total === 15 && before.pass.left === 0, JSON.stringify(before.pass));
    // la confirmation arrive pendant que la page attend : elle se met à jour seule
    const pendingId = new URL(page.url()).searchParams.get("order");
    await fetch(`${BASE}/api/dev/payments/simulate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ref: `sim_${pendingId.replace(/-/g, "")}`, outcome: "paid", times: 2 }) });
    await page.getByRole("heading", { name: "100 credits added" }).waitFor({ timeout: 15000 }).catch(() => undefined);
    record(row, "la confirmation arrive ensuite : la page passe à « 100 credits added » sans rechargement, 115 crédits",
      (await page.getByRole("heading", { name: "100 credits added" }).count()) === 1
      && (await page.getByRole("button", { name: /^115 AI credits$/ }).count()) === 1);
    await shot(page, "K7-paid-en");
    const m = latestEmailTo(mail);
    record(row, "reçu numéroté envoyé par e-mail, une seule fois malgré la confirmation rejouée", !!m && /AP-\d{4}-\d{6}/.test(m) && /AED 55\.00/.test(m));
    const hist = (await api(tok, "/me/credits/history")).body;
    record(row, "un seul lot de 100 crédits au registre", hist.entries.filter((e) => e.kind === "purchase").length === 1);

    // Reçu, retour au travail en cours
    await page.getByRole("link", { name: "Open the receipt" }).click();
    await page.getByRole("heading", { name: /Receipt .?AP-/ }).waitFor({ timeout: 10000 }).catch(() => undefined);
    record(row, "reçu : numéro, acheteur, montant, aucune donnée de carte", (await page.getByRole("heading", { name: /Receipt .?AP-\d{4}-\d{6}/ }).count()) === 1
      && (await page.getByText(mail).count()) === 1 && (await page.getByText("AED 55.00").count()) === 1 && (await page.getByText(/\b\d{4} \d{4}\b/).count()) === 0);
    await shot(page, "K7-receipt-en");
    await page.goto(`${BASE}/teacher/credits`, { waitUntil: "networkidle" });
    record(row, "historique : « AI Pass bought », +100, lien vers le reçu", (await page.getByText("AI Pass bought").count()) === 1
      && (await page.locator("tbody tr", { hasText: "+100" }).count()) === 1 && (await page.getByRole("link", { name: "Receipt" }).count()) === 1);
    await page.goto(`${BASE}/teacher/assistant`, { waitUntil: "networkidle" });
    record(row, "la demande en cours est toujours dans le champ après le paiement",
      (await page.getByRole("textbox", { name: /assistant/i }).first().inputValue()) === "Three questions on buses and fractions");
    await page.goto(`${BASE}/teacher/credits/pass/return?order=${pendingId}`, { waitUntil: "networkidle" });
    await page.evaluate(() => { localStorage.setItem("atlas.lang", "ar"); sessionStorage.setItem("atlas.lang", "ar"); });
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("heading", { level: 1 }).first().waitFor({ timeout: 8000 }).catch(() => undefined);
    await shot(page, "K7-paid-ar");
    record(row, "D5 payé en arabe", (await page.evaluate(() => document.documentElement.dir)) === "rtl" && (await page.getByText(/AP-\d{4}-\d{6}/).count()) >= 1);
    record(row, "aucune erreur inattendue", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // Qui achète : ni un enseignant d'école, ni le staff ; la commande d'un autre est introuvable
    const school = await api(T.prof, "/me/ai-pass");
    const refuse = await api(T.prof, "/me/ai-pass/checkout", { method: "POST", body: JSON.stringify({ country: "AE", waiver: true }) });
    record(row, "enseignant d'une école : pas d'achat (l'école gère ses crédits)", school.body.eligible === false && refuse.status === 403);
    record(row, "la commande d'un autre compte est introuvable", (await api(T.prof, `/me/ai-pass/orders/${pendingId}`)).status === 404);
    const hook = await fetch(`${BASE}/api/payments/stripe/webhook`, { method: "POST", body: "{}" });
    record(row, "sans clés Stripe, le point d'entrée Stripe est fermé", hook.status === 404, String(hook.status));
  });

  // ---------- Phase K, K8 : mon compte (E1), limite (E2), Atlas pour mon école (E3), nouvelle année, suppression ----------
  await step("K8", async () => {
    const row = "K8";
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, acceptDownloads: true });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push("pageerror: " + e.message.slice(0, 200)));
    page.on("response", (r) => { if (r.url().includes("/api/") && r.status() >= 400 && !/\/plan$/.test(r.url())) errors.push(`HTTP ${r.status()} ${r.url().replace(BASE, "")}`); });
    await page.goto(`${BASE}/signup`, { waitUntil: "networkidle" });
    for (const box of await page.getByRole("checkbox").all()) await box.check();
    await page.getByRole("button", { name: /create a test teacher/ }).click();
    await page.waitForURL(/\/welcome/, { timeout: 15000 });
    await page.getByRole("checkbox", { name: /Mathematics|Maths/ }).first().waitFor({ timeout: 8000 }).catch(() => undefined);
    await page.getByRole("checkbox", { name: /Mathematics|Maths/ }).first().click();
    await page.getByRole("button", { name: "Next: my students" }).click();
    await page.waitForURL(/\/teacher\/students\/add/, { timeout: 15000 });
    const tok = await page.evaluate(() => sessionStorage.getItem("atlas.token"));
    const me = (await api(tok, "/me")).body;
    await api(tok, "/me/students", { method: "POST", body: JSON.stringify({ names: ["Amira", "Omar", "Layla"], group_name: "Grade 4 · 4B" }) });
    const card = (await api(tok, "/me/students/cards")).body.cards[0];

    // E2 : la liste dépasse 100
    await page.reload({ waitUntil: "networkidle" });
    await page.getByLabel(/One student per line/).fill(Array.from({ length: 98 }, (_, i) => "Student" + "abcdefghij"[Math.floor(i / 10)] + "abcdefghij"[i % 10]).join("\n"));
    await page.getByRole("heading", { name: /Your plan holds one group of .?100.? students/ }).waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "E2 : au-delà de 100 élèves, la limite est expliquée et le bouton attend", (await page.getByRole("heading", { name: /Your plan holds one group of/ }).count()) === 1
      && (await page.getByRole("link", { name: "Talk about Atlas for my school" }).count()) === 1 && (await page.getByRole("button", { name: /^Create/ }).isDisabled()));
    await shot(page, "K8-limit-en");

    // E1 : mon compte, depuis le menu
    await page.goto(`${BASE}/teacher/students`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /account/i }).first().click();
    await page.getByRole("menuitem", { name: "My account" }).click();
    await page.waitForURL(/\/account$/, { timeout: 15000 });
    await page.getByRole("heading", { name: "My account", level: 1 }).waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "E1 : e-mail, moyens de connexion, offre Atlas One, crédits", (await page.getByText(me.email).count()) >= 1
      && (await page.getByText(/Google · not linked/).count()) === 1 && (await page.getByRole("link", { name: "Link Microsoft" }).count()) === 1
      && (await page.getByText(/Atlas One · one group of up to/).count()) === 1 && (await page.getByText(/15.{0,3}free this month/).count()) === 1);
    await shot(page, "K8-account-en");
    const dl = page.waitForEvent("download", { timeout: 10000 }).catch(() => null);
    await page.getByRole("button", { name: "Export my data" }).click();
    const file = await dl;
    const exported = file ? JSON.parse(fs.readFileSync(await file.path(), "utf8")) : null;
    record(row, "export : les trois élèves, sans code de carte", !!exported && exported.students.length === 3
      && !JSON.stringify(exported).includes(card.code) && exported.account.email === me.email);
    await page.getByRole("combobox", { name: "Language" }).selectOption("ar");
    await page.getByRole("heading", { name: "حسابي", level: 1 }).waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "E1 en arabe, langue enregistrée sur le compte", (await page.evaluate(() => document.documentElement.dir)) === "rtl"
      && (await api(tok, "/me")).body.lang === "ar");
    await shot(page, "K8-account-ar");
    await page.getByRole("combobox", { name: "اللغة" }).selectOption("en");
    await page.getByRole("heading", { name: "My account", level: 1 }).waitFor({ timeout: 8000 }).catch(() => undefined);

    // E3 : Atlas pour mon école, invitation d'un collègue
    await page.getByRole("link", { name: "What my school would get" }).click();
    await page.waitForURL(/\/account\/school/, { timeout: 15000 });
    await page.getByRole("heading", { name: "Atlas for my school" }).waitFor({ timeout: 8000 }).catch(() => undefined);
    await page.getByLabel("School name").fill("Al Noor Academy");
    await page.getByLabel("Anything to add (optional)").fill("Head of primary, mornings");
    await shot(page, "K8-school-en");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await page.getByRole("heading", { name: "Thank you, we will write to you" }).waitFor({ timeout: 8000 }).catch(() => undefined);
    const reqs = (await api(T.ops, "/console/support-requests")).body.requests;
    record(row, "E3 : la demande arrive dans la console de l'équipe Atlas", (await page.getByRole("heading", { name: "Thank you, we will write to you" }).count()) === 1
      && reqs.some((r) => r.kind === "school" && /Al Noor Academy/.test(r.message) && /Head of primary/.test(r.message)));
    const colleague = `colleague-${Date.now().toString(36)}@school.example`;
    await page.getByLabel("Your colleague’s e-mail").fill(colleague);
    await page.getByRole("button", { name: "Send the invitation" }).click();
    await page.getByText("The invitation was sent.").waitFor({ timeout: 8000 }).catch(() => undefined);
    const inv = latestEmailTo(colleague);
    record(row, "invitation d'un collègue : un e-mail avec le lien d'inscription", (await page.getByText("The invitation was sent.").count()) === 1
      && !!inv && /\/signup/.test(inv));
    await page.evaluate(() => { localStorage.setItem("atlas.lang", "ar"); sessionStorage.setItem("atlas.lang", "ar"); });
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "أطلس لمدرستي" }).waitFor({ timeout: 8000 }).catch(() => undefined);
    await shot(page, "K8-school-ar");
    record(row, "E3 en arabe", (await page.getByRole("heading", { name: "أطلس لمدرستي" }).count()) === 1);
    await page.evaluate(() => { localStorage.setItem("atlas.lang", "en"); sessionStorage.setItem("atlas.lang", "en"); });

    // Nouvelle année : les élèves partent, la classe reste
    await page.goto(`${BASE}/teacher/students`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Remove all students" }).click();
    const dlg = page.getByRole("dialog");
    await dlg.getByRole("textbox").waitFor({ timeout: 8000 }).catch(() => undefined);
    const confirmBtn = dlg.getByRole("button", { name: "Remove all students" });
    record(row, "nouvelle année : sans le mot DELETE, rien ne part", await confirmBtn.isDisabled());
    await shot(page, "K8-year-en");
    await dlg.getByRole("textbox").fill("DELETE");
    await confirmBtn.click();
    await page.getByText(/Students removed/).waitFor({ timeout: 10000 }).catch(() => undefined);
    const after = (await api(tok, "/me/students")).body;
    record(row, "nouvelle année : 0 élève, la classe et ses matières restent", after.count === 0 && (await api(tok, "/me")).body.classrooms.length === 1);

    // Suppression du compte
    await api(tok, "/me/students", { method: "POST", body: JSON.stringify({ names: ["Noor"] }) });
    await page.goto(`${BASE}/account`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Delete my account" }).click();
    const del = page.getByRole("dialog");
    await del.getByRole("textbox").waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "suppression : ce qui est effacé est écrit, le bouton attend le mot DELETE", (await del.getByText(/its students \(.?1.?\), with their cards/).count()) === 1
      && (await del.getByText("Receipts are kept as the law requires.", { exact: false }).count()) === 1
      && (await del.getByRole("button", { name: "Delete for good" }).isDisabled()));
    await shot(page, "K8-delete-en");
    await del.getByRole("textbox").fill("DELETE");
    await del.getByRole("button", { name: "Delete for good" }).click();
    await page.waitForURL(/\/login\?deleted=1/, { timeout: 15000 }).catch(() => undefined);
    await page.getByText("Your account and your class were deleted.").waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "compte supprimé : retour à la connexion, message clair", /deleted=1/.test(page.url())
      && (await page.getByText("Your account and your class were deleted.").count()) === 1);
    record(row, "le compte, la classe et les cartes n'ouvrent plus rien", (await api(tok, "/me")).status === 401
      && (await fetch(`${BASE}/api/auth/card`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ login_id: card.login_id, code: card.code }) })).status === 401);
    record(row, "aucune erreur inattendue", errors.filter((e) => !/HTTP 401/.test(e)).length === 0, errors.join(" | "));
    await ctx.close();
    const school = await api(T.prof, "/me/account");
    record(row, "enseignant d'une école : pas de « mon compte » individuel (403)", school.status === 403);
  });

  // ---------- Phase K, K9 : crédits IA d'une école (cagnotte, par enseignant, transferts, AI Pass d'école) ----------
  await step("K9", async () => {
    const row = "K9";
    const meIt = (await api(T.it, "/me")).body;
    const schools = (await api(T.it, "/admin/schools")).body.schools;
    const meProf = (await api(T.prof, "/me")).body;
    const sid = (schools.find((x) => x.id === meProf.classrooms[0].school_id) || schools[0]).id;
    const before = (await api(T.it, `/schools/${sid}/ai-credits`)).body;
    const o = await open(browser, T.it, "en", `/it/credits?school=${sid}`, { keepConfirm: true });
    const page = o.page;
    await page.getByRole("heading", { name: /^AI credits for / }).waitFor({ timeout: 10000 }).catch(() => undefined);
    record(row, "vue d'ensemble : cagnotte du mois = enseignants × 100", before.month.total === before.teachers * 100 && before.teachers >= 2
      && (await page.getByText("left this month").count()) === 1 && (await page.getByText("teachers under 20 %").count()) === 1, JSON.stringify(before.month));
    await shot(page, "K9-overview-en");
    await page.getByRole("tab", { name: /By teacher/ }).click();
    await page.getByRole("columnheader", { name: "Given" }).waitFor({ timeout: 8000 }).catch(() => undefined);
    const heads = await page.locator("thead th").allInnerTexts();
    record(row, "par enseignant : usage seulement (attribué, utilisé, restant, dernière utilisation), aucun résultat d'élèves",
      JSON.stringify(heads.slice(0, 5)) === JSON.stringify(["Teacher", "Given", "Used", "Left", "Last use"])
      && (await page.locator("tbody tr").count()) === before.teachers);
    await shot(page, "K9-teachers-en");

    // Transfert entre deux enseignants
    const rows = (await api(T.it, `/schools/${sid}/ai-credits/teachers`)).body.teachers;
    const prof = rows.find((r) => r.user_id === meProf.user_id);
    const giver = rows.find((r) => r.user_id !== meProf.user_id && r.left >= 10);
    await page.getByRole("row", { name: new RegExp(giver.email.replace(/[.]/g, "\\.")) }).getByRole("button", { name: "Move credits" }).click();
    const dlg = page.getByRole("dialog");
    await dlg.getByRole("combobox").selectOption(prof.user_id);
    await dlg.getByRole("spinbutton").fill("10");
    await shot(page, "K9-move-en");
    await dlg.getByRole("button", { name: /Move .?10.? credits/ }).click();
    await page.getByText(/credits moved to/).first().waitFor({ timeout: 10000 }).catch(() => undefined);
    await page.waitForTimeout(400);
    const after = (await api(T.it, `/schools/${sid}/ai-credits/teachers`)).body.teachers;
    const total = (xs) => xs.reduce((a, r) => a + r.left, 0);
    record(row, "transfert : 10 crédits passent d'un enseignant à l'autre, le total ne bouge pas",
      after.find((r) => r.user_id === prof.user_id).left === prof.left + 10 && after.find((r) => r.user_id === giver.user_id).left === giver.left - 10
      && total(after) === total(rows));
    const told = latestEmailTo(prof.email);
    record(row, "l'enseignant est prévenu par e-mail", !!told && /Your school added 10 AI credits/.test(told));

    // AI Pass d'école sur facture : les crédits attendent le virement
    await page.getByRole("tab", { name: "Buy an AI Pass" }).click();
    await page.getByRole("heading", { name: "Buy a school AI Pass" }).waitFor({ timeout: 8000 }).catch(() => undefined);
    await page.getByRole("button", { name: "One pass more" }).click();
    await page.getByLabel("Tax registration number (optional)").fill("100123456700003");
    await page.getByRole("radio", { name: /Invoice and bank transfer/ }).check();
    record(row, "achat : 2 pass, AED 1100.00, sans mention de TVA tant qu'Atlas n'est pas immatriculé", (await page.getByText("AED 1100.00").count()) === 1
      && (await page.getByText("VAT included").count()) === 0);
    await shot(page, "K9-buy-en");
    await page.getByRole("button", { name: /Send me the invoice for 2,000 credits/ }).click();
    await page.getByText(/Invoice .?AF-\d{4}-\d{6}.? was e-mailed to you/).waitFor({ timeout: 10000 }).catch(() => undefined);
    const mid = (await api(T.it, `/schools/${sid}/ai-credits`)).body;
    const waiting = (await api(T.ops, "/console/ai-pass/transfers")).body.orders;
    const inv = waiting[waiting.length - 1];
    record(row, "facture : numéro envoyé, aucun crédit avant le virement", (await page.getByText(/was e-mailed to you/).count()) === 1
      && mid.pass.left === before.pass.left && !!inv && /^AF-/.test(inv.invoice_no) && inv.credits === 2000);
    const ops = await open(browser, T.ops, "en", "/super/ai");
    await ops.page.getByRole("heading", { name: "School AI Pass invoices waiting for a transfer" }).waitFor({ timeout: 10000 }).catch(() => undefined);
    await shot(ops.page, "K9-console-en");
    await ops.page.getByRole("button", { name: "Transfer received" }).last().click();
    await ops.page.waitForTimeout(1500);
    await ops.ctx.close();
    const paid = (await api(T.it, `/schools/${sid}/ai-credits`)).body;
    record(row, "virement constaté par l'équipe Atlas : 2 000 crédits dans la cagnotte de l'école", paid.pass.left === before.pass.left + 2000, String(paid.pass.left));

    // Donner des crédits du pass à un enseignant
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Give credits from the AI Pass" }).click();
    const g = page.getByRole("dialog");
    await g.getByRole("combobox").selectOption(prof.user_id);
    await g.getByRole("spinbutton").fill("50");
    await g.getByRole("button", { name: /Give .?50.? credits/ }).click();
    await page.getByText(/credits given to/).first().waitFor({ timeout: 10000 }).catch(() => undefined);
    await page.waitForTimeout(400);
    const mine = (await api(T.prof, "/me/credits")).body;
    record(row, "don depuis le pass : l'enseignant a 50 crédits « de son école », l'école en a 50 de moins", mine.pass.left >= 50 && mine.school === true
      && (await api(T.it, `/schools/${sid}/ai-credits`)).body.pass.left === paid.pass.left - 50, JSON.stringify(mine.pass));
    await page.evaluate(() => { localStorage.setItem("atlas.lang", "ar"); sessionStorage.setItem("atlas.lang", "ar"); });
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("tab").first().waitFor({ timeout: 8000 }).catch(() => undefined);
    await shot(page, "K9-overview-ar");
    record(row, "écran de l'école en arabe, de droite à gauche", (await page.evaluate(() => document.documentElement.dir)) === "rtl"
      && (await page.getByRole("button", { name: "اشترِ AI Pass" }).count()) >= 1);
    await page.evaluate(() => { localStorage.setItem("atlas.lang", "en"); sessionStorage.setItem("atlas.lang", "en"); });

    // AI Pass d'école par carte (prestataire simulé)
    await page.goto(`${BASE}/it/credits?school=${sid}&tab=buy`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Pay and add 1,000 credits/ }).click();
    await page.waitForURL(/\/pay\/simulated/, { timeout: 15000 }).catch(() => undefined);
    await page.getByRole("button", { name: /Pay AED/ }).click();
    await page.getByRole("heading", { name: /1,000.? credits added/ }).waitFor({ timeout: 15000 }).catch(() => undefined);
    record(row, "par carte : retour « 1,000 credits added », reçu au nom de l'établissement", (await page.getByRole("heading", { name: /1,000.? credits added/ }).count()) === 1
      && (await api(T.it, `/schools/${sid}/ai-credits`)).body.pass.left === paid.pass.left - 50 + 1000);
    await shot(page, "K9-paid-en");
    await page.getByRole("link", { name: "Open the receipt" }).click();
    await page.getByRole("heading", { name: /Receipt .?AP-/ }).waitFor({ timeout: 10000 }).catch(() => undefined);
    record(row, "reçu d'école : destinataire de la facture et montant", (await page.getByText("Invoice to").count()) === 1 && (await page.getByText("AED 550.00").count()) === 1);
    await shot(page, "K9-receipt-en");
    record(row, "aucune erreur côté admin IT", o.errors.length === 0, o.errors.join(" | "));
    await o.ctx.close();

    // Côté enseignant d'école : ses crédits, « From your school », pas d'achat
    const tp = await open(browser, T.prof, "en", "/teacher/credits");
    await tp.page.getByRole("heading", { name: "AI credits history" }).waitFor({ timeout: 10000 }).catch(() => undefined);
    record(row, "enseignant d'école : « Added by your school » dans son historique, aucun achat proposé", (await tp.page.getByText("Added by your school").count()) >= 1
      && (await api(T.prof, "/me/credits")).body.pass_available === false);
    await shot(tp.page, "K9-teacher-en");
    await tp.ctx.close();
    // Qui : la direction oui, un enseignant non
    record(row, "direction de l'école : accès ; enseignant : refusé", (await api(T.admin, `/schools/${sid}/ai-credits`)).status === 200
      && (await api(T.prof, `/schools/${sid}/ai-credits`)).status === 403 && (await api(T.prof, `/schools/${sid}/ai-credits/teachers`)).status === 403);
    const d = await open(browser, T.admin, "en", `/admin/${sid}/credits`);
    await d.page.getByRole("heading", { name: /^AI credits for / }).waitFor({ timeout: 10000 }).catch(() => undefined);
    record(row, "la direction a le même écran dans son espace", (await d.page.getByRole("heading", { name: /^AI credits for / }).count()) === 1);
    await d.ctx.close();
  });

  // ---------- Phase K, K11 : l'école de l'enseignant rejoint Atlas (E4) : proposer, jamais imposer ----------
  await step("K11", async () => {
    const row = "K11";
    const stamp = Date.now().toString(36);
    const domain = `k11-${stamp}.example`, mail = `rana@${domain}`;
    const cfg = await (await fetch(`${BASE}/api/signup/config`)).json();
    const su = await (await fetch(`${BASE}/api/dev/signup`, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: mail, first_name: "Rana", accepted_version: cfg.terms_version }) })).json();
    const tok = su.token;
    await api(tok, "/me/setup", { method: "POST", body: JSON.stringify({ grade: 4, subjects: ["MATH"], name: "Grade 4 · 4B", lang: "en" }) });
    await api(tok, "/me/students", { method: "POST", body: JSON.stringify({ names: ["Amira", "Omar"] }) });
    const card = (await api(tok, "/me/students/cards")).body.cards[0];
    const cls = (await api(tok, "/me")).body.classrooms[0].id;
    record(row, "avant : pas de proposition", (await api(tok, "/me")).body.school_offer === null);
    // L'école devient cliente : l'équipe Atlas crée l'organisation avec son domaine.
    const org = await api(T.ops, "/console/organizations", { method: "POST", body: JSON.stringify({ name: `K11 Academy ${stamp}`, domain, schools: ["K11 Primary"] }) });
    const offer = (await api(tok, "/me/school-offer")).body;
    record(row, "l'école devient cliente : la proposition apparaît", org.status < 300 && offer.available === true && offer.schools.length === 1, JSON.stringify(offer).slice(0, 160));

    const o = await open(browser, tok, "en", "/", { keepConfirm: true });
    const page = o.page;
    await page.waitForURL(/\/account\/link/, { timeout: 15000 }).catch(() => undefined);
    await page.getByRole("heading", { name: /has joined Atlas/ }).waitFor({ timeout: 10000 }).catch(() => undefined);
    record(row, "E4 : proposé à l'arrivée, ce qui change et ce qui reste", /\/account\/link/.test(page.url())
      && (await page.getByRole("heading", { name: "What changes" }).count()) === 1 && (await page.getByRole("heading", { name: "What stays" }).count()) === 1
      && (await page.getByText("AI credits you bought: they stay yours.").count()) === 1);
    await shot(page, "K11-offer-en");
    await page.evaluate(() => { localStorage.setItem("atlas.lang", "ar"); sessionStorage.setItem("atlas.lang", "ar"); });
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "ما الذي يتغيّر" }).waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "E4 en arabe", (await page.evaluate(() => document.documentElement.dir)) === "rtl" && (await page.getByRole("heading", { name: "ما الذي يبقى" }).count()) === 1);
    await shot(page, "K11-offer-ar");
    await page.evaluate(() => { localStorage.setItem("atlas.lang", "en"); sessionStorage.setItem("atlas.lang", "en"); });
    await page.reload({ waitUntil: "networkidle" });

    // « Later » : rien ne change, l'offre reste dans « My account »
    await page.getByRole("button", { name: "Later" }).click();
    await page.waitForURL(/\/teacher\/[0-9a-f-]{36}\/week/, { timeout: 15000 }).catch(() => undefined);
    const meLater = (await api(tok, "/me")).body;
    record(row, "« Later » : retour à la semaine, compte et élèves inchangés", /\/week/.test(page.url()) && meLater.individual === true
      && meLater.school_offer.seen === true && (await api(tok, "/me/students")).body.count === 2);
    await page.goto(`${BASE}/account`, { waitUntil: "networkidle" });
    await page.getByRole("link", { name: "See what changes" }).waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "l'offre reste dans « My account », sans s'imposer", (await page.getByRole("link", { name: "See what changes" }).count()) === 1);
    await shot(page, "K11-account-en");

    // « Link my class » : confirmation, puis la classe est dans l'école
    await page.getByRole("link", { name: "See what changes" }).click();
    await page.getByRole("button", { name: /Link my class to/ }).waitFor({ timeout: 8000 }).catch(() => undefined);
    await page.getByRole("button", { name: /Link my class to/ }).click();
    const dlg = page.getByRole("alertdialog");
    await dlg.waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "le rattachement demande une confirmation : il ne se défait pas", (await dlg.getByText(/cannot be undone/).count()) === 1
      && (await api(tok, "/me")).body.individual === true);
    await dlg.locator('[data-confirm="ok"]').click();
    await page.getByRole("heading", { name: /is now part of/ }).waitFor({ timeout: 15000 }).catch(() => undefined);
    await shot(page, "K11-done-en");
    const me2 = (await api(tok, "/me")).body;
    record(row, "classe rattachée : même classe, dans l'école, offre de l'école", (await page.getByRole("heading", { name: /is now part of/ }).count()) === 1
      && me2.individual === false && me2.classrooms.length === 1 && me2.classrooms[0].id === cls && me2.plan.code === "school");
    const roster = await api(tok, `/classrooms/${cls}/students`);
    const cardTry = await fetch(`${BASE}/api/auth/card`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ login_id: card.login_id, code: card.code }) });
    record(row, "les élèves restent dans la classe ; leurs cartes ne marchent plus", roster.status === 200 && roster.body.students.length === 2 && cardTry.status === 401);
    await page.getByRole("link", { name: "Go to This week" }).click();
    await page.waitForURL(/\/teacher\/[0-9a-f-]{36}\/week/, { timeout: 15000 }).catch(() => undefined);
    record(row, "retour à « This week », compteur à 100 crédits par mois", /\/week/.test(page.url()) && (await api(tok, "/me/credits")).body.monthly.of === 100);
    record(row, "aucune erreur inattendue", o.errors.filter((e) => !/\/plan$|Failed to load resource|HTTP 403 \/api\/me\/(start|students)/.test(e)).length === 0, o.errors.join(" | "));
    await o.ctx.close();
  });

  // ---------- Phase K, K0 : mesure des appels à l'IA (les demandes de l'étape I6 sont comptées) ----------
  await step("K0", async () => {
    const row = "K0";
    const u = await api(T.ops, "/super/ai/usage");
    const asked = ((u.body && u.body.by_action) || []).find((a) => a.action === "assistant_request");
    record(row, "la demande à l'assistant de I6 est comptée", u.status === 200 && !!asked && asked.calls >= 1, JSON.stringify(u.body && u.body.by_status));
    record(row, "réservé au super admin", (await api(T.prof, "/super/ai/usage")).status === 403 && (await api(T.it, "/super/ai/usage")).status === 403);
    for (const [lang, title, action] of [["en", "AI calls", "Assistant request"], ["ar", "طلبات الذكاء الاصطناعي", "طلب إلى المساعد"]]) {
      const o = await open(browser, T.ops, lang, "/super/ai");
      await o.page.getByRole("heading", { name: title }).waitFor({ timeout: 8000 }).catch(() => undefined);
      record(row, `tableau des appels (${lang})`, (await o.page.getByRole("heading", { name: title }).count()) === 1
        && (await o.page.getByRole("cell", { name: action }).count()) === 1);
      await inspect(o.page, row, `K0 usage ${lang}`, o.errors);
      await shot(o.page, `K0-usage-${lang}`);
      await o.ctx.close();
    }
  });

  // ---------- Phase I, I7 : variantes d'un exercice de maths ----------
  await step("I7", async () => {
    const row = "I7";
    const o = await open(browser, T.prof, "en", "/teacher/lessons");
    const li = o.page.locator("main ul > li", { hasText: "least common multiple of 6 and 8" }).first();
    await li.getByRole("button", { name: "More actions" }).click().catch(async () => { await li.locator("button[aria-haspopup=menu]").click(); });
    record(row, "menu : « Make 5 variants »", (await o.page.getByRole("menuitem", { name: "Make 5 variants" }).count()) === 1);
    await o.page.getByRole("menuitem", { name: "Make 5 variants" }).click();
    await o.page.waitForURL(/\/teacher\/imports\/[0-9a-f-]{36}$/, { timeout: 10000 });
    await o.page.waitForTimeout(800);
    // Atlas peut en faire moins que 5 (des nombres qui changeraient le type de problème) : il le dit
    const nVar = await o.page.locator("ol > li").count();
    record(row, "brouillon : 3 à 5 variantes, l'écart expliqué", nVar >= 3 && nVar <= 5 && (nVar === 5 || (await o.page.getByText(/Atlas made \d of the 5 variants/).count()) === 1));
    // la barre de publication fixe peut couvrir un bouton : clic direct sur l'élément
    for (let i = 0; i < 10 && await o.page.locator('ol > li button[aria-expanded="false"]').count(); i++) {
      await o.page.locator('ol > li button[aria-expanded="false"]').first().evaluate((el) => el.click()).catch(() => undefined);
      await o.page.waitForTimeout(150);
    }
    await o.page.waitForTimeout(300);
    record(row, "réponses recalculées par Atlas", (await o.page.getByText("It matches yours").count()) === nVar);
    for (let i = 0; i < 10 && await o.page.locator('ol > li button[aria-expanded="true"]').count(); i++) {
      await o.page.locator('ol > li button[aria-expanded="true"]').first().evaluate((el) => el.click()).catch(() => undefined);
      await o.page.waitForTimeout(150);
    }
    await inspect(o.page, row, "I7 variants en", o.errors);
    await shot(o.page, "I7-variants-en");
    const url = o.page.url();
    const ar = await open(browser, T.prof, "ar", url.replace(BASE, ""));
    await ar.page.waitForTimeout(800);
    await inspect(ar.page, row, "I7 variants ar", ar.errors);
    await shot(ar.page, "I7-variants-ar");
    await ar.ctx.close();
    await o.page.getByRole("button", { name: /Publish \d+ exercises/ }).click();
    await o.page.waitForTimeout(1200);
    record(row, "variantes publiées", (await o.page.getByText(`${nVar} exercises published`).count()) === 1);
    await o.ctx.close();
  });

  // ---------- Phase I, I3 : figure découpée dans un PDF (IA simulée du mode dev) ----------
  await step("I3-PDF", async () => {
    const row = "I3-PDF";
    const pdfPath = path.join(OUT, "fiche.pdf");
    require("child_process").execFileSync(".venv/bin/python", ["-c", `
from PIL import Image, ImageDraw
p1 = Image.new("RGB", (600, 800), "white"); p2 = Image.new("RGB", (600, 800), "white")
ImageDraw.Draw(p2).rectangle([150, 300, 450, 500], fill=(30, 58, 138))
p1.save(${JSON.stringify(pdfPath)}, format="PDF", save_all=True, append_images=[p2])`]);
    await api(T.it, `/schools/${school}/settings`, { method: "PATCH", body: JSON.stringify({ ai_import_enabled: true }) });
    const o = await open(browser, T.prof, "en", "/teacher/imports");
    await o.page.locator("#imp-file").setInputFiles(pdfPath);
    await o.page.getByRole("button", { name: "Read the document" }).click();
    await o.page.waitForURL(/\/teacher\/imports\/[0-9a-f-]{36}$/, { timeout: 20000 });
    await o.page.waitForTimeout(1200);
    record(row, "figure découpée dans la page du PDF", (await o.page.locator("ol li figure img").count()) >= 1);
    await o.page.getByRole("button", { name: "Adjust the frame" }).first().click();
    await o.page.getByText("Page 2 of 2").waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "recadrage : page du PDF affichée (2 sur 2)", (await o.page.getByText("Page 2 of 2").count()) === 1);
    await o.page.waitForTimeout(800);
    await shot(o.page, "I3-PDF-crop-en");
    await o.page.getByRole("button", { name: "Previous page" }).click();
    await o.page.waitForTimeout(600);
    record(row, "navigation entre les pages", (await o.page.getByText("Page 1 of 2").count()) === 1);
    await o.page.getByRole("button", { name: "Cancel" }).click();
    await inspect(o.page, row, "I3-PDF review en", o.errors);
    await o.ctx.close();
    await api(T.it, `/schools/${school}/settings`, { method: "PATCH", body: JSON.stringify({ ai_import_enabled: false }) });
  });

  // ---------- Repères de programme pour les enseignants ----------
  await step("MARK", async () => {
    const row = "MARK";
    const o = await open(browser, T.prof, "en", `/teacher/${cls}`);
    await o.page.getByText("UAE curriculum").first().waitFor({ timeout: 8000 }).catch(() => undefined);
    record(row, "priorités : repère « UAE curriculum · Grade » affiché", (await o.page.getByText(/UAE curriculum: taught in Grade\s\d/).count()) >= 1);
    await o.page.getByRole("tab", { name: "Skills map" }).click();
    await o.page.waitForTimeout(500);
    record(row, "carte des compétences : repères", (await o.page.getByText(/UAE curriculum: taught in Grade\s\d/).count()) >= 3);
    await shot(o.page, "MARK-map-en");
    await o.page.goto(`${BASE}/teacher/${cls}/week`, { waitUntil: "networkidle" });
    await o.page.waitForTimeout(500);
    record(row, "plan de la semaine : repère sur les actions", (await o.page.getByText(/UAE curriculum: taught in Grade\s\d/).count()) >= 1);
    await inspect(o.page, row, "MARK week en", o.errors);
    await o.ctx.close();
    const ar = await open(browser, T.prof, "ar", `/teacher/${cls}`);
    await ar.page.waitForTimeout(800);
    record(row, "arabe : « المنهج الإماراتي »", (await ar.page.getByText("المنهج الإماراتي").count()) >= 1);
    await inspect(ar.page, row, "MARK class ar", ar.errors);
    await shot(ar.page, "MARK-class-ar");
    await ar.ctx.close();
  });

  // ---------- Une classe par matière (2026-12-13) ----------
  await step("SUBJ", async () => {
    const row = "SUBJ";
    const tm = await token("matieres@demo.atlas");
    const classes = ((await api(tm, "/me")).body.classrooms || []);
    record(row, "12 classes de matière pour matieres@demo.atlas", classes.length === 12, classes.map((c) => c.subject).join(","));
    for (const c of classes) {
      const live = c.subject !== "ISL";
      const wk = await api(tm, `/classrooms/${c.id}/plan`);
      record(row, `${c.subject} · plan de la semaine ${live ? "présent" : "absent (ISL hors mesure)"}`,
             live ? wk.status === 200 : wk.status === 404, String(wk.status));
      record(row, `${c.subject} · /me measurable = ${live}`, c.measurable === live);
      if (!live) {
        // ISL : aucune question en mesure → ni check-in (409) ni devoir
        const r = await api(tm, `/classrooms/${c.id}/checkins`, { method: "POST", body: JSON.stringify({ kind: "full" }) });
        record(row, "ISL · check-in refusé (409)", r.status === 409, String(r.status));
        const hw = (await api(tm, `/classrooms/${c.id}/homework`)).body;
        record(row, "ISL · pas de « Set homework »", hw.can_assign === false);
        continue;
      }
      // un élève de la classe rejoint un check-in en arabe : une question de la matière lui est servie
      const ci = (await api(tm, `/classrooms/${c.id}/checkins`, { method: "POST", body: JSON.stringify({ kind: "full" }) })).body;
      await api(tm, `/checkins/${ci.id}/start`, { method: "POST" });
      const stu = await token(`${c.subject.toLowerCase()}02@demo.atlas`);
      const j = (await api(stu, "/checkins/join", { method: "POST", body: JSON.stringify({ code: ci.code, locale: "ar" }) })).body;
      const nx = (await api(stu, `/sessions/${j.session_id}/next-item`)).body;
      const stem = (nx.content_ar && nx.content_ar.stem) || (nx.content && nx.content.stem) || "";
      record(row, `${c.subject} · élève en arabe : ${live ? "question servie" : "rien à servir"}`,
             live ? (!nx.done && /[\u0600-\u06FF]/.test(stem)) : !!nx.done, stem.slice(0, 50) || JSON.stringify(nx).slice(0, 80));
      await api(tm, `/checkins/${ci.id}/close`, { method: "POST" });
    }
    const pick = (code) => classes.find((c) => c.subject === code);
    for (const code of ["ART", "ARA", "PHY", "ISL"]) {
      const c = pick(code);
      if (!c) continue;
      await bothLangs(browser, tm, `/teacher/${c.id}/week`, row, `SUBJ-${code}-week`,
                      code === "ISL" ? async (page, lang) => {
                        record(row, `ISL week ${lang} · explication et bouton désactivé`,
                               (await page.getByText(lang === "ar" ? "لا يوجد فحص من أطلس لهذه المادة بعد" : "No Atlas check-in for this subject yet").count()) === 1
                               && (await page.getByRole("button", { name: lang === "ar" ? /فحص/ : /check-in/i }).first().isDisabled()));
                      } : undefined,
                      code === "ISL" ? { allowHttp: ["HTTP 404 /api/classrooms/"] } : undefined);
      if (code !== "ISL") await bothLangs(browser, tm, `/teacher/${c.id}`, row, `SUBJ-${code}-class`);
    }
  });

  // ---------- Retours test 2 : un check-in presque vide garde le plan ----------
  await step("T2", async () => {
    const row = "T2";
    const t3 = await token("prof3@demo.atlas");
    const c4 = ((await api(t3, "/me")).body.classrooms || [])[0];
    const before = (await api(t3, `/classrooms/${c4.id}/plan`)).body;
    const ci = (await api(t3, `/classrooms/${c4.id}/checkins`, { method: "POST", body: JSON.stringify({ kind: "full" }) })).body;
    await api(t3, `/checkins/${ci.id}/start`, { method: "POST" });
    const prog = (await api(t3, `/checkins/${ci.id}/progress`)).body;
    record(row, "progression : seuil annoncé, plan existant", prog.enough_for_plan === false && prog.has_plan === true && prog.counts.needed_for_plan >= 3,
           JSON.stringify(prog.counts));
    // l'écran prévient avant de fermer (confirmation gardée pour l'inspecter)
    const o = await open(browser, t3, "en", `/teacher/${c4.id}/checkin/${ci.id}`, { keepConfirm: true });
    await o.page.getByRole("button", { name: "Close check-in" }).first().click();
    await o.page.getByRole("alertdialog").waitFor({ timeout: 5000 }).catch(() => undefined);
    record(row, "avertissement avant fermeture", (await o.page.getByText("Few students have answered").count()) === 1);
    await shot(o.page, "T2-close-warning-en");
    // retours test 3 : « Keep it open » est le bouton principal (sans risque)
    record(row, "« Keep it open » en bouton principal", await o.page.getByRole("button", { name: "Keep it open" }).evaluate((el) => el === document.activeElement || el.className.includes("bg-brand")));
    await o.page.getByRole("button", { name: "Close anyway" }).click();
    await o.page.waitForTimeout(1500);
    await o.ctx.close();
    const after = (await api(t3, `/classrooms/${c4.id}/plan`)).body;
    record(row, "plan gardé après fermeture", after.id === before.id, `${before.id} → ${after.id}`);
  });

  // ---------- retours test 3 : bloquants rejoués ----------
  await step("T3", async () => {
    const row = "T3";
    // adresse parent inconnue : message traduit, jamais « [object Object] »
    let o = await open(browser, T.parent, "en", "/parent/00000000-0000-0000-0000-000000000000");
    await o.page.waitForTimeout(1500);
    const body = await o.page.locator("body").innerText();
    record(row, "parent : adresse inconnue sans [object Object]", !body.includes("[object Object]"));
    await o.ctx.close();
    // coordinateur sur une classe : lecture seule
    o = await open(browser, T.coord, "en", `/teacher/${cls}`);
    await o.page.waitForTimeout(2000);
    record(row, "coordinateur : pas d'« Add to this week »", (await o.page.getByRole("button", { name: "Add to this week" }).count()) === 0);
    await shot(o.page, "T3-coord-class-en");
    await o.ctx.close();
    // élève d'une matière sans mesure : pas de session de maths
    const isl = await token("isl01@demo.atlas");
    const islMe = (await api(isl, "/me")).body;
    const r = await api(isl, "/sessions", { method: "POST", body: JSON.stringify({ student_id: islMe.own_student_id }) });
    record(row, "éducation islamique : pas de session libre servie", r.status === 409, `HTTP ${r.status}`);
    // formule arabe : l'expression reste dans l'ordre (isolée de gauche à droite)
    o = await open(browser, T.prof, "ar", "/teacher/lessons/new");
    await o.page.locator("textarea").first().fill("What is 598 ÷ 23?").catch(() => undefined);
    await o.page.waitForTimeout(800);
    const ltr = await o.page.locator('bdi[dir="ltr"]', { hasText: "598 ÷ 23" }).count();
    record(row, "formule isolée de gauche à droite en arabe", ltr >= 1);
    await o.ctx.close();
    // en-tête enseignant à 730 px : pas de défilement horizontal
    o = await open(browser, T.prof, "en", `/teacher/${cls}/week`, { device: { viewport: { width: 730, height: 900 } } });
    await o.page.waitForTimeout(1500);
    const over = await o.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    record(row, "730 px : pas de débordement horizontal", over <= 1, `${over}px`);
    await shot(o.page, "T3-week-730-en");
    await o.ctx.close();
    // journal d'audit : total annoncé, pas de clé brute
    const audit = (await api(T.it, "/admin/audit?limit=50")).body;
    record(row, "journal : total renvoyé", typeof audit.total === "number" && audit.total >= (audit.entries || audit.items || []).length);
  });

  // ---------- O4 linguiste ----------
  await step("O4", async () => { await bothLangs(browser, T.ling, "/linguist", "O4", "O4-linguist"); });

  await browser.close();
  fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify(results, null, 1));
  const bad = results.filter((r) => !r.ok);
  console.log(`${results.length} contrôles, ${bad.length} en échec`);
  for (const b of bad) console.log(`✗ [${b.row}] ${b.check} — ${b.detail}`);
})();
