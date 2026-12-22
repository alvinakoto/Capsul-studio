import { clientService } from '@/lib/supabase/admin'
import {
  dansLaPlage, envoyerParResend, secretValide, traiterMailsRapides, type LigneReservee,
} from '@/lib/serveur/mailsRapides'

// Route des mails rapides (v2, sprint 3, spécification section 6), appelée toutes les 5 minutes par la tâche
// planifiée capsul-notifications (base, pg_net) quand un mail attend, avec le secret CRON_SECRET. Hors des
// pages protégées par la session (proxy.ts, publicPaths). Réponses : 200 avec le bilan ; 401 sans le bon secret ;
// 500 si CRON_SECRET ou la clé de service manque ; 502 si un envoi a échoué (capsul-controle le note, le bandeau
// rouge des admins le montre). Les vrais mails ne partent qu'en production (VERCEL_ENV = production et
// RESEND_API_KEY) ; ailleurs, l'envoi est simulé.

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const attendu = process.env.CRON_SECRET
  if (!attendu) return Response.json({ route: 'notifications', erreur: 'CRON_SECRET absent du serveur' }, { status: 500 })
  if (!secretValide(request.headers.get('authorization'), attendu)) {
    return Response.json({ route: 'notifications', erreur: 'secret_invalide' }, { status: 401 })
  }
  if (!dansLaPlage(new Date())) return Response.json({ route: 'notifications', horsPlage: true })

  let service
  try {
    service = clientService()
  } catch (err) {
    return Response.json({ route: 'notifications', erreur: err instanceof Error ? err.message : 'clé de service absente' }, { status: 500 })
  }
  const cleResend = process.env.RESEND_API_KEY
  const simule = process.env.VERCEL_ENV !== 'production' || !cleResend

  try {
    const bilan = await traiterMailsRapides({
      reserver: async (limite) => {
        const { data, error } = await service.rpc('reserver_notifications_email', { p_limite: limite })
        if (error) throw new Error(`réservation : ${error.message}`)
        return (data ?? []) as LigneReservee[]
      },
      marquer: async (ids, envoye) => {
        const { error } = await service.rpc('marquer_notifications_email', { p_ids: ids, p_envoye: envoye })
        if (error) throw new Error(`marquage : ${error.message}`)
      },
      nomsComptes: async () => {
        const { data, error } = await service.from('users').select('id, full_name')
        if (error) throw new Error(`comptes : ${error.message}`)
        return new Map((data ?? []).map((u: { id: string; full_name: string }) => [u.id, u.full_name]))
      },
      envoyer: async (mail) => {
        if (simule) {
          console.info(`[mails rapides] simulé : « ${mail.objet} » (${mail.texte.split('\n').filter((l) => l.startsWith('http')).length} lien(s))`)
          return
        }
        await envoyerParResend(cleResend!, mail)
      },
    }, { origine: new URL(request.url).origin, simule })
    return Response.json({ route: 'notifications', ...bilan }, { status: bilan.echecs.length > 0 ? 502 : 200 })
  } catch (err) {
    return Response.json({ route: 'notifications', erreur: err instanceof Error ? err.message : String(err) }, { status: 500 })
  }
}
