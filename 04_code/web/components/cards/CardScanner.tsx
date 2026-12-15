"use client";

import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";

/** Le jeton porté par le QR d'une carte (`…/enter#k=<jeton>`), ou null si ce n'est pas une carte. */
export function tokenFromQr(text: string): string | null {
  const m = /[#&?]k=([A-Za-z0-9_-]{16,})/.exec(text);
  return m ? m[1] : null;
}

/**
 * C1 · Lecture du QR d'une carte par la caméra de l'appareil. L'image ne quitte jamais le
 * navigateur : elle est lue sur place, rien n'est enregistré ni envoyé. `onUnavailable` : pas de
 * caméra, ou accès refusé (l'écran propose alors l'identifiant et le code).
 */
export function CardScanner({ label, onToken, onUnavailable }: { label: string; onToken: (token: string) => void; onUnavailable: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const found = useRef(false);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let live = true;
    const canvas = document.createElement("canvas");
    const tick = () => {
      const v = video.current;
      if (!live || found.current) return;
      if (v && v.readyState >= 2 && v.videoWidth > 0) {
        // Image réduite : assez pour un QR tenu devant la caméra, et léger pour une tablette.
        const scale = Math.min(1, 480 / v.videoWidth);
        canvas.width = Math.round(v.videoWidth * scale);
        canvas.height = Math.round(v.videoHeight * scale);
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const token = tokenFromQr(jsQR(img.data, img.width, img.height)?.data ?? "");
          if (token) { found.current = true; onToken(token); return; }
        }
      }
      raf = window.requestAnimationFrame(tick);
    };
    if (!navigator.mediaDevices?.getUserMedia) { onUnavailable(); return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false }).then((s) => {
      if (!live) { s.getTracks().forEach((t) => t.stop()); return; }
      stream = s;
      if (video.current) {
        video.current.srcObject = s;
        video.current.play().then(() => setReady(true)).catch(() => undefined);
      }
      raf = window.requestAnimationFrame(tick);
    }).catch(() => { if (live) onUnavailable(); });
    return () => {
      live = false;
      window.cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="relative aspect-square w-full max-w-[320px] overflow-hidden rounded-[28px] border-2 border-hatch bg-surface">
      <video ref={video} muted playsInline aria-label={label} className="h-full w-full object-cover" />
      {!ready && <span className="absolute inset-0 animate-pulse bg-unmeasured" aria-hidden />}
    </div>
  );
}
