"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { DEFAULT_LANG } from "./config";

export type Lang = "en" | "ar";

const LangContext = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({
  lang: DEFAULT_LANG,
  setLang: () => {},
});

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(DEFAULT_LANG);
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
