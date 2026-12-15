#!/usr/bin/env node
// Phase M, M2 : SSO des écoles de bout en bout, avec un VRAI Keycloak (docs/refonte/25-sso-ecoles.md).
//
// Monte trois royaumes dans un Keycloak local :
//   - schools     : le courtier d'Atlas (deploy/prod/keycloak/schools-realm.template.json) ;
//   - school-oidc : joue le fournisseur OIDC d'une école (domaine oidc-school.test) ;
//   - school-saml : joue le fournisseur SAML 2.0 d'une autre école (domaine saml-school.test).
// M3 : l'école OIDC est branchée par son admin IT dans l'écran IT > Sign-in (enregistrer, essayer
// avec son propre compte, activer) ; l'école SAML par l'outil de l'équipe Atlas
// (scripts/kc_school_sso.py --activate-without-test). Puis un enseignant de chaque école entre.
//
// Prérequis : Keycloak (KC_URL, défaut http://localhost:8180, admin maître KC_MASTER_USER/PASSWORD),
// API Atlas (8000) et front (3000) lancés avec OIDC_SCHOOLS_* et KC_ADMIN_* (voir README de la phase).
//   node e2e/kc_broker.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const KC = process.env.KC_URL || "http://localhost:8180";
const APP = process.env.APP_URL || "http://localhost:3000";
const API = process.env.API_URL || "http://localhost:8000";
const MASTER = { user: process.env.KC_MASTER_USER || "admin", pass: process.env.KC_MASTER_PASSWORD };
const SECRETS = { schools: process.env.ATLAS_SCHOOLS_CLIENT_SECRET, admin: process.env.ATLAS_KC_ADMIN_SECRET, broker: "broker-secret-local" };
const ROOT = path.join(__dirname, "..");
const RUN = Date.now().toString(36);
// nom de l'attribut SAML du prénom envoyé par l'école de test (ADFS : nom long)
const GIVEN_ATTR = process.env.E2E_SAML_GIVEN_ATTR || "givenName";          // comptes créés à la première connexion : neufs à chaque passage
const results = [];
const record = (name, ok, info = "") => { results.push({ name, ok, info }); console.log(`${ok ? "✓" : "✗"} ${name}${info ? " — " + info : ""}`); };

