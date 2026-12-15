"use client";

import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { Dialog, INPUT } from "@/components/atlas/kit";
import { cx } from "@/components/ui";

/**
 * Confirmation d'un geste irréversible (maquette `b2c/EEtats`, « Delete your account for good? ») :
 * ce qui est effacé, puis le mot DELETE à taper. Bouton en gris foncé, jamais en rouge (le rouge
 * est réservé aux erreurs du système). Le mot reste « DELETE » dans les deux langues, de gauche à
 * droite : c'est ce que le serveur attend.
 */
export function ConfirmDelete({ title, lead, points, note, cta, busy, error, onCancel, onConfirm }: {
  title: string; lead: string; points: string[]; note?: string; cta: string; busy: boolean; error?: string | null;
  onCancel: () => void; onConfirm: (word: string) => void;
}) {
  const { t } = useLang();
  const [word, setWord] = useState("");
  return (
    <Dialog title={title} onClose={onCancel} confirmLabel={cta} danger busy={busy} error={error}
      confirmDisabled={word.trim() !== "DELETE"} onConfirm={() => onConfirm(word.trim())}>
      <p className="text-ink">{lead}</p>
      <ul className="list-disc space-y-1 ps-5 text-ink">
        {points.map((p) => <li key={p}>{p}</li>)}
      </ul>
      {note && <p className="text-ink-muted">{note}</p>}
      <label className="flex flex-col gap-1.5 font-semibold text-ink">
        {t("acct.del.type")}
        <input className={cx(INPUT, "font-normal")} dir="ltr" value={word} autoComplete="off" autoCapitalize="characters"
          spellCheck={false} onChange={(e) => setWord(e.target.value)} />
      </label>
    </Dialog>
  );
}
