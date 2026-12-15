"use client";

import type { CSSProperties, ReactNode } from "react";
import { C, DISPLAY } from "@/lib/config";
import { useLang } from "@/lib/i18n";

/** Sigle Atlas (hexagone), tel que dans l'app. */
export function Mark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" style={{ flex: "none" }}>
      <rect width="32" height="32" rx="8" fill={C.action} />
      <g transform="translate(8 8) scale(0.6666667)" fill="none" stroke="#ffffff" strokeWidth="2">
        <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" strokeLinejoin="round" />
        <path d="M12 8v8M8 10v4M16 10v4" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function Eyebrow({ children, color = C.muted }: { children: ReactNode; color?: string }) {
  return <p style={{ fontFamily: DISPLAY, fontWeight: 600, fontSize: 14, color, marginBottom: 10 }}>{children}</p>;
}

export function H2({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <h2 style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: "clamp(26px, 3.4vw, 34px)", lineHeight: 1.2, color: C.ink, textWrap: "balance", ...style }}>
      {children}
    </h2>
  );
}

/** Numéro d'étape dans une pastille. */
export function Step({ n }: { n: number }) {
  return (
    <span aria-hidden="true" style={{ display: "inline-grid", placeItems: "center", width: 32, height: 32, flex: "none", borderRadius: 10,
      background: C.action, color: "#ffffff", fontFamily: DISPLAY, fontWeight: 700, fontSize: 15 }}>{n}</span>
  );
}

/** Coche d'une liste d'arguments (bleu marine : ce n'est pas une maîtrise). */
export function Check({ color = C.action }: { color?: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true" style={{ flex: "none", marginTop: 4 }}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
  );
}

export function Bullets({ items, color = C.body, check }: { items: string[]; color?: string; check?: string }) {
  return (
    <ul style={{ display: "grid", gap: 10, color }}>
      {items.map((x) => <li key={x} style={{ display: "flex", gap: 10 }}><Check color={check} /><span>{x}</span></li>)}
    </ul>
  );
}

// Dimensions des captures publiées (`e2e/site_shots.js` : largeur et cadrage de chaque écran).
const SHOT_SIZE: Record<string, [number, number]> = {
  "teacher-week": [2000, 1250], "school-overview": [2000, 1250], parent: [780, 1688],
};

/** Capture produit prise sur l'app (`make site-shots`), dans la langue de la page, avec sa mention. */
/** `zoom` : la capture ouvre l'image entière (utile sur téléphone, où un écran large est petit). */
export function Shot({ src, alt, eager, zoom }: { src: string; alt: string; eager?: boolean; zoom?: boolean }) {
  const { t } = useLang();
  // Taille connue d'avance : la place est réservée avant le chargement, la page ne saute pas.
  const [w, h] = SHOT_SIZE[src.replace(/^.*\/|-(en|ar)\.webp$/g, "")] ?? [1200, 900];
  const img = <img src={src} alt={alt} width={w} height={h} loading={eager ? "eager" : "lazy"} decoding="async" />;
  return (
    <figure style={{ margin: 0 }}>
      {zoom
        ? <a className="shot" href={src} target="_blank" rel="noopener" style={{ display: "block" }} title={t("Open the full image", "فتح الصورة كاملة")}>{img}</a>
        : <div className="shot">{img}</div>}
      <figcaption className="shot-note">
        {t("Demonstration data.", "بيانات تجريبية.")}{zoom && t(" Tap the image to enlarge it.", " اضغط على الصورة لتكبيرها.")}
      </figcaption>
    </figure>
  );
}

/** Illustration du guide Dalil (kit V02), déjà orientée pour la langue : jamais retournée. Décorative. */
export function Dalil({ src, size = 150 }: { src: string; size?: number }) {
  return <img src={src} alt="" width={size} height={size} style={{ width: size, height: size, flex: "none" }} />;
}
