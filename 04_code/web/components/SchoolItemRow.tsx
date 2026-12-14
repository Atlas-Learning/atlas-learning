"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { useMe } from "@/components/AppShell";
import { Button, StatusPill, useDismiss, type StatusTone } from "@/components/ui";
import { MathText } from "@/components/MathText";
import { SuspectNote } from "@/components/SuspectNote";
import { Figure } from "@/components/Figure";
import { api } from "@/lib/api";
import { fill, type DictKey } from "@/lib/i18n";
import type { SchoolItem } from "@/lib/types";

/** Ligne d'un exercice d'école (refonte E2, G2) : énoncé, compétence · format · partage, avancement
 * vers le seuil de réponses (Q7), menu « … ». Jamais de résultat d'élève. */
const STATUS_TONE: Record<SchoolItem["status"], StatusTone> = {
  class_use: "neutral",
  human_reviewed: "navy",
  linguist_validated: "navy",
  active: "teal",
  quarantined: "amber",
};

export function SchoolItemRow({ it, onRemoved, onChanged }: { it: SchoolItem; onRemoved?: () => void; onChanged?: () => void }) {
  const { t, lang } = useLang();
  const confirm = useConfirm();
  const me = useMe();
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const [preview, setPreview] = useState(false);
  const ref = useRef<HTMLLIElement>(null);
  useDismiss(ref, menu, useCallback(() => setMenu(false), []));
  const st = it.stats;
  const pct = Math.min(100, Math.round((st.n_responses / Math.max(1, st.min_responses)) * 100));
  const meta = [
    it.competency ? (lang === "ar" ? it.competency.label_ar : it.competency.label_en) : null,
    t(`builder.format.${it.answer_format}` as DictKey),
    t(`builder.share.${it.share_scope ?? "private"}` as DictKey),
  ].filter(Boolean).join(" · ");
  const canRemove = it.status === "class_use" && it.can_edit && !!onRemoved;
  // H39 : modifier (tant qu'aucun élève n'a répondu), dupliquer, donner en devoir, aperçu.
  const canEditContent = it.can_edit && it.content_editable !== false && it.status === "class_use";
  const isAuthor = !!me?.roles.some((r) => r === "teacher" || r === "dept_lead" || r === "super_admin");
  const firstClass = me?.classrooms?.[0]?.id;
  // l'auteur toujours affiché, « vous » compris (retours test 2)
  const author = it.mine ? t("library.by.me") : it.author_email ? fill(t("library.by"), { who: it.author_email }) : null;
  // I7 : variantes possibles quand Atlas calcule la réponse (contrôle « answer_computed » réussi)
  const canVary = (it.checks ?? []).some((c) => c.key === "answer_computed" && c.status === "ok");
  const [varyError, setVaryError] = useState<string | null>(null);
  return (
    <li ref={ref} className="relative border-t border-sand-200 py-5 first:border-0">
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-[17px] font-semibold leading-relaxed text-sand-800" dir="ltr"><MathText text={it.content_en.stem} /></p>
          <p className="mt-1 text-[15px] text-sand-500">{meta}{author && ` · ${author}`}</p>
          {varyError && <p className="mt-1 text-sm font-semibold text-gold-700" role="status">{varyError}</p>}
          {it.suspect && it.mine && (
            <SuspectNote sig={it.suspect}>
              <div className="mt-2 flex flex-wrap items-center gap-4">
                <button type="button" className="text-sm font-semibold text-brand-700 hover:underline" onClick={async () => {
                  const copy = await api.schoolItemDuplicate(it.id);
                  router.push(`/teacher/lessons/new?edit=${copy.id}`);
                }}>{t("suspect.fix")}</button>
                <button type="button" className="text-sm font-semibold text-brand-700 hover:underline" onClick={async () => {
                  await api.schoolItemSuspectOk(it.id);
                  onChanged?.();
                }}>{t("suspect.ok")}</button>
              </div>
              {it.content_editable === false && <p className="mt-1 text-xs text-sand-600">{t("suspect.fix.help")}</p>}
            </SuspectNote>
          )}
          {it.status === "class_use" ? (
            <div className="mt-3 flex flex-wrap items-center gap-4">
              <span className="h-2 w-40 overflow-hidden rounded-full bg-sand-100" aria-hidden>
                <span className="block h-full rounded-full bg-sand-800" style={{ width: `${pct}%` }} />
              </span>
              <span className="text-[15px] text-sand-500 tabular-nums">
                {/* retours test 3 : pas de « 31 sur les 30 » une fois le seuil atteint */}
                {st.n_responses >= st.min_responses
                  ? fill(t("library.responses.enough"), { n: st.n_responses })
                  : fill(t("library.responses"), { n: st.n_responses, m: st.min_responses })}
                {st.success_rate != null && ` · ${fill(t("library.success"), { p: Math.round(st.success_rate * 100) })}`}
              </span>
              {st.eligible_for_review && <StatusPill tone="teal">{t("library.ready")}</StatusPill>}
            </div>
          ) : (
            <StatusPill tone={STATUS_TONE[it.status]} className="mt-3">{t(`library.status.${it.status}` as DictKey)}</StatusPill>
          )}
        </div>
        {true && (
          <button aria-label={t("guardians.more")} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-sand-800 hover:bg-sand-50">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
          </button>
        )}
      </div>
      {menu && (
        <div role="menu" className="absolute end-0 top-16 z-10 w-60 rounded-xl bg-white p-1.5 shadow-lift ring-1 ring-sand-200">
          <MenuItem onClick={() => { setMenu(false); setPreview(true); }}>{t("library.preview")}</MenuItem>
          {canEditContent && (
            <MenuItem onClick={() => { setMenu(false); router.push(`/teacher/lessons/new?edit=${it.id}`); }}>{t("library.edit")}</MenuItem>
          )}
          {isAuthor && canVary && (
            <MenuItem onClick={async () => {
              setMenu(false);
              setVaryError(null);
              try {
                const imp = await api.schoolItemVariants(it.id, 5);
                router.push(`/teacher/imports/${imp.id}`);
              } catch {
                setVaryError(t("library.variants.none"));
              }
            }}>{t("library.variants")}</MenuItem>
          )}
          {isAuthor && (
            <MenuItem onClick={async () => {
              setMenu(false);
              const copy = await api.schoolItemDuplicate(it.id);
              if (!canEditContent) router.push(`/teacher/lessons/new?edit=${copy.id}`); else onChanged?.();
            }}>{it.can_edit && !canEditContent ? t("library.duplicate.edit") : t("library.duplicate")}</MenuItem>
          )}
          {firstClass && it.competency && (
            <MenuItem onClick={() => { setMenu(false); router.push(`/teacher/${firstClass}/homework/new?competency=${it.competency!.competency_id}`); }}>
              {t("library.homework")}
            </MenuItem>
          )}
          {canRemove && (
            <MenuItem onClick={async () => {
              setMenu(false);
              if (!(await confirm({ body: t("library.remove.confirm"), danger: true }))) return;
              await api.schoolItemDelete(it.id); onRemoved?.();
            }}>{t("library.remove")}</MenuItem>
          )}
        </div>
      )}
      {preview && <ItemPreview it={it} onClose={() => setPreview(false)} />}
    </li>
  );
}

