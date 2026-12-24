import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { clientService } from '@/lib/supabase/admin'
import { envoyerParResend, secretValide, type MailAEnvoyer } from './envoi'

// Réponse commune des routes /api/cron/* (v2, spécification section 6), appelées par les tâches planifiées de la base
// (pg_net) avec le secret CRON_SECRET, hors des pages protégées par la session (proxy.ts, publicPaths). Réponses : 200
// avec le bilan ; 401 sans le bon secret ; 500 si CRON_SECRET ou la clé de service manque ; 502 si un envoi a échoué
// (capsul-controle note tout ce qui n'est pas 200, et le bandeau rouge des admins le montre). Les vrais mails ne partent
// qu'en production (VERCEL_ENV = production et RESEND_API_KEY) ; ailleurs, l'envoi est simulé.

export interface ContexteCron {
  service: SupabaseClient
  envoyer: (mail: MailAEnvoyer) => Promise<void>
  /** Hors de la production : rien ne part vraiment. */
  simule: boolean
  /** Adresse de Studio, pour les liens des mails. */
  origine: string
}

export async function repondreCron(
  request: Request, route: string,
  /** Rend la raison de ne rien faire maintenant (heure, drapeau éteint), ou null. */
  dispense: () => string | null,
  traiter: (c: ContexteCron) => Promise<{ echecs: unknown[] }>,
): Promise<Response> {
  const attendu = process.env.CRON_SECRET
  if (!attendu) return Response.json({ route, erreur: 'CRON_SECRET absent du serveur' }, { status: 500 })
  if (!secretValide(request.headers.get('authorization'), attendu)) return Response.json({ route, erreur: 'secret_invalide' }, { status: 401 })
  const raison = dispense()
  if (raison) return Response.json({ route, rienAFaire: raison })

  const cleResend = process.env.RESEND_API_KEY
  const simule = process.env.VERCEL_ENV !== 'production' || !cleResend
  try {
    const bilan = await traiter({
      service: clientService(), simule, origine: new URL(request.url).origin,
      envoyer: async (mail) => {
        if (simule) console.info(`[${route}] mail simulé : « ${mail.objet} »`)
        else await envoyerParResend(cleResend!, mail)
      },
    })
    return Response.json({ route, ...bilan }, { status: bilan.echecs.length > 0 ? 502 : 200 })
  } catch (err) {
    return Response.json({ route, erreur: messageErreur(err) }, { status: 500 })
  }
}

/** Une erreur de la base (supabase-js) est un objet avec un message, pas une Error. */
const messageErreur = (err: unknown): string =>
  err instanceof Error ? err.message : typeof (err as { message?: unknown } | null)?.message === 'string' ? (err as { message: string }).message : String(err)

/** Rend les données d'une lecture ou d'un appel, ou lève une erreur qui dit laquelle a échoué. */
export async function lu<T>(quoi: string, requete: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await requete
  if (error) throw new Error(`${quoi} : ${error.message}`)
  return data as T
}
