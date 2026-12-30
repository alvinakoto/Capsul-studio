// ============================================================
// Textes du fil d'activité (v2, spécification section 4)
// ============================================================
// La base n'écrit que des codes et des données (activites.evenement, donnees :
// {"etape": ["compromis", "acte_authentique"]}). Les textes se composent ici, au
// moment de l'affichage : un libellé renommé se met à jour dans tout l'historique.
// Importer, ne jamais recopier.

import {
  LIBELLES_DATE, LIBELLES_ETAPE, LIBELLES_EXPLOITATION, LIBELLES_MODE_FINANCEMENT, LIBELLES_MONTANT, LIBELLES_MOTIF_ABANDON,
  LIBELLES_NATURE, LIBELLES_ROLE_INTERVENANT, LIBELLES_ROLE_PARTENAIRE, LIBELLES_STATUT_CLIENT, LIBELLES_STATUT_OPERATION,
  type DateOperation, type MontantOperation,
} from './suivi'
import { CATEGORIES_CONFIDENTIELLES, estEvenementDocument, titreEvenementDocument, type DocumentDossier } from './documents'
import { libelleTypeBien } from './typesBien'
import type { MailDossier } from '@/lib/supabase/mails'
import { heure } from '@/lib/utils/dates'
import { euros } from '@/lib/utils/format'

/** Document cité par le fil. */
export type DocumentFil = Pick<DocumentDossier, 'id' | 'nom' | 'mime' | 'supprimeLe'>

/** Mail cité par le fil ; `a` : ses destinataires, comme on les nomme (« Nora et Hugo »). */
export type MailFil = MailDossier & { a: string }

/** Noms à afficher, résolus par l'écran (comptes, partenaires, villes, fiches, clients, documents, mails). */
export interface ContexteFil {
  nomCompte: (id: string) => string | null
  nomPartenaire: (id: string) => string | null
  nomVille: (id: string) => string | null
  nomFiche: (id: string) => string | null
  nomClient: (id: string) => string | null
  /** null : document que la personne n'a pas le droit de voir, ou effacé depuis. L'événement ne porte que son type. */
  document: (id: string) => DocumentFil | null
  /** null : mail que la personne n'a pas le droit de lire. L'événement ne porte que son identifiant. */
  mail: (id: string) => MailFil | null
}

export interface TexteFil {
  titre: string
  details: string[]
  /** « Devis ajouté : <nom> », en lien. */
  documents?: DocumentFil[]
  /** Parmi plusieurs documents ajoutés ensemble, ceux que la personne n'a pas le droit de voir. */
  caches?: number
  /** « Mail envoyé à Nora et Hugo : <objet> », l'objet ouvre le mail. */
  mail?: MailFil
}

/** Champs d'une ligne « modification », dans l'ordre du trigger c_operations_apres (test/operations.ts les compare). */
export const CHAMPS_MODIFICATION = [
  'client_id', 'fiche_id', 'adresse', 'ville_id', 'ville_autre', 'type_bien', 'nature', 'exploitations', 'projet_supp',
  'financement_mode', 'date_offre_validee', 'date_compromis_prevue', 'date_compromis', 'date_limite_pret', 'date_accord_pret', 'date_acte_prevue',
  'date_acte', 'date_debut_travaux', 'date_fin_travaux_prevue', 'date_fin_travaux', 'date_livraison_prevue', 'date_livraison',
  'date_revente', 'prix_affiche', 'prix_achat', 'budget_travaux', 'budget_decoration', 'honoraires_achat_factures',
  'honoraires_travaux_factures', 'retro_commission_travaux', 'commission_courtier', 'montant_pret', 'prix_revente',
] as const

const LIBELLES_CHAMP: Record<string, string> = {
  client_id: 'Client',
  fiche_id: 'Fiche retenue',
  adresse: 'Adresse',
  ville_id: 'Ville',
  ville_autre: 'Ville hors catalogue',
  type_bien: 'Type de bien',
  nature: 'Nature',
  exploitations: 'Exploitation',
  projet_supp: 'Projet supp.',
  financement_mode: 'Financement',
  ...LIBELLES_DATE,
  ...LIBELLES_MONTANT,
}

/** « 26/03/2026 » pour une date « 2026-03-26 ». */
export function dateCourte(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso
}

/** « 5 déc. 2026 à 10 h 12 », à l'heure de Paris. */
export function horodatage(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const jour = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Paris' })
  return `${jour} à ${heure(d)}`
}

