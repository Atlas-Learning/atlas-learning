"use client";

import type { CSSProperties, ReactNode } from "react";
import { C, SANS } from "@/lib/config";
import { LangProvider } from "@/lib/i18n";
import Nav from "./Nav";
import { Footer } from "./Sections";

const wrapperStyle: CSSProperties = {
  fontFamily: SANS, fontSize: 17, lineHeight: 1.55, background: C.ground, color: C.ink, WebkitFontSmoothing: "antialiased",
  minHeight: "100vh", display: "flex", flexDirection: "column",
};

/** Cadre commun des pages du site : langue, barre, pied de page. */
export default function Shell({ home, children }: { home?: boolean; children: ReactNode }) {
  return (
    <LangProvider>
      <div style={wrapperStyle}>
        <Nav home={!!home} />
        <main style={{ flex: 1 }}>{children}</main>
        <Footer />
      </div>
    </LangProvider>
  );
}
