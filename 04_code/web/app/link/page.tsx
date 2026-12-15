"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { Button } from "@/components/ui";
import { AuthNotice, EmailField, ParentFrame, QUIET_LINK } from "@/components/access/AuthFrame";
import { Inline } from "@/components/atlas/kit";
import { api, ApiError } from "@/lib/api";
import { pendingLink } from "@/lib/emailLink";
import { fill, type DictKey } from "@/lib/i18n";

/**
 * A4 · « Get a link by e-mail » (K3) : l'enseignant individuel se connecte sans mot de passe. La
 * réponse est la même qu'un compte existe ou non ; la suite se joue après la preuve de l'adresse.
 */
export default function LinkPage() {
  const router = useRouter();
  const { t, lang } = useLang();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<DictKey | null>(null);
  const [school, setSchool] = useState<string | null>(null);

  const send = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setBusy(true); setError(null); setSchool(null);
    try {
      const r = await api.emailStart({ email, intent: "login", lang });
      pendingLink.set({ id: r.challenge_id, email: email.trim().toLowerCase(), intent: "login", sentAt: Date.now() });
      router.push("/link/check");
    } catch (e) {
      setBusy(false);
      const reason = e instanceof ApiError ? e.reason : null;
      if (reason === "school") setSchool(String((e as ApiError).data?.name ?? ""));
      else setError(reason === "invalid" ? "ind.link.err.invalid" : e instanceof ApiError && e.status === 429 ? "ind.link.err.rate" : "ind.link.err.send");
    }
  };

  return (
    <ParentFrame>
      <h1 className="pt-2 text-balance font-display text-[28px] font-bold leading-[34px]">{t("ind.link.title")}</h1>
      <p className="text-ink-muted">{t("ind.link.sub")}</p>
      {school !== null && (
        <AuthNotice action={<Link href="/login" className={QUIET_LINK}>{t("ind.signup.err.school.go")}</Link>}>
          {fill(t("ind.signup.err.school"), { name: school })}
        </AuthNotice>
      )}
      <form onSubmit={send} className="flex flex-col gap-4" noValidate>
        <EmailField label={t("ind.link.email")} value={email} onChange={setEmail} placeholder={t("ind.link.placeholder")} />
        {error && <Inline tone="error">{t(error)}</Inline>}
        <Button type="submit" disabled={busy || !email.trim()} className="w-full !min-h-[52px]">{t("ind.link.send")}</Button>
      </form>
      <div className="flex flex-col border-t border-line pt-3">
        <Link href="/login" className={QUIET_LINK}>{t("ind.link.back")}</Link>
      </div>
    </ParentFrame>
  );
}