const libelle = <T extends string>(table: Record<T, string>, code: unknown): string =>
  typeof code === 'string' && code in table ? table[code as T] : typeof code === 'string' ? code : 'vide'

function valeurChamp(champ: string, valeur: unknown, ctx: ContexteFil): string {
  if (valeur === null || valeur === undefined || valeur === '') return 'vide'
  if ((champ as DateOperation) in LIBELLES_DATE) return dateCourte(String(valeur))
  if ((champ as MontantOperation) in LIBELLES_MONTANT) return euros(Number(valeur))
  switch (champ) {
    case 'client_id': return ctx.nomClient(String(valeur)) ?? 'un autre client'
    case 'fiche_id': return ctx.nomFiche(String(valeur)) ?? 'une fiche'
    case 'ville_id': return ctx.nomVille(String(valeur)) ?? 'une ville du catalogue'
    case 'type_bien': return libelleTypeBien(String(valeur)) ?? 'vide'
    case 'nature': return libelle(LIBELLES_NATURE, valeur)
    case 'financement_mode': return libelle(LIBELLES_MODE_FINANCEMENT, valeur)
    case 'projet_supp': return valeur === true ? 'oui' : 'non'
    case 'exploitations':
      return Array.isArray(valeur) && valeur.length > 0 ? valeur.map((e) => libelle(LIBELLES_EXPLOITATION, e)).join(', ') : 'aucune'
  }
  return String(valeur)
}

const avantApres = (donnees: Record<string, unknown>, cle: string): [unknown, unknown] => {
  const v = donnees[cle]
  return Array.isArray(v) && v.length === 2 ? [v[0], v[1]] : [null, null]
}

const nomOuVide = (id: unknown, ctx: ContexteFil, vide = 'personne'): string =>
  typeof id === 'string' ? ctx.nomCompte(id) ?? 'un ancien compte' : vide

/**
 * Texte d'un événement : un titre et, au besoin, des lignes de détail. L'auteur
 * et l'heure s'affichent à part (auteur vide : automatisme ou reprise).
 */
