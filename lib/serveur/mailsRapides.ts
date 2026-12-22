import { createHash, timingSafeEqual } from 'crypto'
import { mailNotifications } from '@/lib/data/notifications'

// Mails rapides (v2, sprint 3, spécification section 6) : une notification « rapide » (mention, plus tard tâche
// attribuée) non lue depuis 5 minutes part par mail, de 7 h à 20 h à Paris, un seul mail par personne regroupant
// tout ce qui attend. La base réserve (reserver_notifications_email, verrou de 10 minutes, jamais deux fois la même
// ligne) ; chaque mail porte une clé d'idempotence (même lot, même clé : un nouvel essai ne double pas l'envoi) ;
// puis la base note l'envoi, ou l'échec (verrou levé, nouvel essai au passage suivant, 5 essais au plus).
// Hors de la production, rien ne part vraiment : l'envoi est simulé (journal du serveur, réponse de la route) et
// noté comme un envoi, pour que la recette voie « Mail simulé » sur la notification.
// Les dépendances (base, envoi) sont passées en paramètre : test/fil-notifications.ts les remplace.

/** Ligne rendue par public.reserver_notifications_email. */
export interface LigneReservee {
  id: number
  destinataire_id: string
  email: string
  nom: string | null
  type: string
  client_id: string | null
  client_nom: string | null
  operation_id: string | null
  operation_adresse: string | null
  donnees: Record<string, unknown> | null
  lien: string
  created_at: string
}

export interface MailAEnvoyer {
  a: string
  objet: string
  texte: string
  html: string
  /** Clé d'idempotence du lot (en-tête Idempotency-Key de Resend). */
  cle: string
}

export interface DependancesMails {
  reserver: (limite: number) => Promise<LigneReservee[]>
  marquer: (ids: number[], envoye: boolean) => Promise<void>
  nomsComptes: () => Promise<Map<string, string>>
  /** Lève une erreur si l'envoi échoue. */
  envoyer: (mail: MailAEnvoyer) => Promise<void>
}

export interface BilanMails {
  reservees: number
  destinataires: number
  envoyes: number
  echecs: { destinataire: string; erreur: string }[]
  simule: boolean
  objets: string[]
}

/** Comparaison du secret à temps constant (empreintes de même longueur). */
export function secretValide(entete: string | null, attendu: string): boolean {
  const recu = entete?.startsWith('Bearer ') ? entete.slice(7) : ''
  const a = createHash('sha256').update(recu).digest()
  const b = createHash('sha256').update(attendu).digest()
  return recu.length > 0 && timingSafeEqual(a, b)
}

/** De 7 h à 20 h, heure de Paris. */
export function dansLaPlage(maintenant: Date): boolean {
  const parties = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Paris' }).formatToParts(maintenant)
  const heure = Number(parties.find((p) => p.type === 'hour')?.value)
  return heure >= 7 && heure < 20
}

/** Clé d'idempotence d'un lot : la même pour les mêmes notifications. */
export function cleLot(ids: number[]): string {
  return 'capsul-mails-' + createHash('sha256').update([...ids].sort((x, y) => x - y).join(',')).digest('hex').slice(0, 40)
}

export async function traiterMailsRapides(
  dep: DependancesMails,
  { origine, simule, limite = 20 }: { origine: string; simule: boolean; limite?: number },
): Promise<BilanMails> {
  const lignes = await dep.reserver(limite)
  const bilan: BilanMails = { reservees: lignes.length, destinataires: 0, envoyes: 0, echecs: [], simule, objets: [] }
  if (lignes.length === 0) return bilan
  const noms = await dep.nomsComptes()
  const parPersonne = new Map<string, LigneReservee[]>()
  for (const l of lignes) parPersonne.set(l.destinataire_id, [...(parPersonne.get(l.destinataire_id) ?? []), l])
  bilan.destinataires = parPersonne.size

  for (const [destinataire, siennes] of parPersonne) {
    const ids = siennes.map((l) => l.id)
    const mail = mailNotifications(
      { nom: siennes[0].nom },
      siennes.map((l) => ({
        type: l.type, donnees: l.donnees ?? {}, clientNom: l.client_nom, operationAdresse: l.operation_adresse, lien: l.lien,
      })),
      (id) => noms.get(id) ?? null,
      origine,
    )
    try {
      await dep.envoyer({ a: siennes[0].email, objet: mail.objet, texte: mail.texte, html: mail.html, cle: cleLot(ids) })
      await dep.marquer(ids, true)
      bilan.envoyes += 1
      bilan.objets.push(mail.objet)
    } catch (err) {
      bilan.echecs.push({ destinataire, erreur: err instanceof Error ? err.message : String(err) })
      await dep.marquer(ids, false).catch(() => undefined)   // verrou levé : nouvel essai au passage suivant
    }
  }
  return bilan
}

/** Envoi par l'API de Resend (production seulement). */
export async function envoyerParResend(cle: string, mail: MailAEnvoyer): Promise<void> {
  const reponse = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${cle}`, 'Content-Type': 'application/json', 'Idempotency-Key': mail.cle },
    body: JSON.stringify({
      from: 'Capsul Studio <studio@capsul-france.com>',
      to: [mail.a],
      subject: mail.objet,
      text: mail.texte,
      html: mail.html,
    }),
  })
  if (!reponse.ok) {
    const corps = await reponse.text().catch(() => '')
    throw new Error(`Resend ${reponse.status} ${corps.slice(0, 200)}`)
  }
}
