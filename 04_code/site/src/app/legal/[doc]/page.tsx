import type { Metadata } from "next";
import { LEGAL_DOCS, type LegalDocKey } from "@/content/legal";
import LegalClient from "./client";

const TITLES: Record<LegalDocKey, string> = { terms: "Terms of use", sales: "Terms of sale", privacy: "Privacy notice", notice: "Legal notice" };

// Export statique : une page par texte (L5).
export function generateStaticParams() {
  return LEGAL_DOCS.map((doc) => ({ doc }));
}

export async function generateMetadata({ params }: { params: Promise<{ doc: string }> }): Promise<Metadata> {
  const { doc } = await params;
  return { title: `${TITLES[doc as LegalDocKey] ?? "Legal"} — Atlas Learning`, alternates: { canonical: `/legal/${doc}` } };
}

export default async function LegalPage({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  return <LegalClient doc={doc as LegalDocKey} />;
}
