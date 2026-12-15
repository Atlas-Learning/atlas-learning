"use client";

import Shell from "@/components/Shell";
import { LegalView } from "@/components/Legal";
import type { LegalDocKey } from "@/content/legal";

export default function LegalClient({ doc }: { doc: LegalDocKey }) {
  return <Shell><LegalView doc={doc} /></Shell>;
}
