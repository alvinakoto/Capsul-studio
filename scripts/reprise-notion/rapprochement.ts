// Rapprochement des clients (spécification v2, section 10 ; reprise à blanc n°1) : regroupe en dossiers les pages
// Notion qui désignent un même client, sans rien écrire en base. Un dossier deviendra un client de Studio.
//   - Clients Recherche fait foi : chacune de ses pages ouvre un dossier.
//   - Clients Capsul (ancienne base) rejoint un dossier sur un mail ou une clé de nom identique ; sinon il ouvre
//     le sien, gardé seulement si une opération y mène (choix par défaut, section 13).
//   - Une opération rejoint le dossier de son client par une clé identique ; sinon un dossier « à compléter » est
//     créé depuis son texte (un par clé), y compris quand un rapprochement probable ou à valider existe.
//   - Une ligne de la campagne partenaires rejoint un dossier gardé par un mail ou une clé identique.
//   - Les interactions client viendront au passage n°2.
// Fusion automatique seulement sur un mail ou une clé identique ; tout le reste attend une décision
// (decisions.csv), et le choix par défaut de la spécification s'applique en attendant.
import type { CodeBase } from './bases'
import { texte, type PageLue } from './pages'
import { adressesDuChamp, cleDeNom, comparerNoms, type CleDeNom } from './regles'

export type PageSource = Pick<PageLue, 'base' | 'page_id' | 'proprietes'>

export type TypeDecision = 'garder' | 'fusionner_avec' | 'distincts' | 'ignorer' | 'valeur'
export const DECISIONS: TypeDecision[] = ['garder', 'fusionner_avec', 'distincts', 'ignorer', 'valeur']

/** Une ligne de decisions.csv : la page visée, la décision et, pour fusionner_avec et distincts, la page cible. */
export interface Decision {
  base: CodeBase
  page_id: string
  decision: TypeDecision
  cible: string | null
  valeur: string | null
}

export interface PageDuDossier {
  base: CodeBase
  page_id: string
  nom: string
  role: 'principale' | 'complement' | 'operation' | 'campagne'
  /** Comment la page a rejoint le dossier. */
  par: 'principale' | 'mail' | 'cle' | 'decision' | 'texte_operation'
}

export interface Dossier {
  /** Page principale (Clients Recherche, sinon Clients Capsul), ou « operation:<page> » pour un client à compléter. */
  id: string
  origine: 'clients_recherche' | 'clients_capsul' | 'operation'
  nom: string
  aCompleter: boolean
  pages: PageDuDossier[]
}

export interface Candidat {
  dossier: string
  nom: string
  niveau: 'mail' | 'cle' | 'probable' | 'a_valider'
  motif: string
  score?: number
}

export interface CasDouteux {
  base: CodeBase
  page_id: string
  nom: string
  candidats: Candidat[]
  /** Choix par défaut appliqué faute de décision. */
  defaut: string
  /** Autres opérations portant le même nom de client : la décision prise sur la page vaut aussi pour elles. */
  autres?: string[]
}

export interface DoublonInterne {
  base: CodeBase
  motif: 'mail' | 'cle'
  pages: { page_id: string; nom: string }[]
  /** Réunis par une décision fusionner_avec. */
  fusionnes: boolean
}

export interface PageEcartee {
  base: CodeBase
  page_id: string
  nom: string
  motif: 'decision_ignorer' | 'ancienne_base_sans_operation' | 'campagne_client_non_repris' | 'campagne_non_rapprochee'
}

export interface Anomalie {
  base: CodeBase
  page_id: string
  gravite: 'bloquante' | 'a_verifier' | 'info'
  code: string
  message: string
}

/** Bloquant si ecart ≠ 0 : chaque page doit être rattachée à un dossier ou écartée avec son motif. */
export interface Controle {
  base: CodeBase
  pages: number
  rattachees: number
  ecartees: number
  ecart: number
}

export interface Rapprochement {
  dossiers: Dossier[]
  douteux: CasDouteux[]
  doublons: DoublonInterne[]
  ecartees: PageEcartee[]
  anomalies: Anomalie[]
  controles: Controle[]
  decisions: { appliquees: number; sansEffet: Decision[] }
}

export const BASES_RAPPROCHEES: CodeBase[] = ['clients_recherche', 'clients_capsul', 'suivi_projets', 'campagne_partenaires_2025']

/** Nom porté par une page : « Prénom et nom » des bases clients, colonne Client (texte libre) d'une opération. */
export function nomDeLaPage(page: PageSource): string {
  const p = page.proprietes as Record<string, Record<string, unknown> | undefined>
  const brut = page.base === 'suivi_projets' ? texte(p['Client']?.rich_text) : texte(p['Prénom et nom']?.title)
  return brut.replace(/\s+/g, ' ').trim()
}

