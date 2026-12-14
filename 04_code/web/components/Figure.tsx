"use client";

import { useEffect, useState } from "react";
import { fetchAssetUrl } from "@/lib/api";
import type { ItemFigure } from "@/lib/types";
import { cx } from "@/components/ui";

/** Figure d'une question (phase I) : image déposée, lue avec le jeton de session, ou SVG généré
 * par le code (affiché en <img>, sans exécution possible). Texte alternatif dans la langue. */
export function Figure({ figure, className, bare }: {
  figure?: ItemFigure | null; className?: string;
  /** Sans carte autour : la figure d'une réponse, déjà posée dans son bouton blanc. */
  bare?: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let revoke: string | null = null;
    setUrl(null); setFailed(false);
    if (figure?.svg) {
      setUrl(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(figure.svg)}`);
    } else if (figure?.asset_id) {
      fetchAssetUrl(figure.asset_id).then((u) => { revoke = u; setUrl(u); }).catch(() => setFailed(true));
    }
    return () => { if (revoke) URL.revokeObjectURL(revoke); };
  }, [figure?.svg, figure?.asset_id]);
  if (!figure || (!figure.svg && !figure.asset_id)) return null;
  if (failed) return <p className="text-sm text-ink-muted">{figure.alt ?? ""}</p>;
  return (
    <figure className={cx("flex justify-center", className)}>
      {url
        // Maquette « Figures » : la figure sur une carte blanche à coins ronds, trait d'un pixel.
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={url} alt={figure.alt ?? ""} className={cx("max-w-full bg-surface object-contain", bare ? "max-h-40 rounded-xl" : "max-h-72 rounded-2xl border border-line p-3")} />
        : <span className="block h-40 w-64 animate-pulse rounded-2xl bg-unmeasured" aria-hidden />}
    </figure>
  );
}
