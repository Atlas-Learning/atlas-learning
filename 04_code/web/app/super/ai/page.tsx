"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useConfirm } from "@/components/ConfirmDialog";
import type { AIPassOrder } from "@/lib/types";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, ErrorPanel, Loading, PageHeader, StatusPill, type StatusTone } from "@/components/ui";
import { Fact, Field, INPUT, Inline, Panel, Pills, TD, TH } from "@/components/atlas/kit";
import { api, ApiError, type AIState, type AIUsage, type AIUsageBucket } from "@/lib/api";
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
      <AIUsagePanel />
      <TransfersPanel />
    </div>
  );
}

// K0 : mesure des appels à l'IA. Chiffres toujours en chiffres occidentaux, de gauche à droite.
const num = (n: number) => Math.round(n).toLocaleString("en-US");
const usd = (n: number | null) => (n == null ? "—" : `$${n < 1 ? n.toFixed(3) : n.toFixed(2)}`);
const opt = (n: number | null) => (n == null ? "—" : num(n));
const PERIODS = [7, 30, 90] as const;
const NUM_CELL = `${TD} text-end tabular-nums`;
const NUM_HEAD = `${TH} !text-end`;

function AIUsagePanel() {
  const { t } = useLang();
  const [days, setDays] = useState<number>(30);
  const [u, setU] = useState<AIUsage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api.aiUsage(days).then((r) => { if (live) { setU(r); setError(null); } })
      .catch((e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [days]);

  const periods = PERIODS.map((d) => ({ key: String(d), label: fill(t("ai.usage.days"), { n: d }) }));
  return (
    <Panel title={t("ai.usage.title")} sub={t("ai.usage.sub")}>
      <Pills items={periods} active={String(days)} onChange={(k) => setDays(Number(k))} label={t("ai.usage.period")} className="!mb-3 mt-1" />
      {error ? <Inline tone="error">{error}</Inline>
        : !u ? <p className="text-sm text-ink-muted">{t("common.loading")}</p>
        : u.total.calls === 0 ? <p className="pb-1 text-ink-muted">{t("ai.usage.empty")}</p>
        : (
          <div className="flex flex-col gap-5">
            <dl className="grid gap-x-8 sm:grid-cols-2">
              <Fact label={t("ai.usage.calls")}><span dir="ltr">{num(u.total.calls)}</span></Fact>
              <Fact label={t("ai.usage.failed")}><span dir="ltr">{num(u.total.failed)}</span></Fact>
              <Fact label={t("ai.usage.cost")}><span dir="ltr">{usd(u.total.cost_usd)}</span></Fact>
              <Fact label={t("ai.usage.teachers")}><span dir="ltr">{num(u.teachers)}</span></Fact>
            </dl>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px]">
                <thead>
                  <tr>
                    <th className={TH}>{t("ai.usage.col.action")}</th>
                    <th className={NUM_HEAD}>{t("ai.usage.calls")}</th>
                    <th className={NUM_HEAD}>{t("ai.usage.failed")}</th>
                    <th className={NUM_HEAD}>{t("ai.usage.col.in")}</th>
                    <th className={NUM_HEAD}>{t("ai.usage.col.out")}</th>
                    <th className={NUM_HEAD}>{t("ai.usage.col.avg")}</th>
                    <th className={NUM_HEAD}>{t("ai.usage.col.total")}</th>
                  </tr>
                </thead>
                <tbody>
                  {u.by_action.map((a) => (
                    <tr key={a.action} className="border-t border-line">
                      <td className={TD}>{t(`ai.usage.action.${a.action}` as DictKey)}</td>
                      <td className={NUM_CELL} dir="ltr">{num(a.calls)}</td>
                      <td className={NUM_CELL} dir="ltr">{num(a.failed)}</td>
                      <td className={NUM_CELL} dir="ltr">{opt(a.avg_input_tokens)}</td>
                      <td className={NUM_CELL} dir="ltr">{opt(a.avg_output_tokens)}</td>
                      <td className={NUM_CELL} dir="ltr">{usd(a.avg_cost_usd)}</td>
                      <td className={NUM_CELL} dir="ltr">{usd(a.cost_usd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <UsageList title={t("ai.usage.by_model")} head={t("ai.usage.col.model")}
              rows={u.by_model.map((m) => ({ key: m.model, label: <bdi dir="ltr" className="whitespace-nowrap">{m.model}</bdi>, b: m }))} />
            {u.by_school.length > 0 && (
              <UsageList title={t("ai.usage.by_school")} head={t("ai.usage.col.school")}
                rows={u.by_school.map((x) => ({ key: x.id ?? "none", label: x.label ?? t("ai.usage.no_school"), b: x }))} />
            )}
            <p className="text-sm text-ink-muted">
              {t("ai.usage.note")}
              {u.total.unpriced_calls > 0 && <> {fill(t("ai.usage.unpriced"), { n: u.total.unpriced_calls })}</>}
            </p>
          </div>
        )}
    </Panel>
  );
}

function UsageList({ title, head, rows }: { title: string; head: string; rows: { key: string; label: ReactNode; b: AIUsageBucket }[] }) {
  const { t } = useLang();
  return (
    <div>
      <h3 className="mb-1 font-semibold text-ink">{title}</h3>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr>
              <th className={TH}>{head}</th>
              <th className={`${NUM_HEAD} w-28`}>{t("ai.usage.calls")}</th>
              <th className={`${NUM_HEAD} w-40`}>{t("ai.usage.cost")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-t border-line">
                <td className={TD}>{r.label}</td>
                <td className={NUM_CELL} dir="ltr">{num(r.b.calls)}</td>
                <td className={NUM_CELL} dir="ltr">{usd(r.b.cost_usd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}


/** K9 · Factures d'AI Pass d'école en attente de virement : l'équipe Atlas constate le virement,
 * les crédits rejoignent alors la cagnotte de l'école. */
function TransfersPanel() {
  const { t } = useLang();
  const confirm = useConfirm();
  const [orders, setOrders] = useState<AIPassOrder[] | null>(null);
  const load = useCallback(() => { api.passTransfers().then((r) => setOrders(r.orders)).catch(() => setOrders([])); }, []);
  useEffect(() => { load(); }, [load]);
  if (!orders) return null;
  return (
    <section className="mt-5 rounded-3xl border border-line bg-surface p-5">
      <h2 className="font-display text-xl font-bold text-ink">{t("sc.tr.title")}</h2>
      {orders.length === 0 ? <p className="mt-1 text-ink-muted">{t("sc.tr.none")}</p> : (
        <ul className="mt-2">
          {orders.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line py-3 first:border-0">
              <p className="text-ink">
                <span className="font-semibold"><bdi>{o.school}</bdi></span>{" · "}<bdi dir="ltr">{o.invoice_no}</bdi>{" · "}
                {fill(t("sc.orders.line"), { q: o.quantity ?? 1, n: o.credits })}{" · "}
                <bdi dir="ltr" className="num">{o.currency} {(o.amount_minor / 100).toFixed(2)}</bdi>{" · "}<bdi dir="ltr">{o.buyer_email}</bdi>
              </p>
              <Button variant="secondary" onClick={async () => {
                if (!(await confirm({ body: fill(t("sc.tr.confirm"), { no: o.invoice_no ?? "" }), confirmLabel: t("sc.tr.received") }))) return;
                await api.passTransferReceived(o.id).catch(() => undefined);
                load();
              }}>{t("sc.tr.received")}</Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
