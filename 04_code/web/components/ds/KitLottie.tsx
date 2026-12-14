"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Animation Lottie du kit (`public/kit/V02/A6` : guide ; `B3` : tuiles).
 * `fallback` est la pose finale : elle s'affiche pendant le chargement, si le fichier manque, et
 * à la place de l'animation avec « mouvement réduit » (le message reste, le mouvement s'efface).
 * Les séquences se jouent une fois, sauf `loop` (idle, think pendant une attente, pulse).
 * `mirror` retourne le conteneur pour l'arabe : pour le guide seulement, jamais pour une tuile.
 */
export function KitLottie({
  src,
  size,
  loop = false,
  mirror = false,
  fallback,
  className,
}: {
  src: string;
  size: number;
  loop?: boolean;
  mirror?: boolean;
  fallback: React.ReactNode;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let cancelled = false;
    let anim: { destroy: () => void; addEventListener: (name: "DOMLoaded" | "data_failed", cb: () => void) => void } | null = null;
    import("lottie-web/build/player/lottie_light")
      .then((mod) => {
        if (cancelled || !box.current) return;
        anim = mod.default.loadAnimation({ container: box.current, renderer: "svg", loop, autoplay: true, path: src });
        anim.addEventListener("DOMLoaded", () => { if (!cancelled) setReady(true); });
        anim.addEventListener("data_failed", () => { if (!cancelled) setReady(false); });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      anim?.destroy();
    };
  }, [src, loop]);

  return (
    <div className={className} style={{ width: size, height: size, position: "relative" }} aria-hidden>
      {!ready && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}>{fallback}</div>}
      <div ref={box} style={{ width: size, height: size, transform: mirror ? "scaleX(-1)" : undefined, visibility: ready ? "visible" : "hidden" }} />
    </div>
  );
}
