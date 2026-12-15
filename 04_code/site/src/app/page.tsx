"use client";

import Shell from "@/components/Shell";
import Faq from "@/components/Faq";
import { About, Audiences, FinalCta, Hero, Leadership, Loop, Pilot, Privacy, Teachers, TourTeaser } from "@/components/Sections";

// Page d'accueil (L1, maquette docs/refonte/maquettes/site/Landing.dc.html) : deux publics dès le haut.
export default function Page() {
  return (
    <Shell home>
      <Hero />
      <Audiences />
      <Loop />
      <Leadership />
      <Pilot />
      <TourTeaser />
      <Teachers />
      <Privacy />
      <About />
      <Faq />
      <FinalCta />
    </Shell>
  );
}
