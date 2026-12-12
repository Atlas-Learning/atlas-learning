"use client";

import type { CSSProperties } from "react";
import { ACCENT, SANS } from "@/lib/config";
import { LangProvider } from "@/lib/i18n";
import Progress from "@/components/Progress";
import Nav from "@/components/Nav";
import Hero from "@/components/Hero";
import ProblemSolution from "@/components/ProblemSolution";
import HowItWorks from "@/components/HowItWorks";
import Why from "@/components/Why";
import Trust from "@/components/Trust";
import About from "@/components/About";
import Faq from "@/components/Faq";
import Contact from "@/components/Contact";
import Footer from "@/components/Footer";

const wrapperStyle = {
  fontFamily: SANS,
  background: "#FBFAF6",
  color: "#2B2B24",
  WebkitFontSmoothing: "antialiased",
  "--accent": ACCENT,
} as CSSProperties;

export default function Page() {
  return (
    <LangProvider>
      <div style={wrapperStyle}>
        <Progress />
        <Nav />
        <Hero />
        <ProblemSolution />
        <HowItWorks />
        <Why />
        <Trust />
        <About />
        <Faq />
        <Contact />
        <Footer />
      </div>
    </LangProvider>
  );
}
