// Import des opérations, reprise à blanc n°2 (spécification v2, section 10, « Suivi Projets Client ») : des pages
// d'opérations du rapprochement aux lignes de operations et operation_membres, et aux événements « Repris de
// Notion » du fil (une opération, une interaction client). Aucune base ici : l'écriture est dans importer.ts.
//
// Choix d'Alvin du 14 décembre 2026 : le chargé historique est le premier nom de la colonne qui n'est pas la
// déco (anciens collaborateurs compris) ; les partenaires ne viennent pas de Notion (aucune relation) ; la fiche
// liée est reportée à la répétition générale. Les fichiers (devis, fiche projet) viendront avec le stockage privé.
import type { CodeBase } from './bases'
import type { AnomaliePrevue } from './import-clients'
import type { PersonneNotion } from './membres'
import { texte, type PageLue } from './pages'
import type { Decision, Rapprochement } from './rapprochement'
import {
  etapeEtStatut, natureDesEtiquettes, ORDRE_ETAPES, premierChargeActif, prixObtenu, typeBien, villeDeLOperation,
  type CompteStudio, type EtapeOperation, type StatutOperation, type VilleCatalogue,
} from './regles'

export interface LigneOperation {
  adresse: string
  ville_id: string | null
  ville_autre: string | null
  type_bien: string | null
  nature: 'locatif' | 'marchand'
  projet_supp: boolean
  etape: EtapeOperation
  statut: StatutOperation
  motif_abandon: 'archive_notion' | null
  /** Référent : premier chargé actif de « Personne assignées », la direction en dernier. */
  charge_id: string | null
  charge_historique: string | null
  intervenants_historiques: string[]
  date_offre_validee: string | null
  date_compromis: string | null
  date_limite_pret: string | null
  date_acte_prevue: string | null
  date_acte: string | null
  prix_affiche: number | null
  prix_achat: number | null
  budget_travaux: number | null
  budget_decoration: number | null
  honoraires_achat_factures: number | null
  notion_id: string
  import_notion: Record<string, unknown>
  /** Création de la page dans Notion. */
  created_at: string
}

export interface IntervenantPrevu { user_id: string; role: 'deco' | 'suivi' }

export interface OperationPrevue {
  page_id: string
  /** Dossier du rapprochement : son client porte l'opération. */
  dossier: string
  operation: LigneOperation
  /** Intervenants, référent exclu (le trigger c_operations_apres l'ajoute en « charge »). */
  intervenants: IntervenantPrevu[]
  /** Clé de reprise de l'événement « Repris de Notion » (activites.donnees.notion_ref). */
  notion_ref: string
}

export interface InteractionPrevue {
  page_id: string
  dossier: string
  contenu: string | null
  created_at: string
  donnees: Record<string, unknown>
  notion_ref: string
}

/** Colonnes dont la somme par année de création est contrôlée, et la propriété Notion d'origine. */
export const COLONNES_SOMMEES = {
  prix_affiche: 'Prix d\'achat',
  budget_travaux: 'Budget Travaux',
  budget_decoration: 'Budget Décoration',
  honoraires_achat_factures: 'Honoraires CAPSUL achat',
} as const

export interface PlanOperations {
  operations: OperationPrevue[]
  interactions: InteractionPrevue[]
  anomalies: AnomaliePrevue[]
  /** Effectifs attendus par étape et statut (« etape/statut »). */
  croise: Record<string, number>
  /** Sommes attendues par année de création : colonnes Studio, prix obtenu et valeurs brutes de Notion. */
  sommes: Record<string, Record<string, number>>
  /** Fichiers listés dans les pages reprises, laissés à la répétition générale. */
  fichiersNonRepris: number
  /** Interactions sans client repris : listées, non reprises. */
  interactionsEcartees: { page_id: string; titre: string; motif: 'sans_client' | 'client_non_repris' }[]
}

export interface OptionsOperations {
  /** Jour de l'import (AAAA-MM-JJ, heure de Paris) : un acte passé est une date réelle, un acte à venir une date prévue. */
  jour: string
  /** Exploitations recherchées du client de chaque dossier (nature à vérifier pour un client seulement RP). */
  exploitationsDuDossier: Map<string, string[]>
}

type ValeurNotion = {
  type?: string; title?: unknown; rich_text?: unknown; number?: number | null; date?: { start?: string | null } | null
  select?: { name: string } | null; multi_select?: { name: string }[]; status?: { name: string } | null
  people?: { id: string; name?: string }[]; relation?: { id: string }[]; created_by?: { id: string; name?: string }
}
const prop = (page: PageLue, nom: string) => (page.proprietes as Record<string, ValeurNotion | undefined>)[nom]
const dateDe = (page: PageLue, nom: string) => prop(page, nom)?.date?.start?.slice(0, 10) ?? null
const nombreDe = (page: PageLue, nom: string) => { const n = prop(page, nom)?.number; return typeof n === 'number' ? n : null }

