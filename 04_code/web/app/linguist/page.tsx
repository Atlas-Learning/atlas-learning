"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, Card, Chip, EmptyState, ErrorPanel, Loading, SectionTitle, cx } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { DictKey } from "@/lib/i18n";
import type { GlossaryTerm, LinguistItem, LinguistQueue } from "@/lib/types";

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

  const load = () =>
    api
      .linguistQueue()
      .then(setData)
      .catch((e) => setError(e.message));

  useEffect(() => {
    load();
    api.linguistGlossary().then((r) => setGlossary(r.terms)).catch(() => setGlossary([]));
  }, []);

  if (error) return <ErrorPanel detail={error} />;
  if (!data) return <Loading label={t("common.loading")} />;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-sand-800">{t("ling.title")}</h1>
        <p className="mt-1 text-sm text-sand-500">{t("ling.subtitle")}</p>
        <p className="mt-1 text-sm font-medium text-sand-700">{t("ling.gate")}</p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_16rem]">
      <Card className="p-5">
        <SectionTitle title={t("ling.remaining").replace("{n}", String(data.remaining))} />
        {data.items.length === 0 ? (
          <EmptyState title={t("ling.none")} body={t("ling.subtitle")} />
        ) : (
          <ul className="space-y-3">
            {data.items.map((it) => (
              <Row key={it.item_id} item={it} onChanged={load} />
            ))}
          </ul>
        )}
      </Card>
      {glossary.length > 0 && (
        <Card className="h-fit p-5">
          <SectionTitle title={t("ling.glossary")} />
          <dl className="space-y-1.5 text-sm">
            {glossary.map((g) => (
              <div key={g.en} className="flex items-baseline justify-between gap-3">
                <dt className="text-sand-600" dir="ltr">{g.en}</dt>
                <dd className="font-medium text-sand-800" dir="rtl">{g.ar}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-sand-500">{t("ling.glossary.note")}</p>
        </Card>
      )}
      </div>
    </div>
  );
}

// Sérialise le champ AR (stem + options + answer) en texte éditable, et re-parse à la sauvegarde.
function toDraft(it: LinguistItem): string {
  const ar = it.content_ar ?? { stem: "", options: it.content_en.options ?? [], answer: it.content_en.answer ?? "" };
  return JSON.stringify(ar, null, 2);
}

function Row({ item, onChanged }: { item: LinguistItem; onChanged: () => void }) {
  const { t } = useLang();
  const [local, setLocal] = useState<LinguistItem>(item);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() => toDraft(item));
  const [flagOpen, setFlagOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<"save" | "validate" | "flag" | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const save = async () => {
    setBusy("save");
    setErr(null);
    try {
      const parsed = JSON.parse(draft) as Record<string, unknown>;
      const updated = await api.linguistEditArabic(local.item_id, parsed);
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

  return (
    <li className="rounded-xl border border-sand-200 p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {/* Anglais (source) — LTR. */}
        <div>
          <p className="text-xs uppercase tracking-wide text-sand-400">{t("ling.en")}</p>
          <p className="mt-1 text-sm text-sand-800" dir="ltr">
            {local.content_en.stem}
          </p>
          {local.content_en.options && (
            <p className="mt-1 text-xs text-sand-500" dir="ltr">
              {t("ling.options")}: {local.content_en.options.join(" · ")}
            </p>
          )}
          <p className="mt-1 text-xs text-sand-500" dir="ltr">
            {t("ling.answer")}: {local.content_en.answer}
          </p>
        </div>

        {/* Arabe (à valider) — RTL. */}
        <div>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs uppercase tracking-wide text-sand-400">{t("ling.ar")}</p>
            {(local.ar_math_broken || (local.content_ar && !local.math_preserved)) && (
              <Chip className="bg-gold-50 text-gold-700 ring-gold-200">{t("ling.math.warn")}</Chip>
            )}
            {local.content_ar && local.math_preserved && !local.ar_math_broken && (
              <Chip className="bg-emerald-50 text-emerald-800 ring-emerald-200">{t("ling.math.ok")}</Chip>
            )}
          </div>
          {editing ? (
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              dir="rtl"
              rows={6}
              className="mt-1 w-full rounded-lg border border-sand-300 bg-white p-2 font-mono text-xs outline-none focus:border-brand-400"
            />
          ) : (
            <p className="mt-1 text-sm text-sand-800" dir="rtl">
              {local.content_ar?.stem ?? <span className="text-sand-400">{t("ling.notyet")}</span>}
            </p>
          )}
          {local.provenance.flag_reason && (
            <p className="mt-1 text-xs text-gold-700" dir="auto">
              {t("ling.flagged")}: {local.provenance.flag_reason}
            </p>
          )}
        </div>
      </div>

      {local.checks && local.checks.length > 0 && (
        <div className="mt-3 rounded-lg bg-sand-25 px-3 py-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-sand-500">
            {t("ling.checks")}
            {local.template_key && (
              <span className="ms-2 font-mono normal-case text-sand-400" data-ltr>
                {t("ling.template")} {local.template_key}
              </span>
            )}
          </p>
          <ul className="mt-1 grid gap-1 text-xs sm:grid-cols-2">
            {local.checks.map((c) => (
              <li key={c.key} className="flex items-start gap-1.5">
                <span
                  aria-hidden
                  className={cx(
                    "mt-0.5 grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full text-[9px] text-white",
                    c.ok === null ? "bg-sand-300" : c.ok ? "bg-teal-600" : c.blocking ? "bg-gold-500" : "bg-sand-400",
                  )}
                >
                  {c.ok === null ? "" : c.ok ? "✓" : "!"}
                </span>
                <span className={c.ok === false ? "text-sand-800" : "text-sand-600"}>
                  {t(`ling.check.${c.key}` as DictKey)}
                  {c.ok === null && <span className="text-sand-400"> · {t("ling.check.na")}</span>}
                  {c.detail && <span className="ms-1 text-sand-500" dir="auto">({c.detail})</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {err && <p className="mt-3 text-sm text-danger" dir="auto">{err}</p>}

      {flagOpen ? (
        <div className="mt-4 space-y-2">
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t("ling.flag.reason")}
            dir="auto"
            className="w-full rounded-lg border border-sand-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-400"
          />
          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" onClick={() => setFlagOpen(false)} disabled={busy !== null}>
              {t("ling.cancel")}
            </Button>
            <Button variant="outline" onClick={flag} disabled={busy !== null || !reason.trim()}>
              {t("ling.flag.submit")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <Button variant="ghost" onClick={() => setFlagOpen(true)} disabled={busy !== null}>
            {t("ling.flag")}
          </Button>
          {editing ? (
            <Button variant="outline" onClick={save} disabled={busy !== null}>
              {busy === "save" ? t("ling.saving") : t("ling.save")}
            </Button>
          ) : (
            <Button variant="outline" onClick={() => setEditing(true)} disabled={busy !== null}>
              {t("ling.edit")}
            </Button>
          )}
          <Button
            variant="accent"
            onClick={validate}
            disabled={busy !== null || !local.content_ar}
            className={cx(!local.content_ar && "opacity-60")}
          >
            {t("ling.validate")}
          </Button>
        </div>
      )}
    </li>
  );
}
