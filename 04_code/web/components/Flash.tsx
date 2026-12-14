"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { Icon } from "@/components/ds/Icon";
import type { DictKey } from "@/lib/i18n";

/** Retours test 3 : confirmation après une action qui change de page (`?done=<clé>`).
 *  Le paramètre est retiré de l'adresse aussitôt lu : un rechargement ne la réaffiche pas. */
const KNOWN = ["undo", "hw_created", "hw_cancelled", "hw_saved", "taught", "seq_created", "support_done"] as const;
const STORE = "atlas.flash";

/** Retours test 4 : la confirmation passe par le stockage de l'onglet (le paramètre d'adresse
 *  réécrit à la main se perdait avec le routeur de Next). `?done=` reste lu pour les liens. */
export function flash(key: (typeof KNOWN)[number]) {
  try { window.sessionStorage.setItem(STORE, key); } catch { /* stockage indisponible */ }
}

export function Flash() {
  const { t } = useLang();
  const pathname = usePathname();
  const [key, setKey] = useState<string | null>(null);
  useEffect(() => {
    let k: string | null = null;
    try { k = window.sessionStorage.getItem(STORE); window.sessionStorage.removeItem(STORE); } catch { /* */ }
    if (!k) k = new URLSearchParams(window.location.search).get("done");
    setKey(k && (KNOWN as readonly string[]).includes(k) ? k : null);
  }, [pathname]);
  if (!key) return null;
  return (
    // bandeau du design system : fond pastel, texte en encre, la coche porte la couleur
    <p role="status" className="at-rise mb-5 flex items-center gap-2.5 rounded-2xl border border-teal-100 bg-mastered-tint px-4 py-3 text-[15px] text-ink">
      <Icon name="check" size={18} className="text-mastered-text" />
      {t(`flash.${key}` as DictKey)}
    </p>
  );
}