interface Fiche {
  page: PageSource
  nom: string
  cle: CleDeNom
  mails: string[]
}

export function rapprocher(toutes: PageSource[], decisions: Decision[] = []): Rapprochement {
  const anomalies: Anomalie[] = []
  const douteux: CasDouteux[] = []
  const doublons: DoublonInterne[] = []
  const ecartees: PageEcartee[] = []
  const appliquees = new Set<Decision>()

  // Ordre stable d'une lecture à l'autre : par base, puis par identifiant de page
  const parBase = (base: CodeBase) => toutes.filter((p) => p.base === base).sort((a, b) => (a.page_id < b.page_id ? -1 : 1))
  const fiche = (page: PageSource): Fiche => {
    const nom = nomDeLaPage(page)
    const champ = (page.proprietes as Record<string, { email?: string | null } | undefined>)['E-mail']?.email
    const { adresses, invalides } = adressesDuChamp(champ)
    if (invalides.length) {
      anomalies.push({ base: page.base, page_id: page.page_id, gravite: 'bloquante', code: 'email_invalide', message: `Champ mail invalide : « ${champ} »` })
    }
    return { page, nom, cle: cleDeNom(nom), mails: adresses }
  }
  const decisionDe = (page: PageSource, ...types: TypeDecision[]) =>
    decisions.find((d) => d.base === page.base && d.page_id === page.page_id && types.includes(d.decision))
  const appliquer = (d: Decision | undefined) => { if (d) appliquees.add(d) }

  const dossiers = new Map<string, Dossier>()
  const fichesDuDossier = new Map<string, Fiche[]>()   // pages clients d'un dossier : servent au rapprochement
  const dossierDeLaPage = new Map<string, string>()     // page (toutes bases) → dossier
  const ajouter = (dossier: Dossier, f: Fiche, role: PageDuDossier['role'], par: PageDuDossier['par']) => {
    dossier.pages.push({ base: f.page.base, page_id: f.page.page_id, nom: f.nom, role, par })
    dossierDeLaPage.set(f.page.page_id, dossier.id)
    if (role === 'principale' || role === 'complement') fichesDuDossier.get(dossier.id)!.push(f)
  }
  const ouvrir = (f: Fiche, origine: Dossier['origine'], id = f.page.page_id, aCompleter = false, par: PageDuDossier['par'] = 'principale') => {
    const dossier: Dossier = { id, origine, nom: f.nom, aCompleter, pages: [] }
    dossiers.set(id, dossier)
    fichesDuDossier.set(id, [])
    ajouter(dossier, f, origine === 'operation' ? 'operation' : 'principale', par)
    return dossier
  }
  const ecarter = (f: Fiche, motif: PageEcartee['motif']) => ecartees.push({ base: f.page.base, page_id: f.page.page_id, nom: f.nom, motif })
  /** Dossiers dont une page client a le même mail, puis la même clé (dans cet ordre de préférence). */
  const identiques = (f: Fiche, parmi: Dossier[]) => {
    const parMail = parmi.filter((d) => fichesDuDossier.get(d.id)!.some((g) => g.mails.some((m) => f.mails.includes(m))))
    if (parMail.length) return { niveau: 'mail' as const, dossiers: parMail }
    const parCle = f.cle.cle ? parmi.filter((d) => fichesDuDossier.get(d.id)!.some((g) => g.cle.cle === f.cle.cle)) : []
    return { niveau: 'cle' as const, dossiers: parCle }
  }
  /** Rapprochements probables ou à valider : le plus proche de chaque dossier. */
  const proches = (f: Fiche, parmi: Dossier[]): Candidat[] => {
    const rang = { probable: 0, a_valider: 1 }
    const candidats: Candidat[] = []
    for (const d of parmi) {
      let meilleur: Candidat | null = null
      for (const g of fichesDuDossier.get(d.id)!) {
        const p = comparerNoms(f.cle, g.cle)
        if (!p || p.niveau === 'cle') continue
        const c: Candidat = { dossier: d.id, nom: d.nom, niveau: p.niveau, motif: p.motif, ...(p.score !== undefined ? { score: p.score } : {}) }
        if (!meilleur || rang[c.niveau as 'probable' | 'a_valider'] < rang[meilleur.niveau as 'probable' | 'a_valider']
          || (c.niveau === meilleur.niveau && (c.score ?? 1) > (meilleur.score ?? 1))) meilleur = c
      }
      if (meilleur) candidats.push(meilleur)
    }
    return candidats.sort((a, b) => (a.niveau === b.niveau ? (b.score ?? 1) - (a.score ?? 1) : a.niveau === 'probable' ? -1 : 1))
  }
  const doublonsDe = (base: CodeBase, fiches: Fiche[]) => {
    const groupes = new Map<string, { motif: 'mail' | 'cle'; fiches: Fiche[] }>()
    for (const f of fiches) {
      for (const m of f.mails) (groupes.get(`mail:${m}`) ?? groupes.set(`mail:${m}`, { motif: 'mail', fiches: [] }).get(`mail:${m}`)!).fiches.push(f)
      if (f.cle.cle) (groupes.get(`cle:${f.cle.cle}`) ?? groupes.set(`cle:${f.cle.cle}`, { motif: 'cle', fiches: [] }).get(`cle:${f.cle.cle}`)!).fiches.push(f)
    }
    const vus = new Set<string>()
    for (const { motif, fiches: g } of groupes.values()) {
      if (g.length < 2) continue
      const signature = g.map((f) => f.page.page_id).sort().join(',')
      if (vus.has(signature)) continue
      vus.add(signature)
      doublons.push({ base, motif, pages: g.map((f) => ({ page_id: f.page.page_id, nom: f.nom })), fusionnes: false })
    }
  }

  // 1. Clients Recherche : une page, un dossier
  const fichesCr: Fiche[] = []
  for (const page of parBase('clients_recherche')) {
    const f = fiche(page)
    const ignorer = decisionDe(page, 'ignorer')
    if (ignorer) { appliquer(ignorer); ecarter(f, 'decision_ignorer'); continue }
    fichesCr.push(f)
    ouvrir(f, 'clients_recherche')
  }
  doublonsDe('clients_recherche', fichesCr)
  const dossiersCr = [...dossiers.values()]

  // 2. Clients Capsul : rejoint un dossier de Clients Recherche sur un mail ou une clé identique, sinon ouvre le sien
  const fichesCcSeules: Fiche[] = []
  for (const page of parBase('clients_capsul')) {
    const f = fiche(page)
    const ignorer = decisionDe(page, 'ignorer')
    if (ignorer) { appliquer(ignorer); ecarter(f, 'decision_ignorer'); continue }
    const distincts = decisions.filter((d) => d.base === page.base && d.page_id === page.page_id && d.decision === 'distincts')
    const permis = dossiersCr.filter((d) => !distincts.some((x) => x.cible && dossierDeLaPage.get(x.cible) === d.id))
    distincts.forEach(appliquer)
    const { niveau, dossiers: trouves } = identiques(f, permis)
    if (trouves.length === 1) { ajouter(trouves[0], f, 'complement', niveau); continue }
    if (trouves.length > 1) {
      douteux.push({ base: page.base, page_id: page.page_id, nom: f.nom, defaut: 'fiche de l\'ancienne base gardée à part',
        candidats: trouves.map((d) => ({ dossier: d.id, nom: d.nom, niveau, motif: niveau === 'mail' ? 'mail_identique' : 'cle_identique' })) })
    } else {
      const candidats = proches(f, permis)
      if (candidats.length) douteux.push({ base: page.base, page_id: page.page_id, nom: f.nom, candidats, defaut: 'fiche de l\'ancienne base gardée à part' })
    }
    fichesCcSeules.push(f)
    ouvrir(f, 'clients_capsul')
  }
  doublonsDe('clients_capsul', fichesCcSeules)

  // 3. Fusions décidées entre fiches clients (doublons, rapprochements probables ou à valider)
  for (const d of decisions.filter((x) => x.decision === 'fusionner_avec' && (x.base === 'clients_recherche' || x.base === 'clients_capsul'))) {
    const source = dossierDeLaPage.get(d.page_id)
    const cible = d.cible ? dossierDeLaPage.get(d.cible) : undefined
    if (!source || !cible || source === cible) continue
    const ds = dossiers.get(source)!
    const dc = dossiers.get(cible)!
    if (ds.origine === 'clients_recherche' && dc.origine === 'clients_capsul') continue   // Clients Recherche fait foi
    for (const p of ds.pages) {
      dc.pages.push({ ...p, role: p.role === 'principale' ? 'complement' : p.role, par: 'decision' })
      dossierDeLaPage.set(p.page_id, dc.id)
    }
    fichesDuDossier.get(dc.id)!.push(...fichesDuDossier.get(ds.id)!)
    dossiers.delete(ds.id)
    fichesDuDossier.delete(ds.id)
    appliquer(d)
    for (const g of doublons) if (g.pages.some((p) => p.page_id === d.page_id) && g.pages.some((p) => p.page_id === d.cible)) g.fusionnes = true
  }

  // 4. Opérations : dossier de même clé, sinon client « à compléter » créé depuis le texte (un dossier par clé).
  // Même clé = même client : une décision prise sur une opération vaut pour toutes celles de même nom, et un cas
  // douteux n'apparaît qu'une fois par nom.
  const aCompleterParCle = new Map<string, Dossier>()
  const decisionParCle = new Map<string, Decision>()
  for (const page of parBase('suivi_projets')) {
    const d = decisionDe(page, 'fusionner_avec')
    const cle = cleDeNom(nomDeLaPage(page)).cle
    if (d && cle && !decisionParCle.has(cle)) decisionParCle.set(cle, d)
  }
  const douteuxParCle = new Map<string, CasDouteux>()
  const signaler = (f: Fiche, cas: Omit<CasDouteux, 'base' | 'page_id' | 'nom'>) => {
    const existant = douteuxParCle.get(f.cle.cle)
    if (existant) { (existant.autres ??= []).push(f.page.page_id); return }
    const nouveau: CasDouteux = { base: f.page.base, page_id: f.page.page_id, nom: f.nom, ...cas }
    douteuxParCle.set(f.cle.cle, nouveau)
    douteux.push(nouveau)
  }
  for (const page of parBase('suivi_projets')) {
    const f = fiche(page)
    const ignorer = decisionDe(page, 'ignorer')
    if (ignorer) { appliquer(ignorer); ecarter(f, 'decision_ignorer'); continue }
    if (!f.cle.cle) {
      anomalies.push({ base: page.base, page_id: page.page_id, gravite: 'bloquante', code: 'operation_sans_client', message: 'Opération sans client : colonne Client vide' })
      continue
    }
    const fusion = decisionDe(page, 'fusionner_avec') ?? decisionParCle.get(f.cle.cle)
    const cibleDecidee = fusion?.cible ? dossierDeLaPage.get(fusion.cible) : undefined
    if (cibleDecidee && dossiers.has(cibleDecidee)) { appliquer(fusion); ajouter(dossiers.get(cibleDecidee)!, f, 'operation', 'decision'); continue }
    const clients = [...dossiers.values()].filter((d) => d.origine !== 'operation')
    const exacts = clients.filter((d) => fichesDuDossier.get(d.id)!.some((g) => g.cle.cle === f.cle.cle))
      .sort((a, b) => (a.origine === b.origine ? 0 : a.origine === 'clients_recherche' ? -1 : 1))
    if (exacts.length) {
      ajouter(exacts[0], f, 'operation', 'cle')
      if (exacts.length > 1) {
        signaler(f, { defaut: `rattachée à « ${exacts[0].nom} »`, candidats: exacts.map((d) => ({ dossier: d.id, nom: d.nom, niveau: 'cle' as const, motif: 'cle_ambigue' })) })
      }
      continue
    }
    const candidats = proches(f, clients)
    if (candidats.length) signaler(f, { candidats, defaut: 'client « à compléter » créé depuis le texte de l\'opération' })
    const existant = aCompleterParCle.get(f.cle.cle)
    if (existant) ajouter(existant, f, 'operation', 'texte_operation')
    else aCompleterParCle.set(f.cle.cle, ouvrir(f, 'operation', `operation:${page.page_id}`, true, 'texte_operation'))
  }

  // 5. Fiches de l'ancienne base sans aucune opération : non reprises, sauf décision « garder » (section 13)
  const retenues = new Map<string, Dossier>()
  for (const d of dossiers.values()) {
    const garder = d.origine === 'clients_capsul' ? decisions.find((x) => x.decision === 'garder' && d.pages.some((p) => p.page_id === x.page_id)) : undefined
    if (d.origine === 'clients_capsul' && !d.pages.some((p) => p.role === 'operation') && !garder) {
      for (const p of d.pages) ecartees.push({ base: p.base, page_id: p.page_id, nom: p.nom, motif: 'ancienne_base_sans_operation' })
      continue
    }
    appliquer(garder)
    retenues.set(d.id, d)
  }
  const nonRetenues = [...dossiers.values()].filter((d) => !retenues.has(d.id))

  // 6. Campagne partenaires : dossier retenu de même mail ou de même clé, sinon non rattachée (archive CSV)
  for (const page of parBase('campagne_partenaires_2025')) {
    const f = fiche(page)
    const ignorer = decisionDe(page, 'ignorer')
    if (ignorer) { appliquer(ignorer); ecarter(f, 'decision_ignorer'); continue }
    const fusion = decisionDe(page, 'fusionner_avec')
    const cibleDecidee = fusion?.cible ? dossierDeLaPage.get(fusion.cible) : undefined
    if (cibleDecidee && retenues.has(cibleDecidee)) { appliquer(fusion); ajouter(retenues.get(cibleDecidee)!, f, 'campagne', 'decision'); continue }
    const clients = [...retenues.values()].filter((d) => d.origine !== 'operation')
    const { niveau, dossiers: trouves } = identiques(f, clients)
    if (trouves.length === 1) { ajouter(trouves[0], f, 'campagne', niveau); continue }
    if (trouves.length > 1) {
      douteux.push({ base: page.base, page_id: page.page_id, nom: f.nom, defaut: 'ligne non rattachée (archive CSV)',
        candidats: trouves.map((d) => ({ dossier: d.id, nom: d.nom, niveau, motif: niveau === 'mail' ? 'mail_identique' : 'cle_identique' })) })
      ecarter(f, 'campagne_non_rapprochee')
      continue
    }
    if (identiques(f, nonRetenues).dossiers.length) { ecarter(f, 'campagne_client_non_repris'); continue }
    const candidats = proches(f, clients)
    if (candidats.length) douteux.push({ base: page.base, page_id: page.page_id, nom: f.nom, candidats, defaut: 'ligne non rattachée (archive CSV)' })
    ecarter(f, 'campagne_non_rapprochee')
  }

  // 7. Contrôle : pages = rattachées + écartées, base par base
  const rattachees = new Set([...retenues.values()].flatMap((d) => d.pages.map((p) => `${p.base}:${p.page_id}`)))
  const controles = BASES_RAPPROCHEES.map((base) => {
    const pages = toutes.filter((p) => p.base === base)
    const r = pages.filter((p) => rattachees.has(`${base}:${p.page_id}`)).length
    const e = ecartees.filter((x) => x.base === base).length
    return { base, pages: pages.length, rattachees: r, ecartees: e, ecart: pages.length - r - e }
  })

  return {
    dossiers: [...retenues.values()],
    douteux,
    doublons,
    ecartees,
    anomalies,
    controles,
    decisions: { appliquees: appliquees.size, sansEffet: decisions.filter((d) => !appliquees.has(d)) },
  }
}

