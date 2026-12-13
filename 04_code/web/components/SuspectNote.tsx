"use client";

import { useLang } from "@/components/LanguageProvider";
import { fill } from "@/lib/i18n";
import type { ItemSuspect } from "@/lib/types";

// Phase I, I5 : pourquoi un exercice paraît faux, d'après les réponses des élèves. Ambre (à
// vérifier), jamais rouge (invariant 9) ; rien n'est modifié sans l'enseignant.
export function suspectText(sig: ItemSuspect, t: (k: "suspect.almost_nobody" | "suspect.one_option_wins" | "suspect.best_miss_more") => string): string {
  const pct = (x?: number) => String(Math.round((x ?? 0) * 100));
  if (sig.reason === "one_option_wins") return fill(t("suspect.one_option_wins"), { s: pct(sig.option_share), n: sig.n_answers, o: sig.option ?? "" });
  if (sig.reason === "best_miss_more") return fill(t("suspect.best_miss_more"), { h: pct(sig.rate_high), l: pct(sig.rate_low) });
  return fill(t("suspect.almost_nobody"), { p: pct(sig.success_rate), n: sig.n_answers });
}

export function SuspectNote({ sig, children }: { sig: ItemSuspect; children?: React.ReactNode }) {
  const { t } = useLang();
  return (
    <div className="mt-3 rounded-xl bg-gold-50 px-4 py-3 ring-1 ring-gold-200" role="note">
      <p className="text-sm font-semibold text-gold-700">{t("suspect.title")}</p>
      <p className="mt-0.5 text-sm text-sand-800">{suspectText(sig, t)}</p>
      {children}
    </div>
  );
}
