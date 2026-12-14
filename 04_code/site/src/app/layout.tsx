import type { Metadata } from "next";
import "./globals.css";
import { FAQS } from "@/lib/faq";

const TITLE = "Atlas Learning — Proof of learning for K-12 schools in the GCC";
const DESCRIPTION =
  "Atlas Learning measures what each student has mastered, skill by skill, in English and Arabic. Teachers see what to teach next, leadership sees the before and after. School pilots, and a free class for individual teachers.";

export const metadata: Metadata = {
  metadataBase: new URL("https://atlaslearning.ae"),
  alternates: { canonical: "/" },
  title: TITLE,
  description: DESCRIPTION,
  keywords:
    "mastery learning platform GCC, student progress tracking UAE, bilingual Arabic English learning K-12, formative assessment Dubai, proof of learning schools, KHDA ADEK MoE learning platform, skill-level mastery, Saudi Arabia edtech",
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    type: "website",
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://atlaslearning.ae/#organization",
      name: "Atlas Learning",
      alternateName: "أطلس للتعلّم",
      url: "https://atlaslearning.ae",
      email: "contact@atlaslearning.ae",
      description:
        "Atlas Learning is a bilingual Arabic–English mastery platform for K-12 schools across the GCC. It continuously measures each student's mastery, skill by skill, and shows teachers exactly where to focus.",
      areaServed: ["United Arab Emirates", "Saudi Arabia", "GCC"],
      knowsLanguage: ["en", "ar"],
      founder: [
        {
          "@type": "Person",
          name: "Nassim Boughazi",
          sameAs: "https://www.linkedin.com/in/nassimboughazi/",
        },
        {
          "@type": "Person",
          name: "Yasmine Al Bydeoi",
          sameAs: "https://www.linkedin.com/in/yasmine-al-bydeoi-b159ab213/",
        },
      ],
    },
    {
      "@type": "WebSite",
      "@id": "https://atlaslearning.ae/#website",
      url: "https://atlaslearning.ae",
      name: "Atlas Learning",
      inLanguage: ["en", "ar"],
      publisher: { "@id": "https://atlaslearning.ae/#organization" },
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQS.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a.join(" ") },
      })),
    },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Rubik:wght@500;600;700&family=IBM+Plex+Sans:wght@400;500;600;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
