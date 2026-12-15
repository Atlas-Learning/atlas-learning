import type { Metadata } from "next";
import { LanguageProvider } from "@/components/LanguageProvider";
import { ConfirmProvider } from "@/components/ConfirmDialog";
import "katex/dist/katex.min.css";
// Jetons du design system (variables CSS), puis les styles de l'app qui s'appuient dessus.
import "@/design-system/tokens.css";
// Polices servies par l'app (public/fonts) : aucun appel à Google Fonts, ni au build ni chez l'utilisateur.
import "./fonts.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Atlas Learning",
  description: "Continuous, skill-by-skill mastery measurement for K-12 — GCC.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" dir="ltr">
      <body>
        <LanguageProvider><ConfirmProvider>{children}</ConfirmProvider></LanguageProvider>
      </body>
    </html>
  );
}