export function texteEvenement(
  ev: { evenement: string | null; auteurId: string | null; donnees: Record<string, unknown>; contenu?: string | null },
  ctx: ContexteFil,
): TexteFil {
  const d = ev.donnees ?? {}
  if (estEvenementDocument(ev.evenement)) return texteDocuments([ev], ctx)
  switch (ev.evenement) {
    case 'operation_creee': {
      const details = typeof d.charge === 'string' ? [`Référent : ${nomOuVide(d.charge, ctx)}`] : []
      return { titre: `Opération créée, étape ${libelle(LIBELLES_ETAPE, d.etape)}`, details }
    }
    case 'etape': {
      const [avant, apres] = avantApres(d, 'etape')
      return { titre: `Étape : ${libelle(LIBELLES_ETAPE, avant)} → ${libelle(LIBELLES_ETAPE, apres)}`, details: [] }
    }
    case 'statut': {
      const [avant, apres] = avantApres(d, 'statut')
      const details = typeof d.motif === 'string' ? [`Motif : ${libelle(LIBELLES_MOTIF_ABANDON, d.motif)}`] : []
      return { titre: `Statut : ${libelle(LIBELLES_STATUT_OPERATION, avant)} → ${libelle(LIBELLES_STATUT_OPERATION, apres)}`, details }
    }
    case 'charge': {
      const [avant, apres] = avantApres(d, 'charge')
      return { titre: `Référent : ${nomOuVide(avant, ctx)} → ${nomOuVide(apres, ctx)}`, details: [] }
    }
    case 'modification': {
      if (d.fusion && typeof d.fusion === 'object') {
        const f = d.fusion as Record<string, unknown>
        return { titre: `Client « ${typeof f.source_nom === 'string' ? f.source_nom : 'sans nom'} » fusionné dans ce client`, details: [] }
      }
      const lignes = CHAMPS_MODIFICATION.filter((cle) => cle in d).map((cle) => {
        const [avant, apres] = avantApres(d, cle)
        const [de, a] = [valeurChamp(cle, avant, ctx), valeurChamp(cle, apres, ctx)]
        // Première valeur : « Acte prévu : 16/01/2027 », sans « vide → »
        return `${LIBELLES_CHAMP[cle] ?? cle} : ${de === 'vide' && a !== 'vide' ? a : `${de} → ${a}`}`
      })
      if (lignes.length === 1) return { titre: lignes[0], details: [] }
      return { titre: `${lignes.length} informations modifiées`, details: lignes }
    }
    case 'client_cree': {
      const details = typeof d.charge === 'string' ? [`Chargé : ${nomOuVide(d.charge, ctx)}`] : []
      return { titre: 'Client créé', details }
    }
    case 'statut_client': {
      const [avant, apres] = avantApres(d, 'statut')
      return { titre: `Statut du client : ${libelle(LIBELLES_STATUT_CLIENT, avant)} → ${libelle(LIBELLES_STATUT_CLIENT, apres)}`, details: [] }
    }
    case 'client_charge': {
      const [avant, apres] = avantApres(d, 'charge')
      return { titre: `Chargé du client : ${nomOuVide(avant, ctx)} → ${nomOuVide(apres, ctx)}`, details: [] }
    }
    case 'membre_ajoute': {
      const role = libelle(LIBELLES_ROLE_INTERVENANT, d.role)
      return d.user_id === ev.auteurId
        ? { titre: `A rejoint l’opération (${role})`, details: [] }
        : { titre: `Intervenant ajouté : ${nomOuVide(d.user_id, ctx)} (${role})`, details: [] }
    }
    case 'membre_retire': {
      const role = libelle(LIBELLES_ROLE_INTERVENANT, d.role)
      return d.user_id === ev.auteurId
        ? { titre: `A quitté l’opération (${role})`, details: [] }
        : { titre: `Intervenant retiré : ${nomOuVide(d.user_id, ctx)} (${role})`, details: [] }
    }
    case 'partenaire_ajoute': {
      const nom = typeof d.partenaire_id === 'string' ? ctx.nomPartenaire(d.partenaire_id) ?? 'un partenaire' : 'un partenaire'
      return { titre: `Partenaire ajouté : ${nom} (${libelle(LIBELLES_ROLE_PARTENAIRE, d.role)})`, details: [] }
    }
    case 'fiche_liee': {
      const nom = typeof d.fiche_id === 'string' ? ctx.nomFiche(d.fiche_id) : null
      const details = typeof d.ancien_client === 'string' ? ['Retirée d’un autre client'] : []
      return { titre: nom ? `Fiche liée : ${nom}` : 'Fiche liée', details }
    }
    case 'tache_creee': {
      // « Tâche créée pour Enzo MARCHAND : Refaire les 3D » ; pour soi-même, sans le dire
      const pour = typeof d.assigne !== 'string' ? ', à attribuer' : d.assigne === ev.auteurId ? '' : ` pour ${nomOuVide(d.assigne, ctx)}`
      return { titre: `Tâche créée${pour}${typeof d.titre === 'string' ? ` : ${d.titre}` : ''}`, details: [] }
    }
    case 'email_envoye': {
      const mail = typeof d.email_id === 'string' ? ctx.mail(d.email_id) : null
      const fait = d.simule === true ? 'Mail simulé' : 'Mail envoyé'
      return mail ? { titre: `${fait} à ${mail.a}`, details: [], mail } : { titre: `${fait} au client`, details: [] }
    }
    case 'import_notion': {
      // Interaction client reprise : son type, son texte et qui l'a saisie dans Notion. Une opération reprise n'a
      // pas de détail : ses informations sont dans l'opération elle-même.
      const details = (ev.contenu ?? '').split(/\n+/).map((ligne) => ligne.trim()).filter(Boolean)
      if (typeof d.cree_par === 'string') details.push(`Saisi dans Notion par ${d.cree_par}`)
      return { titre: typeof d.type === 'string' ? `Repris de Notion : ${d.type}` : 'Repris de Notion', details }
    }
  }
  return { titre: 'Événement', details: [] }
}

/** Un document ajouté, supprimé ou rétabli ; plusieurs ajoutés ensemble (regrouperDocuments) tiennent en une ligne. */
export function texteDocuments(evenements: { evenement: string | null; donnees: Record<string, unknown> }[], ctx: ContexteFil): TexteFil {
  const [premier] = evenements
  const document = (e: { donnees: Record<string, unknown> }) => (typeof e.donnees?.document_id === 'string' ? ctx.document(e.donnees.document_id) : null)
  return {
    titre: titreEvenementDocument(estEvenementDocument(premier.evenement) ? premier.evenement : 'document_ajoute', evenements.map((e) => e.donnees?.categorie)),
    details: [], documents: evenements.map(document).filter((x) => x !== null),
    caches: evenements.length > 1 ? evenements.filter((e) => !document(e) && CATEGORIES_CONFIDENTIELLES.some((c) => c === e.donnees?.categorie)).length : 0,
  }
}
