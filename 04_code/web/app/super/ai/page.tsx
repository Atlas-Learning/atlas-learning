"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, ErrorPanel, Loading, PageHeader, StatusPill } from "@/components/ui";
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
  const tone = (s: string) => (s === "valid" ? "teal" : s === "invalid" ? "amber" : "neutral") as "teal" | "amber" | "neutral";
  const input = "mt-1 min-h-[44px] w-full rounded-xl border border-sand-300 bg-white px-3 text-[15px] outline-none focus:border-brand-600";
  const active = st.active_source === "ui" ? t("ai.active.ui") : st.active_source === "env" ? t("ai.active.env") : t("ai.active.none");

  return (
    <div className="max-w-2xl">
      <PageHeader eyebrow={t("imp.eyebrow")} title={t("ai.title")} subtitle={t("ai.subtitle")} />
      <p className="mb-6 rounded-2xl bg-white p-4 text-[15px] font-semibold text-sand-800 ring-1 ring-sand-200">{active}</p>

      {st.key && (
        <section className="mb-6 rounded-2xl bg-white p-6 ring-1 ring-sand-200">
          <h2 className="text-[17px] font-semibold text-sand-800">{t("ai.current")}</h2>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <bdi className="font-mono text-[15px] text-sand-800" dir="ltr">{st.key.hint}</bdi>
            <StatusPill tone={tone(st.key.status)}>{t(`ai.status.${st.key.status}` as "ai.status.valid")}</StatusPill>
            <span className="text-sm text-sand-500">{t(`ai.provider.${st.key.provider}` as "ai.provider.anthropic")} · <span dir="ltr">{st.key.model ?? st.default_model}</span></span>
          </div>
          {/* H21 : « vérifiée le … » seulement si la vérification a abouti ; sinon « dernier essai ». */}
          {st.key.last_checked_at && (
            <p className="mt-2 text-sm text-sand-500">
              {fill(t(st.key.status === "unverified" ? "ai.tried" : "ai.checked"), { d: formatDate(st.key.last_checked_at, lang) })}
            </p>
          )}
          {!st.key.readable ? <p className="mt-2 text-sm font-semibold text-gold-700" role="alert">{t("ai.unreadable")}</p>
            : st.key.last_error && (
              <p className="mt-2 text-sm font-semibold text-gold-700" role="alert">{t(`ai.err.${st.key.last_error}` as DictKey)}</p>
            )}
          <div className="mt-4 flex flex-wrap gap-3">
            <Button variant="secondary" disabled={busy} onClick={() => run(() => api.aiCheck())}>{t("ai.check")}</Button>
            {!editing && <Button variant="secondary" disabled={busy} onClick={() => setEditing(true)}>{t("ai.replace")}</Button>}
            <Button variant="text" disabled={busy} onClick={() => run(() => api.aiDelete(), () => setEditing(true))}>{t("ai.delete")}</Button>
          </div>
        </section>
      )}

      {editing && (
        <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
          <label className="block text-sm text-sand-500">{t("ai.provider")}
            <select className={input} value="anthropic" disabled>
              {st.providers.map((p) => <option key={p} value={p}>{t(`ai.provider.${p}` as "ai.provider.anthropic")}</option>)}
            </select>
          </label>
          <label className="mt-4 block text-sm text-sand-500">{t("ai.key")}
            <input type="password" autoComplete="off" spellCheck={false} dir="ltr" value={key} placeholder="sk-ant-…"
              onChange={(e) => setKey(e.target.value)} className={input} />
          </label>
          <p className="mt-1 text-sm text-sand-500">{t("ai.key.help")} {t("ai.where")}</p>
          <label className="mt-4 block text-sm text-sand-500">{t("ai.model")}
            <input dir="ltr" value={model} onChange={(e) => setModel(e.target.value)} className={input} />
          </label>
          {msg && <p className="mt-3 text-sm text-sand-800">{msg}</p>}
          <Button className="mt-4" disabled={busy || key.trim().length < 20}
            onClick={() => run(() => api.aiSetKey({ provider: "anthropic", api_key: key.trim(), model: model.trim() || undefined }),
              () => { setKey(""); setEditing(false); })}>
            {t("ai.save")}
          </Button>
        </section>
      )}
      <p className="mt-6 text-sm text-sand-500">{t("ai.schools")}</p>
    </div>
  );
}
