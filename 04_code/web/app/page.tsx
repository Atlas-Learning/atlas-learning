"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { FullPageLoading } from "@/components/access/AuthFrame";
import { api, ApiError, clearToken, getToken } from "@/lib/api";
import type { Me } from "@/lib/types";

/** Référence d'une demande d'assistant gardée le temps de la connexion (`/connect/authorize`). */
const CONNECT_KEY = "atlas.connect";

// Route d'accueil : redirige chaque rôle vers son écran principal.
function landingFor(me: Me): string {
  const r = new Set(me.roles);
  if (r.has("super_admin")) return "/super"; // F2 : le super admin choisit matière → école → classe
  if (me.individual && me.needs_setup) return "/welcome";   // K2 : l'enseignant individuel installe sa classe
  // K11 : son école a rejoint Atlas : proposé une fois à l'arrivée, puis dans « Mon compte »
  if (me.individual && me.school_offer && !me.school_offer.seen) return "/account/link";
  if (r.has("teacher") && me.classrooms[0]) return `/teacher/${me.classrooms[0].id}/week`;
  if ((r.has("ped_admin") || r.has("super_admin")) && me.schools[0]) return `/admin/${me.schools[0].id}`;
  if (r.has("dept_lead") && me.department_scopes[0]) return `/department/${me.department_scopes[0].school_id}`;
  if (r.has("group_admin") && me.organizations[0]) return `/group/${me.organizations[0].id}`;
  if (r.has("it_admin")) return "/it";
  if (r.has("content_reviewer") || r.has("super_admin")) return "/ops/review"; // staff Atlas global (banque)
  if (r.has("linguist")) return "/linguist"; // staff Atlas global (relecture AR)
  if (r.has("student") && me.own_student_id) return "/student";
  if (r.has("parent") && me.child_student_ids[0]) return `/parent/${me.child_student_ids[0]}`;
  // Phase M (M2) : connecté, mais rien n'est encore rattaché au compte (enseignant sans classe…)
  return "/waiting";
}

export default function Home() {
  const router = useRouter();

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    // J1 : venu de l'écran d'accord d'un assistant sans être connecté, on y retourne après la connexion.
    let pendingRequest: string | null = null;
    // La référence est retirée par l'écran d'accord lui-même, une fois affiché : pas ici, où
    // l'effet peut tourner deux fois (mode strict) et perdrait le retour.
    try { pendingRequest = window.sessionStorage.getItem(CONNECT_KEY); } catch { /* stockage indisponible */ }
    if (pendingRequest && /^[A-Za-z0-9_-]{20,90}$/.test(pendingRequest)) {
      router.replace(`/connect/authorize?request=${pendingRequest}`);
      return;
    }
    api
      .me()
      .then((me) => router.replace(landingFor(me)))
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) clearToken();
        router.replace("/login");
      });
  }, [router]);

  return <FullPageLoading />;
}
