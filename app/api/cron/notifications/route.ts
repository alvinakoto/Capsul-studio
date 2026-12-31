import { suiviActif } from '@/lib/drapeauSuivi'
import { dispenseMailsRapides, traiterMailsRapides, type LigneReservee } from '@/lib/serveur/mailsRapides'
import { lu, repondreCron } from '@/lib/serveur/routeCron'
import { completer } from '@/lib/supabase/notifications'

// Route des mails rapides (v2, sprint 3, spécification section 6), appelée toutes les 5 minutes par la tâche
// planifiée capsul-notifications quand un mail attend, de 7 h à 20 h à Paris. Secret, réponses et envoi simulé hors de la
// production : lib/serveur/routeCron.ts. Rien tant que le suivi est éteint (SUIVI_ACTIF) : le soir de la bascule avant de
// l'allumer, ou après un retour en arrière, les liens de ces mails ne mèneraient nulle part.

export const dynamic = 'force-dynamic'

export const POST = (request: Request) => repondreCron(request, 'notifications', () => dispenseMailsRapides(suiviActif(), new Date()),
  ({ service, envoyer, simule, origine }) => traiterMailsRapides({
    envoyer,
    reserver: async (limite) => await lu<LigneReservee[] | null>('réservation', service.rpc('reserver_notifications_email', { p_limite: limite })) ?? [],
    completer: (notifications) => completer(notifications, service),
    marquer: async (ids, envoye) => { await lu('marquage', service.rpc('marquer_notifications_email', { p_ids: ids, p_envoye: envoye })) },
    nomsComptes: async () => new Map((await lu<{ id: string; full_name: string }[]>('comptes', service.from('users').select('id, full_name'))).map((u) => [u.id, u.full_name])),
  }, { origine, simule }))
