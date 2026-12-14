"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { Button, cx } from "@/components/ui";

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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-sand-900/40 p-4" onClick={() => done(false)}>
          <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-body"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h2 id="confirm-title" className="text-lg font-semibold text-sand-800">{pending.title ?? t("confirm.title")}</h2>
            <p id="confirm-body" className="mt-2 text-[15px] leading-relaxed text-sand-600">{pending.body}</p>
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              {pending.safeDefault ? (
                <>
                  <Button variant="secondary" data-confirm="ok" onClick={() => done(true)}>{pending.confirmLabel ?? t("confirm.ok")}</Button>
                  <Button ref={okRef} onClick={() => done(false)}>{pending.cancelLabel ?? t("common.cancel")}</Button>
                </>
              ) : (
                <>
                  <Button variant="secondary" onClick={() => done(false)}>{pending.cancelLabel ?? t("common.cancel")}</Button>
                  <Button ref={okRef} data-confirm="ok" onClick={() => done(true)}
                    className={cx(pending.danger && "bg-sand-800 hover:bg-sand-900")}>{pending.confirmLabel ?? t("confirm.ok")}</Button>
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
