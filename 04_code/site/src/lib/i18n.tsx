"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { DEFAULT_LANG } from "./config";

export type Lang = "en" | "ar";

const STORAGE_KEY = "atlas.site.lang";

const LangContext = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({
  lang: DEFAULT_LANG,
  setLang: () => {},
});

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(DEFAULT_LANG);
  // Arabe = page entière en droite-à-gauche (mise en page miroir, pas seulement le texte).
  // La langue suit le visiteur d'une page à l'autre : `?lang=` l'emporte, sinon le dernier choix.
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("lang");
    let saved: string | null = null;
    try { saved = window.localStorage.getItem(STORAGE_KEY); } catch {}
    const initial = fromUrl === "ar" || fromUrl === "en" ? fromUrl : saved;
    if (initial === "ar" || initial === "en") {
      setLangState(initial);
      try { window.localStorage.setItem(STORAGE_KEY, initial); } catch {}
    }
  }, []);
  const setLang = (l: Lang) => {
    setLangState(l);
    try { window.localStorage.setItem(STORAGE_KEY, l); } catch {}
  };
  // La page arrive en anglais puis passe dans la langue gardée : le texte change de hauteur, donc
  // une ancre de l'adresse (`/tour#proof`) est rejointe une seconde fois après ce passage.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id) return;
    const again = window.requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
    return () => window.cancelAnimationFrame(again);
  }, [lang]);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);
  return <LangContext.Provider value={{ lang, setLang }}>{children}</LangContext.Provider>;
}

export function useLang() {
  const { lang, setLang } = useContext(LangContext);
  const en = lang === "en";
  return {
    lang,
    setLang,
    en,
    ar: lang === "ar",
    t: (enText: string, arText: string) => (en ? enText : arText),
  };
}
