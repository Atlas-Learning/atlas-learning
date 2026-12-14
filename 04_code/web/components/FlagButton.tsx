"use client";

import { useCallback, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { Button } from "@/components/ui";
import { Dialog, Field, FormError, linkClass, textareaClass } from "@/components/teacher-tools/kit";
import { api, type ItemFlagReason } from "@/lib/api";
import type { DictKey } from "@/lib/i18n";

const REASONS: ItemFlagReason[] = ["wrong_answer_key", "several_correct", "unclear_wording", "arabic", "other"];

/** H41 : l'enseignant signale une question de la banque ; le signalement arrive dans la file de
 * revue Atlas (« Teacher flags »). Aucune donnée d'élève n'est envoyée.
 * Maquettes v3 (planche « Dialogues ») : le motif se choisit dans un dialogue. */
export function FlagButton({ itemId }: { itemId: string }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ItemFlagReason>("wrong_answer_key");
  const [comment, setComment] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent" | "error">("idle");
  const close = useCallback(() => setOpen(false), []);
  if (state === "sent") return <p className="text-sm text-ink-muted" role="status">{t("flag.sent")}</p>;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className={linkClass}>
        {t("flag.open")}
      </button>
      {open && (
        <Dialog title={t("flag.open")} labelledBy="flag-title" onClose={close}>
          <form className="flex flex-col gap-3" onSubmit={async (e) => {
            e.preventDefault();
            setState("busy");
            try { await api.itemFlag(itemId, { reason, comment: comment.trim() || undefined }); setState("sent"); }
            catch { setState("error"); }
          }}>
            <fieldset>
              <legend className="pb-1 font-semibold text-ink">{t("flag.reason")}</legend>
              {REASONS.map((r) => (
                <label key={r} className="flex min-h-[44px] cursor-pointer items-center gap-3 text-ink">
                  <input type="radio" name={`flag-${itemId}`} checked={reason === r} onChange={() => setReason(r)} className="h-5 w-5 shrink-0 accent-action" />
                  {t(`flag.reason.${r}` as DictKey)}
                </label>
              ))}
            </fieldset>
            <Field label={t("flag.comment")}>
              <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} maxLength={500} dir="auto" className={textareaClass} />
            </Field>
            {state === "error" && <FormError>{t("flag.error")}</FormError>}
            <div className="flex flex-wrap justify-end gap-3 pt-2">
              <Button type="button" variant="secondary" onClick={close}>{t("common.cancel")}</Button>
              <Button type="submit" disabled={state === "busy"}>{t("flag.send")}</Button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
