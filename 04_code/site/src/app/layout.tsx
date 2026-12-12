import type { Metadata } from "next";
import "./globals.css";

const TITLE = "Atlas Learning — Proof of learning for K-12 schools in the GCC";
const DESCRIPTION =
  "Atlas Learning is a bilingual Arabic–English platform for K-12 schools in the GCC that continuously measures each student's mastery, skill by skill, and shows teachers exactly where to focus — so schools can prove real progress to families and regulators.";

export const metadata: Metadata = {
  metadataBase: new URL("https://atlaslearning.ae"),
  alternates: { canonical: "/" },
  title: TITLE,
  description: DESCRIPTION,
  keywords:
    "mastery learning platform GCC, student progress tracking UAE, bilingual Arabic English learning K-12, formative assessment Dubai, proof of learning schools, KHDA ADEK MoE learning platform, skill-level mastery, Saudi Arabia edtech",
  openGraph: {
    title: TITLE,
    description:
      "A bilingual Arabic–English platform that continuously measures each student's mastery, skill by skill, and shows teachers exactly where to focus.",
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
      mainEntity: [
        {
          "@type": "Question",
          name: "What is Atlas Learning?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Atlas Learning is a bilingual Arabic–English platform for K-12 schools in the GCC that continuously measures each student's mastery, skill by skill, and shows teachers exactly where to focus.",
          },
        },
        {
          "@type": "Question",
          name: "Which schools is Atlas for?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Atlas is built for K-12 schools in the GCC — private and international schools in the UAE and Saudi Arabia, and the education authorities that oversee them, including KHDA, ADEK and the Ministry of Education.",
          },
        },
        {
          "@type": "Question",
          name: "Does Atlas work in Arabic?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Yes. Atlas is right-to-left native: the interface, student experience and reporting are bilingual by design, and Arabic learning content is expanding as the platform grows.",
          },
        },
        {
          "@type": "Question",
          name: "How does Atlas measure mastery?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Atlas breaks each subject into individual skills and continuously estimates how well a student has mastered each one from their everyday work, rather than from a single end-of-term exam. Every estimate stays under teacher oversight.",
          },
        },
        {
          "@type": "Question",
          name: "Is Atlas aligned to our curriculum?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Atlas maps skills to the curriculum frameworks your school already teaches, so its mastery data lines up with your own scope and sequence and your reporting to regulators.",
          },
        },
        {
          "@type": "Question",
          name: "How is student data protected?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Student data is handled on a least-access basis and used only to support learning. We are building toward UAE and KSA PDPL alignment and independent security review, and we publish certifications only once they are earned.",
          },
        },
        {
          "@type": "Question",
          name: "How do we get started?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Start with a live demo or a classroom pilot. Reach us directly at contact@atlaslearning.ae — no form required.",
          },
        },
      ],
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
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500&display=swap"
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
