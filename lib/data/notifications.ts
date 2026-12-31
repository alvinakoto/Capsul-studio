// ============================================================
// Textes des notifications, à l'écran et dans les mails (v2, sprint 3, spécification section 6)
// ============================================================
// Une alerte doit dire d'elle-même ce qui arrive, sans qu'on ait à l'ouvrir (Alvin, 31 décembre 2026) : quelle échéance et
// dans combien de jours, quelles tâches et pour quand, sur quel dossier, et ce qui s'est passé depuis.
// La base n'écrit que des codes et des données (notifications.type, donnees : {"auteur": "<uuid>"},
// {"etape": ["compromis", "acte_authentique"]}, {"nb": 3, "taches": ["<uuid>"…]}). Les textes se composent ici, au moment de
// l'affichage ou de l'envoi, avec les tâches et l'opération telles qu'elles sont alors (lib/supabase/notifications.ts,
// completer) : un libellé renommé, une date déplacée ou une tâche faite se voient partout. Les mails ne contiennent que des
// noms de dossiers, des titres de tâches et des liens : ni montant, ni document, ni texte de commentaire. Importer, ne
// jamais recopier.

import { bonjour, habillerMail, lienAbsolu, lignesMail, type Mail } from './mail'
import {
  LIBELLES_ETAPE, LIBELLES_MOTIF_ABANDON, LIBELLES_ROLE_INTERVENANT, LIBELLES_STATUT_OPERATION, rangEtape,
  type DateOperation, type Etape, type StatutOperation,
} from './suivi'
import { dateTache, dossierTache, estSuspendue, jourCourt, type TacheDossier } from './taches'
import { joursEntre } from '@/lib/supabase/operations'
import { aujourdhuiParis, jourComplet } from '@/lib/utils/dates'

/** Opération d'une échéance, telle qu'elle est maintenant. */
export interface OperationRappelee {
  etape: Etape
  statut: StatutOperation
  /** Référent. */
  chargeId: string | null
  dates: Partial<Record<DateOperation, string | null>>
}

/** Ce qu'il faut d'une notification pour la dire. */
export interface NotificationATexte {
  type: string
  donnees: Record<string, unknown>
  clientNom: string | null
  operationAdresse: string | null
  destinataireId?: string | null
  /** Tâches dont elle parle (tachesCitees), telles qu'elles sont maintenant ; absentes : pas lues, ou supprimées depuis. */
  taches?: TacheDossier[]
  /** Échéance : l'opération, telle qu'elle est maintenant. */
  operation?: OperationRappelee | null
}

/** Nom d'un compte par son identifiant (null : inconnu). */
export type NomCompte = (id: string) => string | null

export interface Lecture {
  /** Date du jour à Paris. */
  jour?: string
  /** Pour un mail, qui se lit parfois le lendemain : des dates, jamais « demain » ni « dans 4 jours ». */
  mail?: boolean
}

export interface TacheCitee {
  id: string
  titre: string
  /** Dans une liste qui mêle plusieurs dossiers (tâches du jour). */
  dossier: string | null
  /** « ven. 8 janv. », « retard de 3 j », « faite », « confiée à Enzo TEST » ; null : sans date. */
  quand: string | null
  ton: 'retard' | 'normal' | 'attente' | 'reglee'
}

export interface ContenuNotification {
  /** « Acte prévu le lundi 4 janvier, dans 4 jours ». */
  titre: string
  /** « 5 rue de la Recette, Martin Exemple ». */
  dossier: string | null
  /** « À faire pour le vendredi 8 janvier, dans 8 jours », « Suivi par Quentin LEROY ». */
  precision: { texte: string; alerte: boolean } | null
  /** Quand elle en annonce plusieurs : lesquelles, les plus pressées d'abord. */
  taches: TacheCitee[]
  /** Combien d'autres, au-delà de celles-là. */
  autres: number
}

/** Tâches montrées par notification ; la base en cite jusqu'à vingt (v2_alertes). */
export const TACHES_CITEES = 5

const texte = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
const nombre = (v: unknown): number => (typeof v === 'number' ? v : 0)
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const JOUR = /^\d{4}-\d{2}-\d{2}$/

/** Identifiants des tâches à montrer pour une notification. */
export function tachesCitees(donnees: Record<string, unknown>): string[] {
  const ids = Array.isArray(donnees.taches) ? donnees.taches : []
  return ids.filter((id): id is string => typeof id === 'string' && UUID.test(id)).slice(0, TACHES_CITEES)
}

const libelle = <T extends string>(table: Record<T, string>, code: unknown): string =>
  typeof code === 'string' && code in table ? table[code as T] : typeof code === 'string' ? code : '?'

