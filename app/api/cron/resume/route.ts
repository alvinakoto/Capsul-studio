import { estLundi } from '@/lib/data/mailDuMatin'
import type { RoleIntervenant } from '@/lib/data/suivi'
import { suiviActif } from '@/lib/drapeauSuivi'
import { heureDuMatin, traiterMatin } from '@/lib/serveur/mailDuMatin'
import { lu, repondreCron } from '@/lib/serveur/routeCron'
import { listerComptes } from '@/lib/supabase/charge'
import { lirePointDeLaSemaine } from '@/lib/supabase/matin'
import { listerOperationsOuvertes } from '@/lib/supabase/operations'
import { listerTachesAFaire } from '@/lib/supabase/taches'
import { aujourdhuiParis } from '@/lib/utils/dates'

// Route du mail du matin (v2, sprint 4, spécification section 6), appelée par la tâche planifiée capsul-resume, du lundi
// au vendredi à partir de 7 h 30 à Paris, tant qu'il reste quelqu'un à servir. Secret, réponses et envoi simulé hors de
// la production : lib/serveur/routeCron.ts. Rien tant que le suivi est éteint (SUIVI_ACTIF).

export const dynamic = 'force-dynamic'

export const POST = (request: Request) => repondreCron(request, 'resume',
  () => (!suiviActif() ? 'suivi éteint' : heureDuMatin(new Date()) ? null : 'hors de 7 h 30 à midi, du lundi au vendredi'),
  ({ service, envoyer, simule, origine }) => {
    const jour = aujourdhuiParis()
    return traiterMatin({
      envoyer,
      lire: async () => {
        const [comptes, servis, operations, intervenants, taches, semaine] = await Promise.all([
          listerComptes(service),
          lu<string[] | null>('déjà servis', service.rpc('resumes_du_jour')),
          listerOperationsOuvertes(service),
          // Opérations ouvertes seulement : l'API s'arrête à 1 000 lignes sans le dire
          lu<{ operation_id: string; user_id: string; role: RoleIntervenant }[]>('intervenants', service.from('operation_membres')
            .select('operation_id, user_id, role, operations!inner(statut)').in('operations.statut', ['en_cours', 'standby'])),
          listerTachesAFaire(null, service),
          estLundi(jour) ? lirePointDeLaSemaine(service) : null,
        ])
        return {
          comptes, servis: new Set(servis ?? []), operations, taches, semaine,
          intervenants: intervenants.map((i) => ({ operationId: i.operation_id, compteId: i.user_id, role: i.role })),
        }
      },
      noter: async (compte, vide) => { await lu('marquage', service.rpc('marquer_resume', { p_user: compte, p_vide: vide })) },
    }, { origine, simule, jour })
  })
