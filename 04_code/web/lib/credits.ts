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

/** D'où l'enseignant est parti vers l'AI Pass : il y revient après le paiement, son travail en place. */
const BACK_KEY = "atlas.pass.back";
export function rememberPassBack(): void {
  try { window.sessionStorage.setItem(BACK_KEY, window.location.pathname + window.location.search); } catch { /* stockage indisponible */ }
}
export function passBack(): string {
  try {
    const b = window.sessionStorage.getItem(BACK_KEY);
    return b && b.startsWith("/teacher/") && !b.startsWith("/teacher/credits/pass") ? b : "/teacher/assistant";
  } catch { return "/teacher/assistant"; }
}

/** Montant en dirhams : « AED 55 », ou « AED 55.00 » sur un reçu. */
export function money(minor: number, currency: string, cents = false): string {
  return `${currency} ${cents || minor % 100 !== 0 ? (minor / 100).toFixed(2) : String(minor / 100)}`;
}

/** Ce que le serveur dit quand le solde ne suffit pas (402). */
export type CreditGap = { need: number; have: number; renews_on: string; monthly: number };

/** Date de recharge, sans l'année : « 1 January ». */
export function renewLabel(iso: string, lang: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString(lang === "ar" ? "ar-AE-u-nu-latn" : "en-GB", { day: "numeric", month: "long" });
}

/** K9 · Où l'acheteur gère les crédits de l'école : l'admin IT dans sa console, la direction dans la sienne. */
export function schoolCreditsHome(roles: string[], schoolId: string): string {
  return roles.includes("it_admin") || roles.includes("super_admin") ? `/it/credits?school=${schoolId}` : `/admin/${schoolId}/credits`;
}
