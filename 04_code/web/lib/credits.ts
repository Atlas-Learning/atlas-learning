"use client";

// K6 · Solde de crédits IA : un seul état partagé par la barre, l'assistant et le dépôt de
// documents. `refreshCredits()` après chaque action qui en consomme.
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Credits } from "@/lib/types";

let cache: Credits | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<(c: Credits | null) => void>();

export function refreshCredits(): Promise<void> {
  if (!loading) {
    loading = api.credits().then((c) => { cache = c; listeners.forEach((l) => l(c)); })
      .catch(() => undefined).finally(() => { loading = null; });
  }
  return loading;
}

/** À la déconnexion : le solde d'un compte ne s'affiche jamais pour le suivant. */
export function resetCredits(): void {
  cache = null;
  listeners.forEach((l) => l(null));
}

/** Le solde du compte courant ; `null` tant qu'il n'est pas chargé. `applies: false` : pas de crédits. */
export function useCredits(): Credits | null {
  const [c, setC] = useState<Credits | null>(cache);
  useEffect(() => {
    listeners.add(setC);
    refreshCredits();
    return () => { listeners.delete(setC); };
  }, []);
  return c;
}

/** Ce que le serveur dit quand le solde ne suffit pas (402). */
export type CreditGap = { need: number; have: number; renews_on: string; monthly: number };

/** Date de recharge, sans l'année : « 1 January ». */
export function renewLabel(iso: string, lang: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString(lang === "ar" ? "ar-AE-u-nu-latn" : "en-GB", { day: "numeric", month: "long" });
}
