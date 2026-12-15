// K3 : demande de lien en cours, gardée dans l'onglet le temps de taper le code (écran A2), et
// billet d'inscription quand une adresse prouvée n'a pas encore de compte. Rien de secret ici :
// ni le lien ni le code ne passent par le navigateur qui a fait la demande.
export type PendingLink = { id: string; email: string; intent: "signup" | "login"; sentAt: number; accepted?: string };

const PENDING = "atlas.link.pending";
const TICKET = "atlas.signup.ticket";

function read<T>(key: string): T | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export const pendingLink = {
  get: () => read<PendingLink>(PENDING),
  set: (p: PendingLink) => window.sessionStorage.setItem(PENDING, JSON.stringify(p)),
  clear: () => window.sessionStorage.removeItem(PENDING),
};

export const signupTicket = {
  get: () => read<{ ticket: string; email: string }>(TICKET),
  set: (t: { ticket: string; email: string }) => window.sessionStorage.setItem(TICKET, JSON.stringify(t)),
  clear: () => window.sessionStorage.removeItem(TICKET),
};
