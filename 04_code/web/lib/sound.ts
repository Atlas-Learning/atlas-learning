"use client";

import { useEffect, useSyncExternalStore } from "react";

/**
 * Son et retour tactile du design system (kit V02, `design-system/kit-V02.md`, « Son et retour
 * tactile »). Portage de l'adaptateur `atlas-sound.mjs` du kit ; fichiers dans `public/kit/V02/Sound/`.
 *
 * Règles du kit, tenues ici et non par l'appelant :
 * - silence par défaut côté adulte et en projection : rien ne joue tant qu'un écran élève n'a pas
 *   « armé » le son avec `useStudentSound()` ;
 * - une commande muet toujours visible côté élève (`SoundControl`), préférence gardée sur l'appareil ;
 * - en mesure, seul `submit` confirme l'envoi : `correct` et `notYet` ne jouent qu'en mode `practice`,
 *   et toutes les séances d'Atlas sont aujourd'hui des mesures ;
 * - un seul son par geste : `tap` cède devant un son plus précis ;
 * - pas de vibration pour `notYet`.
 */
export type Cue =
  | "tap" | "select" | "submit" | "correct" | "notYet" | "sheet" | "unlock" | "goal" | "hello" | "done"
  | "back" | "toggle" | "join" | "listen" | "tileAppear" | "mistClear" | "domainDone" | "territoryDone"
  | "expedition" | "welcomeBack" | "offline" | "notify" | "copied" | "sent" | "logo";

const BASE = "/kit/V02/Sound";
const MUTED_KEY = "atlas.sound.muted";

/** Motifs de vibration (ms), repris d'`AtlasHaptics.kt` : vibre, pause, vibre… */
const HAPTIC: Partial<Record<Cue, number[]>> = {
  tap: [12],
  select: [15],
  submit: [22],
  unlock: [16, 74, 20, 160, 25],
  goal: [14, 86, 18, 82, 24],
  done: [23, 117, 16, 264, 26],
};

let armed = 0; // nombre d'écrans élève montés
let muted = false;
let mode: "measure" | "practice" = "measure";
let quiet = false;
let last = -Infinity;
let previous = "";
let nextPitch = 1;
const playing = new Set<HTMLAudioElement>();
const listeners = new Set<() => void>();

function stop() {
  playing.forEach((a) => a.pause());
  playing.clear();
}

function reducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

export const sound = {
  /** Joue un son d'interface. Renvoie `false` quand les règles du kit l'interdisent. */
  play(name: Cue, opt: { on?: boolean; pitch?: number } = {}): boolean {
    if (typeof window === "undefined" || armed === 0 || muted) return false;
    if ((name === "correct" || name === "notYet") && mode !== "practice") return false;
    if (name === "toggle" && typeof opt.on !== "boolean") return false;
    const now = performance.now();
    if (name === "tap" && now - last < 85 && previous !== "tap") return false;
    if (name !== "tap" && previous === "tap" && now - last < 85) stop();
    let file: string = name;
    if (name === "toggle") file += opt.on ? "On" : "Off";
    if (name === "tileAppear") {
      const pitch = opt.pitch ?? nextPitch;
      if (![1, 2, 3, 4].includes(pitch)) return false;
      file += pitch;
      nextPitch = (pitch % 4) + 1;
    }
    try {
      const a = new Audio(`${BASE}/${quiet ? "quiet" : "standard"}/mp3/${file}.mp3`);
      a.onended = a.onerror = () => playing.delete(a);
      playing.add(a);
      a.play().catch(() => playing.delete(a));
    } catch {
      return false;
    }
    last = now;
    previous = name;
    const pattern = HAPTIC[name];
    if (pattern && !reducedMotion()) {
      // le navigateur refuse (et le signale en console) une vibration sans geste préalable de l'élève
      const activated = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive ?? true;
      if (activated) { try { navigator.vibrate?.(pattern); } catch { /* appareil sans vibreur */ } }
    }
    return true;
  },
  get muted() { return muted; },
  setMuted(v: boolean) {
    muted = v;
    if (v) stop();
    try { window.localStorage.setItem(MUTED_KEY, v ? "1" : "0"); } catch { /* stockage indisponible */ }
    listeners.forEach((l) => l());
  },
  setMode(m: "measure" | "practice") { mode = m; },
  setQuiet(v: boolean) { quiet = v; },
};

/** À appeler dans un écran élève : arme le son tant que l'écran est monté. */
export function useStudentSound() {
  useEffect(() => {
    try { muted = window.localStorage.getItem(MUTED_KEY) === "1"; } catch { /* stockage indisponible */ }
    armed += 1;
    listeners.forEach((l) => l());
    return () => {
      armed -= 1;
      if (armed === 0) stop();
    };
  }, []);
  return sound;
}

/** État « muet », pour la commande toujours visible. */
export function useMuted(): boolean {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    () => muted,
    () => false,
  );
}
