"use client";

import Link from "next/link";

const CLS = "inline-flex min-h-[44px] items-center gap-2 text-[15px] font-semibold text-brand-600 hover:underline";

/** Lien de retour « ‹ Parent » (le chevron se miroite en arabe). Avec `onClick`, c'est un bouton
 * (retour dans la même page, ex. « See more » côté parent). */
export function BackLink({ href, onClick, children }: { href?: string; onClick?: () => void; children: React.ReactNode }) {
  const chevron = (
    <svg className="rtl-flip" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M15 6l-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
  if (onClick) {
    return <button type="button" onClick={onClick} className={CLS}>{chevron}{children}</button>;
  }
  return <Link href={href ?? "/"} className={CLS}>{chevron}{children}</Link>;
}