const avantApres = (d: Record<string, unknown>, cle: string): [unknown, unknown] | null => {
  const v = d[cle]
  return Array.isArray(v) && v.length === 2 ? [v[0], v[1]] : null
}

/** « de Compromis », « d'Offre validée ». */
const de = (mot: string) => (/^[aeiouyhàâäéèêëîïôöûü]/i.test(mot) ? `d’${mot}` : `de ${mot}`)

// ─── Échéances ────────────────────────────────────────────────────────────────

/** Jalons que rappelle la base (private.jalons_a_rappeler), et ce qui les règle (mêmes règles). */
interface Jalon {
  dit: string
  /** Ce qu'on attend encore. */
  attente?: string
  date: DateOperation
  /** Dernière étape où la date sert encore. */
  jusqua: Etape
  /** Date qui le règle. */
  fait?: DateOperation
  regle: string
}

const JALONS: Record<string, Jalon> = {
  compromis: { dit: 'Compromis prévu', date: 'date_compromis_prevue', jusqua: 'offre_validee', fait: 'date_compromis', regle: 'signé depuis' },
  limite_pret: { dit: 'Limite de prêt', attente: 'accord pas encore saisi', date: 'date_limite_pret', jusqua: 'compromis', fait: 'date_accord_pret', regle: 'accord saisi depuis' },
  acte: { dit: 'Acte prévu', date: 'date_acte_prevue', jusqua: 'compromis', fait: 'date_acte', regle: 'signé depuis' },
  debut_travaux: { dit: 'Début des travaux', date: 'date_debut_travaux', jusqua: 'acte_authentique', regle: 'commencés depuis' },
  livraison: { dit: 'Livraison prévue', date: 'date_livraison_prevue', jusqua: 'decoration', fait: 'date_livraison', regle: 'faite depuis' },
}

/** « le lundi 4 janvier, dans 4 jours », « demain, vendredi 1er janvier », « le lundi 28 décembre, il y a 3 jours ». */
function moment(date: string, jour: string, mail: boolean): string {
  const quand = jourComplet(date, jour)
  if (mail) return `le ${quand}`
  const n = joursEntre(jour, date)
  if (n === 0) return `aujourd’hui, ${quand}`
  if (n === 1) return `demain, ${quand}`
  if (n === -1) return `hier, ${quand}`
  return `le ${quand}, ${n > 0 ? `dans ${n}` : `il y a ${-n}`}\u00a0jours`
}

/** Un rappel, et s'il a fait son temps, pourquoi : signé, abandonné, date déplacée. */
function texteJalon(j: Jalon, date: string, o: OperationRappelee | null, jour: string, mail: boolean): string {
  const le = `${j.dit} le ${jourComplet(date, jour)}`
  if (o) {
    if (o.statut === 'abandonnee') return `${le}, opération abandonnée depuis`
    if (rangEtape(o.etape) > rangEtape(j.jusqua) || (j.fait && o.dates[j.fait])) return `${le}, ${j.regle}`
    const actuelle = o.dates[j.date]
    if (!actuelle) return `${le}, date retirée depuis`
    if (actuelle !== date) return `${le}, nouvelle date : ${jourComplet(actuelle, jour)}`
  }
  return `${j.dit} ${moment(date, jour, mail)}${j.attente ? ` : ${j.attente}` : ''}`
}

// ─── Tâches ───────────────────────────────────────────────────────────────────

/** Une tâche qui n'attend plus la personne prévenue ; null : elle l'attend toujours. */
function tacheReglee(t: TacheDossier, n: NotificationATexte, nomCompte: NomCompte): string | null {
  if (t.statut === 'faite') return 'faite'
  if (t.statut === 'sans_objet') return 'sans objet'
  if (!n.destinataireId || t.assigneId === n.destinataireId) return null
  return t.assigneId ? `confiée à ${nomCompte(t.assigneId) ?? 'un ancien compte'}` : 'retirée'
}

const capitale = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

/** « À faire pour le vendredi 8 janvier, dans 8 jours », « C'était pour hier, … », « Faite depuis », « À faire après l'accord de prêt ». */
function precisionTache(t: TacheDossier, reglee: string | null, jour: string, mail: boolean): ContenuNotification['precision'] {
  if (reglee) return { texte: `${capitale(reglee)} depuis`, alerte: false }
  if (!t.echeance) {
    const attente = dateTache(t, jour)
    return attente && { texte: `À faire ${attente.texte}`, alerte: false }
  }
  const quand = moment(t.echeance, jour, mail)
  const retard = !mail && !estSuspendue(t) && t.echeance < jour
  return { texte: `${retard ? 'C’était' : 'À faire'} pour ${quand}`, alerte: retard }
}

