"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import type { DictKey } from "@/lib/i18n";

/** Retours test 3 : confirmation après une action qui change de page (`?done=<clé>`).
 *  Le paramètre est retiré de l'adresse aussitôt lu : un rechargement ne la réaffiche pas. */
const KNOWN = ["undo", "hw_created", "hw_cancelled", "hw_saved"] as const;

export function Flash() {
  const { t } = useLang();
  const pathname = usePathname();
  const [key, setKey] = useState<string | null>(null);
  useEffect(() => {
    const url = new URL(window.location.href);
    const done = url.searchParams.get("done");
    if (!done || !(KNOWN as readonly string[]).includes(done)) { setKey(null); return; }
    setKey(done);
    url.searchParams.delete("done");
    window.history.replaceState(null, "", url.pathname + (url.search ? url.search : "") + url.hash);
  }, [pathname]);
  if (!key) return null;
  return (
    <p role="status" className="mb-6 rounded-xl bg-teal-50 px-4 py-3 text-[15px] text-teal-800">
      {t(`flash.${key}` as DictKey)}
    </p>
  );
}
