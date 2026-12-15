// K4 · Liste d'élèves collée ou déposée en CSV : tout se passe dans le navigateur.
// Le nom de famille est retiré ICI, avant tout envoi : le serveur ne reçoit qu'un prénom, plus
// une initiale quand deux élèves du groupe portent le même prénom.

export interface RosterEntry {
  /** Ce qui part au serveur : « Amira », ou « Sara A. ». */
  name: string;
  /** Vrai si une initiale a été ajoutée pour distinguer deux prénoms identiques. */
  initialed: boolean;
}
export interface Roster {
  entries: RosterEntry[];
  /** Lignes en double (même prénom, même nom) : une seule est gardée. */
  twice: string[];
  /** Prénoms identiques impossibles à distinguer (pas de nom, ou même initiale). */
  clash: string[];
  /** Entrées illisibles (chiffres, signes) : écartées et montrées. */
  skipped: string[];
}

const WORD = /^[\p{L}]+(?:[-'’][\p{L}]+)*$/u;
const HEADER = /^(first ?name|given ?name|name|student|pr[ée]nom|nom|الاسم|الاسم الأول|اسم الطالب)$/i;

const fold = (s: string) => s.toLocaleLowerCase();

/** Découpe un texte collé (une ligne ou une virgule par élève) ou un CSV (première colonne utile). */
export function splitRoster(text: string, csv = false): string[] {
  const lines = text.replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean);
  if (!csv) return lines.flatMap((l) => l.split(/[,;،]/)).map((x) => x.trim()).filter(Boolean);
  const rows = lines.map((l) => l.split(/[,;\t]/).map((c) => c.trim().replace(/^"|"$/g, "")));
  if (rows.length === 0) return [];
  // Colonne du prénom : celle dont l'en-tête le dit, sinon la première.
  const head = rows[0].map((c) => fold(c));
  let col = head.findIndex((c) => /first|given|pr[ée]nom|الأول/.test(c));
  const hasHeader = rows[0].some((c) => HEADER.test(c)) || col >= 0;
  if (col < 0) col = 0;
  // Colonne du nom de famille, si elle existe : elle ne sert qu'à l'initiale.
  const last = head.findIndex((c) => /last|family|surname|^nom$|العائلة/.test(c));
  return (hasHeader ? rows.slice(1) : rows)
    .map((r) => [r[col] ?? "", last >= 0 && last !== col ? r[last] ?? "" : ""].join(" ").trim())
    .filter(Boolean);
}

export function buildRoster(raw: string[], existing: string[] = []): Roster {
  const twice: string[] = [], skipped: string[] = [];
  const seenFull = new Set<string>();
  const people: { first: string; initial: string }[] = [];
  for (const line of raw) {
    const words = line.split(/\s+/).filter(Boolean);
    const first = words[0] ?? "";
    if (!WORD.test(first) || first.length > 40) { skipped.push(line); continue; }
    const full = fold(words.join(" "));
    if (seenFull.has(full)) { twice.push(first); continue; }
    seenFull.add(full);
    // L'initiale vient du dernier mot (« Fatima Al Nuaimi » → N). Une initiale déjà écrite est gardée.
    const tail = words.length > 1 ? words[words.length - 1].replace(/\.$/, "") : "";
    const initial = /^\p{L}/u.test(tail) ? Array.from(tail)[0].toLocaleUpperCase() : "";
    people.push({ first, initial });
  }
  const taken = new Set(existing.map(fold));
  const count = new Map<string, number>();
  people.forEach((p) => count.set(fold(p.first), (count.get(fold(p.first)) ?? 0) + 1));
  const entries: RosterEntry[] = [], clash: string[] = [];
  for (const p of people) {
    const shared = (count.get(fold(p.first)) ?? 0) > 1 || taken.has(fold(p.first));
    const name = shared && p.initial ? `${p.first} ${p.initial}.` : p.first;
    if (taken.has(fold(name))) { clash.push(name); continue; }
    taken.add(fold(name));
    entries.push({ name, initialed: shared && !!p.initial });
  }
  return { entries, twice, clash, skipped };
}
