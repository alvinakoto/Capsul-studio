// Page demandée avant la connexion (v2, sprint 4) : le lien d'un mail, ouvert sans session, passe par /login puis mène où il
// disait (proxy.ts pose ?suite=, app/login/page.tsx la suit). Un chemin de Studio seulement, jamais une autre adresse.

const TAILLE_MAX = 500

/** Chemin interne tel quel ; null pour tout le reste (« //ailleurs », « https:… », « /\ailleurs »). */
export function cheminInterne(valeur: string | null | undefined): string | null {
  if (!valeur || valeur.length > TAILLE_MAX || !/^\/(?![/\\])/.test(valeur) || /[\u0000-\u001f\\]/.test(valeur)) return null
  return valeur
}