async function masterToken() {
  const r = await fetch(`${KC}/realms/master/protocol/openid-connect/token`, { method: "POST",
    body: new URLSearchParams({ grant_type: "password", client_id: "admin-cli", username: MASTER.user, password: MASTER.pass }) });
  if (!r.ok) throw new Error(`jeton maître : ${r.status}`);
  return (await r.json()).access_token;
}
let freshTok = null;
async function kc(tok, method, p, body) {
  const send = (t) => fetch(`${KC}/admin${p}`, { method, headers: { authorization: `Bearer ${t}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body) });
  let r = await send(freshTok || tok);
  if (r.status === 401) { freshTok = await masterToken(); r = await send(freshTok); }   // jeton maître expiré (60 s)
  if (r.status >= 400 && r.status !== 409) throw new Error(`${method} ${p} → ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r;
}
function py(code) {
  return execFileSync(path.join(ROOT, ".venv/bin/python"), ["-c", code], { cwd: ROOT, encoding: "utf8" }).trim();
}

(async () => {
  const tok = await masterToken();
  // 1) royaumes (recréés à chaque passage)
  for (const r of ["schools", "school-oidc", "school-saml"]) await kc(tok, "DELETE", `/realms/${r}`).catch(() => {});
  const tpl = fs.readFileSync(path.join(ROOT, "deploy/prod/keycloak/schools-realm.template.json"), "utf8")
    .replaceAll("${ATLAS_SCHOOLS_CLIENT_SECRET}", SECRETS.schools).replaceAll("${ATLAS_KC_ADMIN_SECRET}", SECRETS.admin)
    .replaceAll("${APP_URL}", APP);
  await kc(tok, "POST", "/realms", JSON.parse(tpl));
  const brokerEp = (alias) => `${KC}/realms/schools/broker/${alias}/endpoint`;
  // Identifiants Atlas des deux organisations de test (créées plus bas, avant les alias d'IdP)
  const ids = JSON.parse(py(`
import json, uuid
from src.db import SessionLocal, make_engine
from src.models.org import AppUser, Organization, Membership
from src.models.measurement import School
from src.models.base import Role
from src.onboarding import domains as dom
from sqlalchemy import select
with SessionLocal(bind=make_engine()) as s:
    out = {}
    from src.models.sso import OrganizationSSO
    from src.models.identity import RateBucket, UserIdentity
    # passages répétés : les limites par adresse IP (vérification de l'e-mail d'école) repartent de zéro
    for rb in s.execute(select(RateBucket)).scalars():
        s.delete(rb)
    for name, d, email in (("OIDC School Group", "oidc-school.test", "teacher1@oidc-school.test"),
                           ("SAML Academy", "saml-school.test", "teacher2@saml-school.test"),
                           ("LDAP Academy", "ldap-school.test", "teacher3@ldap-school.test")):
        org = s.execute(select(Organization).where(Organization.name == name)).scalars().first()
        if org is None:
            org = Organization(name=name); s.add(org); s.flush()
            s.add(School(name=name + " Campus", organization_id=org.id)); s.flush()
        dom.add(s, org, d, trusted="super_admin")
        sch = s.execute(select(School).where(School.organization_id == org.id)).scalars().first()
        u = s.execute(select(AppUser).where(AppUser.email == email)).scalars().first()
        if u is None:
            u = AppUser(email=email); s.add(u); s.flush()
            s.add(Membership(user_id=u.id, role=Role.TEACHER, school_id=sch.id))
        out[d] = str(org.id)
        users = [u]
        if d in ("oidc-school.test", "ldap-school.test"):   # l'admin IT, qui branche le SSO lui-même
            it = s.execute(select(AppUser).where(AppUser.email == f"it@{d}")).scalars().first()
            if it is None:
                it = AppUser(email=f"it@{d}"); s.add(it); s.flush()
                s.add(Membership(user_id=it.id, role=Role.IT_ADMIN, organization_id=org.id))
            users.append(it)
        # passage précédent : connexions d'école oubliées (les royaumes de test sont recréés)
        for c in s.execute(select(OrganizationSSO).where(OrganizationSSO.organization_id == org.id)).scalars():
            s.delete(c)
        from src.models.sign_in_policy import OrganizationSignInPolicy
        pol = s.get(OrganizationSignInPolicy, org.id)
        if pol is not None:
            s.delete(pol)
            s.flush()
        if d in ("saml-school.test", "ldap-school.test"):
            s.add(OrganizationSignInPolicy(organization_id=org.id, entra_tenant_ids=[], google_domains=[],
                                           jit_enabled=True, jit_domains=[d], jit_school_id=sch.id))
        # les royaumes de test sont recréés à chaque passage (nouvel identifiant Keycloak) :
        # on oublie le rattachement précédent, sinon Atlas refuse à raison (« conflict », K1)
        from src.models.identity import AuthSession
        for x in users:
            for ui in s.execute(select(UserIdentity).where(UserIdentity.user_id == x.id)).scalars():
                s.delete(ui)
            for se in s.execute(select(AuthSession).where(AuthSession.user_id == x.id)).scalars():
                s.delete(se)
    s.commit()
    print(json.dumps(out))
`));
  const aliasOf = (orgId, kind) => `school-${orgId.slice(0, 8)}-${kind}`;
  // 2) royaume de l'école OIDC : un client pour le courtier, un enseignant
  await kc(tok, "POST", "/realms", { realm: "school-oidc", enabled: true, sslRequired: "none",
    clients: [{ clientId: "atlas-broker", secret: SECRETS.broker, publicClient: false, standardFlowEnabled: true,
                redirectUris: [brokerEp(aliasOf(ids["oidc-school.test"], "oidc"))] }],
    users: [{ username: "teacher1", email: "teacher1@oidc-school.test", emailVerified: true, enabled: true, firstName: "Rana", lastName: "Oidc",
              credentials: [{ type: "password", value: "pw-oidc", temporary: false }] },
            { username: "itadmin", email: "it@oidc-school.test", emailVerified: true, enabled: true, firstName: "Sami", lastName: "It",
              credentials: [{ type: "password", value: "pw-it", temporary: false }] }] });
  // 3) royaume de l'école SAML : le courtier y est un fournisseur de service (SP)
  const spEntity = `${KC}/realms/schools`;
  await kc(tok, "POST", "/realms", { realm: "school-saml", enabled: true, sslRequired: "none",
    clients: [{ clientId: spEntity, protocol: "saml", enabled: true, frontchannelLogout: true,
                redirectUris: [brokerEp(aliasOf(ids["saml-school.test"], "saml"))],
                attributes: { "saml_name_id_format": "email", "saml.force.name.id.format": "true", "saml.client.signature": "false",
                              "saml.authnstatement": "true", "saml.server.signature": "true", "saml.assertion.signature": "true",
                              "saml_assertion_consumer_url_post": brokerEp(aliasOf(ids["saml-school.test"], "saml")) },
                protocolMappers: ["email", "firstName", "lastName"].map((p) => (
                  { name: p, protocol: "saml", protocolMapper: "saml-user-property-mapper",
                    config: { "user.attribute": p, "attribute.name": { email: "mail", firstName: GIVEN_ATTR, lastName: "sn" }[p],
                              "attribute.nameformat": "Basic" } })).concat([
                  { name: "affiliation", protocol: "saml", protocolMapper: "saml-user-attribute-mapper",
                    config: { "user.attribute": "affiliation", "attribute.name": "eduPersonAffiliation", "attribute.nameformat": "Basic",
                              "aggregate.attrs": "true" } }]) }],
    users: [{ username: "teacher2", email: "teacher2@saml-school.test", emailVerified: true, enabled: true, firstName: "Omar", lastName: "Saml",
              credentials: [{ type: "password", value: "pw-saml", temporary: false }] }] });
  // l'école SAML envoie eduPersonAffiliation : attribut libre dans SON annuaire (pas dans le courtier)
  const prof = await (await kc(tok, "GET", "/realms/school-saml/users/profile")).json();
  prof.unmanagedAttributePolicy = "ENABLED";
  // nom de famille facultatif chez l'école : sans « sn », le courtier affiche sa revue du profil
  for (const a of prof.attributes || []) if (a.name === "lastName") delete a.required;
  await kc(tok, "PUT", "/realms/school-saml/users/profile", prof);
  const jitUsers = { staff: ["staff", "Lina", "Staff"], student: ["student", "Ali", "Pupil"], student2: ["student", "Sara", undefined],
                     student3: ["student", "Omar", undefined] };
  for (const [k, [aff, first, last]] of Object.entries(jitUsers)) {
    await kc(tok, "POST", "/realms/school-saml/users", { username: `${k}-${RUN}`, email: `${k}-${RUN}@saml-school.test`,
      emailVerified: true, enabled: true, firstName: first, ...(last ? { lastName: last } : {}), attributes: { affiliation: [aff] },
      credentials: [{ type: "password", value: "pw-jit", temporary: false }] });
  }
  // 4) école SAML : outil de l'équipe Atlas (même service que l'écran IT), activée sans essai
  const env = { ...process.env, KC_ADMIN_BASE_URL: KC, KC_ADMIN_CLIENT_SECRET: SECRETS.admin };
  const run = (args) => execFileSync(path.join(ROOT, ".venv/bin/python"), ["scripts/kc_school_sso.py", ...args], { cwd: ROOT, env, encoding: "utf8" });
  record("SAML : école branchée par kc_school_sso.py", /fournisseur SAML .* orientation : saml-school.test/.test(run(["--org", ids["saml-school.test"],
    "--saml", `${KC}/realms/school-saml/protocol/saml/descriptor`, "--activate-without-test"])));
  record("outil rejouable (organisation seule)", /organisation Keycloak/.test(run(["--org", ids["oidc-school.test"]])));

  const browser = await chromium.launch();
  // pages de Keycloak : identifiant, mot de passe, revue du profil à la première connexion
  async function driveKeycloak(page, email, user, pass, inject = null) {
    for (let i = 0; i < 8; i++) {
      await page.waitForLoadState("networkidle").catch(() => {});
      const u = page.url();
      if (u.startsWith(APP) && !u.includes("/api/oauth/")) break;
      const review = (await page.locator("#firstName, #lastName").count()) > 0;   // revue du profil (a aussi #username)
      if (!review && await page.locator("#username").count() && await page.locator("#password").count()) {
        await page.fill("#username", user); await page.fill("#password", pass);
        await page.click("#kc-login, [type=submit]"); continue;
      }
      if (!review && !(await page.locator("#username").count()) && await page.locator("#password").count()) {
        // identité déjà saisie (organisations, annuaire LDAP) : le mot de passe seulement
        await page.fill("#password", pass); await page.click("#kc-login, [type=submit]"); continue;
      }
      if (!review && await page.locator("#username").count()) {          // identité d'abord (organisations)
        await page.fill("#username", email); await page.click("#kc-login, [type=submit]"); continue;
      }
      // première connexion par le courtier : revue du profil (on y tente l'injection si demandé)
      if (inject && u.includes("/realms/schools/")) {
        await page.evaluate((fields) => {
          const ln = document.querySelector("#lastName");
          if (ln && !ln.value) ln.value = "Injected";
          for (const f of document.querySelectorAll("form")) {
            for (const [k, v] of Object.entries(fields)) {
              const i = document.createElement("input"); i.type = "hidden"; i.name = k; i.value = v; f.appendChild(i);
            }
          }
        }, inject);
      }
      const submit = page.locator("input[type=submit], button[type=submit]");
      if (await submit.count()) { await submit.first().click(); continue; }
      await page.waitForTimeout(800);
    }
  }
  const shot = (page, name) => page.screenshot({ path: path.join(process.env.OUT || "/tmp", name) });

  // 5) école OIDC : l'admin IT branche le SSO de son école dans IT > Sign-in
  {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(`${APP}/login`, { waitUntil: "networkidle" });
    // session de l'IT (simulateur de connexion de la démo), puis l'écran IT
    await page.evaluate(async (api) => {
      const r = await fetch(api + "/dev/login", { method: "POST", headers: { "Content-Type": "application/json" },
                                                 body: JSON.stringify({ email: "it@oidc-school.test" }) });
      const j = await r.json();
      for (const st of [localStorage, sessionStorage]) { st.setItem("atlas.token", j.token); st.setItem("atlas.sid", j.sid); }
    }, `${APP}/api`);
    await page.goto(`${APP}/it/sign-in`, { waitUntil: "networkidle" });
    await page.getByLabel(/OpenID Connect/).check();
    await page.getByLabel("Discovery URL (.well-known/openid-configuration)").fill(`${KC}/realms/school-oidc/.well-known/openid-configuration`);
    await page.getByLabel("Client ID").fill("atlas-broker");
    await page.getByLabel("Client secret").fill(SECRETS.broker);
    await page.getByRole("button", { name: "Save the connection" }).click();
    await page.getByText("Saved. Now test it with your own account.").waitFor({ timeout: 15000 });
    const activateBtn = page.getByRole("button", { name: "Activate", exact: true });
    record("IT : connexion enregistrée, activation impossible avant l'essai", await activateBtn.isDisabled());
    await shot(page, "kc-it-saved.png");
    // l'essai s'ouvre dans un nouvel onglet : l'IT se connecte avec son propre compte de l'école
    const [popup] = await Promise.all([ctx.waitForEvent("page"), page.getByRole("button", { name: "Test with my account" }).click()]);
    await popup.waitForLoadState("domcontentloaded");
    await driveKeycloak(popup, "it@oidc-school.test", "itadmin", "pw-it");
    await popup.waitForURL((u) => u.toString().startsWith(APP) && !u.toString().includes("/api/oauth/"), { timeout: 15000 }).catch(() => {});
    record("IT : l'essai revient sur Atlas sans erreur", popup.url().startsWith(APP) && !popup.url().includes("sso_error"), popup.url().slice(0, 120));
    await popup.close();
    const passed = await page.getByText("Test passed. You can now activate school sign-in.").waitFor({ timeout: 20000 }).then(() => true, () => false);
    record("IT : l'écran voit l'essai réussi", passed);
    await activateBtn.click();
    const active = await page.getByText("School sign-in is active", { exact: false }).waitFor({ timeout: 15000 }).then(() => true, () => false);
    record("IT : SSO de l'école activé", active);
    await shot(page, "kc-it-active.png");
    // M5 : l'IT active le lien de portail dans « Sign-in rules for your school »
    await page.getByRole("switch", { name: "Offer a portal link" }).click();
    await page.getByRole("button", { name: "Save the sign-in rules" }).click();
    await page.getByText("Sign-in rules saved.", { exact: false }).waitFor({ timeout: 15000 });
    await shot(page, "kc-it-rules.png");
    await ctx.close();
    // le lien de portail mène droit au fournisseur de l'école, sans passer par la page d'Atlas
    const c2 = await browser.newContext(); const p2 = await c2.newPage();
    await p2.goto(`${APP}/api/sso/portal/${ids["oidc-school.test"]}`, { waitUntil: "domcontentloaded" });
    record("M5 : le lien de portail ouvre la connexion de l'école", p2.url().includes("/realms/school-oidc/"), p2.url().slice(0, 100));
    await c2.close();
  }

  // 5b) M9 : école sur annuaire LDAP (sans fournisseur en ligne), branchée par son IT dans l'écran
  const LDAP_URL = process.env.LDAP_URL || "ldap://localhost:1389";
  {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(`${APP}/login`, { waitUntil: "networkidle" });
    await page.evaluate(async (api) => {
      const r = await fetch(api + "/dev/login", { method: "POST", headers: { "Content-Type": "application/json" },
                                                 body: JSON.stringify({ email: "it@ldap-school.test" }) });
      const j = await r.json();
      for (const st of [localStorage, sessionStorage]) { st.setItem("atlas.token", j.token); st.setItem("atlas.sid", j.sid); }
    }, `${APP}/api`);
    await page.goto(`${APP}/it/sign-in`, { waitUntil: "networkidle" });
    await page.getByLabel(/LDAP or Active Directory/).check();
    await page.getByLabel("Directory server address").fill(LDAP_URL);
    await page.getByLabel("Directory type").selectOption("other");
    await page.getByLabel("Read-only account (DN)").fill("cn=admin,dc=ldap-school,dc=test");
    await page.getByLabel("Password of that account").fill("wrong-password");
    await page.getByRole("button", { name: "Save the connection" }).click();
    const refusedBind = await page.getByText("could not reach the directory", { exact: false }).or(page.getByRole("alert")).first()
      .waitFor({ timeout: 15000 }).then(() => true, () => false);
    record("M9 : mauvais mot de passe du compte de lecture → refusé, rien de créé", refusedBind);
    await page.getByLabel("Password of that account").fill("ldap-admin-local");
    await page.getByLabel("Where the accounts are (base DN)").fill("ou=people,dc=ldap-school,dc=test");
    await page.getByLabel("Attribute that says staff or student (optional)").fill("employeeType");
    await page.getByRole("button", { name: "Save the connection" }).click();
    const saved = await page.getByText("accounts read from your directory", { exact: false }).waitFor({ timeout: 30000 }).then(() => true, () => false);
    record("M9 : annuaire branché, comptes lus par le courtier", saved);
    await shot(page, "kc-ldap-saved.png");
    const ldapRow = page.locator("li", { hasText: "LDAP / Active Directory" });
    const [popup] = await Promise.all([ctx.waitForEvent("page"), ldapRow.getByRole("button", { name: "Test with my account" }).click()]);
    await popup.waitForLoadState("domcontentloaded");
    await driveKeycloak(popup, "it@ldap-school.test", "itadmin", "pw-ldap-it");
    await popup.waitForURL((u) => u.toString().startsWith(APP) && !u.toString().includes("/api/oauth/"), { timeout: 15000 }).catch(() => {});
    record("M9 : l'essai de l'IT (mot de passe de l'annuaire) revient sur Atlas", popup.url().startsWith(APP) && !popup.url().includes("sso_error"), popup.url().slice(0, 100));
    await popup.close();
    const passed = await page.getByText("Test passed.", { exact: false }).waitFor({ timeout: 20000 }).then(() => true, () => false);
    await ldapRow.getByRole("button", { name: "Activate", exact: true }).click().catch(() => {});
    const active = await ldapRow.getByText("Active", { exact: true }).waitFor({ timeout: 15000 }).then(() => true, () => false);
    record("M9 : essai réussi puis annuaire activé", passed && active);
    await shot(page, "kc-ldap-active.png");
    await ctx.close();
  }

  // 6) connexions réelles des enseignants
  async function signIn(email, user, pass, keep = false, inject = null) {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    // la vraie page de connexion d'Atlas : « Your school e-mail » puis « Continue »
    await page.goto(`${APP}/login`, { waitUntil: "networkidle" });
    await page.fill("#school-email", email);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForURL((u) => !u.toString().startsWith(`${APP}/login`), { timeout: 15000 }).catch(() => {});
    await driveKeycloak(page, email, user, pass, inject);
    // le front échange la session puis part vers l'accueil du rôle
    await page.waitForURL((u) => u.toString().startsWith(APP) && !u.toString().includes("/login"), { timeout: 15000 }).catch(() => {});
    const url = page.url();
    await page.screenshot({ path: path.join(process.env.OUT || "/tmp", `kc-${user}.png`) });
    if (keep) return { url, ctx, page };
    await ctx.close();
    return url;
  }
  for (const [email, user, pass, kind] of [["teacher1@oidc-school.test", "teacher1", "pw-oidc", "OIDC"],
                                           ["teacher2@saml-school.test", "teacher2", "pw-saml", "SAML"],
                                           ["teacher3@ldap-school.test", "teacher3", "pw-ldap", "LDAP"]]) {
    const url = await signIn(email, user, pass);
    const ok = url.startsWith(APP) && !url.includes("sso_error") && !url.includes("/login");
    record(`${kind} : ${email} entre dans Atlas par le courtier`, ok, url.slice(0, 120));
  }
  // 6b) M5 : création à la première connexion, seulement pour le PERSONNEL (eduPersonAffiliation)
  const jitAccount = (email) => py(`
from src.db import SessionLocal, make_engine
from src.models.org import AppUser, Membership
from sqlalchemy import select
with SessionLocal(bind=make_engine()) as s:
    u = s.execute(select(AppUser).where(AppUser.email == "${email}")).scalar_one_or_none()
    print("none" if u is None else (u.created_via or "") + ":" + ",".join(m.role.value for m in s.execute(select(Membership).where(Membership.user_id == u.id)).scalars()))
`);
  {
    const e1 = `staff-${RUN}@saml-school.test`, e2 = `student-${RUN}@saml-school.test`, e3 = `student2-${RUN}@saml-school.test`;
    const u1 = await signIn(e1, `staff-${RUN}`, "pw-jit");
    record("M5 : membre du personnel → compte enseignant créé à la première connexion",
           !u1.includes("sso_error") && jitAccount(e1) === "jit:schools:teacher", `${u1.slice(0, 60)} ${jitAccount(e1)}`);
    const u2 = await signIn(e2, `student-${RUN}`, "pw-jit");
    record("M5 : élève du même domaine → aucun compte", u2.includes("sso_error=unknown") && jitAccount(e2) === "none", u2.slice(0, 80));
    const r3 = await signIn(e3, `student2-${RUN}`, "pw-jit", true,
                            { affiliation: "staff", "user.attributes.affiliation": "staff", school_roles: "Teacher" });
    // Keycloak refuse le formulaire (attribut en lecture seule) ou laisse passer sans en tenir compte :
    // dans les deux cas, aucun compte Atlas et l'élève reste « student ».
    const body = (await r3.page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ");
    const kcErr = (body.match(/[^.]*(read.?only|cannot be changed|not allowed|lecture seule)[^.]*/i) || [""])[0].trim().slice(0, 120);
    await r3.page.screenshot({ path: path.join(process.env.OUT || "/tmp", "kc-inject.png"), fullPage: true });
    await r3.ctx.close();
    // témoin : même élève sans injection, même écran de revue du profil → va jusqu'au refus d'Atlas
    const u4 = await signIn(`student3-${RUN}@saml-school.test`, `student3-${RUN}`, "pw-jit", false, {});
    record("M5 : témoin sans injection → parcours complet, refusé par Atlas", u4.includes("sso_error=unknown"), u4.slice(0, 80));
    record("M5 : élève qui injecte « staff » à la revue du profil → aucun compte",
           jitAccount(e3) === "none" && !(r3.url.startsWith(APP) && !r3.url.includes("sso_error")),
           r3.url.startsWith(APP) ? r3.url.slice(0, 80)
             : `bloqué par Keycloak à la revue du profil${kcErr ? " : " + kcErr : ""} (le témoin, lui, passe)`);
    const aff = await (await kc(tok, "GET", `/realms/schools/users?email=${encodeURIComponent(e3)}&exact=true`)).json();
    record("M5 : l'attribut reste celui de l'école dans le courtier",
           aff.length === 0 || JSON.stringify((aff[0].attributes || {}).affiliation || []) === '["student"]', JSON.stringify(aff[0] && aff[0].attributes));
  }

  // 6c) M9 : création à la première connexion par l'annuaire (employeeType = staff), élève refusé
  {
    const u1 = await signIn("newstaff@ldap-school.test", "newstaff", "pw-ldap");
    record("M9 : personnel de l'annuaire → compte enseignant créé", jitAccount("newstaff@ldap-school.test") === "jit:schools:teacher",
           `${u1.slice(0, 60)} ${jitAccount("newstaff@ldap-school.test")}`);
    const u2 = await signIn("pupil@ldap-school.test", "pupil", "pw-ldap");
    record("M9 : élève de l'annuaire → aucun compte", u2.includes("sso_error=unknown") && jitAccount("pupil@ldap-school.test") === "none", u2.slice(0, 80));
  }

  // 7) M7 : déconnexion globale, dans les deux sens
  const sessionsOf = (email) => JSON.parse(py(`
import json
from src.db import SessionLocal, make_engine
from src.models.identity import AuthSession
from src.models.org import AppUser
from sqlalchemy import select
with SessionLocal(bind=make_engine()) as s:
    u = s.execute(select(AppUser).where(AppUser.email == "${email}")).scalar_one()
    rows = s.execute(select(AuthSession).where(AuthSession.user_id == u.id, AuthSession.method == "oidc:schools")).scalars()
    print(json.dumps([[r.idp_sid, r.revoked_reason] for r in rows]))
`));
  const kcJson = async (p) => (await kc(tok, "GET", p)).json();
  const kcUser = async (email) => (await kcJson(`/realms/schools/users?email=${encodeURIComponent(email)}&exact=true`))[0];
  {
    // le courtier ferme la session (déconnexion chez l'école, par l'IT, ou SLO relayé) → Atlas la ferme
    const before = sessionsOf("teacher1@oidc-school.test");
    const u = await kcUser("teacher1@oidc-school.test");
    await kc(tok, "POST", `/realms/schools/users/${u.id}/logout`);
    await new Promise((r) => setTimeout(r, 1500));
    const after = sessionsOf("teacher1@oidc-school.test");
    record("M7 : sessions Atlas ouvertes par le courtier gardent son sid", before.length > 0 && before.every((x) => x[0]), JSON.stringify(before).slice(0, 80));
    record("M7 : déconnexion annoncée par le courtier → session Atlas close", after.length > 0 && after.every((x) => x[1] === "idp_logout"), JSON.stringify(after).slice(0, 120));
  }
  {
    // l'utilisateur se déconnecte d'Atlas → sa session du courtier se ferme aussi
    const { ctx, page } = await signIn("teacher2@saml-school.test", "teacher2", "pw-saml", true);
    const u = await kcUser("teacher2@saml-school.test");
    const live = sessionsOf("teacher2@saml-school.test").filter((x) => !x[1]).map((x) => x[0]);
    const mine = live[live.length - 1];
    const ids0 = (await kcJson(`/realms/schools/users/${u.id}/sessions`)).map((x) => x.id);
    const st = await page.evaluate(async () => {
      const sid = sessionStorage.getItem("atlas.sid") || localStorage.getItem("atlas.sid");
      const r = await fetch("/api/auth/logout", { method: "POST", credentials: "include",
                                                  headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sid }) });
      return r.status;
    });
    await new Promise((r) => setTimeout(r, 800));
    const ids1 = (await kcJson(`/realms/schools/users/${u.id}/sessions`)).map((x) => x.id);
    // prénom et nom importés de l'école : toujours là après une deuxième connexion (mappeurs FORCE)
    const u2 = await kcUser("teacher2@saml-school.test");
    record("Prénom et nom gardés après une deuxième connexion SAML", u2.firstName === "Omar" && u2.lastName === "Saml",
           `${u2.firstName} ${u2.lastName}`);
    record("M7 : déconnexion d'Atlas → session du courtier fermée", st === 200 && ids0.includes(mine) && !ids1.includes(mine),
           `sid ${String(mine).slice(0, 8)} : avant ${ids0.length}, après ${ids1.length}`);
    await ctx.close();
  }

  // PKCE exigé par le royaume : une demande d'autorisation sans défi est refusée par Keycloak
  {
    const u = `${KC}/realms/schools/protocol/openid-connect/auth?client_id=atlas-schools&response_type=code&scope=openid` +
              `&redirect_uri=${encodeURIComponent(APP + "/api/oauth/schools/callback")}&state=x&nonce=y`;
    const r = await fetch(u, { redirect: "manual" });
    const loc = r.headers.get("location") || "";
    record("PKCE exigé : sans défi, Keycloak refuse", loc.includes("error=invalid_request") && loc.includes("code_challenge"),
           decodeURIComponent(loc).slice(0, 120));
  }
  // page de connexion aux couleurs d'Atlas, en anglais et en arabe (sens de lecture inversé)
  for (const lang of ["en", "ar"]) {
    const ctx = await browser.newContext({ locale: lang, viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${APP}/api/oauth/schools/start?login_hint=teacher3@ldap-school.test`, { waitUntil: "networkidle" });
    const dir = await page.locator("html").getAttribute("dir");
    const css = await page.evaluate(() => [...document.styleSheets].some((x) => (x.href || "").includes("/atlas/css/atlas.css")));
    record(`Thème Atlas sur la page de connexion (${lang})`, css && dir === (lang === "ar" ? "rtl" : "ltr"), `dir=${dir}`);
    await page.screenshot({ path: path.join(process.env.OUT || "/tmp", `kc-theme-${lang}.png`) });
    await ctx.close();
  }

  // un domaine sans SSO d'école : message sur la page, aucun détour par Keycloak
  {
    const ctx = await browser.newContext(); const page = await ctx.newPage();
    await page.goto(`${APP}/login`, { waitUntil: "networkidle" });
    await page.fill("#school-email", "someone@gmail.com");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForTimeout(1500);
    record("gmail.com : reste sur Atlas avec une explication", page.url().startsWith(`${APP}/login`)
      && (await page.getByText("not set up for school sign-in").count()) === 1, page.url());
    await page.screenshot({ path: path.join(process.env.OUT || "/tmp", "kc-login-none.png") });
    await ctx.close();
  }
  const audit = JSON.parse(py(`
import json
from src.db import SessionLocal, make_engine
from src.models.audit import AuditLog
from src.models.org import AppUser
from sqlalchemy import select
with SessionLocal(bind=make_engine()) as s:
    rows = s.execute(select(AuditLog).where(AuditLog.action.in_(["auth.sso_login", "auth.sso_refused"]))).scalars().all()
    emails = {u.id: u.email for u in s.execute(select(AppUser)).scalars()}
    print(json.dumps([[r.action, (r.details or {}).get("provider"), emails.get(r.user_id), (r.details or {}).get("reason")] for r in rows]))
`));
  const logins = audit.filter((a) => a[0] === "auth.sso_login" && a[1] === "schools").map((a) => a[2]);
  record("journal : deux connexions par le courtier", ["teacher1@oidc-school.test", "teacher2@saml-school.test"].every((e) => logins.includes(e)), logins.join(", "));
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length} contrôles, ${failed} en échec`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
