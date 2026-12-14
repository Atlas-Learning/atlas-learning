"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, EmptyState, ErrorPanel, Loading, PageHeader, StatusPill } from "@/components/ui";
import { Dialog, Field, INPUT, Notice, Panel, Row, Rows, TEXTAREA } from "@/components/atlas/kit";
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
  // retours test 3 (U17) : le serveur pagine et cherche dans les énoncés ; `remaining` est le vrai total
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");

  const [notice, setNotice] = useState<string | null>(null);
  const load = () =>
    api
      .linguistQueue(shown, query || undefined)
      .then(setData)
      .catch((e) => setError(e.message));
  const changed = (msg?: string) => { setNotice(msg ?? null); load(); };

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
        title={(data.total ?? data.remaining) === 0 && !query ? t("ling.none2") : fill(t("ling.headline"), { n: data.total ?? data.remaining })}
        subtitle={query ? fill(t("ling.results"), { n: data.remaining, q: query }) : t("ling.subtitle2")}
      />
      {/* retours test 5 : le retour reste visible quand on valide une question plus bas */}
      {notice && <p role="status" className="sticky top-[76px] z-20 mb-4 rounded-2xl shadow-sm border border-teal-100 bg-mastered-tint px-4 py-3 text-[15px] text-ink">{notice}</p>}

      <form className="mb-5 flex max-w-xl flex-wrap gap-3" onSubmit={(e) => { e.preventDefault(); setShown(PAGE); setQuery(q.trim()); }}>
        <label htmlFor="ling-q" className="sr-only">{t("ling.search")}</label>
        <input id="ling-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ling.search")} dir="auto"
          className={`${INPUT} !w-auto min-w-[12rem] flex-1`} />
        <Button type="submit" variant="secondary">{t("ling.search.go")}</Button>
      </form>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0">
        {data.items.length === 0 ? (
          // retours test 5 : une recherche sans résultat ne dit pas « plus rien à valider »
          query ? <EmptyState art="noResults" title={fill(t("ling.noresult"), { q: query })} body={t("ling.noresult.body")} />
            : <EmptyState art="upToDate" title={t("ling.none2")} body={t("ling.subtitle2")} />
        ) : (
          <>
            <ul className="space-y-5">
              {data.items.map((it, i) => (
                <ItemCard key={it.item_id} item={it} lead={i === 0} onChanged={changed} />
              ))}
            </ul>
            {data.remaining > data.items.length && (
              <div className="mt-6 flex flex-wrap items-center gap-4">
                <Button variant="secondary" onClick={() => setShown((n) => n + PAGE)}>{t("ling.more")}</Button>
                <span className="text-sm text-ink-muted">{fill(t("ling.shown"), { k: data.items.length, n: data.remaining })}</span>
              </div>
            )}
          </>
        )}
      </div>
      {glossary.length > 0 && (
        <Panel title={t("ling.glossary")} sub={t("ling.glossary.note")}>
          <dl className="divide-y divide-line">
            {glossary.map((g) => (
              <div key={g.en} className="flex min-h-[52px] flex-col justify-center py-2">
                <dt className="font-semibold text-ink" dir="ltr" lang="en">{g.en}</dt>
                <dd className="font-ar text-ink-muted" dir="rtl" lang="ar">{g.ar}</dd>
              </div>
            ))}
          </dl>
        </Panel>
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

/** Une question de la file : l'anglais (source) et l'arabe côte à côte, les contrôles
 * automatiques, puis valider, corriger ou renvoyer avec une note (dialogue). `lead` : la première
 * de la file porte le bouton plein de l'écran. */
function ItemCard({ item, lead, onChanged }: { item: LinguistItem; lead: boolean; onChanged: (msg?: string) => void }) {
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
      onChanged(t("ling.validated")); // l'item quitte la file (linguist_validated)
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
  // retours test 5 (V18) : un contrôle non applicable ne compte ni comme réussi ni dans le total
  const evaluated = checks.filter((c) => c.ok !== null && !(c as { na?: boolean }).na);
  const passed = evaluated.filter((c) => c.ok).length;
  const mathWarn = local.ar_math_broken || (!!local.content_ar && !local.math_preserved);

  return (
    <Panel as="li">
      <div className="grid gap-4 pt-1.5 md:grid-cols-2">
        {/* Anglais (source) — LTR. */}
        <div className="rounded-2xl bg-ground p-4">
          <h3 className="font-display text-[17px] font-bold text-ink">{t("ling.en")}</h3>
          <p className="mt-2 font-semibold text-ink" dir="ltr"><MathText text={local.content_en.stem} /></p>
          {!!local.content_en.figure && <div className="mt-2"><Figure figure={local.content_en.figure as ItemFigure} /></div>}
          <p className="mt-3 text-ink" dir="ltr">
            {local.content_en.options && <>{t("ling.options")}: {local.content_en.options.join(" · ")}. </>}
            {t("ling.answer")}: {local.content_en.answer}
          </p>
        </div>

        {/* Arabe (à valider) — RTL. */}
        <div className="rounded-2xl bg-ground p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-[17px] font-bold text-ink">{local.content_ar ? t("ling.ar") : t("review.item.ar2")}</h3>
            {mathWarn && <StatusPill tone="amber">{t("ling.math.warn2")}</StatusPill>}
          </div>
          {editing ? (
            <div className="mt-3 space-y-4">
              <Field label={t("ling.form.stem")}>
                <textarea value={draft.stem} onChange={(e) => setDraft({ ...draft, stem: e.target.value })} dir="rtl" rows={3} className={TEXTAREA} />
              </Field>
              {(local.content_en.options ?? []).length > 0 ? (
                <fieldset>
                  <legend className="font-semibold text-ink">{t("ling.form.options")}</legend>
                  {(local.content_en.options ?? []).map((enOpt, i) => (
                    <div key={i} className="mt-3">
                      {/* l'option anglaise au-dessus du champ : rien n'est coupé dans une colonne étroite */}
                      <span className="block text-sm text-ink-muted" dir="ltr">{enOpt}</span>
                      <div className="mt-1 flex items-center gap-3">
                        <input type="radio" name={`ans-${local.item_id}`} checked={draft.answer === String(i)}
                          aria-label={`${t("ling.form.correct")} ${i + 1}`}
                          onChange={() => setDraft({ ...draft, answer: String(i) })} className="h-6 w-6 shrink-0 accent-action" />
                        <input value={draft.options[i] ?? ""} dir="rtl" placeholder={enOpt} aria-label={`${t("ling.form.option")} ${i + 1} (${enOpt})`}
                          onChange={(e) => { const options = [...draft.options]; options[i] = e.target.value; setDraft({ ...draft, options }); }}
                          className={`${INPUT} min-w-0 flex-1`} />
                      </div>
                    </div>
                  ))}
                  <p className="mt-2 text-sm text-ink-muted">{t("ling.form.options.help")}</p>
                </fieldset>
              ) : (
                <Field label={t("ling.answer")}>
                  <input value={draft.answer} dir="rtl" onChange={(e) => setDraft({ ...draft, answer: e.target.value })} className={INPUT} />
                </Field>
              )}
            </div>
          ) : local.content_ar ? (
            <>
              <p className="mt-2 font-ar font-semibold text-ink" dir="rtl"><MathText text={local.content_ar.stem} /></p>
              {/* Retours test 2 : la colonne arabe se lit en arabe (libellés compris), options comprises. */}
              <p className="mt-3 font-ar text-ink" dir="rtl">
                {Array.isArray(local.content_ar.options) && local.content_ar.options.length > 0 && (
                  <>{translate("ling.options", "ar")}: {(local.content_ar.options as string[]).map((o, i) => <span key={i}>{i > 0 && " · "}<bdi>{o}</bdi></span>)}. </>
                )}
                {local.content_ar.answer != null && <>{translate("ling.answer", "ar")}: <bdi>{local.content_ar.answer}</bdi></>}
              </p>
            </>
          ) : (
            <>
              <p className="mt-2 text-ink-muted">{t("ling.notyet2")}</p>
              <Button variant="secondary" className="mt-3" onClick={() => setEditing(true)} disabled={busy !== null}>{t("ling.add")}</Button>
            </>
          )}
          {local.provenance.flag_reason && (
            <p className="mt-3 flex flex-wrap items-center gap-2 text-ink" dir="auto">
              <StatusPill tone="amber">{t("ling.flagged")}</StatusPill>
              {local.provenance.flag_reason}
            </p>
          )}
        </div>
      </div>

      {/* Contrôles automatiques : seulement quand l'arabe existe. */}
      {local.content_ar && evaluated.length > 0 && (
        <div className="mt-4">
          <h3 className="font-display text-[17px] font-bold text-ink">{t("atl.ling.checks")}</h3>
          <p className="text-sm text-ink-muted">{fill(t("ling.checks.passed"), { a: passed, n: evaluated.length })}</p>
          <Rows className="mt-1">
            {evaluated.map((c) => (
              <Row key={c.key}>
                <p className="min-w-0 flex-1 text-ink">
                  {t(`ling.check.${c.key}` as DictKey)}
                  {c.detail && <span className="ms-1 text-ink-muted" dir="auto">({c.detail})</span>}
                </p>
                {/* retours test 4 : teal reste à « maîtrisé » ; un contrôle passé est en bleu */}
                <StatusPill tone={(c as { na?: boolean }).na ? "neutral" : c.ok ? "navy" : "amber"}>
                  {t((c as { na?: boolean }).na ? "atl.check.na" : c.ok ? "atl.check.passed" : "atl.check.tocheck")}
                </StatusPill>
              </Row>
            ))}
          </Rows>
        </div>
      )}

      {err && !flagOpen && <Notice tone="error" className="mt-3">{err}</Notice>}

      <div className="mt-4 flex flex-wrap items-center gap-3 pb-1.5">
        <Button variant={lead && !editing ? "primary" : "secondary"} onClick={validate} disabled={busy !== null || !local.content_ar || editing}
          title={!local.content_ar ? t("ling.validate.noar") : undefined}>{t("ling.validate")}</Button>
        {!local.content_ar && <span className="text-sm text-ink-muted">{t("ling.validate.noar")}</span>}
        {editing ? (
          <>
            <Button variant={lead ? "primary" : "secondary"} onClick={save} disabled={busy !== null}>{busy === "save" ? t("ling.saving") : t("ling.save")}</Button>
            <Button variant="text" onClick={() => { setEditing(false); setDraft(toDraft(local)); }} disabled={busy !== null}>{t("ling.cancel")}</Button>
          </>
        ) : local.content_ar ? (
          <Button variant="secondary" onClick={() => setEditing(true)} disabled={busy !== null}>{t("ling.edit")}</Button>
        ) : null}
        <Button variant="text" onClick={() => { setErr(null); setFlagOpen(true); }} disabled={busy !== null}>{t("ling.flag")}</Button>
      </div>

      {/* Renvoi avec une note : dialogue (etats.md, ligne 45) ; même appel d'API. */}
      {flagOpen && (
        <Dialog title={t("ling.flag")} onClose={() => { setFlagOpen(false); setErr(null); }}
          confirmLabel={t("ling.flag.submit")} onConfirm={flag} confirmDisabled={!reason.trim()} busy={busy !== null} error={err}>
          <Field label={t("ling.flag.reason")}>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} dir="auto" className={TEXTAREA} />
          </Field>
        </Dialog>
      )}
    </Panel>
  );
}
