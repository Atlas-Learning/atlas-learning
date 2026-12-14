"use client";

import Link from "next/link";
import { Icon } from "@/components/ds/Icon";

const CLS = "inline-flex min-h-[44px] items-center gap-1.5 font-semibold text-action hover:underline";

/** Lien de retour « ‹ Parent » (le chevron se miroite en arabe). Avec `onClick`, c'est un bouton
 * (retour dans la même page, ex. « See more » côté parent). */
export function BackLink({ href, onClick, children }: { href?: string; onClick?: () => void; children: React.ReactNode }) {
  const chevron = <Icon name="chevron-left" size={16} />;
  if (onClick) {
    return <button type="button" onClick={onClick} className={CLS}>{chevron}{children}</button>;
  }
  return <Link href={href ?? "/"} className={CLS}>{chevron}{children}</Link>;
}
