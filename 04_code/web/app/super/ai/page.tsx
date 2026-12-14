"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, ErrorPanel, Loading, PageHeader, StatusPill, type StatusTone } from "@/components/ui";
import { Field, INPUT, Inline, Panel } from "@/components/atlas/kit";
import { api, ApiError, type AIState } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { fill, type DictKey } from "@/lib/i18n";

// Clé d'API d'IA (super admin) : saisie, vérification auprès du fournisseur, remplacement,
// suppression. Le serveur ne la renvoie jamais : seuls ses 4 derniers caractères s'affichent.
export default function AISettingsPage() {
  return (
    <AppShell>
      <AISettings />
    </AppShell>
  );
}

function AISettings() {
  const { t, lang } = useLang();
  const [st, setSt] = useState<AIState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [key, setKey] = useState("");
  const [model, setModel] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    api.aiState().then((r) => { setSt(r); setModel(r.key?.model ?? r.default_model); setEditing(!r.key); })
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <ErrorPanel detail={error} />;
  if (!st) return <Loading label={t("common.loading")} />;

  const run = async (fn: () => Promise<AIState>, after?: () => void) => {
    setBusy(true); setMsg(null);
    try { const r = await fn(); setSt(r); after?.(); } catch (e) { setMsg(e instanceof ApiError ? e.message : String(e)); }
    finally { setBusy(false); }
  };
  // Clé refusée par le fournisseur : état du système, pastille danger (jamais une lacune).
  const tone = (s: string): StatusTone => (s === "valid" ? "teal" : s === "invalid" ? "danger" : "neutral");
  const active = st.active_source === "ui" ? t("ai.active.ui") : st.active_source === "env" ? t("ai.active.env") : t("ai.active.none");

  return (
    <div className="flex max-w-3xl flex-col gap-5">
      {/* Le titre dit la conclusion : quelle clé sert, ou qu'il n'y en a pas. */}
      <PageHeader eyebrow={`${t("imp.eyebrow")} · ${t("ai.title")}`} title={active} subtitle={t("ai.subtitle")} />

      {st.key && (
        <Panel className="-mt-5" title={t("ai.current")}
          action={<StatusPill tone={tone(st.key.status)}>{t(`ai.status.${st.key.status}` as "ai.status.valid")}</StatusPill>}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <bdi className="font-mono text-ink" dir="ltr">{st.key.hint}</bdi>
            <span className="text-sm text-ink-muted">{t(`ai.provider.${st.key.provider}` as "ai.provider.anthropic")} · <span dir="ltr">{st.key.model ?? st.default_model}</span></span>
          </div>
          {/* H21 : « vérifiée le … » seulement si la vérification a abouti ; sinon « dernier essai ». */}
          {st.key.last_checked_at && (
            <p className="mt-1 text-sm text-ink-muted">
              {fill(t(st.key.status === "unverified" ? "ai.tried" : "ai.checked"), { d: formatDate(st.key.last_checked_at, lang) })}
            </p>
          )}
          {!st.key.readable ? <p className="mt-2"><Inline tone="error">{t("ai.unreadable")}</Inline></p>
            : st.key.last_error && (
              <p className="mt-2"><Inline tone="error">{t(`ai.err.${st.key.last_error}` as DictKey)}</Inline></p>
            )}
          {!editing && msg && <p className="mt-2"><Inline tone="error">{msg}</Inline></p>}
          <div className="mt-3 flex flex-wrap items-center gap-3 pb-1.5">
            <Button variant="secondary" disabled={busy} onClick={() => run(() => api.aiCheck())}>{t("ai.check")}</Button>
            {!editing && <Button variant="secondary" disabled={busy} onClick={() => setEditing(true)}>{t("ai.replace")}</Button>}
            <Button variant="text" disabled={busy} onClick={() => run(() => api.aiDelete(), () => setEditing(true))}>{t("ai.delete")}</Button>
          </div>
        </Panel>
      )}

      {editing && (
        <Panel className={st.key ? undefined : "-mt-5"} title={st.key ? t("ai.replace") : t("ai.key")}>
          <div className="flex flex-col gap-4 pb-1.5 pt-1">
            <Field label={t("ai.provider")}>
              <select className={INPUT} value="anthropic" disabled>
                {st.providers.map((p) => <option key={p} value={p}>{t(`ai.provider.${p}` as "ai.provider.anthropic")}</option>)}
              </select>
            </Field>
            <Field label={t("ai.key")} hint={<>{t("ai.key.help")} {t("ai.where")}</>}>
              <input type="password" autoComplete="off" spellCheck={false} dir="ltr" value={key} placeholder="sk-ant-…"
                onChange={(e) => setKey(e.target.value)} className={INPUT} />
            </Field>
            <Field label={t("ai.model")}>
              <input dir="ltr" value={model} onChange={(e) => setModel(e.target.value)} className={INPUT} />
            </Field>
            {msg && <Inline tone="error">{msg}</Inline>}
            <div>
              <Button disabled={busy || key.trim().length < 20}
                onClick={() => run(() => api.aiSetKey({ provider: "anthropic", api_key: key.trim(), model: model.trim() || undefined }),
                  () => { setKey(""); setEditing(false); })}>
                {t("ai.save")}
              </Button>
            </div>
          </div>
        </Panel>
      )}
      <p className="text-sm text-ink-muted">{t("ai.schools")}</p>
    </div>
  );
}
