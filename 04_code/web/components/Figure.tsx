"use client";

import { useEffect, useState } from "react";
import { fetchAssetUrl } from "@/lib/api";
import type { ItemFigure } from "@/lib/types";
import { cx } from "@/components/ui";

/** Figure d'une question (phase I) : image déposée, lue avec le jeton de session, ou SVG généré
 * par le code (affiché en <img>, sans exécution possible). Texte alternatif dans la langue. */
export function Figure({ figure, className }: { figure?: ItemFigure | null; className?: string }) {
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
  if (failed) return <p className="text-sm text-sand-500">{figure.alt ?? ""}</p>;
  return (
    <figure className={cx("flex justify-center", className)}>
      {url
        ? <img src={url} alt={figure.alt ?? ""} className="max-h-72 max-w-full rounded-xl bg-white object-contain" />
        : <span className="block h-40 w-64 animate-pulse rounded-xl bg-sand-100" aria-hidden />}
    </figure>
  );
}
