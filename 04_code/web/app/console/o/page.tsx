"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** URL sans identifiant (retours test 2 : /admin tombait sur une 404) : l'accueil du compte. */
export default function Index() {
  const router = useRouter();
  useEffect(() => { router.replace("/"); }, [router]);
  return null;
}