// ─── decisions.csv ──────────────────────────────────────────────────────────────────────────────────────────────

/** Découpe une ligne CSV séparée par des points-virgules, guillemets doubles compris. */
function cellules(ligne: string): string[] {
  const res: string[] = []
  let courant = ''
  let entreGuillemets = false
  for (let i = 0; i < ligne.length; i++) {
    const c = ligne[i]
    if (entreGuillemets) {
      if (c === '"' && ligne[i + 1] === '"') { courant += '"'; i++ }
      else if (c === '"') entreGuillemets = false
      else courant += c
    } else if (c === '"') entreGuillemets = true
    else if (c === ';') { res.push(courant); courant = '' }
    else courant += c
  }
  res.push(courant)
  return res.map((x) => x.trim())
}

/**
 * Lit decisions.csv (base;page_id;decision;cible;valeur;commentaire). Une ligne sans décision est ignorée (le
 * défaut s'applique) ; une décision inconnue est une erreur, pour qu'une faute de frappe ne passe pas inaperçue.
 */
export function lireDecisions(contenu: string): Decision[] {
  const lignes = contenu.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim())
  const entete = cellules(lignes.shift() ?? '').map((c) => c.toLowerCase())
  const col = (nom: string) => entete.indexOf(nom)
  for (const nom of ['base', 'page_id', 'decision']) if (col(nom) < 0) throw new Error(`decisions.csv : colonne « ${nom} » absente`)
  const decisions: Decision[] = []
  lignes.forEach((ligne, i) => {
    const c = cellules(ligne)
    const decision = (c[col('decision')] ?? '').toLowerCase()
    if (!decision) return
    if (!DECISIONS.includes(decision as TypeDecision)) throw new Error(`decisions.csv, ligne ${i + 2} : décision « ${decision} » inconnue (${DECISIONS.join(', ')})`)
    decisions.push({
      base: c[col('base')] as CodeBase,
      page_id: c[col('page_id')],
      decision: decision as TypeDecision,
      cible: (col('cible') >= 0 && c[col('cible')]) || null,
      valeur: (col('valeur') >= 0 && c[col('valeur')]) || null,
    })
  })
  return decisions
}
