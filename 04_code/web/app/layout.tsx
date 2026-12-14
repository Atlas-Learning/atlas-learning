import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans, IBM_Plex_Sans_Arabic, Rubik } from "next/font/google";
import { LanguageProvider } from "@/components/LanguageProvider";
import { ConfirmProvider } from "@/components/ConfirmDialog";
import "katex/dist/katex.min.css";
// Jetons du design system (variables CSS), puis les styles de l'app qui s'appuient dessus.
import "@/design-system/tokens.css";
import "./globals.css";

// Paire bilingue cohérente Latin/Arabe (Brief §5) : hauteurs d'x et dessin alignés.
const plexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex-sans",
  display: "swap",
});

const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex-ar",
  display: "swap",
});

// Design system : Rubik pour les titres de l'univers élève, Plex Mono pour les codes.
// Police variable, sans liste de graisses : avec une liste, Google Fonts renvoie des adresses
// sans extension que next/font 14 ne sait pas lire.
const rubik = Rubik({
  subsets: ["latin", "arabic"],
  variable: "--font-rubik",
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Atlas Learning",
  description: "Continuous, skill-by-skill mastery measurement for K-12 — GCC.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" dir="ltr" className={`${plexSans.variable} ${plexArabic.variable} ${rubik.variable} ${plexMono.variable}`}>
      <body>
        <LanguageProvider><ConfirmProvider>{children}</ConfirmProvider></LanguageProvider>
      </body>
    </html>
  );
}
