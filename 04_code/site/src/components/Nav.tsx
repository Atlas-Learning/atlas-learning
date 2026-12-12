"use client";

import type { CSSProperties } from "react";
import { ARABIC, DEMO_MAILTO, MONO, appLoginUrl } from "@/lib/config";
import { useLang } from "@/lib/i18n";

function pill(on: boolean, ar: boolean): CSSProperties {
  return {
    fontFamily: ar ? ARABIC : MONO,
    fontSize: ar ? 13 : 12,
    fontWeight: 600,
    letterSpacing: ar ? 0 : ".5px",
    padding: "5px 12px",
    border: "none",
    borderRadius: 7,
    cursor: "pointer",
    transition: "background .15s, color .15s",
    background: on ? "#0E353B" : "transparent",
    color: on ? "#F5F1E8" : "#8A8474",
  };
}

const links = [
  { href: "#product", en: "How it works", ar: "كيف تعمل المنصة" },
  { href: "#why", en: "Why Atlas", ar: "ما يميّز أطلس" },
  { href: "#trust", en: "Trust", ar: "الثقة والخصوصية" },
  { href: "#about", en: "About", ar: "نبذة عنا" },
  { href: "#faq", en: "FAQ", ar: "الأسئلة الشائعة" },
];

export default function Nav() {
  const { lang, setLang, ar, t } = useLang();
  const arFont = ar ? { fontFamily: ARABIC } : undefined;

  return (
    <header
      style={{
        position: "sticky",
        top: 0,
        zIndex: 50,
        background: "rgba(251,250,246,.82)",
        backdropFilter: "blur(12px)",
        WebkitBackdropFilter: "blur(12px)",
        borderBottom: "1px solid #E7E2D6",
      }}
    >
      <nav className="nav-bar">
        <a href="#top" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none" }}>
          <span
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
              background: "#0E353B",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flex: "none",
            }}
          >
            <span style={{ width: 11, height: 11, border: "2px solid var(--accent)", borderRadius: "50%" }} />
          </span>
          <span style={{ fontWeight: 700, fontSize: 17, letterSpacing: "-.01em", color: "#0E353B" }}>
            Atlas<span style={{ color: "var(--accent)" }}>.</span>
          </span>
          {ar && (
            <span
              style={{
                fontFamily: ARABIC,
                fontSize: 15,
                color: "#A39D8C",
                fontWeight: 500,
                paddingInlineStart: 2,
              }}
            >
              أطلس
            </span>
          )}
        </a>
        <span style={{ flex: 1 }} />
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "clamp(14px,2.4vw,26px)",
            flexWrap: "wrap",
            justifyContent: "flex-end",
          }}
        >
          {links.map((l) => (
            <a key={l.href} href={l.href} className="a-nav" style={arFont}>
              {ar ? l.ar : l.en}
            </a>
          ))}
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 2,
              background: "#F1EDE3",
              border: "1px solid #E5E0D3",
              borderRadius: 9,
              padding: 2,
            }}
          >
            <button type="button" onClick={() => setLang("en")} style={pill(lang === "en", false)}>
              EN
            </button>
            <button type="button" onClick={() => setLang("ar")} style={pill(lang === "ar", true)}>
              عربي
            </button>
          </div>
          <a href={appLoginUrl(lang)} className="a-btn-signin" style={arFont}>
            {t("Sign in", "تسجيل الدخول")}
          </a>
          <a href={DEMO_MAILTO} className="a-btn-accent" style={arFont}>
            {t("Book a demo", "طلب عرض")}
          </a>
        </div>
      </nav>
    </header>
  );
}