function tacheCitee(t: TacheDossier, reglee: string | null, plusieursDossiers: boolean, jour: string, mail: boolean): TacheCitee {
  const date = !reglee && mail && t.echeance ? { texte: jourCourt(t.echeance, jour), ton: 'normal' as const } : dateTache(t, jour, estSuspendue(t))
  return {
    id: t.id, titre: t.titre, dossier: plusieursDossiers ? dossierTache(t) : null,
    quand: reglee ?? date?.texte ?? null, ton: reglee ? 'reglee' : date?.ton ?? 'normal',
  }
}

/** Étape commune aux tâches annoncées ensemble : « (étape Compromis) ». */
function etapeCommune(taches: TacheDossier[] | undefined): string {
  const etape = taches?.[0]?.etape
  return etape && etape !== 'client' && taches.every((t) => t.etape === etape) ? ` (étape ${LIBELLES_ETAPE[etape]})` : ''
}

// ─── Une notification ─────────────────────────────────────────────────────────

/** Dossier concerné : « 5 rue de la Recette, Martin Exemple », ou le client seul. */
export function dossierNotification(n: Pick<NotificationATexte, 'clientNom' | 'operationAdresse'>): string | null {
  if (n.operationAdresse && n.clientNom) return `${n.operationAdresse}, ${n.clientNom}`
  return n.operationAdresse ?? n.clientNom ?? null
}

/** Une phrase par notification, l'auteur nommé (« Eloïse MARTIN vous a mentionné »). */
export function texteNotification(n: NotificationATexte, nomCompte: NomCompte, { jour = aujourdhuiParis(), mail = false }: Lecture = {}): string {
  const d = n.donnees ?? {}
  const nom = (id: unknown, vide: string) => (typeof id === 'string' ? nomCompte(id) ?? 'Un ancien compte' : vide)
  const auteur = nom(d.auteur, 'Studio')
  const nb = nombre(d.nb)
  /** Une seule tâche : son titre est dans la phrase. */
  const seule = nb === 1 ? n.taches?.[0]?.titre : undefined
  switch (n.type) {
    case 'mention':
      return `${auteur} vous a mentionné`
    case 'commentaire':
      return n.operationAdresse ? `${auteur} a commenté l’opération` : `${auteur} a écrit sur le client`
    case 'etape': {
      const etape = avantApres(d, 'etape')
      const statut = avantApres(d, 'statut')
      if (etape) return `${auteur} a passé l’opération ${de(libelle(LIBELLES_ETAPE, etape[0]))} à ${libelle(LIBELLES_ETAPE, etape[1])}`
      if (statut) {
        const motif = typeof d.motif === 'string' ? ` (${libelle(LIBELLES_MOTIF_ABANDON, d.motif)})` : ''
        switch (statut[1]) {
          case 'standby': return `${auteur} a mis l’opération en standby`
          case 'abandonnee': return `${auteur} a abandonné l’opération${motif}`
          case 'en_cours': return `${auteur} a remis l’opération en cours`
          case 'terminee': return `${auteur} a terminé l’opération`
        }
        return `${auteur} : ${libelle(LIBELLES_STATUT_OPERATION, statut[0])} → ${libelle(LIBELLES_STATUT_OPERATION, statut[1])}`
      }
      return `${auteur} a changé l’étape de l’opération`
    }
    case 'rejoint': {
      const membre = nom(d.user_id, 'Quelqu’un')
      const role = libelle(LIBELLES_ROLE_INTERVENANT, d.role)
      if (typeof d.auteur === 'string' && d.auteur !== d.user_id) return `${auteur} a ajouté ${membre} à l’opération (${role})`
      return `${membre} a rejoint l’opération (${role})`
    }
    case 'tache_attribuee': {
      const titre = n.taches?.[0]?.titre ?? texte(d.titre)
      return `${auteur} vous a confié une tâche${titre ? ` : ${titre}` : ''}`
    }
    case 'taches_etape':
      if (seule) return `Nouvelle tâche à faire : ${seule}`
      return nb > 1 ? `${nb} nouvelles tâches à faire${etapeCommune(n.taches)}` : 'Une nouvelle tâche à faire'
    case 'echeance': {
      const jalon = typeof d.jalon === 'string' ? JALONS[d.jalon] : undefined
      if (!jalon || typeof d.date !== 'string' || !JOUR.test(d.date)) return 'Une échéance de dossier approche'
      return texteJalon(jalon, d.date, n.operation ?? null, jour, mail)
    }
    case 'taches_du_jour': {
      const retard = nombre(d.retard)
      // Lue un autre jour, « aujourd'hui » serait faux
      const quand = typeof d.jour === 'string' && JOUR.test(d.jour) && d.jour !== jour ? `le ${jourComplet(d.jour, jour)}` : 'aujourd’hui'
      if (seule) return retard > 0 ? `Tâche en retard : ${seule}` : `Tâche à faire ${quand} : ${seule}`
      const taches = nb > 1 ? `${nb} tâches` : 'Une tâche'
      if (retard > 0 && retard >= nb) return `${taches} en retard${quand === 'aujourd’hui' ? '' : ` ${quand}`}`
      return `${taches} à faire ${quand}${retard > 0 ? `, dont ${retard} en retard` : ''}`
    }
  }
  return 'Nouvelle notification'
}

