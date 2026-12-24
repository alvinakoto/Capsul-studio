import { composerMatin, mailDuMatin, type PointDeLaSemaine } from '@/lib/data/mailDuMatin'
import type { RoleIntervenant } from '@/lib/data/suivi'
import type { TacheDossier } from '@/lib/data/taches'
import type { Compte } from '@/lib/supabase/charge'
import type { LigneTableau } from '@/lib/supabase/operations'
import type { MailAEnvoyer } from './envoi'

// Envoi du mail du matin (v2, sprint 4, spécification section 6) : du lundi au vendredi, à partir de 7 h 30 à Paris, une
// fois par personne et par jour. La tâche capsul-resume appelle la route chaque heure jusqu'à midi tant qu'il reste
// quelqu'un à servir : un envoi en échec n'est pas noté, il se retente au passage suivant, avec la même clé
// d'idempotence. Qui n'a rien à lire est noté aussi : une tâche confiée à 9 h ne fait pas partir un mail « du matin ».
// Contenu : lib/data/mailDuMatin.ts. Les dépendances (base, envoi) sont passées en paramètre : test/mailDuMatin.ts les
// remplace.

export interface LectureMatin {
  comptes: Pick<Compte, 'id' | 'nom' | 'email' | 'actif' | 'admin'>[]
  /** Déjà servis aujourd'hui. */
  servis: ReadonlySet<string>
  /** Opérations en cours et en standby. */
  operations: LigneTableau[]
  intervenants: { operationId: string; compteId: string; role: RoleIntervenant }[]
  /** Toutes les tâches à faire. */
  taches: TacheDossier[]
  /** Le lundi seulement. */
  semaine: PointDeLaSemaine | null
}

export interface DependancesMatin {
  lire: () => Promise<LectureMatin>
  /** Servi aujourd'hui ; `vide` : il n'y avait rien à lui dire. */
  noter: (compte: string, vide: boolean) => Promise<void>
  /** Lève une erreur si l'envoi échoue. */
  envoyer: (mail: MailAEnvoyer) => Promise<void>
}

export interface BilanMatin {
  aServir: number
  envoyes: number
  vides: number
  echecs: { destinataire: string; erreur: string }[]
  simule: boolean
  objets: string[]
}

const PARIS = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** Du lundi au vendredi, de 7 h 30 à midi à Paris (comme private.resume_a_envoyer). */
export function heureDuMatin(maintenant: Date): boolean {
  const p = Object.fromEntries(PARIS.formatToParts(maintenant).map((x) => [x.type, x.value]))
  const minutes = Number(p.hour) * 60 + Number(p.minute)
  return !['Sat', 'Sun'].includes(p.weekday) && minutes >= 7 * 60 + 30 && minutes < 12 * 60
}

export async function traiterMatin(dep: DependancesMatin, { origine, simule, jour }: { origine: string; simule: boolean; jour: string }): Promise<BilanMatin> {
  const { comptes, servis, operations, intervenants, taches, semaine } = await dep.lire()
  const aServir = comptes.filter((c) => c.actif && !servis.has(c.id))
  const bilan: BilanMatin = { aServir: aServir.length, envoyes: 0, vides: 0, echecs: [], simule, objets: [] }
  const actifs = new Set(comptes.filter((c) => c.actif).map((c) => c.id))
  const aAttribuer = taches.filter((t) => !t.assigneId || !actifs.has(t.assigneId)).length
  const nomCompte = (id: string) => comptes.find((c) => c.id === id)?.nom ?? null

  for (const c of aServir) {
    try {
      const contenu = composerMatin({
        jour, operations,
        roles: new Map(intervenants.filter((i) => i.compteId === c.id).map((i) => [i.operationId, i.role])),
        taches: taches.filter((t) => t.assigneId === c.id),
        equipe: c.admin ? { aAttribuer, nomCompte, semaine } : null,
      })
      if (contenu) {
        const mail = mailDuMatin(contenu, c.nom, origine)
        await dep.envoyer({ a: c.email, ...mail, cle: `capsul-matin-${jour}-${c.id}` })
        bilan.envoyes += 1
        bilan.objets.push(mail.objet)
      } else bilan.vides += 1
      await dep.noter(c.id, !contenu)
    } catch (err) {
      bilan.echecs.push({ destinataire: c.id, erreur: err instanceof Error ? err.message : String(err) })
    }
  }
  return bilan
}
