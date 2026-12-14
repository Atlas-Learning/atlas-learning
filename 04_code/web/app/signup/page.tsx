"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { Button, EmptyState, Loading, buttonClass, cx } from "@/components/ui";
import { Dalil } from "@/components/ds/Dalil";
import { AuthNotice, EmailField, ParentFrame, QUIET_LINK } from "@/components/access/AuthFrame";
import { Inline } from "@/components/atlas/kit";
import { api, ApiError, setToken, type SignupConfig } from "@/lib/api";
import { pendingLink, signupTicket } from "@/lib/emailLink";
import { fill, type DictKey } from "@/lib/i18n";

const PROVIDER_LABEL: Record<string, string> = { google: "Google", microsoft: "Microsoft" };
const ERRORS = ["school", "terms", "exists", "closed"];

/**
 * A1 · Créer mon compte (maquette `b2c/A1CreerMonCompte`, états `AEtats`) : l'enseignant individuel
 * ouvre son espace Atlas One avec Google ou Microsoft, après avoir accepté les conditions et
 * confirmé qu'il peut inscrire ses élèves, ou avec un lien reçu par e-mail (K3). Quand une adresse
 * vient d'être prouvée par ce lien sans compte au bout (`?ticket=1`), il ne reste qu'à cocher.
 */
