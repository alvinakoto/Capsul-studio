// Comment partent les mails aux clients (v2, sprint 5, étape 3), d'après les variables du serveur :
//   MAILS_OUTLOOK absente      rien ne part de Studio : les boutons ouvrent Outlook, comme avant ;
//   MAILS_OUTLOOK=simulation   tout se passe comme pour de vrai, sauf l'envoi (recette) ;
//   MAILS_OUTLOOK=essai        un vrai mail, mais de la boîte MAILS_BOITE_ESSAI à elle-même, quels que soient les destinataires ;
//   MAILS_OUTLOOK=reel         la boîte de la personne, vers le client : en production seulement (VERCEL_ENV). Ailleurs, simulé.
// GRAPH_TENANT_ID et GRAPH_CLIENT_ID désignent l'application « Capsul Studio » chez Microsoft ; ce ne sont pas des secrets.

export type ModeMails = 'absent' | 'simulation' | 'essai' | 'reel'

export function modeMails(env: Record<string, string | undefined> = process.env): ModeMails {
  // Sans suivi, ou sans clé de service, le résultat d'un envoi ne pourrait pas s'écrire
  if (env.SUIVI_ACTIF !== 'true' || !env.SUPABASE_SERVICE_ROLE_KEY) return 'absent'
  const relie = !!env.GRAPH_TENANT_ID && !!env.GRAPH_CLIENT_ID
  switch (env.MAILS_OUTLOOK) {
    case 'simulation': return 'simulation'
    case 'essai': return relie && !!env.MAILS_BOITE_ESSAI ? 'essai' : 'simulation'
    case 'reel': return relie && env.VERCEL_ENV === 'production' ? 'reel' : 'simulation'
    default: return 'absent'
  }
}

type ContexteVercel = { get?: () => { headers?: Record<string, string | undefined> } | undefined }

/**
 * Jeton que Vercel remet à chaque appel ; il prouve à Microsoft que la demande vient de Studio (lib/microsoft/graph.ts). Leur
 * documentation le donne dans les en-têtes de la demande, leur bibliothèque (@vercel/oidc) le lit dans le contexte de l'appel :
 * les deux, pour ne pas dépendre du passage par proxy.ts. Sur une machine de développement, une variable.
 */
export function preuveVercel(entetes: Headers, env: Record<string, string | undefined> = process.env): string | null {
  const contexte = (globalThis as unknown as Record<symbol, ContexteVercel | undefined>)[Symbol.for('@vercel/request-context')]
  return entetes.get('x-vercel-oidc-token') ?? contexte?.get?.()?.headers?.['x-vercel-oidc-token'] ?? env.VERCEL_OIDC_TOKEN ?? null
}
