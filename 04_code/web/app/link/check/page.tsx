"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { Button, Loading } from "@/components/ui";
import { BackLink } from "@/components/BackLink";
import { AuthNotice, ParentFrame, QUIET_LINK } from "@/components/access/AuthFrame";
import { CodeBoxes } from "@/components/access/CodeBoxes";
import { Inline } from "@/components/atlas/kit";
import { api, ApiError, setToken } from "@/lib/api";
import { pendingLink, signupTicket, type PendingLink } from "@/lib/emailLink";
import { fill, type DictKey } from "@/lib/i18n";

const RESEND_AFTER_S = 45;
type CodeError = "invalid" | "expired" | "attempts" | "used" | "other_account";

/**
 * A2 · Vérifiez votre boîte (maquette `b2c/A2VerifiezVotreBoite`, états `AEtats`) : le lien s'ouvre
 * sur l'appareil qui lit le courrier ; ici, on tape le code à 6 chiffres du même e-mail.
 */
export default function CheckInboxPage() {
  const router = useRouter();
  const { t, lang } = useLang();
  const [pending, setPending] = useState<PendingLink | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CodeError | null>(null);
  const [notice, setNotice] = useState<DictKey | null>(null);
  const [left, setLeft] = useState(RESEND_AFTER_S);

  useEffect(() => {
    const p = pendingLink.get();
    if (!p) { router.replace("/login"); return; }
    setPending(p);
  }, [router]);

  useEffect(() => {
    if (!pending) return;
    const tick = () => setLeft(Math.max(0, RESEND_AFTER_S - Math.floor((Date.now() - pending.sentAt) / 1000)));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [pending]);

  if (!pending) return <ParentFrame><Loading label={t("common.loading")} /></ParentFrame>;
  const back = pending.intent === "signup" ? "/signup" : "/link";

  const submit = async (value = code) => {
    if (value.length !== 6 || busy) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const r = await api.emailConfirm({ challenge_id: pending.id, code: value });
      pendingLink.clear();
      if (r.needs_signup) {
        signupTicket.set({ ticket: r.ticket, email: r.email });
        router.replace("/signup?ticket=1");
      } else {
        setToken(r.token, r.sid);
        window.location.href = "/";
      }
    } catch (e) {
      setBusy(false);
      setCode("");
      const reason = e instanceof ApiError ? e.reason : null;
      setError(reason === "expired" || reason === "attempts" || reason === "used" || reason === "other_account" ? reason : "invalid");
    }
  };

  const resend = async () => {
    setBusy(true); setError(null); setNotice(null);
    try {
      const r = await api.emailStart({ email: pending.email, intent: pending.intent, accepted_version: pending.accepted, lang });
      const next = { ...pending, id: r.challenge_id, sentAt: Date.now() };
      pendingLink.set(next);
      setPending(next);
      setCode("");
      setNotice("ind.check.resent");
    } catch (e) {
      setNotice(e instanceof ApiError && e.status === 429 ? "ind.link.err.rate" : "ind.link.err.send");
    } finally {
      setBusy(false);
    }
  };

  const mmss = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  const dead = error === "expired" || error === "attempts" || error === "used";
  return (
    <ParentFrame>
      <BackLink href={back}>{t("ind.legal.back")}</BackLink>
      <h1 className="text-balance font-display text-[28px] font-bold leading-[34px]">{t("ind.check.title")}</h1>
      <p>
        {t("ind.check.sent").split("{email}").map((part, i) => (
          <span key={i}>{i > 0 && <bdi dir="ltr" className="inline-block max-w-full font-semibold [overflow-wrap:anywhere]">{pending.email}</bdi>}{part}</span>
        ))}
      </p>
      <p className="text-ink-muted">{t("ind.check.how")}</p>

      {error === "other_account" ? (
        <AuthNotice action={<Link href="/login" className={QUIET_LINK}>{t("ind.link.back")}</Link>}>{t("ind.other_account")}</AuthNotice>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <p className="font-semibold text-ink">{t("ind.check.code")}</p>
            <CodeBoxes value={code} onChange={(v) => { setCode(v); setError(null); }} label={t("ind.check.code")}
              invalid={error === "invalid"} autoFocus onComplete={submit} />
            {error && <p role="alert" className="text-ink">{t(`ind.check.err.${error}` as DictKey)}</p>}
          </div>
          {dead
            ? <Button disabled={busy} onClick={resend} className="w-full !min-h-[52px]">{t("ind.check.new")}</Button>
            : <Button disabled={busy || code.length !== 6} onClick={() => submit()} className="w-full !min-h-[52px]">{t("ind.check.continue")}</Button>}
        </>
      )}
      {notice && <Inline tone={notice === "ind.check.resent" ? "ok" : "error"}>{t(notice)}</Inline>}

      <div className="flex flex-col border-t border-line pt-3">
        {left > 0
          ? <p className="flex min-h-[44px] items-center text-ink-muted">{fill(t("ind.check.resend.in"), { t: mmss })}</p>
          : !dead && <button type="button" disabled={busy} onClick={resend} className={QUIET_LINK}>{t("ind.check.resend")}</button>}
        <Link href={back} className={QUIET_LINK}>{t("ind.check.change")}</Link>
      </div>
      <p className="text-sm text-ink-muted">{t("ind.check.note")}</p>
    </ParentFrame>
  );
}
