"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { Button, EmptyState, ErrorPanel, Loading, PageHeader, StatusPill, Tabs, cx } from "@/components/ui";
import { Dialog, INPUT, Inline, LINK, TD, TH } from "@/components/atlas/kit";
import { api, ApiError, reasonOf } from "@/lib/api";
import { money, renewLabel } from "@/lib/credits";
import { fill, type DictKey } from "@/lib/i18n";
import type { AIPassOrder, SchoolCreditsOverview, SchoolPassCatalog, TeacherCredits } from "@/lib/types";

type Tab = "overview" | "teachers" | "buy";
type Move = { kind: "move"; from: TeacherCredits } | { kind: "give"; to?: TeacherCredits };

/**
 * K9 · Crédits IA d'une école (maquettes `b2c/credits-ecole` : `ITCredits`, `ITCreditsEnseignants`,
 * `ITCreditsTransfert`, `ITCreditsAchat`) : la cagnotte du mois, le pass de l'école, l'usage par
 * enseignant, les transferts et l'achat. Pour l'admin IT et la direction. C'est de l'usage, jamais
 * un résultat d'élèves (invariant 4). Ni teal ni ambre : un solde n'est pas une maîtrise.
 */
export function SchoolCredits({ schoolId, eyebrow }: { schoolId: string; eyebrow?: string }) {
  const { t, lang } = useLang();
  const [tab, setTab] = useState<Tab>("overview");
  const [o, setO] = useState<SchoolCreditsOverview | null>(null);
  const [rows, setRows] = useState<TeacherCredits[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [move, setMove] = useState<Move | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const loc = lang === "ar" ? "ar-AE-u-nu-latn" : "en-GB";
  const day = (iso: string) => new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString(loc, { day: "numeric", month: "long", year: "numeric" });
  const num = (n: number) => n.toLocaleString("en-US");

  const load = useCallback(() => {
    api.schoolCredits(schoolId).then(setO).catch((e) => setError(e instanceof ApiError ? e.detail : (e as Error).message));
    api.schoolCreditsTeachers(schoolId).then((r) => setRows(r.teachers)).catch(() => setRows([]));
  }, [schoolId]);
  useEffect(() => { setO(null); setRows(null); setError(null); load(); }, [load]);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("tab");
    if (q === "teachers" || q === "buy") setTab(q);
  }, []);

  if (error) return <ErrorPanel detail={error} />;
  if (!o || !rows) return <Loading label={t("common.loading")} />;
  const month = new Date().toLocaleDateString(loc, { month: "long" });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow={eyebrow ?? `${o.school} · ${t("nav.credits")}`} title={fill(t("sc.title"), { month })}
        actions={tab !== "buy" && <Button onClick={() => setTab("buy")}>{t("sc.buy")}</Button>} />
      <Tabs className="!mb-0" active={tab} onChange={(k) => { setTab(k as Tab); setNote(null); }}
        tabs={[{ key: "overview", label: t("sc.tab.overview") }, { key: "teachers", label: t("sc.tab.teachers"), count: rows.length },
          { key: "buy", label: t("sc.tab.buy") }]} />
      {note && <Inline tone="ok">{note}</Inline>}

      {tab === "overview" && (
        <>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Tile big={num(o.month.left)} title={t("sc.month.left")} sub={fill(t("sc.month.of"), { total: num(o.month.total), n: o.teachers, per: o.per_teacher })} />
            <Tile big={num(o.pass.left)} title={t("sc.pass.left")} sub={o.pass.next_expiry ? fill(t("sc.pass.until"), { date: day(o.pass.next_expiry) }) : t("sc.pass.none")} />
            <Tile big={String(o.low_teachers)} title={t("sc.low")} sub="" action={<button type="button" className={LINK} onClick={() => setTab("teachers")}>{t("sc.see")}</button>} />
          </div>
          <section className="rounded-3xl border border-line bg-surface p-5">
            <h2 className="font-display text-lg font-bold text-ink">{t("sc.thismonth")}</h2>
            <p className="text-ink-muted">{fill(t("sc.thismonth.body"), { total: num(o.month.total), date: renewLabel(o.month.renews_on, lang) })}</p>
            <div aria-hidden className="mt-3 h-2.5 overflow-hidden rounded-full bg-unmeasured">
              <div className="h-full rounded-full bg-action" style={{ width: `${o.month.total ? Math.min(100, (100 * o.month.used) / o.month.total) : 0}%` }} />
            </div>
            <p className="num mt-2 text-ink">{fill(t("sc.thismonth.bar"), { used: num(o.month.used), left: num(o.month.left) })}</p>
          </section>
          <section className="overflow-x-auto rounded-3xl border border-line bg-surface px-5 py-3">
            <h2 className="pb-1 font-display text-lg font-bold text-ink">{t("sc.passes")}</h2>
            {o.pass.lots.length === 0 ? <p className="pb-2 text-ink-muted">{t("sc.passes.none")}</p> : (
              <table className="w-full">
                <thead><tr className="border-b border-line">
                  {(["sc.p.on", "sc.p.by", "sc.p.credits", "sc.p.left", "sc.p.until"] as DictKey[]).map((k) => <th key={k} scope="col" className={TH}>{t(k)}</th>)}
                </tr></thead>
                <tbody>
                  {o.pass.lots.map((l, i) => (
                    <tr key={i} className="border-b border-line last:border-0">
                      <td className={TD}>{day(l.bought_on)}</td>
                      <td className={TD}><bdi dir="ltr">{l.by ?? "—"}</bdi></td>
                      <td className={cx(TD, "num")}>{num(l.credits)}</td>
                      <td className={cx(TD, "num font-semibold")}>{num(l.left)}</td>
                      <td className={TD}>{day(l.valid_until)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-2">
              <p className="text-sm text-ink-muted">{t("sc.passes.note")}</p>
              {o.pass.left > 0 && rows.length > 0 && <Button variant="secondary" onClick={() => setMove({ kind: "give" })}>{t("sc.give")}</Button>}
            </div>
          </section>
          <Orders schoolId={schoolId} day={day} />
        </>
      )}

      {tab === "teachers" && (
        rows.length === 0 ? <EmptyState title={t("sc.t.none")} /> : (
          <>
            <section className="overflow-x-auto rounded-3xl border border-line bg-surface px-5 py-2">
              <table className="w-full">
                <thead><tr className="border-b border-line">
                  {(["sc.t.teacher", "sc.t.given", "sc.t.used", "sc.t.left", "sc.t.last"] as DictKey[]).map((k) => <th key={k} scope="col" className={TH}>{t(k)}</th>)}
                  <th scope="col" className={cx(TH, "!pe-0")}><span className="sr-only">{t("cards.col.actions")}</span></th>
                </tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.user_id} className="border-b border-line last:border-0">
                      <th scope="row" className={cx(TD, "text-start font-semibold")}><bdi dir="ltr">{r.email}</bdi></th>
                      <td className={cx(TD, "num")}>{r.given}</td>
                      <td className={cx(TD, "num")}>{r.used}</td>
                      <td className={cx(TD, "num font-semibold")}>{r.left}</td>
                      <td className={TD}>{r.last_use ? day(r.last_use) : t("sc.t.never")}</td>
                      <td className="py-2">
                        <div className="flex flex-wrap items-center justify-end gap-x-4">
                          {r.low && <StatusPill tone="neutral">{t("sc.t.low")}</StatusPill>}
                          {r.left > 0 && rows.length > 1 && <button type="button" className={LINK} onClick={() => setMove({ kind: "move", from: r })}>{t("sc.move")}</button>}
                          {o.pass.left > 0 && <button type="button" className={LINK} onClick={() => setMove({ kind: "give", to: r })}>{t("sc.give.short")}</button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
            <p className="text-sm text-ink-muted">{fill(t("sc.t.note"), { n: rows.length, per: o.per_teacher })}</p>
          </>
        )
      )}

      {tab === "buy" && <Buy schoolId={schoolId} onInvoice={(no) => { setTab("overview"); setNote(fill(t("sc.buy.invoiced"), { no: `⁨${no}⁩` })); load(); }} />}

      {move && (
        <MoveDialog schoolId={schoolId} move={move} rows={rows} passLeft={o.pass.left} onClose={() => setMove(null)}
          onDone={(text) => { setMove(null); setNote(text); load(); }} />
      )}
    </div>
  );
}

function Tile({ big, title, sub, action }: { big: string; title: string; sub: string; action?: React.ReactNode }) {
  return (
    <div className="flex-1 rounded-3xl border border-line bg-surface p-5">
      <p className="num font-display text-[34px] font-bold leading-10 text-ink">{big}</p>
      <p className="font-semibold text-ink">{title}</p>
      {sub && <p className="text-sm text-ink-muted">{sub}</p>}
      {action}
    </div>
  );
}

function Orders({ schoolId, day }: { schoolId: string; day: (iso: string) => string }) {
  const { t } = useLang();
  const [orders, setOrders] = useState<AIPassOrder[]>([]);
  useEffect(() => { api.schoolPassOrders(schoolId).then((r) => setOrders(r.orders)).catch(() => setOrders([])); }, [schoolId]);
  const shown = orders.filter((x) => x.status === "paid" || (x.status === "pending" && x.method === "invoice"));
  if (shown.length === 0) return null;
  return (
    <section className="overflow-x-auto rounded-3xl border border-line bg-surface px-5 py-3">
      <h2 className="pb-1 font-display text-lg font-bold text-ink">{t("sc.orders")}</h2>
      <ul>
        {shown.map((x) => (
          <li key={x.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-t border-line py-3 first:border-0">
            <p className="text-ink">
              <span className="font-semibold">{fill(t("sc.orders.line"), { q: x.quantity ?? 1, n: x.credits })}</span>{" · "}
              <bdi dir="ltr" className="num">{money(x.amount_minor, x.currency, true)}</bdi>{" · "}{day(x.created_at)}
            </p>
            {x.status === "paid"
              ? <Link href={`/school-credits/receipt?school=${schoolId}&order=${x.id}`} className={LINK}>{fill(t("sc.orders.receipt"), { no: `⁨${x.receipt_no ?? ""}⁩` })}</Link>
              : <StatusPill tone="neutral">{fill(t("sc.orders.waiting"), { no: `⁨${x.invoice_no ?? ""}⁩` })}</StatusPill>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function MoveDialog({ schoolId, move, rows, passLeft, onClose, onDone }: {
  schoolId: string; move: Move; rows: TeacherCredits[]; passLeft: number; onClose: () => void; onDone: (text: string) => void;
}) {
  const { t } = useLang();
  const others = useMemo(() => (move.kind === "move" ? rows.filter((r) => r.user_id !== move.from.user_id) : rows), [move, rows]);
  const [to, setTo] = useState(move.kind === "give" && move.to ? move.to.user_id : others[0]?.user_id ?? "");
  const [n, setN] = useState(move.kind === "give" ? 20 : 10);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const target = rows.find((r) => r.user_id === to);
  const max = move.kind === "move" ? move.from.left : passLeft;
  const ok = !!target && Number.isInteger(n) && n >= 1 && n <= max;
  const submit = async () => {
    if (!ok || !target) return;
    setBusy(true); setErr(null);
    try {
      if (move.kind === "move") await api.schoolCreditsMove(schoolId, { from_user: move.from.user_id, to_user: to, credits: n });
      else await api.schoolCreditsGive(schoolId, { to_user: to, credits: n });
      onDone(fill(t(move.kind === "move" ? "sc.move.done" : "sc.give.done"), { n, to: `⁨${target.email}⁩` }));
    } catch (e) { setBusy(false); setErr(t(reasonOf(e) === "short" ? "sc.move.err.short" : "sc.move.err")); }
  };
  return (
    <Dialog title={t(move.kind === "move" ? "sc.move.title" : "sc.give.title")} onClose={onClose} busy={busy} error={err}
      confirmLabel={fill(t(move.kind === "move" ? "sc.move.cta" : "sc.give.cta"), { n: ok ? n : 0 })} confirmDisabled={!ok} onConfirm={submit}>
      <div>
        <p className="text-sm font-semibold text-ink-muted">{t("sc.move.from")}</p>
        <p className="text-ink">
          {move.kind === "move" ? <><bdi dir="ltr">{move.from.email}</bdi> · {fill(t("sc.move.left"), { n: move.from.left })}</>
            : <>{t("sc.give.pool")} · {fill(t("sc.move.left"), { n: passLeft })}</>}
        </p>
      </div>
      <label className="flex flex-col gap-1.5 font-semibold text-ink">{t("sc.move.to")}
        <select className={cx(INPUT, "font-normal")} dir="ltr" value={to} onChange={(e) => setTo(e.target.value)}>
          {others.map((r) => <option key={r.user_id} value={r.user_id}>{r.email} · {r.left}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1.5 font-semibold text-ink">{t("sc.move.howmany")}
        <input type="number" inputMode="numeric" min={1} max={max} className={cx(INPUT, "num font-normal")} value={Number.isNaN(n) ? "" : n}
          onChange={(e) => setN(parseInt(e.target.value, 10))} />
      </label>
      {ok && target && (
        <p className="text-ink">
          {move.kind === "move" ? fill(t("sc.move.after"), { a: move.from.left - n, b: target.left + n })
            : fill(t("sc.give.after"), { b: target.left + n, p: passLeft - n })}
        </p>
      )}
      <p className="text-sm text-ink-muted">{t(move.kind === "move" ? "sc.move.note" : "sc.give.note")}</p>
    </Dialog>
  );
}

function Buy({ schoolId, onInvoice }: { schoolId: string; onInvoice: (no: string) => void }) {
  const { t, lang } = useLang();
  const [cat, setCat] = useState<SchoolPassCatalog | null>(null);
  const [q, setQ] = useState(1);
  const [method, setMethod] = useState<"card" | "invoice">("card");
  const [to, setTo] = useState("");
  const [tax, setTax] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<DictKey | null>(null);
  useEffect(() => {
    api.schoolPass(schoolId).then((c) => { setCat(c); setTo(c.invoice_to); if (!c.card) setMethod("invoice"); }).catch(() => setCat(null));
  }, [schoolId]);
  if (!cat) return <Loading label={t("common.loading")} />;
  const p = cat.product;
  const pay = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api.schoolPassCheckout(schoolId, { quantity: q, method, invoice_to: to, tax_no: tax || undefined, lang });
      if (r.url) window.location.assign(r.url); else onInvoice(r.invoice_no ?? "");
    } catch (e) {
      setBusy(false);
      const reason = reasonOf(e);
      setErr(reason === "country" ? "sc.buy.err.country" : reason === "provider" || reason === "closed" ? "pass.err.provider" : "sc.buy.err");
    }
  };
  const Choice = ({ m, title, body, off }: { m: "card" | "invoice"; title: DictKey; body: DictKey; off?: boolean }) => (
    <label className={cx("flex cursor-pointer items-start gap-3 rounded-2xl border-2 bg-surface p-4", method === m ? "border-action" : "border-line", off && "cursor-not-allowed opacity-60")}>
      <input type="radio" name="pay-method" className="mt-1 h-5 w-5 shrink-0 accent-action" checked={method === m} disabled={off} onChange={() => setMethod(m)} />
      <span><span className="block font-semibold text-ink">{t(title)}</span><span className="block text-sm text-ink-muted">{t(body)}</span></span>
    </label>
  );
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
      <section className="flex flex-col gap-4 rounded-3xl border border-line bg-surface p-6">
        <h2 className="font-display text-xl font-bold text-ink">{t("sc.buy.title")}</h2>
        <div className="flex items-baseline justify-between gap-4">
          <p className="num font-display text-[28px] font-bold text-ink">{fill(t("cr.cost.n"), { n: p.credits.toLocaleString("en-US") })}</p>
          <p className="num font-display text-[22px] font-bold text-ink"><bdi dir="ltr">{money(p.amount_minor, p.currency)}</bdi></p>
        </div>
        <p className="text-ink-muted">{t("sc.buy.one")}</p>
        <label className="flex flex-col gap-1.5 font-semibold text-ink">{t("sc.buy.qty")}
          <div className="flex items-center gap-2" dir="ltr">
            <Button variant="secondary" disabled={q <= 1} onClick={() => setQ((x) => Math.max(1, x - 1))} aria-label={t("sc.buy.less")}>−</Button>
            <input type="number" min={1} max={cat.max_quantity} className={cx(INPUT, "num max-w-[110px] text-center font-normal")} value={q}
              onChange={(e) => setQ(Math.max(1, Math.min(cat.max_quantity, parseInt(e.target.value, 10) || 1)))} />
            <Button variant="secondary" disabled={q >= cat.max_quantity} onClick={() => setQ((x) => Math.min(cat.max_quantity, x + 1))} aria-label={t("sc.buy.more")}>+</Button>
          </div>
        </label>
        <ul className="list-disc space-y-1 ps-5 text-ink">
          <li>{t("sc.buy.p1")}</li><li>{t("sc.buy.p2")}</li><li>{t("sc.buy.p3")}</li>
        </ul>
      </section>
      <section className="flex flex-col gap-3.5 rounded-3xl border border-line bg-surface p-6">
        <h2 className="font-display text-xl font-bold text-ink">{t("sc.buy.payment")}</h2>
        <label className="flex flex-col gap-1.5 font-semibold text-ink">{t("sc.buy.to")}
          <input className={cx(INPUT, "font-normal")} value={to} maxLength={200} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5 font-semibold text-ink">{t("sc.buy.tax")}
          <input className={cx(INPUT, "font-normal")} dir="ltr" value={tax} maxLength={40} onChange={(e) => setTax(e.target.value)} />
        </label>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 font-semibold text-ink">{t("sc.buy.how")}</legend>
          <Choice m="card" title="sc.buy.card" body={cat.card ? (cat.provider === "simulated" ? "pass.provider.demo" : "sc.buy.card.body") : "sc.buy.card.off"} off={!cat.card} />
          <Choice m="invoice" title="sc.buy.invoice" body="sc.buy.invoice.body" />
        </fieldset>
        <div className="flex items-baseline justify-between gap-4 border-t border-line pt-3">
          <p className="text-ink">{fill(t("sc.buy.total"), { q })}{cat.vat_included && <span className="text-ink-muted"> · {t("pass.vat")}</span>}</p>
          <p className="num font-display text-xl font-bold text-ink"><bdi dir="ltr">{money(p.amount_minor * q, p.currency, true)}</bdi></p>
        </div>
        {err && <Inline tone="error">{t(err)}</Inline>}
        <Button disabled={busy || !to.trim()} onClick={pay} className="w-full !min-h-[52px]">
          {fill(t(method === "card" ? "sc.buy.cta.card" : "sc.buy.cta.invoice"), { n: (p.credits * q).toLocaleString("en-US") })}
        </Button>
        <p className="text-sm text-ink-muted">{t("sc.buy.note")}</p>
      </section>
    </div>
  );
}
