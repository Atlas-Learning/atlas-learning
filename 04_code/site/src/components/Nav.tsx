"use client";

import { useState } from "react";
import { C, DEMO_URL, DISPLAY, appLoginUrl, appStudentUrl } from "@/lib/config";
import { useLang } from "@/lib/i18n";
import { Mark } from "./ui";

/** `home` : sur la page d'accueil, les sections sont des ancres ; ailleurs, des liens vers elle. */
export default function Nav({ home = true }: { home?: boolean }) {
  const { lang, setLang, en, t } = useLang();
  const [open, setOpen] = useState(false);
  const at = home ? "" : "/";
  const links = [
    { href: at + "#schools", label: t("For schools", "للمدارس") },
    { href: at + "#how", label: t("How it works", "كيف يعمل") },
    { href: at + "#teachers", label: t("For teachers", "للمعلّمين") },
    { href: at + "#privacy", label: t("Privacy", "الخصوصية") },
  ];
  // Le nom de l'autre langue s'écrit dans cette langue (et se lit dans son sens).
  const other = (
    <button type="button" className="nav-text" lang={en ? "ar" : "en"} onClick={() => setLang(en ? "ar" : "en")}>{en ? "العربية" : "English"}</button>
  );
  return (
    <header className="nav" onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
      <div className="wrap nav-bar">
        <a href={home ? "#top" : "/"} style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 44, textDecoration: "none", color: C.ink,
          fontFamily: DISPLAY, fontWeight: 600, fontSize: 18, marginInlineEnd: 14 }}>
          <Mark />{t("Atlas Learning", "أطلس للتعلّم")}
        </a>
        <nav className="nav-links" aria-label={t("Sections", "الأقسام")}>
          {links.map((l) => <a key={l.href} href={l.href}>{l.label}</a>)}
        </nav>
        <div className="nav-side">
          <a className="nav-text nav-signin nav-hide" href={appStudentUrl(lang)}>{t("I am a student", "أنا طالب")}</a>
          <span className="nav-hide">{other}</span>
          <a className="nav-text nav-signin nav-hide" href={appLoginUrl(lang)}>{t("Sign in", "تسجيل الدخول")}</a>
          <a className="btn btn-primary btn-sm" style={{ color: "#ffffff", marginInlineStart: 6 }} href={DEMO_URL}>
            <span className="only-wide">{t("Book a school demo", "احجز عرضًا لمدرستك")}</span>
            <span className="only-narrow">{t("Book a demo", "احجز عرضًا")}</span>
          </a>
          <button type="button" className="nav-burger" aria-expanded={open} aria-controls="nav-panel"
            aria-label={t("Menu", "القائمة")} onClick={() => setOpen(!open)}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
      </div>
      <div id="nav-panel" className={`nav-panel${open ? " open" : ""}`}>
        {links.map((l) => <a key={l.href} href={l.href} onClick={() => setOpen(false)}>{l.label}</a>)}
        <a href={appStudentUrl(lang)} style={{ color: C.action, fontWeight: 600 }}>{t("I am a student", "أنا طالب")}</a>
        <a href={appLoginUrl(lang)} style={{ color: C.action, fontWeight: 600 }}>{t("Sign in", "تسجيل الدخول")}</a>
        {other}
      </div>
    </header>
  );
}
