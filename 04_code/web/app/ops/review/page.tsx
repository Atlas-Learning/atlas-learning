"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, EmptyState, ErrorPanel, Loading, PageHeader, StatusPill, cx } from "@/components/ui";
import { ActionMenu, ActionMenuItem, Dialog, Field, Notice, Panel, Pills, TEXTAREA } from "@/components/atlas/kit";
import { api, ApiError } from "@/lib/api";
import type { ReviewAction, ReviewDetail, ReviewEntry, ReviewQueue, ReviewSource } from "@/lib/types";
import { fill, translate, type DictKey } from "@/lib/i18n";
import { MathText } from "@/components/MathText";
import { Figure } from "@/components/Figure";
import type { ItemFigure } from "@/lib/types";

// O2 · File de revue (ticket A4) — relecteur de contenu et super admin.
// Une file, quatre sources, regroupée par gabarit ; détail EN/AR côte à côte ; actions selon le
// rôle (le serveur ne liste au relecteur que les siennes) ; rappel du cycle de statuts.
// Refonte G5 : maquette v2 « atlas-file-de-revue » — liste à plat, détail EN/AR, une action
// principale, le reste dans « More actions » (dont « faire entrer en mesure », E3).

const SOURCES: (ReviewSource | "all")[] = ["all", "flag", "validation", "school", "import", "new", "arabic"];
const SOURCE_KEY: Record<ReviewSource | "all", DictKey> = {
  all: "review.src.all",
  flag: "review.src.flag",
  validation: "review.src.validation",
  school: "review.src.school",
  import: "review.src.import",
  new: "review.src.new",
  arabic: "review.src.arabic",
};
export default function ReviewPage() {
  return (
    <AppShell>
      <ReviewView />
    </AppShell>
  );
}

