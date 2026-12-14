"use client";

import type { CSSProperties } from "react";
import { C, SANS } from "@/lib/config";
import { LangProvider } from "@/lib/i18n";
import Nav from "@/components/Nav";
import Faq from "@/components/Faq";
import { About, Audiences, FinalCta, Footer, Hero, Leadership, Loop, Pilot, Privacy, Teachers } from "@/components/Sections";

const wrapperStyle: CSSProperties = {
  fontFamily: SANS, fontSize: 17, lineHeight: 1.55, background: C.ground, color: C.ink, WebkitFontSmoothing: "antialiased",
};

// Page d'accueil (L1, maquette docs/refonte/maquettes/site/Landing.dc.html) : deux publics dès le haut.
export default function Page() {
  return (
    <LangProvider>
      <div style={wrapperStyle}>
        <Nav />
        <main>
          <Hero />
          <Audiences />
          <Loop />
          <Leadership />
          <Pilot />
          <Teachers />
          <Privacy />
          <About />
          <Faq />
          <FinalCta />
        </main>
        <Footer />
      </div>
    </LangProvider>
  );
}
