"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, EmptyState, ErrorPanel, Loading, PageHeader, StatusPill, cx } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { fill, type DictKey, translate } from "@/lib/i18n";
import type { GlossaryTerm, LinguistItem, LinguistQueue } from "@/lib/types";
import { MathText } from "@/components/MathText";
import { Figure } from "@/components/Figure";
import type { ItemFigure } from "@/lib/types";

/**
 * Back-office LINGUISTE (persona dédié, Mouvement 02) — file de validation de l'arabe.
 * La banque est traduite par ALLaM mais rien n'est validé : le linguiste relit, corrige et
 * valide. Les items flaggés « math ⚠️ » (fidélité douteuse) remontent en tête. Le gate
 * ar_validated reste la seule porte vers le pool servi aux élèves.
 */
export default function LinguistQueuePage() {
  return (
    <AppShell>
      <Queue />
    </AppShell>
  );
}

function Queue() {
  const { t } = useLang();
  const [data, setData] = useState<LinguistQueue | null>(null);
  const [glossary, setGlossary] = useState<GlossaryTerm[]>([]);
  const [error, setError] = useState<string | null>(null);
  // retours test 2 : 4 700 questions d'un bloc rendaient la page inutilisable — 30 à la fois
  const PAGE = 30;
  const [shown, setShown] = useState(PAGE);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");

  const load = () =>
    api
      .linguistQueue(shown, query || undefined)
      .then(setData)
      .catch((e) => setError(e.message));

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [shown, query]);
  useEffect(() => {
    api.linguistGlossary().then((r) => setGlossary(r.terms)).catch(() => setGlossary([]));
  }, []);

  if (error) return <ErrorPanel detail={error} />;
  if (!data) return <Loading label={t("common.loading")} />;

  return (
    <div>
      <PageHeader
        eyebrow={t("ling.eyebrow")}
        title={data.remaining === 0 ? t("ling.none2") : fill(t("ling.headline"), { n: data.remaining })}
        subtitle={t("ling.subtitle2")}
      />

      <form className="mb-6 flex max-w-xl gap-3" onSubmit={(e) => { e.preventDefault(); setShown(PAGE); setQuery(q.trim()); }}>
        <label htmlFor="ling-q" className="sr-only">{t("ling.search")}</label>
        <input id="ling-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ling.search")} dir="auto"
          className="min-h-[44px] flex-1 rounded-xl border border-sand-300 bg-white px-3 text-[15px] text-sand-800 outline-none focus:border-brand-600" />
        <Button type="submit" variant="secondary">{t("ling.search.go")}</Button>
      </form>
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
      <div>
        {data.items.length === 0 ? (
          <EmptyState title={t("ling.none2")} body={t("ling.subtitle2")} />
        ) : (
          <>
            <ul className="space-y-4">
              {data.items.map((it, i) => (
                <Row key={it.item_id} item={it} onChanged={load} primary={i === 0} />
              ))}
            </ul>
            {data.remaining > data.items.length && (
              <div className="mt-6 flex flex-wrap items-center gap-4">
                <Button variant="secondary" onClick={() => setShown((n) => n + PAGE)}>{t("ling.more")}</Button>
                <span className="text-sm text-sand-500">{fill(t("ling.shown"), { k: data.items.length, n: data.remaining })}</span>
              </div>
            )}
          </>
        )}
      </div>
      {glossary.length > 0 && (
        <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
          <h2 className="text-lg font-semibold text-sand-800">{t("ling.glossary")}</h2>
          <div className="mt-3 flex justify-between text-sm text-sand-500"><span>{t("review.item.en2")}</span><span>{t("review.item.ar2")}</span></div>
          <dl className="mt-1 text-[15px]">
            {glossary.map((g) => (
              <div key={g.en} className="flex items-baseline justify-between gap-3 border-t border-sand-200 py-2.5">
                <dt className="font-semibold text-sand-800" dir="ltr">{g.en}</dt>
                <dd className="text-sand-800" dir="rtl">{g.ar}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-sm text-sand-500">{t("ling.glossary.note")}</p>
        </section>
      )}
      </div>
    </div>
  );
}

// H24 (retours test 2026-12) : un vrai formulaire (énoncé, options, réponse) à la place du JSON brut.
type ArDraft = { stem: string; options: string[]; answer: string };
function toDraft(it: LinguistItem): ArDraft {
  const en = it.content_en;
  const ar = it.content_ar;
  const enOpts = en.options ?? [];
  const opts = enOpts.map((o, i) => (ar?.options?.[i] as string | undefined) ?? "");
  // la bonne réponse arabe = l'option au même rang que la bonne réponse anglaise
  const idx = enOpts.indexOf(String(en.answer ?? ""));
  return {
    stem: (ar?.stem as string | undefined) ?? "",
    options: opts,
    answer: enOpts.length ? (idx >= 0 ? String(idx) : "0") : String(ar?.answer ?? en.answer ?? ""),
  };
}
function fromDraft(it: LinguistItem, d: ArDraft): Record<string, unknown> {
  const enOpts = it.content_en.options ?? [];
  if (enOpts.length) {
    const options = d.options.map((o, i) => o.trim() || enOpts[i]);
    return { stem: d.stem.trim(), options, answer: options[Number(d.answer)] ?? options[0] };
  }
  return { stem: d.stem.trim(), answer: d.answer.trim() };
}

// retours test 3 : un seul bouton principal par écran, sur la première question de la liste
function Row({ item, onChanged, primary }: { item: LinguistItem; onChanged: () => void; primary?: boolean }) {
  const { t } = useLang();
  const [local, setLocal] = useState<LinguistItem>(item);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ArDraft>(() => toDraft(item));
  const [flagOpen, setFlagOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<"save" | "validate" | "flag" | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const save = async () => {
    setBusy("save");
    setErr(null);
    try {
      const updated = await api.linguistEditArabic(local.item_id, fromDraft(local, draft));
      setLocal(updated);
      setDraft(toDraft(updated));
      setEditing(false);
    } catch (e) {
      setErr(e instanceof ApiError ? e.detail : (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const validate = async () => {
    setBusy("validate");
    setErr(null);
    try {
      await api.linguistValidate(local.item_id);
      onChanged(); // l'item quitte la file (linguist_validated)
    } catch (e) {
      setErr(e instanceof ApiError ? e.detail : (e as Error).message);
      setBusy(null);
    }
  };

  const flag = async () => {
    if (!reason.trim()) return;
    setBusy("flag");
    setErr(null);
    try {
      const updated = await api.linguistFlag(local.item_id, reason.trim());
      setLocal(updated);
      setFlagOpen(false);
      setReason("");
    } catch (e) {
      setErr(e instanceof ApiError ? e.detail : (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const checks = local.checks ?? [];
  const evaluated = checks.filter((c) => c.ok !== null);
  const passed = evaluated.filter((c) => c.ok).length;

  return (
    <li className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
      <div className="grid gap-4 sm:grid-cols-2">
        {/* Anglais (source) — LTR. */}
        <div className="rounded-xl bg-sand-50 p-4">
          <p className="text-sm text-sand-500">{t("ling.en")}</p>
          <p className="mt-2 text-[15px] font-semibold text-sand-800" dir="ltr"><MathText text={local.content_en.stem} /></p>{!!local.content_en.figure && <div className="mt-2"><Figure figure={local.content_en.figure as ItemFigure} /></div>}
          <p className="mt-3 text-[15px] text-sand-800" dir="ltr">
            {local.content_en.options && <>{t("ling.options")}: {local.content_en.options.join(" · ")}. </>}
            {t("ling.answer")}: {local.content_en.answer}
          </p>
        </div>

        {/* Arabe (à valider) — RTL. */}
        <div className="rounded-xl bg-sand-50 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-sand-500">{local.content_ar ? t("ling.ar") : t("review.item.ar2")}</p>
            {(local.ar_math_broken || (local.content_ar && !local.math_preserved)) && (
              <StatusPill tone="amber">{t("ling.math.warn2")}</StatusPill>
            )}
          </div>
          {editing ? (
            <div className="mt-2 space-y-3">
              <label className="block text-sm text-sand-500">{t("ling.form.stem")}
                <textarea value={draft.stem} onChange={(e) => setDraft({ ...draft, stem: e.target.value })} dir="rtl" rows={3}
                  className="mt-1 w-full rounded-xl border border-sand-300 bg-white p-3 text-[15px] text-sand-800 outline-none focus:border-brand-600" />
              </label>
              {(local.content_en.options ?? []).length > 0 ? (
                <fieldset>
                  <legend className="text-sm text-sand-500">{t("ling.form.options")}</legend>
                  {(local.content_en.options ?? []).map((enOpt, i) => (
                    <div key={i} className="mt-3">
                      {/* l'option anglaise au-dessus du champ : rien n'est coupé dans une colonne étroite */}
                      <span className="block text-sm text-sand-500" dir="ltr">{enOpt}</span>
                      <div className="mt-1 flex items-center gap-3">
                        <input type="radio" name={`ans-${local.item_id}`} checked={draft.answer === String(i)}
                          aria-label={`${t("ling.form.correct")} ${i + 1}`}
                          onChange={() => setDraft({ ...draft, answer: String(i) })} className="h-5 w-5 shrink-0 accent-brand-600" />
                        <input value={draft.options[i] ?? ""} dir="rtl" placeholder={enOpt} aria-label={`${t("ling.form.option")} ${i + 1} (${enOpt})`}
                          onChange={(e) => { const options = [...draft.options]; options[i] = e.target.value; setDraft({ ...draft, options }); }}
                          className="min-h-[40px] w-full min-w-0 flex-1 rounded-xl border border-sand-300 bg-white px-3 text-[15px] text-sand-800 outline-none focus:border-brand-600" />
                      </div>
                    </div>
                  ))}
                  <p className="mt-2 text-sm text-sand-500">{t("ling.form.options.help")}</p>
                </fieldset>
              ) : (
                <label className="block text-sm text-sand-500">{t("ling.answer")}
                  <input value={draft.answer} dir="rtl" onChange={(e) => setDraft({ ...draft, answer: e.target.value })}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-sand-300 bg-white px-3 text-[15px] text-sand-800 outline-none focus:border-brand-600" />
                </label>
              )}
            </div>
          ) : local.content_ar ? (
            <>
              <p className="mt-2 text-[15px] font-semibold text-sand-800" dir="rtl"><MathText text={local.content_ar.stem} /></p>
              {/* Retours test 2 : la colonne arabe se lit en arabe (libellés compris), options comprises. */}
              <p className="mt-3 text-[15px] text-sand-800" dir="rtl">
                {Array.isArray(local.content_ar.options) && local.content_ar.options.length > 0 && (
                  <>{translate("ling.options", "ar")}: {(local.content_ar.options as string[]).map((o, i) => <span key={i}>{i > 0 && " · "}<bdi>{o}</bdi></span>)}. </>
                )}
                {local.content_ar.answer != null && <>{translate("ling.answer", "ar")}: <bdi>{local.content_ar.answer}</bdi></>}
              </p>
            </>
          ) : (
            <>
              <p className="mt-2 text-[15px] text-sand-500">{t("ling.notyet2")}</p>
              <Button variant="secondary" className="mt-3" onClick={() => setEditing(true)} disabled={busy !== null}>{t("ling.add")}</Button>
            </>
          )}
          {local.provenance.flag_reason && (
            <p className="mt-2 text-sm text-gold-700" dir="auto">{t("ling.flagged")}: {local.provenance.flag_reason}</p>
          )}
        </div>
      </div>

      {/* Contrôles automatiques : seulement quand l'arabe existe. */}
      {local.content_ar && evaluated.length > 0 && (
        <div className="mt-4">
          <p className={cx("text-[15px] font-semibold", passed === evaluated.length ? "text-teal-700" : "text-gold-700")}>
            {fill(t("ling.checks.passed"), { a: passed, n: evaluated.length })}
          </p>
          <ul className="mt-2 grid gap-x-6 gap-y-1.5 text-[15px] sm:grid-cols-2">
            {evaluated.map((c) => (
              <li key={c.key} className="flex items-start gap-2 text-sand-800">
                {c.ok ? (
                  <svg className="mt-1 shrink-0 text-teal-700" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden><path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" /></svg>
                ) : (
                  <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-gold-400" aria-hidden />
                )}
                <span>
                  {t(`ling.check.${c.key}` as DictKey)}
                  {c.detail && <span className="ms-1 text-sand-500" dir="auto">({c.detail})</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {err && <p className="mt-3 text-[15px] text-gold-700" dir="auto" role="alert">{err}</p>}

      {flagOpen ? (
        <div className="mt-5 space-y-3">
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t("ling.flag.reason")}
            dir="auto"
            className="min-h-[44px] w-full rounded-xl border border-sand-300 bg-white px-3 text-[15px] outline-none focus:border-brand-600"
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={flag} disabled={busy !== null || !reason.trim()}>{t("ling.flag.submit")}</Button>
            <Button variant="text" onClick={() => setFlagOpen(false)} disabled={busy !== null}>{t("ling.cancel")}</Button>
          </div>
        </div>
      ) : (
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button variant={primary ? "primary" : "secondary"} onClick={validate} disabled={busy !== null || !local.content_ar || editing}>{t("ling.validate")}</Button>
          {editing ? (
            <Button variant="secondary" onClick={save} disabled={busy !== null}>{busy === "save" ? t("ling.saving") : t("ling.save")}</Button>
          ) : local.content_ar ? (
            <Button variant="secondary" onClick={() => setEditing(true)} disabled={busy !== null}>{t("ling.edit")}</Button>
          ) : null}
          <Button variant="text" onClick={() => setFlagOpen(true)} disabled={busy !== null}>{t("ling.flag")}</Button>
        </div>
      )}
    </li>
  );
}