function ReviewView() {
  const { t, lang } = useLang();
  // ?source=import : lien « ouvrir la file de revue » après une publication (F5)
  const [source, setSource] = useState<ReviewSource | "all">(() => {
    const q = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("source");
    return (SOURCES as string[]).includes(q ?? "") ? (q as ReviewSource) : "all";
  });
  const [queue, setQueue] = useState<ReviewQueue | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  // retours test 4 : au-delà des 500 premières, « Show 500 more » (jusqu'à 2000)
  const [limit, setLimit] = useState(500);
  const load = useCallback(() => {
    api
      .opsReview(source === "all" ? undefined : source, limit)
      .then(setQueue)
      .catch((e) => setError(e instanceof ApiError ? e.detail : (e as Error).message));
  }, [source, limit]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <ErrorPanel detail={error} />;
  if (!queue) return <Loading label={t("common.loading")} />;

  // retours test 4 : l'ordre d'urgence (signalements, échecs de validation…, arabe en dernier)
  const URG = ["flag", "validation", "school", "import", "new", "arabic"];
  const items = queue.groups.flatMap((g) => g.items)
    .map((e, i) => ({ e, i })).sort((a, b) => (URG.indexOf(a.e.sources[0]) - URG.indexOf(b.e.sources[0])) || a.i - b.i)
    .map((x) => x.e);
  // Retours test 2 : le titre donne le vrai total de la source (la liste est limitée à 500).
  const total = Math.max(queue.counts[source] ?? items.length, items.length);
  return (
    <div>
      <PageHeader
        eyebrow={t("review.eyebrow")}
        title={total === 0 ? t("review.headline.none") : fill(t(total === 1 ? "review.headline.one" : "review.headline"), { n: total })}
        subtitle={items.length < total ? `${t("review.subtitle2")} ${fill(t("review.shown"), { k: items.length })}` : t("review.subtitle2")}
      />

      {/* Filtres par source, avec compteurs globaux : un seul actif. */}
      <Pills label={t("review.title")} active={source}
        items={SOURCES.map((s) => ({ key: s, label: t(SOURCE_KEY[s]), count: queue.counts[s] }))}
        onChange={(s) => {
          setSource(s); setSelected(null);
          // retours test 4 : le filtre reste dans l'adresse (retour arrière, actualisation)
          const url = new URL(window.location.href);
          if (s === "all") url.searchParams.delete("source"); else url.searchParams.set("source", s);
          window.history.replaceState(window.history.state, "", url.pathname + url.search);
        }} />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        {items.length === 0 ? (
          <EmptyState art="upToDate" title={t("review.title")} body={t("review.empty")} />
        ) : (
          <Panel title={t("atl.review.queue")} className="lg:relative lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
            <ul className="divide-y divide-line">
              {items.map((e) => {
                const on = selected === e.item_id;
                return (
                  <li key={e.item_id}>
                    <button
                      onClick={() => {
                        setSelected(e.item_id);
                        // retours test 3 : sur tablette, le détail est sous la liste : on y descend
                        if (window.innerWidth < 1024) window.setTimeout(() => document.getElementById("review-detail")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
                      }}
                      aria-pressed={on}
                      aria-label={`${e.stem_en} · ${statusLabel(t, e.status) ?? ""}`}
                      className={cx("-mx-2 flex min-h-[52px] w-[calc(100%+1rem)] flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl px-2 py-2 text-start", on ? "bg-action-tint" : "hover:bg-ground")}
                    >
                      {/* retours test 5 : dans une colonne étroite, la pastille « Selected » passe dessous */}
                      <span className="min-w-0 flex-[1_1_14rem]">
                        <span className="line-clamp-2 block font-semibold text-ink" dir="ltr">{e.stem_en}</span>
                  {(e.options_en?.length ?? 0) > 0 && <span className="mt-0.5 block truncate text-sm text-ink-muted" dir="ltr">{e.options_en!.join(" · ")}</span>}
                        <span className="block text-sm text-ink-muted">
                          {[t(SOURCE_KEY[e.sources[0] ?? "all"]), statusLabel(t, e.status),
                            (lang === "ar" ? e.competency_label_ar : e.competency_label_en) || e.competency_code].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      {on && <StatusPill tone="navy">{t("atl.selected")}</StatusPill>}
                    </button>
                  </li>
                );
              })}
            </ul>
            {items.length < total && limit < 2000 && (
              <Button variant="text" className="mt-2" onClick={() => setLimit((l) => Math.min(2000, l + 500))}>
                {fill(t("review.showmore"), { n: Math.min(500, total - items.length) })}
              </Button>
            )}
          </Panel>
        )}

        <div id="review-detail" className="min-w-0 scroll-mt-4">
          {selected ? (
            <Detail itemId={selected} onChanged={load} key={selected} />
          ) : items.length > 0 ? (
            <Panel>
              <p className="py-10 text-center text-ink-muted">{t("review.select")}</p>
            </Panel>
          ) : null}
        </div>
      </div>
    </div>
  );
}

const STATUS_LABEL: Record<string, DictKey> = {
  ai_generated: "review.status.ai_generated",
  human_reviewed: "review.status.human_reviewed",
  linguist_validated: "review.status.linguist_validated",
  active: "review.status.active",
  quarantined: "review.status.quarantined",
  class_use: "review.status.class_use",
};
function statusLabel(t: (k: DictKey) => string, st: string) {
  return STATUS_LABEL[st] ? t(STATUS_LABEL[st]) : st;
}

const FLAG_REASON: Record<string, DictKey> = {
  wrong_answer_key: "review.reason.wrong_answer_key",
  several_correct: "review.reason.several_correct",
  unclear_wording: "review.reason.unclear_wording",
  arabic: "review.reason.arabic",
  other: "review.reason.other",
};

// Action principale selon l'état de l'item ; tout le reste va dans « More actions ».
const PRIMARY_ORDER: ReviewAction[] = ["activate", "approve", "promote_school", "rehabilitate", "regenerate"];

function Detail({ itemId, onChanged }: { itemId: string; onChanged: () => void }) {
  const { t } = useLang();
  const me = useMe();
  const isSuper = me?.roles.includes("super_admin") ?? false;
  const [d, setD] = useState<ReviewDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, setPending] = useState<ReviewAction | null>(null);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(() => {
    api
      .opsReviewItem(itemId)
      .then(setD)
      .catch((e) => setErr(e instanceof ApiError ? e.detail : (e as Error).message));
  }, [itemId]);

  useEffect(() => {
    reload();
  }, [reload]);

  if (err) return <ErrorPanel detail={err} />;
  if (!d) return <Loading label={t("common.loading")} />;

  // retours test 3 : chaque action dit ce qui s'est passé et où va la question ensuite
  const DONE: Partial<Record<string, DictKey>> = {
    approve: "review.done.approve", promote_school: "review.done.promote", quarantine: "review.done.quarantine",
    rehabilitate: "review.done.activate", activate: "review.done.activate", reject: "review.done.reject",
    flag_accept: "review.done.flag_accept", flag_reject: "review.done.flag_reject",
  };
  const run = async (fn: () => Promise<void>, label: string) => {
    setBusy(label);
    setErr(null);
    setNotice(null);
    try {
      await fn();
      const k = label === "flag_accept" && d.status === "active" ? "review.done.flag_accept_active" as DictKey : DONE[label];
      if (k) setNotice(t(k));
      setPending(null);
      setReason("");
      reload();
      onChanged();
    } catch (e) {
      setErr(e instanceof ApiError ? e.detail : (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const act = (a: ReviewAction) => {
    switch (a) {
      case "approve":
      case "promote_school":   // phase E3 : item d'école → revue (garde du seuil Q7 côté serveur)
        return run(async () => void (await api.itemTransition(d.item_id, "human_reviewed")), a);
      case "quarantine":
        return run(async () => void (await api.itemTransition(d.item_id, "quarantined", reason || undefined)), a);
      case "rehabilitate":
      case "activate":
        return run(async () => void (await api.itemTransition(d.item_id, "active", reason || undefined)), a);
      case "reject":
        return run(async () => void (await api.itemReject(d.item_id, reason)), a);
      case "quarantine_template":
        return run(async () => {
          const r = await api.opsTemplateQuarantine(d.template!, reason || undefined);
          setNotice(fill(t("review.quarantine.result"), { n: r.quarantined.length }));
        }, a);
      case "regenerate":
        return run(async () => {
          const r = await api.opsTemplateRegenerate(d.template!, false);
          setNotice(
            t("review.regen.result")
              .replace("{a}", String(r.regenerated.length))
              .replace("{b}", String(r.created.length))
              .replace("{c}", String(r.unchanged.length)),
          );
        }, a);
      default:
        return Promise.resolve();
    }
  };

  const preview = () =>
    run(async () => {
      const r = await api.opsTemplateRegenerate(d.template!, true);
      setNotice(
        t("review.regen.result")
          .replace("{a}", String(r.regenerated.length))
          .replace("{b}", String(r.created.length))
          .replace("{c}", String(r.unchanged.length)),
      );
    }, "preview");

  const needsReason = (a: ReviewAction) => a === "reject" || a === "quarantine" || a === "quarantine_template";
  const openFlags = d.flags.filter((f) => f.status === "open");
  const answerEn = d.content_en.answer;
  const answerAr = d.content_ar?.answer;

  const others = d.actions.filter((a): a is Exclude<ReviewAction, "resolve_flag"> => a !== "resolve_flag");
  const primary = openFlags.length > 0 ? null : PRIMARY_ORDER.find((a) => (others as ReviewAction[]).includes(a)) ?? null;
  const more = others.filter((a) => a !== primary);
  const flag = openFlags[0];

  const closePending = () => { setPending(null); setReason(""); setErr(null); };

  return (
    <Panel title={<span dir="ltr"><MathText text={d.content_en.stem} /></span>}
      sub={[d.competency_code, `${t("review.item.version2")} ${d.version}`,
        // retours test 3 : une question d'école entrée en revue dit d'où vient sa difficulté de départ
        (d.provenance?.school_calibration as { n?: number } | undefined)?.n && d.status !== "class_use"
          ? fill(t("review.item.calibrated"), { n: (d.provenance.school_calibration as { n: number }).n })
          : fill(t("review.item.responses2"), { n: d.n_responses })].join(" · ")}
      action={<StatusPill tone={d.status === "active" ? "navy" : d.status === "quarantined" ? "amber" : "navy"}>{statusLabel(t, d.status)}</StatusPill>}>

      {/* EN / AR côte à côte — l'arabe en RTL, les maths restent LTR. */}
      <div className="mt-2 grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl bg-ground p-4">
          <h3 className="text-sm font-semibold text-ink-muted">{t("review.item.en2")}</h3>
          <p className="mt-2 font-semibold text-ink" dir="ltr"><MathText text={d.content_en.stem} /></p>
          {!!d.content_en.figure && <div className="mt-2"><Figure figure={d.content_en.figure as ItemFigure} /></div>}
          <Options options={d.content_en.options} answer={answerEn} dir="ltr" labels={[translate("review.box.options", "en"), translate("review.box.answer", "en")]} />
        </div>
        <div className="rounded-2xl bg-ground p-4">
          <h3 className="text-sm font-semibold text-ink-muted">{t("review.item.ar2")}</h3>
          {d.content_ar ? (
            <>
              <p className="mt-2 font-ar font-semibold text-ink" dir="rtl"><MathText text={d.content_ar.stem} /></p>
              <Options options={d.content_ar.options} answer={answerAr} dir="rtl" labels={[translate("review.box.options", "ar"), translate("review.box.answer", "ar")]} />
            </>
          ) : (
            <p className="mt-2 text-ink-muted">{t("review.item.noar")}</p>
          )}
        </div>
      </div>

      {d.validation_errors.length > 0 && (
        <div className="mt-4 border-t border-line pt-3">
          <p className="font-semibold text-ink">{t("review.item.errors")}</p>
          <ul className="mt-1.5 space-y-1 text-ink">
            {d.validation_errors.map((e) => (
              <li key={e} className="flex gap-2" dir="auto"><span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-progress" aria-hidden />{e}</li>
            ))}
          </ul>
        </div>
      )}

      {flag && (
        <div className="mt-4 border-t border-line pt-3">
          <p className="flex flex-wrap items-center gap-3 font-semibold text-ink">
            {t("review.flag.teacher")}
            <StatusPill tone="amber">{FLAG_REASON[flag.reason] ? t(FLAG_REASON[flag.reason]) : flag.reason}</StatusPill>
            {openFlags.length > 1 && <span className="text-sm font-normal text-ink-muted">{fill(t("review.flag.more"), { n: openFlags.length - 1 })}</span>}
          </p>
          {flag.comment && <p className="mt-1.5 text-ink" dir="auto">{flag.comment}</p>}
        </div>
      )}

      {notice && <Notice tone="ok" className="mt-4">{notice}</Notice>}
      {err && !pending && <Notice tone="error" className="mt-4">{err}</Notice>}

      {/* Actions : seulement celles que le serveur autorise pour ce rôle. */}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {flag && d.actions.includes("resolve_flag") && (
          <>
            <Button disabled={busy !== null} onClick={() => run(async () => void (await api.itemFlagResolve(flag.id, true)), "flag_accept")}>{t("review.flag.accept")}</Button>
            <Button variant="secondary" disabled={busy !== null} onClick={() => run(async () => void (await api.itemFlagResolve(flag.id, false)), "flag_reject")}>{t("review.flag.reject")}</Button>
          </>
        )}
        {primary && (
          <Button disabled={busy !== null} onClick={() => (needsReason(primary) ? setPending(primary) : act(primary))}>{t(`review.action.${primary}` as DictKey)}</Button>
        )}
        {(more.length > 0 || (isSuper && d.template)) && (
          <ActionMenu label={t("review.more")}>
            {more.map((a) => (
              <ActionMenuItem key={a} disabled={busy !== null} onClick={() => (needsReason(a) ? setPending(a) : act(a))}>{t(`review.action.${a}` as DictKey)}</ActionMenuItem>
            ))}
            {isSuper && d.template && <ActionMenuItem disabled={busy !== null} onClick={preview}>{t("review.action.regenerate.dry")}</ActionMenuItem>}
          </ActionMenu>
        )}
      </div>
      {flag && <p className="mt-2 text-sm text-ink-muted">{t("review.flag.accept.hint")}</p>}
      {!isSuper && d.template && <p className="mt-2 text-sm text-ink-muted">{t("review.superonly2")}</p>}

      {/* Action à motif (rejet, quarantaine) : dialogue (etats.md, ligne 46). Le motif reste
          obligatoire pour un rejet, facultatif pour une quarantaine, comme avant. */}
      {pending && (
        <Dialog title={t(`review.action.${pending}` as DictKey)} onClose={closePending}
          confirmLabel={t("review.action.confirm")} onConfirm={() => act(pending)}
          confirmDisabled={pending === "reject" && !reason.trim()} busy={busy !== null} error={err}>
          <Field label={t("review.action.reason")}>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} dir="auto" className={TEXTAREA} />
          </Field>
        </Dialog>
      )}

      {/* Détails : versions et cycle des statuts, repliés. */}
      <details className="mt-4 border-t border-line pt-1">
        <summary className="flex min-h-[44px] cursor-pointer items-center font-semibold text-action">{t("review.details")}</summary>
        {d.versions.length > 1 && (
          <p className="mt-1 text-sm tabular-nums text-ink-muted">
            {t("review.versions")}: {d.versions.map((v) => `v${v.version} · ${statusLabel(t, v.status)}${v.deleted ? " · ✕" : ""}`).join(" — ")}
          </p>
        )}
        <p className="mt-2 text-sm text-ink-muted">{t("review.lifecycle.note")}</p>
        <ol className="mb-2 mt-2 flex flex-wrap items-center gap-1.5 text-sm text-ink">
          {d.lifecycle.map((st, i) => (
            <li key={st} className="flex items-center gap-1.5">
              <span className={cx("rounded-full px-3 py-1", st === d.status ? "bg-action font-semibold text-white" : "bg-ground")}>{statusLabel(t, st)}</span>
              {i < d.lifecycle.length - 1 && <span className="text-ink-muted rtl-flip" aria-hidden>→</span>}
            </li>
          ))}
        </ol>
      </details>
    </Panel>
  );
}

/** Options et réponse, libellées dans la langue de l'encadré (pas celle de l'interface). */
function Options({ options, answer, dir, labels }: { options?: string[]; answer?: string; dir: "ltr" | "rtl"; labels: [string, string] }) {
  return (
    <p className={cx("mt-3 text-ink", dir === "rtl" && "font-ar")} dir={dir}>
      {options && options.length > 0 && <>{labels[0]} <bdi className="tabular-nums">{options.join(" · ")}</bdi>. </>}
      {answer != null && <>{labels[1]} <bdi className="font-semibold tabular-nums">{answer}</bdi></>}
    </p>
  );
}
