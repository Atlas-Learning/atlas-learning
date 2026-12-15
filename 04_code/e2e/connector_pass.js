// J1 · Connecteur d'assistants : parcours navigateur sur la démo (accord de l'admin IT, accord de
// l'enseignant, écran d'accord, échange du code, déconnexions), en anglais et en arabe.
// Démo lancée (voir e2e/README.md), puis : node e2e/connector_pass.js <dossier_captures>
const { chromium } = require("playwright");
const crypto = require("crypto");
const out = process.argv[2];
const BASE = "http://127.0.0.1:3000", API = BASE + "/api", CB = "https://assistant.example/callback";
let ok = 0, ko = 0;
const check = (n, c, x = "") => { c ? ok++ : ko++; console.log(`${c ? "ok  " : "FAIL"} ${n} ${c ? "" : x}`); };
const j = async (r) => { const t = await r.text(); try { return JSON.parse(t); } catch { return t; } };
async function login(email) { return (await j(await fetch(`${API}/dev/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) }))).token; }
const H = (tok) => ({ authorization: `Bearer ${tok}`, "content-type": "application/json" });
async function page(b, tok, lang, vp = [1280, 900]) {
  const ctx = await b.newContext({ viewport: { width: vp[0], height: vp[1] } });
  await ctx.addInitScript(([t, l]) => { if (t) localStorage.setItem("atlas.token", t); localStorage.setItem("atlas.lang", l); }, [tok, lang]);
  // le site de l'assistant n'existe pas : on intercepte son adresse de retour
  await ctx.route("https://assistant.example/**", (r) => r.fulfill({ contentType: "text/html", body: "<title>assistant</title>ok" }));
  return { ctx, p: await ctx.newPage() };
}
const settle = async (p) => { await p.waitForLoadState("networkidle"); await p.waitForTimeout(900); };

(async () => {
  const b = await chromium.launch();
  const it = await login("it@demo.atlas"), prof = await login("prof@demo.atlas");
  const me = await j(await fetch(`${API}/me`, { headers: H(prof) }));
  const school = me.classrooms[0].school_id;
  // état de départ : tout coupé
  await fetch(`${API}/me/connector`, { method: "PUT", headers: H(prof), body: JSON.stringify({ enabled: false }) });
  await fetch(`${API}/schools/${school}/connector`, { method: "PUT", headers: H(it), body: JSON.stringify({ enabled: false }) });

  // 1. enseignant, école non autorisée
  for (const lang of ["en", "ar"]) {
    const { ctx, p } = await page(b, prof, lang);
    await p.goto(`${BASE}/teacher/connector`); await settle(p);
    const txt = await p.locator("main").innerText();
    check(`${lang} enseignant : école non autorisée, pas d'interrupteur ni d'adresse`, /has not allowed|لم تسمح/.test(txt) && (await p.locator('[role="switch"]').count()) === 0 && !txt.includes("/api/mcp"));
    await p.screenshot({ path: `${out}/teacher-off-${lang}.png`, fullPage: true });
    await ctx.close();
  }
  // 2. admin IT autorise
  for (const lang of ["en", "ar"]) {
    const { ctx, p } = await page(b, it, lang);
    await p.goto(`${BASE}/it`); await settle(p);
    await p.locator('a[href="/it/assistants"]').first().click(); await p.waitForURL(/\/it\/assistants/); await settle(p);
    const sw = p.locator('[role="switch"]').first();
    if (lang === "en") {
      check("en admin IT : interrupteur coupé par défaut", (await sw.getAttribute("aria-checked")) === "false");
      await sw.click(); await settle(p);
    }
    check(`${lang} admin IT : connecteur autorisé`, (await sw.getAttribute("aria-checked")) === "true");
    await p.screenshot({ path: `${out}/it-on-${lang}.png`, fullPage: true });
    await ctx.close();
  }
  // 3. demande d'un assistant alors que l'enseignant n'a pas activé : il active sur l'écran d'accord
  const cid = (await j(await fetch(`${API}/oauth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "Demo Assistant", redirect_uris: [CB] }) }))).client_id;
  const verifier = crypto.randomBytes(48).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  const authUrl = `${API}/oauth/authorize?` + new URLSearchParams({ response_type: "code", client_id: cid, redirect_uri: CB, code_challenge: challenge, code_challenge_method: "S256", state: "s1", resource: `${API}/mcp` });
  let tokens = null;
  let summarySeq = null;                                  // évaluation à six répondants, relue en J5
  for (const lang of ["ar", "en"]) {
    const { ctx, p } = await page(b, prof, lang, [420, 900]);
    await p.goto(authUrl); await p.waitForURL(/\/connect\/authorize\?request=/); await settle(p);
    const txt = await p.locator("main").innerText();
    check(`${lang} accord : nom de l'assistant et site de retour affichés`, txt.includes("Demo Assistant") && txt.includes("assistant.example"));
    if (lang === "ar") {
      check("ar accord : désactivé pour le compte, pas de bouton « Allow »", /متوقفون/.test(txt) && (await p.getByRole("button", { name: "السماح", exact: true }).count()) === 0);
      await p.screenshot({ path: `${out}/consent-off-ar.png`, fullPage: true });
      await p.getByRole("button", { name: "تفعيلهم" }).click(); await settle(p);
      check("ar accord : après activation, « Allow » et « Do not allow »", (await p.getByRole("button", { name: "السماح", exact: true }).count()) === 1);
      await p.screenshot({ path: `${out}/consent-ar.png`, fullPage: true });
      await p.getByRole("button", { name: "عدم السماح" }).click();
      await p.waitForURL(/assistant\.example\/callback/);
      const q = new URL(p.url()).searchParams;
      check("ar refus : retour à l'assistant sans code", q.get("error") === "access_denied" && !q.get("code") && q.get("state") === "s1");
    } else {
      await p.screenshot({ path: `${out}/consent-en.png`, fullPage: true });
      await p.getByRole("button", { name: "Allow", exact: true }).click();
      await p.waitForURL(/assistant\.example\/callback/);
      const q = new URL(p.url()).searchParams;
      check("en accord : retour à l'assistant avec un code", !!q.get("code") && q.get("state") === "s1");
      const r = await fetch(`${API}/oauth/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "authorization_code", client_id: cid, code: q.get("code"), redirect_uri: CB, code_verifier: verifier, resource: `${API}/mcp` }) });
      tokens = await j(r);
      check("en échange du code : jeton d'accès du connecteur", r.status === 200 && String(tokens.access_token).startsWith("atc_"));
    }
    await ctx.close();
  }
  const who = (t) => fetch(`${API}/connector/whoami`, { headers: { authorization: `Bearer ${t}` } });
  check("le jeton ouvre la route du connecteur", (await who(tokens.access_token)).status === 200);
  check("le jeton est refusé par une route ordinaire", (await fetch(`${API}/me`, { headers: { authorization: `Bearer ${tokens.access_token}` } })).status === 403);
  // 3 bis. J2 : l'assistant parle MCP, dépose un brouillon, l'enseignant le retrouve dans ses dépôts
  {
    const mcp = async (method, params, id = 1) => {
      const r = await fetch(`${API}/mcp`, { method: "POST", headers: { authorization: `Bearer ${tokens.access_token}`, "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-11-25" },
        body: JSON.stringify({ jsonrpc: "2.0", id, method, ...(params ? { params } : {}) }) });
      return { status: r.status, body: await j(r) };
    };
    const tool = async (name, args) => (await mcp("tools/call", { name, arguments: args || {} })).body.result;
    const init = await mcp("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "demo", version: "1" } });
    check("MCP : initialisation et dix outils", init.status === 200 && init.body.result.serverInfo.name === "atlas-learning" && (await mcp("tools/list")).body.result.tools.length === 10);
    const classes = (await tool("list_classes")).structuredContent.classes;
    const math = classes.find((c) => c.subject === "MATH") || classes[0];
    check("MCP : classes de l'enseignant, sans élève", classes.length > 0 && Object.keys(classes[0]).sort().join() === "class_id,grade,name,subject,subject_name");
    const skills = (await tool("list_skills", { class_id: math.class_id })).structuredContent.skills;
    check("MCP : compétences de la matière", skills.length > 0);
    const draft = (await tool("submit_draft", { class_id: math.class_id, title: "Demo assistant draft", exercises: [
      { question: "What is 12 + 9?", answer: "21", answer_format: "NUMERIC", competency_code: skills[0].code, question_ar: "ما ناتج 12 + 9؟" },
      { question: "What is 6 + 7?", answer: "14", answer_format: "NUMERIC", competency_code: skills[0].code },
      { question: "Which number is even?", answer: "9", answer_format: "MCQ", options: ["4", "7"], competency_code: skills[0].code }] })).structuredContent;
    const errs = draft.exercises.map((e) => e.errors.map((x) => x.code).join());
    check("MCP : brouillon créé, erreurs par exercice", draft.summary.total === 3 && errs[0] === "" && errs[1] === "answer_computed" && errs[2] === "mcq_answer_in_options", JSON.stringify(errs));
    for (const lang of ["en", "ar"]) {
      const { ctx, p } = await page(b, prof, lang);
      await p.goto(draft.review_url); await settle(p);
      const txt = await p.locator("main").innerText();
      check(`${lang} relecture : le brouillon de l'assistant est là, avec l'avertissement`, txt.includes("Demo assistant draft") && /12\s\+\s9/.test(txt) && /Your assistant sent this draft|أرسل مساعدك هذه المسودة/.test(txt));
      await p.screenshot({ path: `${out}/review-${lang}.png`, fullPage: true });
      await p.goto(`${BASE}/teacher/imports`); await settle(p);
      check(`${lang} dépôts : le brouillon est dans la liste`, (await p.locator("main").innerText()).includes("Demo assistant draft"));
      await ctx.close();
    }
    // 3 ter. J3 : distribuer depuis la conversation, sans repasser par Atlas
    const k = Date.now() % 100000;                        // énoncés neufs à chaque passage (sinon : doublons écartés)
    const fresh = (n) => [1, 2, 3].map((i) => ({ question: `What is ${k + n * 10 + i} + ${i}?`, answer: String(k + n * 10 + 2 * i), answer_format: "NUMERIC", competency_code: skills[0].code }));
    const due = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);
    await fetch(`${API}/me/connector/approval`, { method: "PUT", headers: H(prof), body: JSON.stringify({ enabled: false }) });
    const d1 = (await tool("submit_draft", { class_id: math.class_id, title: `Sums ${k}`, exercises: fresh(1) })).structuredContent;
    const a1 = (await tool("assign_draft", { draft_id: d1.draft_id, class_id: math.class_id, due_on: due })).structuredContent;
    check("J3 : distribution directe depuis la conversation", a1.status === "assigned" && a1.exercises === 3 && /\/assessments\//.test(a1.atlas_url), JSON.stringify(a1));
    const again = (await tool("assign_draft", { draft_id: d1.draft_id, class_id: math.class_id, due_on: due })).structuredContent;
    check("J3 : rejouée, la même assignation", again.assignment_id === a1.assignment_id);
    {
      const { ctx, p } = await page(b, prof, "en");
      await p.goto(a1.atlas_url); await settle(p);
      check("J3 : l'enseignant retrouve l'évaluation dans Atlas", (await p.locator("main").innerText()).includes(`Sums ${k}`));
      await p.goto(`${BASE}/teacher/connector`); await settle(p);
      check("J3 : listée sous « Assigned by my assistant »", /Assigned by my assistant/.test(await p.locator("main").innerText()) && (await p.locator("main").innerText()).includes(`Sums ${k}`));
      // l'enseignant préfère approuver dans Atlas
      await p.getByRole("switch", { name: "Ask for my approval in Atlas first" }).click(); await settle(p);
      check("J3 : réglage « approuver d'abord » activé", (await p.getByRole("switch", { name: "Ask for my approval in Atlas first" }).getAttribute("aria-checked")) === "true");
      await p.screenshot({ path: `${out}/teacher-j3-en.png`, fullPage: true });
      await ctx.close();
    }
    const d2 = (await tool("submit_draft", { class_id: math.class_id, title: `Sums ${k} bis`, exercises: fresh(2) })).structuredContent;
    const a2 = (await tool("assign_draft", { draft_id: d2.draft_id, class_id: math.class_id })).structuredContent;
    check("J3 : avec approbation, la demande attend", a2.status === "pending" && /\/connect\/assignments\//.test(a2.atlas_url));
    for (const lang of ["ar", "en"]) {
      const { ctx, p } = await page(b, prof, lang);
      await p.goto(a2.atlas_url); await settle(p);
      const txt = await p.locator("main").innerText();
      check(`${lang} approbation : exercices et réponses affichés`, new RegExp(`Sums\\s${k}\\sbis`).test(txt) && txt.includes(String(k + 22)) && /Answer|الإجابة/.test(txt));
      await p.screenshot({ path: `${out}/approve-${lang}.png`, fullPage: true });
      if (lang === "en") {
        await p.getByRole("button", { name: "Assign to the class" }).click(); await settle(p);
        check("en approbation : distribuée après le clic", /Assigned to/.test(await p.locator("main").innerText()));
        check("J3 : le reçu de l'assistant passe à « assigned »", (await tool("get_assignment", { assignment_id: a2.assignment_id })).structuredContent.status === "assigned");
      }
      await ctx.close();
    }
    // 3 quater. J4 : bilan agrégé. D'abord personne n'a répondu, puis quatre élèves, puis six.
    const seqId = (await tool("get_assignment", { assignment_id: a2.assignment_id })).structuredContent.atlas_url.split("/assessments/")[1];
    summarySeq = { id: seqId, classId: math.class_id };
    const sum = async () => (await tool("get_results_summary", { assignment_id: a2.assignment_id })).structuredContent;
    const play = async (n, wrongFor) => {              // l'élève n répond à tout ; faux à la dernière question si wrongFor
      const st = await login(`eleve${String(n).padStart(2, "0")}@demo.atlas`);
      for (let i = 0; i < 6; i++) {
        const q = await j(await fetch(`${API}/sequences/${seqId}/next`, { headers: H(st) }));
        if (!q || q.done || !q.item_id) break;
        const right = /What is (\d+) \+ (\d+)/.exec(q.content.stem);
        const val = right ? Number(right[1]) + Number(right[2]) : 0;
        await fetch(`${API}/sequences/${seqId}/answers`, { method: "POST", headers: H(st), body: JSON.stringify({ item_id: q.item_id, answer: String(wrongFor && q.position === 3 ? val + 1 : val) }) });
      }
    };
    let s0 = await sum();
    check("J4 : personne n'a répondu, aucun chiffre", s0.available === false && s0.reason === "fewer_than_5" && s0.exercises === undefined);
    for (const n of [1, 2, 3, 4]) await play(n, n <= 2);
    s0 = await sum();
    check("J4 : quatre répondants, toujours aucun chiffre", s0.available === false && s0.percent_correct === undefined && s0.students_who_answered === undefined);
    for (const n of [5, 6]) await play(n, false);
    s0 = await sum();
    check("J4 : six répondants, totaux par exercice", s0.available === true && s0.students_who_answered === 6 && s0.exercises.length === 3 && s0.exercises[0].percent_correct === 100 && s0.exercises[2].percent_correct === 67 && s0.percent_correct === 89, JSON.stringify(s0));
    const flat = JSON.stringify(s0);
    check("J4 : aucun nom, identifiant ni réponse d'élève", !/eleve|student_id|display_name|selected|@/.test(flat) && Object.keys(s0.exercises[0]).sort().join() === "answers,may_be_faulty,percent_correct,position,question");
    const listed = (await tool("list_assignments")).structuredContent.assignments;
    check("J4 : l'assistant retrouve ses distributions", listed.some((x) => x.assignment_id === a2.assignment_id) && listed.length >= 2);
    // l'admin IT coupe le bilan pour l'école
    {
      const { ctx, p } = await page(b, it, "en");
      await p.goto(`${BASE}/it/assistants`); await settle(p);
      const sw = p.getByRole("switch", { name: "Assistants can read class totals" });
      check("J4 admin IT : bilan autorisé par défaut", (await sw.getAttribute("aria-checked")) === "true");
      await sw.click(); await settle(p);
      await p.screenshot({ path: `${out}/it-results-off-en.png`, fullPage: true });
      const off = (await mcp("tools/call", { name: "get_results_summary", arguments: { assignment_id: a2.assignment_id } })).body.result;
      check("J4 : bilan coupé par l'école, plus aucun chiffre", off.isError === true && /turned class summaries off/.test(off.content[0].text));
      await sw.click(); await settle(p);
      check("J4 admin IT : bilan rétabli", (await sw.getAttribute("aria-checked")) === "true" && (await sum()).available === true);
      await ctx.close();
    }
    {
      const { ctx, p } = await page(b, it, "ar");
      await p.goto(`${BASE}/it/assistants`); await settle(p);
      check("ar admin IT : trois réglages", (await p.locator('[role="switch"]').count()) === 3);
      await p.screenshot({ path: `${out}/it-settings-ar.png`, fullPage: true });
      await ctx.close();
    }
    const c1 = (await tool("cancel_assignment", { assignment_id: a1.assignment_id })).structuredContent;
    check("J3 : annulation depuis l'assistant", c1.status === "cancelled");
    await fetch(`${API}/me/connector/approval`, { method: "PUT", headers: H(prof), body: JSON.stringify({ enabled: false }) });
  }
  // 4. non connecté : on passe par la connexion puis on revient à la demande
  {
    const { ctx, p } = await page(b, null, "en", [420, 900]);
    await p.goto(authUrl); await p.waitForURL(/\/connect\/authorize\?request=/); await settle(p);
    check("non connecté : invité à se connecter", /Sign in to Atlas to continue/.test(await p.locator("main").innerText()));
    await p.screenshot({ path: `${out}/consent-signin-en.png` });
    await p.evaluate((t) => localStorage.setItem("atlas.token", t), prof);      // la connexion elle-même est testée ailleurs
    await p.goto(`${BASE}/`); await p.waitForURL(/\/connect\/authorize\?request=/, { timeout: 60000 }); await settle(p);
    check("après connexion : retour sur la demande de l'assistant", /Demo Assistant/.test(await p.locator("main").innerText()));
    await ctx.close();
  }
  // 5. enseignant : adresse, connexion listée, déconnexion
  for (const lang of ["en", "ar"]) {
    const { ctx, p } = await page(b, prof, lang);
    await p.goto(`${BASE}/teacher/connector`); await settle(p);
    const txt = await p.locator("main").innerText();
    check(`${lang} enseignant : adresse du connecteur et connexion listée`, txt.includes("/api/mcp") && txt.includes("Demo Assistant"));
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(`${lang} enseignant : pas de débordement`, over <= 0, String(over));
    await p.screenshot({ path: `${out}/teacher-on-${lang}.png`, fullPage: true });
    if (lang === "ar") {
      await p.getByRole("button", { name: "فصل", exact: true }).click(); await p.waitForTimeout(500);
      await p.screenshot({ path: `${out}/teacher-disconnect-ar.png` });
      await p.getByRole("dialog").getByRole("button", { name: "فصل", exact: true }).click(); await settle(p);
      check("ar enseignant : déconnexion, liste vide", /لا يوجد مساعد متصل/.test(await p.locator("main").innerText()));
      check("jeton refusé aussitôt après la déconnexion", (await who(tokens.access_token)).status === 401);
    }
    await ctx.close();
  }
  // 6. menu du compte et téléphone (avec une connexion ouverte, pour que le tableau soit rempli)
  {
    const { ctx, p } = await page(b, prof, "en", [390, 844]);
    await p.goto(`${BASE}/teacher/connector`); await settle(p);
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check("téléphone : pas de débordement", over <= 0, String(over));
    await p.screenshot({ path: `${out}/teacher-mob-en.png`, fullPage: true });
    await p.getByRole("button", { name: "Account" }).first().click().catch(() => {});
    check("menu du compte : « Connected assistants »", (await p.locator('a[href="/teacher/connector"]').count()) >= 1);
    await ctx.close();
  }
  // 7. l'admin IT coupe : effet immédiat
  {
    const code2 = async () => {
      const { ctx, p } = await page(b, prof, "en", [420, 900]);
      await p.goto(authUrl); await p.waitForURL(/\/connect\/authorize\?request=/); await settle(p);
      await p.getByRole("button", { name: "Allow", exact: true }).click(); await p.waitForURL(/assistant\.example\/callback/);
      const c = new URL(p.url()).searchParams.get("code"); await ctx.close(); return c;
    };
    const t2 = await j(await fetch(`${API}/oauth/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", client_id: cid, code: await code2(), redirect_uri: CB, code_verifier: verifier }) }));
    check("nouvelle connexion ouverte", (await who(t2.access_token)).status === 200);
    const { ctx, p } = await page(b, it, "en");
    await p.goto(`${BASE}/it/assistants`); await settle(p);
    check("admin IT : voit la connexion de l'enseignant", /prof@demo\.atlas/.test(await p.locator("main").innerText()) && /Demo Assistant/.test(await p.locator("main").innerText()));
    await p.screenshot({ path: `${out}/it-list-en.png`, fullPage: true });
    await p.locator('[role="switch"]').first().click(); await p.waitForTimeout(500);
    await p.getByRole("dialog").getByRole("button", { name: "Stop", exact: true }).click(); await settle(p);
    check("admin IT : connecteur coupé, liste vide", (await p.locator('[role="switch"]').first().getAttribute("aria-checked")) === "false" && /No teacher has connected/.test(await p.locator("main").innerText()));
    check("jeton refusé aussitôt après la coupure par l'admin IT", (await who(t2.access_token)).status === 401);
    await ctx.close();
  }
  // 8. J5 : mode sans connecteur. Copier la consigne, coller la réponse, copier le bilan.
  for (const lang of ["en", "ar"]) {
    const { ctx, p } = await page(b, prof, lang);
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
    await p.goto(`${BASE}/teacher/imports`); await settle(p);
    await p.getByRole("button", { name: lang === "en" ? "Copy the brief" : "نسخ التعليمات" }).click(); await p.waitForTimeout(800);
    const brief = await p.evaluate(() => navigator.clipboard.readText());
    check(`${lang} J5 : consigne copiée, avec le format et les compétences`, /ONLY a JSON array/.test(brief) && /Skills \(code — label\):\n- /.test(brief));
    const n = (Date.now() % 100000) + (lang === "ar" ? 7 : 0);
    const reply = "Here you go:\n```json\n" + JSON.stringify([
      { question: `What is ${n} + 5?`, answer: String(n + 5), answer_format: "NUMERIC", competency_code: (/\n- (\S+) — /.exec(brief) || [])[1] },
      { question: `What is ${n} + 6?`, answer: String(n + 9), answer_format: "NUMERIC" }]) + "\n```";
    await p.locator("#paste-text").fill(reply);
    await p.locator("#paste-title").fill(`Pasted ${n}`);
    await p.screenshot({ path: `${out}/paste-${lang}.png`, fullPage: true });
    await p.getByRole("button", { name: lang === "en" ? "Check these exercises" : "تحقّق من هذه التمارين" }).click();
    await p.waitForURL(/\/teacher\/imports\/[0-9a-f-]{36}/); await settle(p);
    const txt = await p.locator("main").innerText();
    check(`${lang} J5 : réponse collée, brouillon contrôlé`, txt.includes(String(n)) && /Your assistant sent this draft|أرسل مساعدك هذه المسودة/.test(txt) && /Atlas computes a different answer|يحسب أطلس/.test(txt), txt.slice(0, 300));
    await p.goto(`${BASE}/teacher/imports`); await settle(p);
    await p.locator("#paste-text").fill("Sorry, I cannot do that.");
    await p.getByRole("button", { name: lang === "en" ? "Check these exercises" : "تحقّق من هذه التمارين" }).click(); await p.waitForTimeout(1200);
    check(`${lang} J5 : texte sans exercices, message clair`, /could not find the exercises|لم يجد أطلس التمارين/.test(await p.locator("main").innerText()));
    if (summarySeq) {
      await p.goto(`${BASE}/teacher/${summarySeq.classId}/assessments/${summarySeq.id}`); await settle(p);
      await p.getByRole("button", { name: lang === "en" ? "Copy the summary for my assistant" : "نسخ الملخص لمساعدي" }).click(); await p.waitForTimeout(800);
      const sumText = await p.evaluate(() => navigator.clipboard.readText());
      check(`${lang} J5 : bilan copié, totaux seulement`, /6 students answered/.test(sumText) && /Per exercise:/.test(sumText) && !/eleve|@/.test(sumText), sumText.slice(0, 200));
      await p.screenshot({ path: `${out}/summary-${lang}.png` });
    }
    await ctx.close();
  }
  await b.close();
  console.log(`\n${ok} contrôles passés, ${ko} en échec`); process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