/** Décision « valeur » sur une opération : prix obtenu donné par Lucas ou Alvin (« 185000 », « 185 000 € »). */
function prixDecide(d: Decision | undefined): number | null | undefined {
  if (!d?.valeur) return undefined
  const n = Number(d.valeur.replace(/[\s  €]/g, '').replace(',', '.'))
  return Number.isFinite(n) && n >= 0 ? n : null
}

export function planifierOperations(
  r: Rapprochement,
  pages: PageLue[],
  personnes: Map<string, PersonneNotion>,
  catalogue: VilleCatalogue[],
  decisions: Decision[],
  options: OptionsOperations,
): PlanOperations {
  const lues = new Map(pages.map((p) => [`${p.base}:${p.page_id}`, p]))
  const anomalies: AnomaliePrevue[] = []
  const signaler = (page_id: string | null, base: CodeBase | null, gravite: AnomaliePrevue['gravite'], code: string, message: string, donnees?: Record<string, unknown>) =>
    anomalies.push({ base: page_id ? base : null, page_id, gravite, code, message, ...(donnees ? { donnees } : {}) })
  const compteDe = (id: string): CompteStudio | null => personnes.get(id)?.compte ?? null
  const estDeco = (c: CompteStudio | null) => !!c && c.fonctions.includes('deco') && !c.fonctions.includes('charge')
  const nomDe = (id: string) => {
    const p = personnes.get(id)
    return p?.compte?.nom ?? p?.nom ?? (p?.ancien ? 'Ancien collaborateur' : null)
  }
  // Référent par défaut d'une opération en cours sans chargé actif : la direction (« Lucas référent, à réattribuer »)
  const direction = [...personnes.values()].map((p) => p.compte).find((c) => !!c && c.actif && c.fonctions.includes('direction') && c.fonctions.includes('charge')) ?? null

  const operations: OperationPrevue[] = []
  const croise: Record<string, number> = {}
  const sommes: Record<string, Record<string, number>> = {}
  const ajouterSomme = (annee: string, cle: string, v: number | null) => {
    if (v === null) return
    sommes[annee] ??= {}
    sommes[annee][cle] = Math.round(((sommes[annee][cle] ?? 0) + v) * 100) / 100
  }
  let fichiersNonRepris = 0

  for (const d of r.dossiers) {
    const pagesOps = d.pages.filter((p) => p.role === 'operation').map((p) => lues.get(`${p.base}:${p.page_id}`)).filter((p): p is PageLue => !!p)
    const premiere = [...pagesOps].sort((a, b) => (a.cree_le < b.cree_le ? -1 : a.cree_le > b.cree_le ? 1 : 0))[0]
    for (const page of pagesOps) {
      const id = page.page_id
      const ici = (gravite: AnomaliePrevue['gravite'], code: string, message: string, donnees?: Record<string, unknown>) => signaler(id, 'suivi_projets', gravite, code, message, donnees)
      const adresse = texte(prop(page, 'Adresse du projet')?.title).replace(/\s+/g, ' ').trim()
      if (adresse.length < 3 || adresse.length > 200) ici('bloquante', 'adresse_invalide', `Adresse vide ou trop longue : « ${adresse} »`)

      // Dates : un acte passé (ou du jour) est réel, un acte à venir est prévu
      const offre = dateDe(page, 'Date offre validée')
      const compromis = dateDe(page, 'Date signature compromis')
      const limite = dateDe(page, 'Date limite obtention prêt')
      const acte = dateDe(page, 'Date acte authentique')
      const etat = prop(page, 'État')?.status?.name ?? null
      const etapeNotion = prop(page, 'Etape')?.status?.name ?? null
      const es = etapeEtStatut(etat, etapeNotion, { offre, compromis, acte })
      if (!es) {
        ici('bloquante', 'etape_inconnue', `Étape « ${etapeNotion} » ou état « ${etat} » inconnus de la table Étape × État`)
        continue
      }
      if (es.aVerifier) ici('a_verifier', es.aVerifier, `Étape « ${etapeNotion} », état « ${etat ?? 'vide'} » : ${es.etape}, ${es.statut}`)
      if ((offre && compromis && compromis < offre) || (compromis && acte && acte < compromis) || (offre && acte && acte < offre)) {
        ici('a_verifier', 'dates_incoherentes', `Dates dans le désordre (offre ${offre ?? '-'}, compromis ${compromis ?? '-'}, acte ${acte ?? '-'})`)
      }
      if (es.statut === 'en_cours' || es.statut === 'standby') {
        const rang = ORDRE_ETAPES.indexOf(es.etape)
        if (acte && acte <= options.jour && rang < ORDRE_ETAPES.indexOf('acte_authentique')) ici('a_verifier', 'acte_passe_etape_anterieure', `Acte du ${acte} passé, étape ${es.etape} dans Notion`)
        if (!compromis && rang >= ORDRE_ETAPES.indexOf('compromis')) ici('a_verifier', 'compromis_sans_date', `Étape ${es.etape} sans date de signature du compromis`)
      }

      // Montants
      const prixAffiche = nombreDe(page, 'Prix d\'achat')
      const remise = nombreDe(page, 'Montant négocié')
      const decide = prixDecide(decisions.find((x) => x.base === 'suivi_projets' && x.page_id === id && x.decision === 'valeur'))
      let prixAchat: number | null
      if (decide === null) { ici('bloquante', 'valeur_illisible', 'Décision « valeur » illisible : un montant en euros est attendu'); prixAchat = null }
      else if (decide !== undefined) prixAchat = decide
      else {
        const p = prixObtenu(prixAffiche, remise)
        prixAchat = p.prix
        if (p.anomalie === 'remise_trop_grande') ici('a_verifier', 'remise_trop_grande', `Montant négocié de ${remise} pour un prix de ${prixAffiche} : prix obtenu laissé vide (décision « valeur » pour le donner)`)
        if (p.anomalie === 'remise_sans_prix') ici('a_verifier', 'remise_sans_prix', `Montant négocié de ${remise} sans prix d'achat : prix obtenu laissé vide`)
      }
      const montants = {
        prix_affiche: prixAffiche, prix_achat: prixAchat, budget_travaux: nombreDe(page, 'Budget Travaux'),
        budget_decoration: nombreDe(page, 'Budget Décoration'), honoraires_achat_factures: nombreDe(page, 'Honoraires CAPSUL achat'),
      }
      for (const [col, v] of Object.entries(montants)) if (v !== null && (v < 0 || v >= 1e10)) ici('bloquante', 'montant_invalide', `${col} hors limites : ${v}`)

      // Type, nature, ville
      const optionType = prop(page, 'Type')?.select?.name ?? null
      const type = typeBien(optionType)
      if (type === undefined) ici('bloquante', 'type_inconnu', `Type de bien inconnu de la table de reprise : « ${optionType} »`)
      const etiquettes = (prop(page, 'Étiquettes')?.multi_select ?? []).map((o) => o.name)
      const { nature, projet_supp, inconnues } = natureDesEtiquettes(etiquettes)
      for (const e of inconnues) ici('bloquante', 'etiquette_inconnue', `Étiquette inconnue de la table de reprise : « ${e} »`)
      if (projet_supp && premiere?.page_id === id) ici('a_verifier', 'projet_supp_premiere_operation', 'Projet supp. sur la première opération connue du client (son premier projet est peut-être antérieur à Notion)')
      const exploitations = options.exploitationsDuDossier.get(d.id) ?? []
      if (nature === 'locatif' && exploitations.length === 1 && exploitations[0] === 'rp') ici('a_verifier', 'nature_a_verifier', 'Client qui ne recherche qu\'une résidence principale : nature de l\'opération à vérifier')
      const optionVille = prop(page, 'Ville')?.select?.name ?? null
      const ville = villeDeLOperation(optionVille, adresse, catalogue)
      if (ville.aVerifier === 'ville_deduite_de_l_adresse') ici('a_verifier', 'ville_deduite_de_l_adresse', `Ville « ${optionVille ?? 'vide'} » dans Notion, déduite de l'adresse`)
      if (ville.aVerifier === 'ville_a_completer') ici('a_verifier', 'ville_a_completer', `Ville « ${optionVille ?? 'vide'} » dans Notion, introuvable dans l'adresse : à compléter`)
      if (ville.ville_autre) ici('info', 'ville_hors_catalogue', `Ville hors catalogue, gardée en texte : ${ville.ville_autre}`)

      // Personnes : référent, intervenants, chargé historique, anciens collaborateurs
      const ids = [...new Set((prop(page, 'Personne assignées')?.people ?? []).map((u) => u.id))]
      const comptes = ids.map(compteDe)
      let referent = premierChargeActif(comptes, { directionEnDernier: true })
      if (!referent && (es.statut === 'en_cours' || es.statut === 'standby')) {
        if (direction) {
          referent = direction
          ici('a_verifier', 'referent_par_defaut', `Opération ${es.statut === 'standby' ? 'en standby' : 'en cours'} sans chargé actif dans Notion : référent ${direction.nom ?? 'de la direction'}, à réattribuer`)
        } else ici('bloquante', 'referent_introuvable', 'Opération en cours sans chargé actif, et aucun compte de direction actif pour la reprendre')
      }
      const premierNonDeco = ids.find((x) => !estDeco(compteDe(x)))
      const chargeHistorique = premierNonDeco ? nomDe(premierNonDeco) : null
      const intervenants: IntervenantPrevu[] = []
      const historiques: string[] = []
      for (const x of ids) {
        const c = compteDe(x)
        if (c && referent && c.id === referent.id) continue
        if (c && c.actif) { if (!intervenants.some((i) => i.user_id === c.id)) intervenants.push({ user_id: c.id, role: estDeco(c) ? 'deco' : 'suivi' }); continue }
        const nom = nomDe(x)
        if (nom && !historiques.includes(nom)) historiques.push(nom)
      }

      if ((prop(page, 'Résumé')?.rich_text as unknown[] | undefined)?.length) ici('info', 'resume_non_vide', 'Résumé renseigné dans Notion : gardé dans import_notion')
      fichiersNonRepris += page.fichiers.length

      const annee = page.cree_le.slice(0, 4)
      for (const [col, nomNotion] of Object.entries(COLONNES_SOMMEES)) {
        ajouterSomme(annee, col, montants[col as keyof typeof montants])
        ajouterSomme(annee, `notion:${nomNotion}`, nombreDe(page, nomNotion))
      }
      ajouterSomme(annee, 'prix_achat', prixAchat)
      ajouterSomme(annee, 'notion:Montant négocié', remise)
      croise[`${es.etape}/${es.statut}`] = (croise[`${es.etape}/${es.statut}`] ?? 0) + 1

      operations.push({
        page_id: id,
        dossier: d.id,
        operation: {
          adresse, ville_id: ville.ville_id, ville_autre: ville.ville_autre, type_bien: type ?? null, nature, projet_supp,
          etape: es.etape, statut: es.statut, motif_abandon: es.motif_abandon,
          charge_id: referent?.id ?? null, charge_historique: chargeHistorique, intervenants_historiques: historiques,
          date_offre_validee: offre, date_compromis: compromis, date_limite_pret: limite,
          date_acte_prevue: acte && acte > options.jour ? acte : null, date_acte: acte && acte <= options.jour ? acte : null,
          ...montants,
          notion_id: id,
          import_notion: { base: 'suivi_projets', page_id: id, cree_le: page.cree_le, proprietes: page.proprietes },
          created_at: page.cree_le,
        },
        intervenants: intervenants.sort((a, b) => (a.user_id < b.user_id ? -1 : 1)),
        notion_ref: `suivi_projets:${id}`,
      })
    }
  }

  // Interactions client : un événement daté sur le client rapproché (relation vers l'ancienne base)
  const dossierDeLaPage = new Map(r.dossiers.flatMap((d) => d.pages.map((p) => [p.page_id, d.id])))
  const interactions: InteractionPrevue[] = []
  const interactionsEcartees: PlanOperations['interactionsEcartees'] = []
  for (const page of pages.filter((p) => p.base === 'interactions').sort((a, b) => (a.page_id < b.page_id ? -1 : 1))) {
    const titre = texte(prop(page, 'Nom')?.title).trim()
    const cibles = (prop(page, 'Client')?.relation ?? []).map((x) => x.id)
    const dossier = cibles.map((x) => dossierDeLaPage.get(x)).find((x) => x)
    if (!dossier) {
      const motif = cibles.length ? 'client_non_repris' : 'sans_client'
      interactionsEcartees.push({ page_id: page.page_id, titre, motif })
      signaler(page.page_id, 'interactions', 'info', `interaction_${motif}`, `Interaction « ${titre} » ${motif === 'sans_client' ? 'sans client' : 'dont le client n\'est pas repris'} : non reprise`)
      continue
    }
    const corps = (page.contenu ?? '').trim()
    let contenu = [titre, corps].filter(Boolean).join('\n\n') || null
    if (contenu && contenu.length > 5000) {
      signaler(page.page_id, 'interactions', 'a_verifier', 'interaction_tronquee', `Texte de ${contenu.length} caractères, coupé à 5 000`)
      contenu = contenu.slice(0, 5000)
    }
    const auteur = prop(page, 'Créé par')?.created_by
    const jour = dateDe(page, 'Date')
    interactions.push({
      page_id: page.page_id,
      dossier,
      contenu,
      created_at: jour ? `${jour}T12:00:00.000Z` : page.cree_le,
      donnees: {
        notion_ref: `interactions:${page.page_id}`, base: 'interactions', page_id: page.page_id,
        type: prop(page, 'Type')?.select?.name ?? null, titre: titre || null,
        cree_par: auteur ? nomDe(auteur.id) ?? auteur.name ?? null : null,
      },
      notion_ref: `interactions:${page.page_id}`,
    })
  }

  return { operations, interactions, anomalies, croise, sommes, fichiersNonRepris, interactionsEcartees }
}
