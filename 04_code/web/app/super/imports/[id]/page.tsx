"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { BackLink } from "@/components/BackLink";
import { useLang } from "@/components/LanguageProvider";
import { Button, ErrorPanel, Loading, PageHeader, StatusPill, Tabs, buttonClass, cx } from "@/components/ui";
import { INPUT_SM, Inline, Panel, Row, Rows, TH } from "@/components/atlas/kit";
import { api, ApiError, type CurriculumImportView, type ImportPayload } from "@/lib/api";
import { fill, type DictKey } from "@/lib/i18n";

// F5 · Revue d'un brouillon d'import : problèmes à corriger, puis compétences, prérequis et
// questions (modifier un libellé, retirer une ligne), enregistrer, publier ou abandonner.
export default function ImportPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <AppShell>
      <ImportView id={id} />
    </AppShell>
  );
}

type Tab = "skills" | "prereqs" | "items";

function ImportView({ id }: { id: string }) {
  const { t, lang } = useLang();
  const [imp, setImp] = useState<CurriculumImportView | null>(null);
  const [draft, setDraft] = useState<ImportPayload | null>(null);
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState<Tab>("skills");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const apply = useCallback((d: CurriculumImportView) => { setImp(d); setDraft(d.payload); setDirty(false); }, []);
  useEffect(() => { api.importGet(id).then(apply).catch((e) => setError(e.message)); }, [id, apply]);

  if (error) return <ErrorPanel detail={error} />;
  if (!imp || !draft) return <Loading label={t("common.loading")} />;
  const editable = imp.status === "draft";
  const edit = (p: ImportPayload) => { setDraft(p); setDirty(true); };
  const run = async (fn: () => Promise<CurriculumImportView>) => {
    setBusy(true); setMsg(null);
    try { apply(await fn()); } catch (e) { setMsg(e instanceof ApiError ? e.message : String(e)); } finally { setBusy(false); }
  };
  const errors = imp.issues.filter((i) => i.level === "error");
  const warnings = imp.issues.filter((i) => i.level === "warning");
  const name = lang === "ar" ? imp.subject.name_ar : imp.subject.name_en;

  return (
    <div>
      <BackLink href="/super/imports">{t("nav.imports")}</BackLink>
      <PageHeader eyebrow={`${name} · ${t(imp.source === "ai" ? "imp.source.ai" : "imp.source.file")}${imp.ai_model ? ` (${imp.ai_model})` : ""}`}
        title={imp.filename}
        subtitle={fill(t("imp.counts"), { c: draft.competencies.length, p: draft.prerequisites.length, i: draft.items.length })}
        actions={<StatusPill tone={imp.status === "published" ? "navy" : imp.status === "draft" ? "navy" : "neutral"}>
          {t(`imp.status.${imp.status}` as "imp.status.draft")}</StatusPill>} />

      {imp.status === "published" && imp.summary && (
        <Panel className="mb-5 !pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-1.5">
            <p className="min-w-0 flex-[1_1_280px] text-ink">{fill(t("imp.published"), { c: imp.summary.competencies, p: imp.summary.prerequisites, i: imp.summary.items })}</p>
            <Link href="/ops/review?source=import" className={buttonClass("secondary", undefined, "sm")}>{t("imp.toreview")}</Link>
          </div>
        </Panel>
      )}

      {editable && (
        <Panel className="mb-5" title={t("imp.issues")}>
          {imp.issues.length === 0 ? (
            <p className="pb-1.5 text-ink">{t("imp.issues.none")}</p>
          ) : (
            <Rows>
              {[...errors, ...warnings].slice(0, 30).map((i, k) => (
                <Row key={k}>
                  <div className="min-w-0 flex-[1_1_280px]">
                    <p className="text-ink">{fill(t(`imp.issue.${i.code}` as DictKey), i.params)}</p>
                    <p className="text-sm text-ink-muted">{whereLabel(t, i.where)}</p>
                  </div>
                  <StatusPill tone={i.level === "error" ? "amber" : "neutral"}>{t(i.level === "error" ? "imp.error" : "imp.warning")}</StatusPill>
                </Row>
              ))}
            </Rows>
          )}
        </Panel>
      )}

      <Tabs<Tab> active={tab} onChange={setTab} tabs={[
        { key: "skills", label: t("imp.tab.skills"), count: draft.competencies.length },
        { key: "prereqs", label: t("imp.tab.prereqs"), count: draft.prerequisites.length },
        { key: "items", label: t("imp.tab.items"), count: draft.items.length },
      ]} />

      {tab === "skills" && (
        <Table head={[t("imp.col.code"), t("imp.col.grade"), t("imp.col.en"), t("imp.col.ar"), ""]}>
          {draft.competencies.map((c, k) => (
            <tr key={k} className="border-t border-line align-top">
              <td className="py-2 pe-3 font-mono text-xs text-ink" dir="ltr">{c.code}</td>
              <td className="py-2 pe-3 tabular-nums">{c.grade ?? "—"}</td>
              <td className="py-2 pe-3"><Cell value={c.label_en} dir="ltr" disabled={!editable}
                onChange={(v) => edit({ ...draft, competencies: draft.competencies.map((x, j) => (j === k ? { ...x, label_en: v } : x)) })} /></td>
              <td className="py-2 pe-3"><Cell value={c.label_ar} dir="rtl" disabled={!editable}
                onChange={(v) => edit({ ...draft, competencies: draft.competencies.map((x, j) => (j === k ? { ...x, label_ar: v } : x)) })} /></td>
              <td className="py-2 text-end">{editable && <Remove onClick={() => edit({
                ...draft,
                competencies: draft.competencies.filter((_, j) => j !== k),
                prerequisites: draft.prerequisites.filter((e) => e.source !== c.code && e.target !== c.code),
                items: draft.items.filter((i) => i.competency !== c.code),
              })} />}</td>
            </tr>
          ))}
        </Table>
      )}

      {tab === "prereqs" && (
        <Table head={[t("imp.col.before"), t("imp.col.skill"), t("imp.col.type"), ""]}>
          {draft.prerequisites.map((e, k) => (
            <tr key={k} className="border-t border-line">
              <td className="py-2 pe-3 font-mono text-xs" dir="ltr">{e.source}</td>
              <td className="py-2 pe-3 font-mono text-xs" dir="ltr">{e.target}</td>
              <td className="py-2 pe-3">{t(e.type === "SOFT" ? "imp.soft" : "imp.hard")}{e.strength != null ? ` · ${e.strength}` : ""}</td>
              <td className="py-2 text-end">{editable && <Remove onClick={() => edit({ ...draft, prerequisites: draft.prerequisites.filter((_, j) => j !== k) })} />}</td>
            </tr>
          ))}
        </Table>
      )}

      {tab === "items" && (
        <Table head={[t("imp.col.skill"), t("imp.col.en"), t("imp.col.ar"), t("imp.col.answer"), ""]}>
          {draft.items.map((it, k) => (
            <tr key={k} className="border-t border-line align-top">
              <td className="py-2 pe-3 font-mono text-xs" dir="ltr">{it.competency}<div className="mt-1 font-sans text-ink-muted">{it.answer_format}</div></td>
              <td className="py-2 pe-3" dir="ltr">{it.stem_en}{it.options.length > 0 && <div className="mt-1 text-sm text-ink-muted">{it.options.join(" · ")}</div>}</td>
              <td className="py-2 pe-3"><Cell value={it.stem_ar ?? ""} dir="rtl" disabled={!editable} placeholder={t("imp.missing")}
                onChange={(v) => edit({ ...draft, items: draft.items.map((x, j) => (j === k ? { ...x, stem_ar: v || null } : x)) })} /></td>
              <td className="py-2 pe-3 font-semibold" dir="ltr">{it.answer}</td>
              <td className="py-2 text-end">{editable && <Remove onClick={() => edit({ ...draft, items: draft.items.filter((_, j) => j !== k) })} />}</td>
            </tr>
          ))}
        </Table>
      )}

      {editable && (
        <div className="sticky bottom-3 z-10 mt-6 rounded-3xl border border-line bg-surface px-5 py-3 shadow-[0_12px_32px_rgba(14,29,56,0.14)]">
          <div className="flex flex-wrap items-center gap-3">
            <p className="me-auto min-w-0 max-w-xl flex-[1_1_240px] text-sm text-ink-muted">{dirty ? t("imp.unsaved") : t("imp.publish.note")}</p>
            {msg && <p className="w-full"><Inline tone="error">{msg}</Inline></p>}
            <Button variant="text" disabled={busy} onClick={() => run(() => api.importDiscard(imp.id))}>{t("imp.discard")}</Button>
            {dirty ? (
              <Button disabled={busy} onClick={() => run(() => api.importSave(imp.id, draft))}>{t("imp.save")}</Button>
            ) : (
              <Button disabled={busy || !imp.can_publish} onClick={() => run(() => api.importPublish(imp.id))}>{t("imp.publish")}</Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// « competencies[3] » → « Skill 4 » (numérotation humaine, EN/AR)
function whereLabel(t: (k: DictKey) => string, where: string): string {
  const m = where.match(/^(competencies|prerequisites|items)\[(\d+)\]$/);
  if (m) {
    const key = m[1] === "competencies" ? "imp.where.skill" : m[1] === "prerequisites" ? "imp.where.prereq" : "imp.where.item";
    return fill(t(key), { n: Number(m[2]) + 1 });
  }
  return where === "prerequisites" ? t("imp.where.prereqs") : t("imp.where.file");
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <Panel className="!pt-2">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-ink">
          <thead><tr>{head.map((h, k) => <th key={k} className={TH}>{h}</th>)}</tr></thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    </Panel>
  );
}

function Cell({ value, onChange, dir, disabled, placeholder }: {
  value: string; onChange: (v: string) => void; dir: "ltr" | "rtl"; disabled?: boolean; placeholder?: string;
}) {
  if (disabled) return <span dir={dir} className={dir === "rtl" ? "font-ar" : undefined}>{value}</span>;
  // Champ vide : contour ambre (il manque un texte à écrire, ce n'est pas une erreur du système).
  return (
    <input value={value} dir={dir} placeholder={placeholder} aria-label={placeholder} onChange={(e) => onChange(e.target.value)}
      className={cx(INPUT_SM, "min-w-[12rem]", dir === "rtl" && "font-ar", !value && "!border-progress")} />
  );
}

function Remove({ onClick }: { onClick: () => void }) {
  const { t } = useLang();
  return <button type="button" onClick={onClick} className="inline-flex min-h-[44px] items-center px-2 text-sm font-semibold text-action hover:underline">{t("imp.remove")}</button>;
}
