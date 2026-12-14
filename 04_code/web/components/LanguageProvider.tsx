"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { DictKey, Lang, translate } from "@/lib/i18n";

interface LangCtx {
  lang: Lang;
  dir: "rtl" | "ltr";
  setLang: (l: Lang) => void;
  toggle: () => void;
  t: (key: DictKey) => string;
}

const Ctx = createContext<LangCtx | null>(null);
const STORAGE_KEY = "atlas.lang";

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");
  // Garde-fou : on ne persiste JAMAIS avant d'avoir restauré la préférence,
  // sinon le double-montage de StrictMode écrase la valeur sauvegardée par le défaut "en".
  const [hydrated, setHydrated] = useState(false);

  // Restaure la préférence au montage (défaut EN pour matcher le rendu SSR).
  // `?lang=ar|en` dans l'URL l'emporte et devient la préférence : c'est ainsi que le site
  // vitrine (autre domaine, autre localStorage) transmet la langue choisie au bouton « Sign in ».
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("lang");
    // retours test 4 : la langue suit l'onglet (sessionStorage) ; un onglet neuf reprend la dernière choisie
    const saved = (window.sessionStorage.getItem(STORAGE_KEY) ?? window.localStorage.getItem(STORAGE_KEY)) as Lang | null;
    const initial = fromUrl === "ar" || fromUrl === "en" ? fromUrl : saved;
    if (initial === "ar" || initial === "en") setLangState(initial);
    setHydrated(true);
  }, []);

  // Applique lang + dir sur <html> et persiste — uniquement APRÈS restauration.
  useEffect(() => {
    if (!hydrated) return;
    const el = document.documentElement;
    el.lang = lang;
    el.dir = lang === "ar" ? "rtl" : "ltr";
    window.sessionStorage.setItem(STORAGE_KEY, lang);
    window.localStorage.setItem(STORAGE_KEY, lang);
  }, [lang, hydrated]);

  const setLang = useCallback((l: Lang) => setLangState(l), []);
  const toggle = useCallback(() => setLangState((p) => (p === "en" ? "ar" : "en")), []);
  const t = useCallback((key: DictKey) => translate(key, lang), [lang]);

  const dir = lang === "ar" ? "rtl" : "ltr";
  // Rien n'est rendu avant de connaître la langue choisie : sinon chaque page s'affiche un
  // instant en anglais (« Loading… » en anglais sur une page arabe, retours test 2).
  return <Ctx.Provider value={{ lang, dir, setLang, toggle, t }}>{hydrated ? children : null}</Ctx.Provider>;
}

export function useLang(): LangCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useLang must be used within LanguageProvider");
  return ctx;
}
