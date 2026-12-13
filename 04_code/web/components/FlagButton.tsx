"use client";

import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { Button } from "@/components/ui";
import { api, type ItemFlagReason } from "@/lib/api";
import type { DictKey } from "@/lib/i18n";

const REASONS: ItemFlagReason[] = ["wrong_answer_key", "several_correct", "unclear_wording", "arabic", "other"];

/** H41 : l'enseignant signale une question de la banque ; le signalement arrive dans la file de
 * revue Atlas (« Teacher flags »). Aucune donnée d'élève n'est envoyée. */
export function FlagButton({ itemId }: { itemId: string }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ItemFlagReason>("wrong_answer_key");
  const [comment, setComment] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent" | "error">("idle");
  if (state === "sent") return <p className="text-sm text-sand-500">{t("flag.sent")}</p>;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-sm font-semibold text-brand-600 hover:underline">
        {t("flag.open")}
      </button>
    );
  }
  return (
    <form className="space-y-3 rounded-xl bg-sand-50 p-4" onSubmit={async (e) => {
      e.preventDefault();
      setState("busy");
      try { await api.itemFlag(itemId, { reason, comment: comment.trim() || undefined }); setState("sent"); }
      catch { setState("error"); }
    }}>
      <label className="block text-sm font-semibold text-sand-800">
        {t("flag.reason")}
        <select value={reason} onChange={(e) => setReason(e.target.value as ItemFlagReason)}
          className="mt-1 block min-h-[44px] w-full rounded-xl border-0 bg-white px-3 text-[15px] ring-1 ring-inset ring-sand-200">
          {REASONS.map((r) => <option key={r} value={r}>{t(`flag.reason.${r}` as DictKey)}</option>)}
        </select>
      </label>
      <label className="block text-sm font-semibold text-sand-800">
        {t("flag.comment")}
        <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} maxLength={500}
          className="mt-1 block w-full rounded-xl border-0 bg-white px-3 py-2 text-[15px] ring-1 ring-inset ring-sand-200" />
      </label>
      {state === "error" && <p className="text-sm text-danger">{t("flag.error")}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="text" onClick={() => setOpen(false)}>{t("common.cancel")}</Button>
        <Button type="submit" variant="secondary" disabled={state === "busy"}>{t("flag.send")}</Button>
      </div>
    </form>
  );
}