function MenuItem({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button role="menuitem" onClick={onClick}
      className="block w-full rounded-lg px-3 py-2.5 text-start text-[15px] text-sand-800 hover:bg-sand-50">
      {children}
    </button>
  );
}

/** Aperçu élève : l'énoncé et les choix tels que l'élève les voit, puis la réponse attendue. */
function ItemPreview({ it, onClose }: { it: SchoolItem; onClose: () => void }) {
  const { t, lang, dir } = useLang();
  const content = lang === "ar" && it.content_ar ? it.content_ar : it.content_en;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-sand-900/40 sm:items-center sm:p-4" onClick={onClose} dir={dir}>
      <div role="dialog" aria-modal="true" aria-label={t("library.preview")}
        className="w-full max-w-lg rounded-t-2xl bg-white p-6 shadow-lift sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <p className="text-sm text-sand-500">{t("library.preview.note")}</p>
        <p className="mt-3 text-xl font-semibold text-sand-800" dir={content === it.content_ar ? "rtl" : "ltr"}><MathText text={content.stem} /></p>
        <Figure figure={content.figure} className="mt-4" />
        {content.options && content.options.length > 0 && (
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {content.options.map((o, i) => (
              <div key={i} className="rounded-xl px-4 py-3 text-center text-[17px] font-semibold text-sand-800 ring-1 ring-inset ring-sand-200" dir="ltr"><MathText text={o} /></div>
            ))}
          </div>
        )}
        <p className="mt-4 text-[15px] text-sand-800">{t("library.preview.answer")} <span className="font-semibold" dir="ltr">{content.answer}</span></p>
        <div className="mt-6 flex justify-end"><Button variant="secondary" onClick={onClose}>{t("common.close")}</Button></div>
      </div>
    </div>
  );
}
