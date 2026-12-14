"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { useMe } from "@/components/AppShell";
import { Button, StatusPill, type StatusTone } from "@/components/ui";
import { Dialog, FormError, MoreMenu, linkClass, type MenuItem } from "@/components/teacher-tools/kit";
import { StudentPreview } from "@/components/teacher-tools/StudentPreview";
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
  const [preview, setPreview] = useState(false);
  const closePreview = useCallback(() => setPreview(false), []);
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
  const chip = "inline-flex min-h-[28px] items-center rounded-[9px] bg-ground px-2.5 text-sm text-ink";
  // Menu « … » : les actions rares ; retirer (irréversible) en dernier, en couleur danger.
  const menu: MenuItem[] = [
    ...(canEditContent ? [{ label: t("library.edit"), icon: "pencil", onSelect: () => router.push(`/teacher/lessons/new?edit=${it.id}`) }] : []),
    ...(isAuthor && canVary ? [{ label: t("library.variants"), icon: "refresh", onSelect: async () => {
      setVaryError(null);
      try {
        const imp = await api.schoolItemVariants(it.id, 5);
        router.push(`/teacher/imports/${imp.id}`);
      } catch {
        setVaryError(t("library.variants.none"));
      }
    } }] : []),
    ...(isAuthor ? [{ label: it.can_edit && !canEditContent ? t("library.duplicate.edit") : t("library.duplicate"), icon: "copy", onSelect: async () => {
      const copy = await api.schoolItemDuplicate(it.id);
      if (!canEditContent) router.push(`/teacher/lessons/new?edit=${copy.id}`); else onChanged?.();
    } }] : []),
    ...(firstClass && it.competency ? [{ label: t("library.homework"), icon: "home",
      onSelect: () => router.push(`/teacher/${firstClass}/homework/new?competency=${it.competency!.competency_id}`) }] : []),
    ...(canRemove ? [{ label: t("library.remove"), icon: "trash", danger: true, onSelect: async () => {
      if (!(await confirm({ body: t("library.remove.confirm"), confirmLabel: t("library.remove"), danger: true }))) return;
      await api.schoolItemDelete(it.id); onRemoved?.();
    } }] : []),
  ];
  return (
    <li className="flex min-w-0 flex-col gap-2.5 rounded-3xl border border-line bg-surface px-5 pb-4 pt-[18px]">
      <div className="flex items-start gap-3">
        <p className="min-w-0 flex-1 font-display text-[17px] font-semibold leading-6 text-ink" dir="ltr"><MathText text={it.content_en.stem} /></p>
        <MoreMenu label={t("guardians.more")} items={menu} className="-me-1.5 -mt-1.5" />
      </div>
      <p className="text-sm text-ink-muted">
        {it.competency ? (lang === "ar" ? it.competency.label_ar : it.competency.label_en) : ""}
        {author && <>{it.competency ? " · " : ""}<bdi>{author}</bdi></>}
      </p>
      {varyError && <FormError>{varyError}</FormError>}
      {it.suspect && it.mine && (
        <SuspectNote sig={it.suspect}>
          <div className="mt-1 flex flex-wrap items-center gap-x-5">
            <button type="button" className={linkClass} onClick={async () => {
              const copy = await api.schoolItemDuplicate(it.id);
              router.push(`/teacher/lessons/new?edit=${copy.id}`);
            }}>{t("suspect.fix")}</button>
            <button type="button" className={linkClass} onClick={async () => {
              await api.schoolItemSuspectOk(it.id);
              onChanged?.();
            }}>{t("suspect.ok")}</button>
          </div>
          {it.content_editable === false && <p className="text-sm text-ink-muted">{t("suspect.fix.help")}</p>}
        </SuspectNote>
      )}
      {it.status === "class_use" && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="h-2 w-28 overflow-hidden rounded-full bg-unmeasured" aria-hidden>
            <span className="block h-full rounded-full bg-action" style={{ width: `${pct}%` }} />
          </span>
          <span className="text-sm tabular-nums text-ink-muted">
            {/* retours test 3 : pas de « 31 sur les 30 » une fois le seuil atteint */}
            {st.n_responses >= st.min_responses
              ? fill(t("library.responses.enough"), { n: st.n_responses })
              : fill(t("library.responses"), { n: st.n_responses, m: st.min_responses })}
            {st.success_rate != null && ` · ${fill(t("library.success"), { p: Math.round(st.success_rate * 100) })}`}
          </span>
        </div>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1.5 pt-0.5">
        <span className={chip}>{t(`builder.format.${it.answer_format}` as DictKey)}</span>
        <span className={chip}>{t(`builder.share.${it.share_scope ?? "private"}` as DictKey)}</span>
        {it.status === "class_use"
          ? st.eligible_for_review && <StatusPill tone="teal">{t("library.ready")}</StatusPill>
          : <StatusPill tone={STATUS_TONE[it.status]}>{t(`library.status.${it.status}` as DictKey)}</StatusPill>}
        <button type="button" aria-haspopup="dialog" onClick={() => setPreview(true)} className={linkClass + " ms-auto"}>{t("library.preview")}</button>
      </div>
      {preview && <ItemPreview it={it} onClose={closePreview} />}
    </li>
  );
}

/** Aperçu élève : l'énoncé et les choix tels que l'élève les voit, puis la réponse attendue.
 * Planche « Dialogues » : carte sur ordinateur, feuille basse sur téléphone. */
function ItemPreview({ it, onClose }: { it: SchoolItem; onClose: () => void }) {
  const { t, lang } = useLang();
  const content = lang === "ar" && it.content_ar ? it.content_ar : it.content_en;
  return (
    <Dialog title={t("library.preview")} sub={t("library.preview.note")} labelledBy={`preview-${it.id}`} onClose={onClose}
      footer={<Button variant="secondary" onClick={onClose}>{t("common.close")}</Button>}>
      <div dir={content === it.content_ar ? "rtl" : "ltr"}>
        <StudentPreview stem={content.stem} options={content.options ?? undefined}
          figure={content.figure ? <Figure figure={content.figure} /> : undefined} />
      </div>
      <p className="text-ink">{t("library.preview.answer")} <span className="font-semibold" dir="ltr"><MathText text={String(content.answer ?? "")} /></span></p>
    </Dialog>
  );
}