/** Tout ce qu'une notification dit, prêt à afficher ou à envoyer (le texte d'un commentaire en plus, à l'écran). */
export function contenuNotification(n: NotificationATexte, nomCompte: NomCompte, { jour = aujourdhuiParis(), mail = false }: Lecture = {}): ContenuNotification {
  const contenu: ContenuNotification = {
    titre: texteNotification(n, nomCompte, { jour, mail }), dossier: dossierNotification(n), precision: null, taches: [], autres: 0,
  }
  const taches = n.taches ?? []
  const nb = nombre(n.donnees?.nb)
  if (n.type === 'echeance') {
    // Rappel d'un dossier qu'on ne suit pas soi-même (admins, déco, travaux) : à qui en parler
    const referent = n.operation?.chargeId
    const nom = referent && referent !== n.destinataireId ? nomCompte(referent) : null
    return nom ? { ...contenu, precision: { texte: `Suivi par ${nom}`, alerte: false } } : contenu
  }
  if (taches.length === 0) return contenu
  if (n.type === 'tache_attribuee' || nb === 1) {
    const [t] = taches
    const reglee = tacheReglee(t, n, nomCompte)
    // « Tâche à faire aujourd'hui : … » : la date est déjà dite
    const dite = n.type === 'taches_du_jour' && !reglee && t.echeance === jour
    return {
      ...contenu, dossier: contenu.dossier ?? dossierNotification({ clientNom: t.clientNom, operationAdresse: t.adresse }),
      precision: dite ? null : precisionTache(t, reglee, jour, mail),
    }
  }
  return {
    ...contenu,
    taches: taches.map((t) => tacheCitee(t, tacheReglee(t, n, nomCompte), n.type === 'taches_du_jour', jour, mail)),
    autres: Math.max(0, nb - tachesCitees(n.donnees).length),
  }
}

/** « Et 2 autres tâches ». */
export const autresTaches = (n: number): string => `Et ${n} autre${n > 1 ? 's tâches' : ' tâche'}`

/** Ce qui suit le dossier, une ligne chacun, dans un mail ou un message à l'écran : date ou référent, puis les tâches. */
export function lignesDeSuite({ precision, taches, autres }: ContenuNotification, max = TACHES_CITEES): string[] {
  const reste = autres + Math.max(0, taches.length - max)
  return [
    ...(precision ? [precision.texte] : []),
    ...taches.slice(0, max).map((t) => `–\u00a0${t.titre}${t.quand ? `, ${t.quand.replace(/ /g, '\u00a0')}` : ''}`),
    ...(reste > 0 ? [autresTaches(reste)] : []),
  ]
}

// ------------------------------------------------------------------
// Mail rapide : un seul mail par personne, qui regroupe tout ce qui attend
// ------------------------------------------------------------------

/**
 * Mail d'une personne : objet, texte brut et HTML. `origine` : adresse de Studio (https://…), à laquelle les
 * liens des notifications (chemins internes) sont ajoutés.
 */
export function mailNotifications(
  destinataire: { nom: string | null },
  notifications: (NotificationATexte & { lien: string })[],
  nomCompte: NomCompte,
  origine: string,
): Mail {
  const lignes = notifications.map((n) => {
    const contenu = contenuNotification(n, nomCompte, { mail: true })
    return { titre: contenu.titre, detail: contenu.dossier, suite: lignesDeSuite(contenu), url: lienAbsolu(origine, n.lien) }
  })
  const premiere = lignes[0]
  const surUneLigne = (l: (typeof lignes)[number]) => `${l.titre}${l.detail ? ` · ${l.detail}` : ''}`
  const toutes = lienAbsolu(origine, '/notifications')
  return {
    objet: lignes.length === 1 && premiere ? surUneLigne(premiere) : `${lignes.length} notifications dans Capsul Studio`,
    texte: [
      bonjour(destinataire.nom),
      '',
      ...lignes.flatMap((l) => [surUneLigne(l), ...l.suite, l.url, '']),
      `Toutes vos notifications : ${toutes}`,
    ].join('\n'),
    html: habillerMail({ nom: destinataire.nom, corps: lignesMail(lignes), bouton: { libelle: 'Voir dans Capsul Studio', url: toutes } }),
  }
}
