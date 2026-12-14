"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { Button } from "@/components/ui";

/** Confirmation dans la page (retours test 2, 2026-12-13) : remplace `window.confirm`, qui gèle
 * la page, ne suit ni la langue ni le sens de lecture, et que certains navigateurs bloquent.
 * `const confirm = useConfirm(); if (!(await confirm({ body }))) return;` */
// safeDefault : l'option sans risque (annuler) est le bouton principal (retours test 3)
export type ConfirmOptions = { title?: string; body: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean; safeDefault?: boolean };
type Pending = ConfirmOptions & { resolve: (ok: boolean) => void };

const Ctx = createContext<((o: ConfirmOptions) => Promise<boolean>) | null>(null);

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const { t } = useLang();
  const [pending, setPending] = useState<Pending | null>(null);
  const okRef = useRef<HTMLButtonElement>(null);
  const confirm = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => setPending({ ...o, resolve })), []);
  const done = useCallback((ok: boolean) => { setPending((p) => { p?.resolve(ok); return null; }); }, []);

  useEffect(() => {
    if (!pending) return;
    okRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") done(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pending, done]);

  return (
    <Ctx.Provider value={confirm}>
      {children}
      {pending && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-night/45 p-4 sm:items-center" onClick={() => done(false)}>
          {/* Dialogue du design system : titre en Rubik, annulation à côté, action pleine ; l'action
              irréversible prend la couleur danger (jamais une lacune). */}
          <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-body"
            className="at-rise flex w-full max-w-[460px] flex-col gap-2.5 rounded-3xl bg-surface p-6 shadow-[0_12px_32px_rgba(14,29,56,0.18)]" onClick={(e) => e.stopPropagation()}>
            <h2 id="confirm-title" className="font-display text-[22px] font-bold leading-7 text-ink">{pending.title ?? t("confirm.title")}</h2>
            <p id="confirm-body" className="text-sand-700">{pending.body}</p>
            <div className="flex flex-wrap justify-end gap-3 pt-2.5">
              {pending.safeDefault || pending.danger ? (
                <>
                  <Button variant={pending.danger ? "danger-text" : "secondary"} data-confirm="ok" onClick={() => done(true)}>{pending.confirmLabel ?? t("confirm.ok")}</Button>
                  <Button ref={okRef} onClick={() => done(false)}>{pending.cancelLabel ?? (pending.danger ? t("dialog.keep") : t("common.cancel"))}</Button>
                </>
              ) : (
                <>
                  <Button variant="secondary" onClick={() => done(false)}>{pending.cancelLabel ?? t("common.cancel")}</Button>
                  <Button ref={okRef} data-confirm="ok" variant={pending.danger ? "danger" : "primary"} onClick={() => done(true)}>{pending.confirmLabel ?? t("confirm.ok")}</Button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </Ctx.Provider>
  );
}

export function useConfirm(): (o: ConfirmOptions) => Promise<boolean> {
  const c = useContext(Ctx);
  if (!c) throw new Error("useConfirm must be used within ConfirmProvider");
  return c;
}
