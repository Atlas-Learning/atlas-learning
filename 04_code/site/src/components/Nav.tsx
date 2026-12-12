"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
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

// Barre du site. Ordinateur : tout sur une ligne. Téléphone (< 900 px), et arabe de 900 à 1149 px
// où les libellés ne tiennent pas : logo, « Book a demo » et un bouton menu qui ouvre un panneau
// (sections, langue, « Sign in »). Règles de largeur : globals.css, « nav ».
export default function Nav() {
  const { lang, setLang, ar, t } = useLang();
  const arFont = ar ? { fontFamily: ARABIC } : undefined;
  const [open, setOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const burgerRef = useRef<HTMLButtonElement>(null);

  // Fermeture : Échap (le focus revient au bouton), clic hors de l'en-tête, passage en largeur
  // ordinateur (le panneau n'y a plus de sens).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        burgerRef.current?.focus();
      }
    };
    const onPointer = (e: PointerEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onResize = () => {
      if (burgerRef.current && getComputedStyle(burgerRef.current).display === "none") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  const langSwitch = (
    <div
      role="group"
      aria-label={t("Language", "اللغة")}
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
      <button type="button" lang="en" aria-pressed={lang === "en"} onClick={() => setLang("en")} style={pill(lang === "en", false)}>
        EN
      </button>
      <button type="button" lang="ar" aria-pressed={lang === "ar"} onClick={() => setLang("ar")} style={pill(lang === "ar", true)}>
        عربي
      </button>
    </div>
  );

  return (
    <header
      ref={headerRef}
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
      <nav className="nav-bar" aria-label={t("Main", "الرئيسية")}>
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
          {/* dir="ltr" : en arabe, sans lui, le point final passe devant (« .Atlas ») */}
          <span dir="ltr" style={{ fontWeight: 700, fontSize: 17, letterSpacing: "-.01em", color: "#0E353B" }}>
            Atlas<span style={{ color: "var(--accent)" }}>.</span>
          </span>
          {ar && (
            <span
              className="nav-logo-ar"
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
        <div className="nav-desktop">
          {links.map((l) => (
            <a key={l.href} href={l.href} className="a-nav" style={arFont}>
              {ar ? l.ar : l.en}
            </a>
          ))}
          {langSwitch}
          <a href={appLoginUrl(lang)} className="a-btn-signin" style={arFont}>
            {t("Sign in", "تسجيل الدخول")}
          </a>
        </div>
        <a href={DEMO_MAILTO} className="a-btn-accent nav-cta" style={arFont}>
          {t("Book a demo", "طلب عرض")}
        </a>
        <button
          ref={burgerRef}
          type="button"
          className="nav-burger"
          aria-expanded={open}
          aria-controls="nav-panel"
          aria-label={open ? t("Close menu", "إغلاق القائمة") : t("Open menu", "فتح القائمة")}
          onClick={() => setOpen((o) => !o)}
        >
          <span className="nav-burger-lines" data-open={open} aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
        </button>
      </nav>

      <div id="nav-panel" className="nav-panel" hidden={!open}>
        <ul className="nav-panel-links">
          {links.map((l) => (
            <li key={l.href}>
              <a href={l.href} className="nav-panel-link" style={arFont} onClick={() => setOpen(false)}>
                {ar ? l.ar : l.en}
              </a>
            </li>
          ))}
        </ul>
        <div className="nav-panel-actions">
          {langSwitch}
          <a href={appLoginUrl(lang)} className="a-btn-signin nav-panel-signin" style={arFont}>
            {t("Sign in", "تسجيل الدخول")}
          </a>
        </div>
      </div>
    </header>
  );
}
