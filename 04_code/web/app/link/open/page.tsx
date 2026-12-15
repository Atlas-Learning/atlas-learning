"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { Button, Loading, buttonClass } from "@/components/ui";
import { AuthNotice, ParentFrame, QUIET_LINK } from "@/components/access/AuthFrame";
import { api, ApiError, setToken } from "@/lib/api";
import { signupTicket } from "@/lib/emailLink";

type State = "loading" | "ready" | "expired" | "used" | "invalid" | "other_account";

/**
 * A3 · Ouvrir Atlas (maquette `b2c/A3OuvrirAtlas`) : la page ouverte par le lien de l'e-mail. Le
 * lien seul ne connecte pas : il faut ce clic. Un filtre de messagerie qui suit le lien n'atteint
 * que cette page, et les secrets du lien restent dans le fragment de l'adresse.
 */
export default function OpenLinkPage() {
  const router = useRouter();
  const { t } = useLang();
  const [state, setState] = useState<State>("loading");
  const [email, setEmail] = useState("");
  const [link, setLink] = useState<{ c: string; t: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const fail = (e: unknown): State => {
    const reason = e instanceof ApiError ? e.reason : null;
    return reason === "expired" || reason === "used" || reason === "other_account" ? reason : "invalid";
  };

  useEffect(() => {
    const frag = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const c = frag.get("c"), tok = frag.get("t");
    if (!c || !tok) { setState("invalid"); return; }
    setLink({ c, t: tok });
    api.emailPeek(c, tok).then((r) => { setEmail(r.email); setState("ready"); }).catch((e) => setState(fail(e)));
  }, []);

  const open = async () => {
    if (!link) return;
    setBusy(true);
    try {
      const r = await api.emailConfirm({ challenge_id: link.c, token: link.t });
      if (r.needs_signup) {
        signupTicket.set({ ticket: r.ticket, email: r.email });
        router.replace("/signup?ticket=1");
      } else {
        setToken(r.token, r.sid);
        window.location.href = "/";
      }
    } catch (e) {
      setBusy(false);
      setState(fail(e));
    }
  };

  return (
    <ParentFrame>
      {state === "loading" && <Loading label={t("common.loading")} />}
      {state === "ready" && (
        <>
          <h1 className="pt-2 text-balance font-display text-[28px] font-bold leading-[34px]">{t("ind.open.title")}</h1>
          <p>
            {t("ind.open.as").split("{email}").map((part, i) => (
              <span key={i}>{i > 0 && <bdi dir="ltr" className="inline-block max-w-full font-semibold [overflow-wrap:anywhere]">{email}</bdi>}{part}</span>
            ))}
          </p>
          <Button disabled={busy} onClick={open} className="w-full !min-h-[56px]">{t("ind.open.title")}</Button>
          <p className="text-sm text-ink-muted">{t("ind.open.note")}</p>
        </>
      )}
      {(state === "expired" || state === "invalid") && (
        <>
          <h1 className="pt-2 text-balance font-display text-[28px] font-bold leading-[34px]">{t("ind.open.expired.title")}</h1>
          <AuthNotice>{t("ind.open.expired")}</AuthNotice>
          <Link href="/link" className={buttonClass("primary", "w-full !min-h-[52px]")}>{t("ind.open.new")}</Link>
        </>
      )}
      {state === "used" && (
        <>
          <h1 className="pt-2 text-balance font-display text-[28px] font-bold leading-[34px]">{t("ind.open.used.title")}</h1>
          <AuthNotice>{t("ind.open.used")}</AuthNotice>
          <Link href="/link" className={QUIET_LINK}>{t("ind.open.new")}</Link>
        </>
      )}
      {state === "other_account" && (
        <AuthNotice action={<Link href="/login" className={QUIET_LINK}>{t("ind.link.back")}</Link>}>{t("ind.other_account")}</AuthNotice>
      )}
    </ParentFrame>
  );
}
