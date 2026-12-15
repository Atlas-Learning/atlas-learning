"use client";

import { useCallback, useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { Button, buttonClass } from "@/components/ui";
import { Inline } from "@/components/atlas/kit";
import { AuthCard, AuthNotice, AuthPage, AuthTitle, FullPageLoading } from "@/components/access/AuthFrame";
import { Abilities } from "@/components/connector/kit";
import { api, ApiError, getToken } from "@/lib/api";
import { fill } from "@/lib/i18n";
import type { ConnectorRequest } from "@/lib/types";

const CONNECT_KEY = "atlas.connect";

/**
 * J1 · Écran d'accord : un assistant demande à agir au nom de l'enseignant (OAuth). L'écran dit qui
 * demande (nom déclaré par l'assistant), vers quel site on repart, ce qu'il pourra faire et ce
 * qu'il ne pourra jamais faire. Rien n'est accordé sans « Allow ». Non connecté : on se connecte
 * d'abord, puis l'accueil ramène ici (`app/page.tsx`). Pas de maquette : états selon `etats.md`.
 */
export default function ConnectAuthorizePage() {
  const { t } = useLang();
  const [handle, setHandle] = useState<string | null>(null);
  const [view, setView] = useState<ConnectorRequest | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "signin" | "expired" | "ready" | "leaving">("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const load = useCallback((h: string) => {
    api.connectorRequest(h).then((v) => { setView(v); setState("ready"); }).catch((e) => {
      if (e instanceof ApiError && e.status === 401) { remember(h); setState("signin"); } else setState("expired");
    });
    api.me().then((me) => setEmail(me.email)).catch(() => setEmail(null));
  }, []);
  useEffect(() => {
    const h = new URLSearchParams(window.location.search).get("request") ?? "";
    if (!/^[A-Za-z0-9_-]{20,90}$/.test(h)) { setState("expired"); return; }
    setHandle(h);
    if (!getToken()) { remember(h); setState("signin"); return; }
    forget();          // connecté : l'accueil n'a plus à ramener ici
    load(h);
  }, [load]);

  const decide = async (approve: boolean) => {
    if (!handle) return;
    setBusy(true); setError(false);
    try {
      const { redirect } = await api.decideConnectorRequest(handle, approve);
      setState("leaving");
      window.location.assign(redirect);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setState("expired"); else { setError(true); load(handle); }
      setBusy(false);
    }
  };
  const turnOn = async () => {
    if (!handle) return;
    setBusy(true); setError(false);
    try { await api.setConnector(true); load(handle); } catch { setError(true); } finally { setBusy(false); }
  };

  if (state === "loading") return <FullPageLoading />;
  return (
    <AuthPage>
      {state === "signin" && (
        <AuthCard>
          <AuthTitle>{t("cn.ask.signin.title")}</AuthTitle>
          <p className="text-ink">{t("cn.ask.signin.body")}</p>
          <a href="/login" className={buttonClass("primary")}>{t("cn.ask.signin")}</a>
        </AuthCard>
      )}
      {state === "expired" && <AuthNotice>{t("cn.ask.expired")}</AuthNotice>}
      {state === "leaving" && <AuthCard><p role="status" className="text-ink">{t("cn.ask.leaving")}</p></AuthCard>}
      {state === "ready" && view && (
        <AuthCard>
          <AuthTitle>{fill(t("cn.ask.title"), { client: view.client })}</AuthTitle>
          {/* l'hôte de retour est la seule chose vérifiée sur le demandeur : toujours visible */}
          <p className="text-ink">{fillHost(t("cn.ask.host"), view.host)}</p>
          {view.local && <p className="rounded-2xl border border-line bg-ground px-4 py-3 text-ink">{t("cn.ask.local")}</p>}
          {!view.teacher ? <AuthNotice art="notFound">{t("cn.na.title")}</AuthNotice>
            : !view.school_allowed ? <AuthNotice art="notFound">{t("cn.school.off")}</AuthNotice>
            : (
              <>
                <Abilities scope={view.scope} />
                <p className="text-sm text-ink-muted">{t("cn.terms")}</p>
                {error && <Inline tone="error">{t("cn.error")}</Inline>}
                {!view.self_enabled ? (
                  <div className="flex flex-col gap-3 rounded-2xl border border-line bg-ground px-4 py-3">
                    <p className="text-ink">{t("cn.ask.off")}</p>
                    <Button onClick={turnOn} disabled={busy}>{t("cn.ask.on")}</Button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <Button className="flex-1" onClick={() => decide(true)} disabled={busy}>{t("cn.ask.allow")}</Button>
                    <Button className="flex-1" variant="secondary" onClick={() => decide(false)} disabled={busy}>{t("cn.ask.deny")}</Button>
                  </div>
                )}
              </>
            )}
          {email && <p className="text-sm text-ink-muted">{fillHost(t("cn.ask.as").replace("{email}", "{host}"), email)}</p>}
        </AuthCard>
      )}
    </AuthPage>
  );
}

function forget() {
  try { window.sessionStorage.removeItem(CONNECT_KEY); } catch { /* stockage indisponible */ }
}

function remember(handle: string) {
  try { window.sessionStorage.setItem(CONNECT_KEY, handle); } catch { /* stockage indisponible */ }
}

/** Phrase avec un nom d'hôte ou une adresse, toujours écrit de gauche à droite et en gras. */
function fillHost(text: string, value: string) {
  const [before, after] = text.split("{host}");
  return <>{before}<strong dir="ltr" className="font-semibold [overflow-wrap:anywhere]">{value}</strong>{after}</>;
}
