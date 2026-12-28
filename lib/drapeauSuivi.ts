// Drapeau de bascule de la v2 (spécification docs/v2/phase-1.md, section 9) : variable serveur
// SUIVI_ACTIF, sans préfixe NEXT_PUBLIC. Éteinte (absente, ou différente de « true ») : l'application
// reste celle d'aujourd'hui, et proxy.ts répond 404 aux routes du suivi avant toute vérification de session.
// À lire côté serveur seulement (app/layout.tsx, proxy.ts) : la variable n'existe pas dans le navigateur.
// Vercel lie les variables à un déploiement : la changer demande un redéploiement. Les pages rendues au
// build (tableau de bord, Villes, connexion…) figent d'ailleurs sa valeur à ce moment-là.

/** Routes du suivi, fermées tant que le drapeau est éteint. */
export const ROUTES_SUIVI = /^\/(aujourdhui|operations|clients|partenaires|documents|notifications|parametres)(\/|$)/

export function suiviActif(): boolean {
  return process.env.SUIVI_ACTIF === 'true'
}