export default function SignupPage() {
  const router = useRouter();
  const { t, lang } = useLang();
  const [email, setEmail] = useState("");
  const [mailError, setMailError] = useState<DictKey | null>(null);
  const [ticket, setTicket] = useState<{ ticket: string; email: string } | null>(null);
  const [cfg, setCfg] = useState<SignupConfig | null>(null);
  const [failed, setFailed] = useState(false);
  const [terms, setTerms] = useState(false);
  const [attest, setAttest] = useState(false);
  const [nudge, setNudge] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ reason: string; name?: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    api.signupConfig().then(setCfg).catch(() => setFailed(true));
    const qs = new URLSearchParams(window.location.search);
    const reason = qs.get("error");
    if (reason && ERRORS.includes(reason)) setError({ reason, name: qs.get("name") ?? undefined });
    if (qs.get("notice") === "no_account") setNotice("no_account");
    if (qs.get("ticket")) setTicket(signupTicket.get());
  }, []);

  const ready = terms && attest;
  const start = (provider: string) => {
    if (!ready || !cfg) { setNudge(true); return; }
    // Navigation pleine page : le fournisseur prouve l'e-mail, puis l'API crée l'espace personnel.
    window.location.href = `/api/oauth/${provider}/start?intent=signup&accept=${encodeURIComponent(cfg.terms_version)}&lang=${lang}`;
  };
  // K3 : lien et code par e-mail. Même réponse qu'un compte existe ou non.
  const sendLink = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!ready || !cfg) { setNudge(true); return; }
    setBusy(true); setMailError(null); setError(null);
    try {
      const r = await api.emailStart({ email, intent: "signup", accepted_version: cfg.terms_version, lang });
      pendingLink.set({ id: r.challenge_id, email: email.trim().toLowerCase(), intent: "signup", sentAt: Date.now(), accepted: cfg.terms_version });
      router.push("/link/check");
    } catch (e) {
      setBusy(false);
      const reason = e instanceof ApiError ? e.reason : null;
      if (reason === "school") setError({ reason, name: String((e as ApiError).data?.name ?? "") });
      else if (reason === "closed" || reason === "terms") setError({ reason });
      else setMailError(reason === "invalid" ? "ind.link.err.invalid" : e instanceof ApiError && e.status === 429 ? "ind.link.err.rate" : "ind.link.err.send");
    }
  };
  // Adresse déjà prouvée par le lien : les deux cases, puis le compte.
  const finish = async () => {
    if (!ready || !cfg || !ticket) { setNudge(true); return; }
    setBusy(true); setMailError(null);
    try {
      const r = await api.emailFinish({ ticket: ticket.ticket, accepted_version: cfg.terms_version, lang });
      signupTicket.clear();
      setToken(r.token, r.sid);
      window.location.href = "/";
    } catch (e) {
      setBusy(false);
      const reason = e instanceof ApiError ? e.reason : null;
      if (reason === "school" || reason === "closed") setError({ reason, name: String((e as ApiError).data?.name ?? "") });
      else { signupTicket.clear(); setTicket(null); setMailError("ind.signup.ticket.expired"); }
    }
  };
  const demo = async () => {
    if (!ready || !cfg) { setNudge(true); return; }
    setBusy(true);
    try {
      const n = Math.random().toString(36).slice(2, 8);
      const { token, sid } = await api.devSignup({ email: `teacher-${n}@demo-individual.example`, first_name: "Rana", lang, accepted_version: cfg.terms_version });
      setToken(token, sid);
      window.location.href = "/";
    } catch {
      setBusy(false);
      setError({ reason: "closed" });
    }
  };

  return (
    <ParentFrame>
      <div className="flex items-center gap-3 pt-2">
        <Dalil pose="hello" size={72} />
        <h1 className="text-balance font-display text-[28px] font-bold leading-[34px]">{t("ind.signup.title")}</h1>
      </div>
      <p className="text-ink-muted">{t("ind.signup.sub")}</p>

      {notice && <AuthNotice art="noResults">{t("ind.signup.notice.no_account")}</AuthNotice>}
      {error && (
        <AuthNotice action={error.reason === "school" ? <Link href="/login" className={QUIET_LINK}>{t("ind.signup.err.school.go")}</Link> : undefined}>
          {error.reason === "school" ? fill(t("ind.signup.err.school"), { name: error.name ?? "" }) : t(`ind.signup.err.${error.reason}` as DictKey)}
        </AuthNotice>
      )}

      {failed ? <EmptyState art="offline" title={t("error.server")} />
        : !cfg ? <Loading label={t("common.loading")} />
        : !cfg.open ? <EmptyState art="noResults" title={t("ind.signup.closed")} />
        : (
          <>
            {ticket && (
              <AuthNotice art="upToDate">
                {t("ind.signup.ticket").split("{email}").map((part, i) => (
                  <span key={i}>{i > 0 && <bdi dir="ltr" className="inline-block max-w-full font-semibold [overflow-wrap:anywhere]">{ticket.email}</bdi>}{part}</span>
                ))}
              </AuthNotice>
            )}
            {!ticket && <div className="flex flex-col gap-4 pb-1">
              {cfg.providers.map((p) => (
                <button key={p} type="button" onClick={() => start(p)} aria-disabled={!ready}
                  className={buttonClass("secondary", cx("w-full !min-h-[52px] !text-ink", !ready && "opacity-60"))}>
                  {fill(t("ind.signup.with"), { p: PROVIDER_LABEL[p] ?? p })}
                </button>
              ))}
              {cfg.providers.length === 0 && !cfg.dev && !cfg.email_link && <p className="text-ink-muted">{t("ind.signup.noprovider")}</p>}
            </div>}

            {!ticket && cfg.email_link && (
              <form onSubmit={sendLink} className="flex flex-col gap-4" noValidate>
                {cfg.providers.length > 0 && (
                  <p className="flex items-center gap-3 text-sm text-ink-muted">
                    <span aria-hidden className="h-px flex-1 bg-line" />{t("ind.link.or")}<span aria-hidden className="h-px flex-1 bg-line" />
                  </p>
                )}
                <EmailField label={t("ind.link.email")} value={email} onChange={(v) => { setEmail(v); setMailError(null); }} placeholder={t("ind.link.placeholder")} />
                <Button type="submit" disabled={busy || !email.trim()} className="w-full !min-h-[52px]">{t("ind.link.send")}</Button>
              </form>
            )}
            {mailError && <Inline tone="error">{t(mailError)}</Inline>}

            <div className="flex flex-col gap-3">
              <label className="flex items-start gap-3">
                <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-action" checked={terms} onChange={(e) => { setTerms(e.target.checked); setNudge(false); }} />
                <span><Accept /></span>
              </label>
              <label className="flex items-start gap-3">
                <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-action" checked={attest} onChange={(e) => { setAttest(e.target.checked); setNudge(false); }} />
                <span>{t("ind.signup.attest")}</span>
              </label>
              {nudge && !ready && <p role="alert" className="font-semibold text-ink">{t("ind.signup.tick")}</p>}
            </div>

            {ticket && <Button disabled={busy} onClick={finish} className="w-full !min-h-[52px]">{t("ind.signup.create")}</Button>}

            {cfg.dev && !ticket && (
              <section className="rounded-3xl border border-line bg-surface p-4">
                <Button variant="secondary" disabled={busy} onClick={demo} className="w-full">{t("ind.signup.demo")}</Button>
                <p className="mt-2 text-sm text-ink-muted">{t("ind.signup.demo.note")}</p>
              </section>
            )}
          </>
        )}

      <div className="flex flex-col border-t border-line pt-3">
        <Link href="/login" className={QUIET_LINK}>{t("ind.signup.school.link")}</Link>
        <Link href="/login" className={QUIET_LINK}>{t("ind.signup.have")}</Link>
      </div>
    </ParentFrame>
  );
}

/** « I accept the terms of use and the privacy notice. » : la phrase porte ses deux liens. */
function Accept() {
  const { t } = useLang();
  const parts = t("ind.signup.accept").split(/(\{terms\}|\{privacy\})/);
  return (
    <>
      {parts.map((p, i) => p === "{terms}" ? <Link key={i} href="/legal/terms" target="_blank" className="font-semibold text-action underline">{t("ind.signup.terms")}</Link>
        : p === "{privacy}" ? <Link key={i} href="/legal/privacy" target="_blank" className="font-semibold text-action underline">{t("ind.signup.privacy")}</Link>
        : <span key={i}>{p}</span>)}
    </>
  );
}
