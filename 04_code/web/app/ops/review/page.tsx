"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, EmptyState, ErrorPanel, Loading, PageHeader, StatusPill, cx, useDismiss } from "@/components/ui";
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

  const load = useCallback(() => {
    api
      .opsReview(source === "all" ? undefined : source)
      .then(setQueue)
      .catch((e) => setError(e instanceof ApiError ? e.detail : (e as Error).message));
  }, [source]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <ErrorPanel detail={error} />;
  if (!queue) return <Loading label={t("common.loading")} />;

  const items = queue.groups.flatMap((g) => g.items);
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
      <div className="mb-6 flex flex-wrap gap-2" role="tablist">
        {SOURCES.map((s) => (
          <button
            key={s}
            role="tab"
            aria-selected={s === source}
            onClick={() => {
              setSource(s);
              setSelected(null);
            }}
            className={cx(
              "min-h-[44px] rounded-full border px-4 text-[15px] transition-colors",
              s === source ? "border-2 border-brand-600 bg-brand-50 font-semibold text-brand-600" : "border-sand-300 bg-white text-sand-800 hover:border-brand-300",
            )}
          >
            {t(SOURCE_KEY[s])} <span className="tabular-nums">· {queue.counts[s]}</span>
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <ul className="space-y-3 lg:col-span-2">
          {items.length === 0 ? (
            <li><EmptyState title={t("review.title")} body={t("review.empty")} /></li>
          ) : (
            items.map((e) => (
              <li key={e.item_id}>
                <button
                  onClick={() => {
                    setSelected(e.item_id);
                    // retours test 3 : sur tablette, le détail est sous la liste : on y descend
                    if (window.innerWidth < 1024) window.setTimeout(() => document.getElementById("review-detail")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
                  }}
                  aria-pressed={selected === e.item_id}
                  aria-label={`${e.stem_en} · ${statusLabel(t, e.status) ?? ""}`}
                  className={cx(
                    "w-full rounded-2xl bg-white px-5 py-4 text-start transition-colors",
                    selected === e.item_id ? "ring-2 ring-brand-600 bg-brand-50" : "ring-1 ring-sand-200 hover:ring-brand-300",
                  )}
                >
                  <span className="line-clamp-2 block text-[15px] font-semibold text-sand-800" dir="ltr">{e.stem_en}</span>
                  <span className="mt-1 block text-sm text-sand-500">
                    {[t(SOURCE_KEY[e.sources[0] ?? "all"]), statusLabel(t, e.status),
                      (lang === "ar" ? e.competency_label_ar : e.competency_label_en) || e.competency_code].filter(Boolean).join(" · ")}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>

        <div id="review-detail" className="scroll-mt-4 lg:col-span-3">
          {selected ? (
            <Detail itemId={selected} onChanged={load} key={selected} />
          ) : (
            <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
              <p className="py-10 text-center text-[15px] text-sand-500">{t("review.select")}</p>
            </section>
          )}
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
      const k = DONE[label];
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

  return (
    <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
      <h2 className="text-xl font-semibold leading-snug text-sand-800" dir="ltr"><MathText text={d.content_en.stem} /></h2>
      <p className="mt-1 text-[15px] text-sand-500">
        {[d.competency_code, `${t("review.item.version2")} ${d.version}`, statusLabel(t, d.status), (d.provenance?.school_calibration as { n?: number } | undefined)?.n && d.status !== "class_use"
          ? fill(t("review.item.calibrated"), { n: (d.provenance.school_calibration as { n: number }).n })
          : fill(t("review.item.responses2"), { n: d.n_responses })].join(" · ")}
      </p>

      {/* EN / AR côte à côte — l'arabe en RTL, les maths restent LTR. */}
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl bg-sand-50 p-4">
          <p className="text-sm text-sand-500">{t("review.item.en2")}</p>
          <p className="mt-2 text-[15px] font-semibold text-sand-800" dir="ltr"><MathText text={d.content_en.stem} /></p>{!!d.content_en.figure && <div className="mt-2"><Figure figure={d.content_en.figure as ItemFigure} /></div>}
          <Options options={d.content_en.options} answer={answerEn} dir="ltr" labels={[translate("review.box.options", "en"), translate("review.box.answer", "en")]} />
        </div>
        <div className="rounded-xl bg-sand-50 p-4">
          <p className="text-sm text-sand-500">{t("review.item.ar2")}</p>
          {d.content_ar ? (
            <>
              <p className="mt-2 font-ar text-[15px] font-semibold text-sand-800" dir="rtl"><MathText text={d.content_ar.stem} /></p>
              <Options options={d.content_ar.options} answer={answerAr} dir="rtl" labels={[translate("review.box.options", "ar"), translate("review.box.answer", "ar")]} />
            </>
          ) : (
            <p className="mt-2 text-[15px] text-sand-500">{t("review.item.noar")}</p>
          )}
        </div>
      </div>

      {d.validation_errors.length > 0 && (
        <div className="mt-5 border-t border-sand-200 pt-5">
          <p className="text-[15px] font-semibold text-sand-800">{t("review.item.errors")}</p>
          <ul className="mt-2 space-y-1 text-[15px] text-sand-800">
            {d.validation_errors.map((e) => (
              <li key={e} className="flex gap-2" dir="auto"><span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-gold-400" aria-hidden />{e}</li>
            ))}
          </ul>
        </div>
      )}

      {flag && (
        <div className="mt-5 border-t border-sand-200 pt-5">
          <p className="flex flex-wrap items-center gap-3 text-[15px] font-semibold text-sand-800">
            {t("review.flag.teacher")}
            <StatusPill tone="amber" className="text-sm">{FLAG_REASON[flag.reason] ? t(FLAG_REASON[flag.reason]) : flag.reason}</StatusPill>
            {openFlags.length > 1 && <span className="text-sm font-normal text-sand-500">{fill(t("review.flag.more"), { n: openFlags.length - 1 })}</span>}
          </p>
          {flag.comment && <p className="mt-2 text-[15px] text-sand-800" dir="auto">{flag.comment}</p>}
        </div>
      )}

      {notice && <p className="mt-5 rounded-xl bg-teal-50 px-4 py-3 text-[15px] text-teal-700" dir="auto">{notice}</p>}
      {err && <p className="mt-5 text-[15px] text-gold-700" dir="auto" role="alert">{err}</p>}

      {/* Actions : seulement celles que le serveur autorise pour ce rôle. */}
      {pending ? (
        <div className="mt-5 space-y-3 rounded-xl bg-sand-50 p-4">
          <p className="text-[15px] font-semibold text-sand-800">{t(`review.action.${pending}` as DictKey)}</p>
          {needsReason(pending) && (
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("review.action.reason")} dir="auto"
              className="min-h-[44px] w-full rounded-xl border border-sand-300 bg-white px-3 text-[15px] outline-none focus:border-brand-600" />
          )}
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => act(pending)} disabled={busy !== null || (pending === "reject" && !reason.trim())}>{t("review.action.confirm")}</Button>
            <Button variant="text" onClick={() => setPending(null)} disabled={busy !== null}>{t("ling.cancel")}</Button>
          </div>
        </div>
      ) : (
        <>
          <div className="mt-5 flex flex-wrap items-center gap-3">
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
              <MoreActions>
                {more.map((a) => (
                  <MenuItem key={a} disabled={busy !== null} onClick={() => (needsReason(a) ? setPending(a) : act(a))}>{t(`review.action.${a}` as DictKey)}</MenuItem>
                ))}
                {isSuper && d.template && <MenuItem disabled={busy !== null} onClick={preview}>{t("review.action.regenerate.dry")}</MenuItem>}
              </MoreActions>
            )}
          </div>
          {flag && <p className="mt-3 text-sm text-sand-500">{t("review.flag.accept.hint")}</p>}
          {!isSuper && d.template && <p className="mt-3 text-sm text-sand-500">{t("review.superonly2")}</p>}
        </>
      )}

      {/* Détails : versions et cycle des statuts, repliés. */}
      <details className="mt-6 border-t border-sand-200 pt-4">
        <summary className="cursor-pointer text-[15px] font-semibold text-brand-600">{t("review.details")}</summary>
        {d.versions.length > 1 && (
          <p className="mt-3 text-sm tabular-nums text-sand-500">
            {t("review.versions")}: {d.versions.map((v) => `v${v.version} · ${statusLabel(t, v.status)}${v.deleted ? " · ✕" : ""}`).join(" — ")}
          </p>
        )}
        <p className="mt-3 text-sm text-sand-500">{t("review.lifecycle.note")}</p>
        <ol className="mt-2 flex flex-wrap items-center gap-1 text-sm text-sand-800" dir="ltr">
          {d.lifecycle.map((st, i) => (
            <li key={st} className="flex items-center gap-1">
              <span className={cx("rounded-full px-2.5 py-0.5", st === d.status ? "bg-brand-600 text-white" : "bg-sand-50")}>{statusLabel(t, st)}</span>
              {i < d.lifecycle.length - 1 && <span className="text-sand-500">→</span>}
            </li>
          ))}
        </ol>
      </details>
    </section>
  );
}

/** « More actions » : menu des actions secondaires (dont « faire entrer en mesure », E3). */
function MoreActions({ children }: { children: React.ReactNode }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, open, useCallback(() => setOpen(false), []));
  return (
    <div ref={ref} className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex min-h-[44px] items-center gap-2 px-2 text-[15px] font-semibold text-brand-600 hover:underline"
      >
        {t("review.more")}
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && (
        <div role="menu" className="absolute start-0 top-12 z-20 w-72 rounded-2xl bg-white p-2 shadow-lift ring-1 ring-sand-200" onClick={() => setOpen(false)}>
          {children}
        </div>
      )}
    </div>
  );
}

function MenuItem({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button role="menuitem" type="button" disabled={disabled} onClick={onClick}
      className="block w-full rounded-xl px-3 py-2.5 text-start text-[15px] text-sand-800 hover:bg-sand-50 disabled:text-sand-500">
      {children}
    </button>
  );
}

/** Options et réponse, libellées dans la langue de l'encadré (pas celle de l'interface). */
function Options({ options, answer, dir, labels }: { options?: string[]; answer?: string; dir: "ltr" | "rtl"; labels: [string, string] }) {
  return (
    <p className="mt-3 text-[15px] text-sand-800" dir={dir}>
      {options && options.length > 0 && <>{labels[0]} <bdi className="tabular-nums">{options.join(" · ")}</bdi>. </>}
      {answer != null && <>{labels[1]} <bdi className="font-semibold tabular-nums">{answer}</bdi></>}
    </p>
  );
}
