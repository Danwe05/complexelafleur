import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { getAdminUser } from "./supabase/server";
import { serviceClient } from "./supabase/admin";

// Une seule vérification par requête (layout + page + actions partagent le résultat).
const cachedUser = cache(getAdminUser);

type AdminCheck = { status: "ok"; user: NonNullable<Awaited<ReturnType<typeof getAdminUser>>> } | { status: "anonymous" } | { status: "forbidden" } | { status: "error" };

const check = cache(async (): Promise<AdminCheck> => {
  const user = await cachedUser();
  if (!user) return { status: "anonymous" };
  try {
    const { data: row, error } = await serviceClient()
      .from("admins")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) {
      // Ex. clé service_role invalide ou table absente : ce n'est PAS « pas administrateur ».
      console.error("admin check failed", error);
      return { status: "error" };
    }
    return row ? { status: "ok", user } : { status: "forbidden" };
  } catch (e) {
    console.error("admin check threw", e);
    return { status: "error" };
  }
});

/** Utilisateur connecté ET présent dans la table admins, sinon null. */
export async function getVerifiedAdmin() {
  const c = await check();
  return c.status === "ok" ? c.user : null;
}

/**
 * Retourne l'utilisateur admin, ou redirige vers la page de connexion.
 * À appeler dans CHAQUE server action et chaque page admin : un layout
 * ne protège pas les server actions (elles s'exécutent avant le rendu).
 */
export async function requireAdmin() {
  const c = await check();
  if (c.status === "ok") return c.user;
  if (c.status === "anonymous") redirect("/admin/login");
  redirect(`/admin/login?error=${c.status === "forbidden" ? "forbidden" : "server"}`);
}
