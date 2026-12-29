// Rapprochement des clients d'une lecture de Notion (spécification v2, section 10 ; reprise à blanc n°1). Aucune
// écriture en base : le rapprochement se lit dans le rapport, puis l'import (étape suivante) suit ses dossiers.
//
//   npx tsx scripts/reprise-notion/rapprocher.ts                                dernière lecture, avec les décisions déjà
//                                                                              prises (la sienne, sinon la plus récente)
//   npx tsx scripts/reprise-notion/rapprocher.ts <dossier de lecture>
//   npx tsx scripts/reprise-notion/rapprocher.ts --decisions <decisions.csv>    décisions de Lucas et Alvin
//   npx tsx scripts/reprise-notion/rapprocher.ts --sans-decisions               choix par défaut seulement
//   npx tsx scripts/reprise-notion/rapprocher.ts --public <fichier.md>          résumé chiffré, versionnable
//
// Écrit dans le dossier de la lecture (ignoré par git : noms de clients) : rapprochement.md (rapport complet),
// rapprochement.json (dossiers, pour l'import) et decisions-a-remplir.csv (cas douteux et doublons, à décider ;
// decisions.csv se range dans SharePoint, jamais dans le dépôt). Code de sortie 1 si un contrôle bloque.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { BASES, type CodeBase } from './bases'
import { derniereLecture, ecrireJson, lireJson, lireJsonl, RACINE, trouverDecisions } from './commun'
import type { PageLue } from './pages'
import { lireDecisions, rapprocher, type Candidat, type PageEcartee, type Rapprochement } from './rapprochement'

const NOM_BASE = Object.fromEntries(BASES.map((b) => [b.code, b.nom])) as Record<CodeBase, string>
const NIVEAU: Record<Candidat['niveau'], string> = { mail: 'même mail', cle: 'même nom', probable: 'probable', a_valider: 'à valider' }
const MOTIF: Record<string, string> = {
  mail_identique: 'même mail',
  cle_identique: 'même clé de nom',
  cle_ambigue: 'même nom, plusieurs clients',
  cle_incluse: 'nom inclus dans l\'autre',
  groupe_partiel: 'une personne en commun',
  prenom_proche: 'un mot à deux lettres près',
  trigrammes: 'noms ressemblants',
}
const ECARTEE: Record<PageEcartee['motif'], string> = {
  decision_ignorer: 'ignorée par décision',
  ancienne_base_sans_operation: 'ancienne base, aucune opération (non reprise par défaut)',
  campagne_client_non_repris: 'campagne : client de l\'ancienne base non repris',
  campagne_non_rapprochee: 'campagne : aucun client correspondant',
}

const cellule = (t: string) => t.replace(/\|/g, '\\|').replace(/\n/g, ' ')
const candidat = (c: Candidat) => `${c.nom} (${NIVEAU[c.niveau]}, ${MOTIF[c.motif] ?? c.motif}${c.score !== undefined ? ` ${String(c.score).replace('.', ',')}` : ''})`

/** Chiffres du rapprochement, communs au rapport complet et au résumé versionnable. */
export function bilan(r: Rapprochement) {
  const pages = r.dossiers.flatMap((d) => d.pages.map((p) => ({ ...p, dossier: d })))
  const compte = (f: (x: (typeof pages)[number]) => boolean) => pages.filter(f).length
  return {
    clients: r.dossiers.length,
    clientsRecherche: r.dossiers.filter((d) => d.origine === 'clients_recherche').length,
    ancienneBase: r.dossiers.filter((d) => d.origine === 'clients_capsul').length,
    aCompleter: r.dossiers.filter((d) => d.aCompleter).length,
    ancienneBaseRattachee: compte((p) => p.base === 'clients_capsul' && p.role === 'complement'),
    operationsClientExistant: compte((p) => p.role === 'operation' && !p.dossier.aCompleter),
    operationsACompleter: compte((p) => p.role === 'operation' && p.dossier.aCompleter),
    campagneRattachee: compte((p) => p.role === 'campagne'),
    probables: r.douteux.filter((d) => d.candidats.some((c) => c.niveau === 'probable')).length,
    aValider: r.douteux.filter((d) => !d.candidats.some((c) => c.niveau === 'probable') && d.candidats.some((c) => c.niveau === 'a_valider')).length,
    ambigus: r.douteux.filter((d) => d.candidats.every((c) => c.niveau === 'mail' || c.niveau === 'cle')).length,
    doublons: r.doublons.filter((g) => !g.fusionnes).length,
    ecartees: Object.fromEntries(Object.keys(ECARTEE).map((m) => [m, r.ecartees.filter((e) => e.motif === m).length])) as Record<PageEcartee['motif'], number>,
    bloquantes: r.anomalies.filter((a) => a.gravite === 'bloquante').length,
    bloque: r.controles.some((c) => c.ecart !== 0) || r.anomalies.some((a) => a.gravite === 'bloquante'),
  }
}

export function enMarkdown(r: Rapprochement, { prive, lecture, decisions }: { prive: boolean; lecture: string; decisions: string | null }): string {
  const b = bilan(r)
  const l: string[] = []
  l.push('# Rapprochement des clients (reprise à blanc n°1)')
  l.push('')
  l.push(`Lecture de Notion du ${lecture}, rapprochée par \`scripts/reprise-notion/rapprocher.ts\` (spécification v2, section 10). Aucune écriture en base.`)
  l.push(decisions
    ? `Décisions : \`${decisions}\`, ${r.decisions.appliquees} appliquée(s), ${r.decisions.sansEffet.length} sans effet.`
    : 'Décisions : aucune. Les choix par défaut de la spécification s\'appliquent (rapprochement probable ou à valider : clients distincts).')
  if (!prive) l.push('Version versionnable : des effectifs seulement, aucun nom de client.')
  l.push('')
  l.push('## Bilan')
  l.push('')
  l.push('| | Nombre |')
  l.push('|---|---|')
  l.push(`| **Clients à créer** | **${b.clients}** |`)
  l.push(`| dont Clients Recherche | ${b.clientsRecherche} |`)
  l.push(`| dont ancienne base (Clients Capsul), avec au moins une opération | ${b.ancienneBase} |`)
  l.push(`| dont « à compléter », créés depuis le texte d'une opération | ${b.aCompleter} |`)
  l.push(`| Fiches de l'ancienne base réunies à un client de Clients Recherche (même mail ou même nom) | ${b.ancienneBaseRattachee} |`)
  l.push(`| Opérations rattachées à un client existant | ${b.operationsClientExistant} |`)
  l.push(`| Opérations rattachées à un client « à compléter » | ${b.operationsACompleter} |`)
  l.push(`| Lignes de la campagne partenaires rattachées | ${b.campagneRattachee} |`)
  l.push(`| Cas douteux, décision attendue (probables / à valider / ambigus) | ${r.douteux.length} (${b.probables} / ${b.aValider} / ${b.ambigus}) |`)
  l.push(`| Doublons dans une même base, à trancher | ${b.doublons} |`)
  for (const [m, n] of Object.entries(b.ecartees)) if (n) l.push(`| Pages écartées : ${ECARTEE[m as PageEcartee['motif']]} | ${n} |`)
  l.push(`| Anomalies bloquantes | ${b.bloquantes} |`)
  l.push('')
  l.push('Interactions client : reprises au passage n°2, avec les opérations.')
  l.push('')
  l.push('## Contrôle : chaque page rattachée ou écartée')
  l.push('')
  l.push('| Base | Pages | Rattachées | Écartées | Écart |')
  l.push('|---|---|---|---|---|')
  for (const c of r.controles) l.push(`| ${NOM_BASE[c.base]} | ${c.pages} | ${c.rattachees} | ${c.ecartees} | ${c.ecart === 0 ? '0' : `**${c.ecart}** (bloquant)`} |`)
  if (!prive) return l.join('\n') + '\n'

  l.push('')
  l.push('## Cas douteux (décision attendue)')
  l.push('')
  if (!r.douteux.length) l.push('Aucun.')
  else {
    l.push('Une ligne par page, dans `decisions-a-remplir.csv` : `fusionner_avec` (avec la page cible) ou `distincts`. Sans décision, le défaut s\'applique.')
    l.push('')
    l.push('| Base | Nom dans Notion | Candidat(s) | Défaut appliqué |')
    l.push('|---|---|---|---|')
    for (const d of r.douteux) {
      const nom = d.autres?.length ? `${d.nom} (${d.autres.length + 1} opérations)` : d.nom
      l.push(`| ${NOM_BASE[d.base]} | ${cellule(nom)} | ${cellule(d.candidats.map(candidat).join(' ; '))} | ${cellule(d.defaut)} |`)
    }
  }
  l.push('')
  l.push('## Doublons dans une même base')
  l.push('')
  if (!r.doublons.length) l.push('Aucun.')
  else {
    l.push('Gardés distincts sauf décision `fusionner_avec`.')
    l.push('')
    l.push('| Base | Pages | Motif | Réunis |')
    l.push('|---|---|---|---|')
    for (const d of r.doublons) l.push(`| ${NOM_BASE[d.base]} | ${cellule(d.pages.map((p) => p.nom).join(' ; '))} | ${d.motif === 'mail' ? 'même mail' : 'même nom'} | ${d.fusionnes ? 'oui (décision)' : 'non'} |`)
  }
  l.push('')
  l.push('## Clients « à compléter » (créés depuis le texte d\'une opération)')
  l.push('')
  const aCompleter = r.dossiers.filter((d) => d.aCompleter)
  if (!aCompleter.length) l.push('Aucun.')
  else {
    l.push('| Nom dans l\'opération | Opérations |')
    l.push('|---|---|')
    for (const d of aCompleter) l.push(`| ${cellule(d.nom)} | ${d.pages.filter((p) => p.role === 'operation').length} |`)
  }
  l.push('')
  l.push('## Pages écartées')
  l.push('')
  if (!r.ecartees.length) l.push('Aucune.')
  else {
    l.push('| Base | Nom | Motif |')
    l.push('|---|---|---|')
    for (const e of r.ecartees) l.push(`| ${NOM_BASE[e.base]} | ${cellule(e.nom)} | ${ECARTEE[e.motif]} |`)
  }
  l.push('')
  l.push('## Anomalies')
  l.push('')
  if (!r.anomalies.length) l.push('Aucune.')
  else {
    l.push('| Gravité | Base | Page | Message |')
    l.push('|---|---|---|---|')
    for (const a of r.anomalies) l.push(`| ${a.gravite} | ${NOM_BASE[a.base]} | ${a.page_id} | ${cellule(a.message)} |`)
  }
  l.push('')
  l.push('## Clients à créer')
  l.push('')
  l.push('| Client | Origine | Fiches clients | Opérations | Campagne |')
  l.push('|---|---|---|---|---|')
  const ORIGINE = { clients_recherche: 'Clients Recherche', clients_capsul: 'ancienne base', operation: 'à compléter' }
  for (const d of r.dossiers) {
    const n = (role: string) => d.pages.filter((p) => p.role === role).length
    l.push(`| ${cellule(d.nom)} | ${ORIGINE[d.origine]} | ${n('principale') + n('complement')} | ${n('operation')} | ${n('campagne')} |`)
  }
  return l.join('\n') + '\n'
}

/** Fichier à remplir par Lucas et Alvin : une ligne par cas douteux et par doublon, décision vide (défaut). */
export function decisionsARemplir(r: Rapprochement): string {
  const champ = (t: string) => (/[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t)
  const lignes = [['base', 'page_id', 'decision', 'cible', 'valeur', 'commentaire'].join(';')]
  for (const d of r.douteux) {
    const cible = d.candidats.find((c) => !c.dossier.startsWith('operation:'))?.dossier ?? ''
    const portee = d.autres?.length ? ` (vaut pour les ${d.autres.length + 1} opérations de ce nom)` : ''
    lignes.push([d.base, d.page_id, '', cible, '', `${d.nom}${portee} → ${d.candidats.map(candidat).join(' ; ')} ; défaut : ${d.defaut}`].map(champ).join(';'))
  }
  for (const g of r.doublons.filter((x) => !x.fusionnes)) {
    for (const p of g.pages.slice(1)) {
      lignes.push([g.base, p.page_id, '', g.pages[0].page_id, '', `doublon (${g.motif === 'mail' ? 'même mail' : 'même nom'}) : ${p.nom} = ${g.pages[0].nom} ; défaut : clients distincts`].map(champ).join(';'))
    }
  }
  return lignes.join('\n') + '\n'
}

function principal() {
  const args = process.argv.slice(2)
  let dossier: string | null = null
  let fichierDecisions: string | null = null
  let fichierPublic: string | null = null
  let sansDecisions = false
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--decisions') fichierDecisions = args[++i] ?? null
    else if (args[i] === '--sans-decisions') sansDecisions = true
    else if (args[i] === '--public') fichierPublic = args[++i] ?? null
    else dossier = args[i]
  }
  dossier ??= derniereLecture()
  if (!dossier || !existsSync(join(dossier, 'pages.jsonl'))) {
    console.error('Aucune lecture : lancer d\'abord scripts/reprise-notion/lire.ts (ou donner le dossier d\'une lecture).')
    process.exit(2)
  }
  const pages = lireJsonl<PageLue>(join(dossier, 'pages.jsonl'))
  const lecture = lireJson<{ debut: string }>(join(dossier, 'lecture.json')).debut.slice(0, 10)
  if (!fichierDecisions && !sansDecisions) {
    const trouvees = trouverDecisions(dossier)
    if (trouvees?.autreLecture) console.log(`Décisions reprises de la lecture ${trouvees.autreLecture}.`)
    fichierDecisions = trouvees?.fichier ?? null
  }
  const decisions = fichierDecisions ? lireDecisions(readFileSync(fichierDecisions, 'utf8')) : []
  const r = rapprocher(pages, decisions)
  const b = bilan(r)
  ecrireJson(join(dossier, 'rapprochement.json'), r)
  writeFileSync(join(dossier, 'rapprochement.md'), enMarkdown(r, { prive: true, lecture, decisions: fichierDecisions }), 'utf8')
  writeFileSync(join(dossier, 'decisions-a-remplir.csv'), decisionsARemplir(r), 'utf8')
  if (fichierPublic) writeFileSync(fichierPublic, enMarkdown(r, { prive: false, lecture, decisions: fichierDecisions ? 'decisions.csv' : null }), 'utf8')

  console.log(`Clients à créer : ${b.clients} (Clients Recherche ${b.clientsRecherche}, ancienne base ${b.ancienneBase}, à compléter ${b.aCompleter})`)
  console.log(`Cas douteux : ${r.douteux.length} ; doublons à trancher : ${b.doublons} ; pages écartées : ${r.ecartees.length} ; anomalies bloquantes : ${b.bloquantes}`)
  if (fichierDecisions) console.log(`Décisions : ${r.decisions.appliquees} appliquée(s), ${r.decisions.sansEffet.length} sans effet`)
  for (const c of r.controles) if (c.ecart !== 0) console.log(`Contrôle bloquant : ${NOM_BASE[c.base]}, ${c.pages} pages, ${c.rattachees} rattachées, ${c.ecartees} écartées, écart ${c.ecart}`)
  console.log(`Rapport : ${relative(RACINE, join(dossier, 'rapprochement.md'))}, rapprochement.json et decisions-a-remplir.csv`)
  if (fichierPublic) console.log(`Résumé versionnable : ${fichierPublic}`)
  if (b.bloque) process.exit(1)
}

if (require.main === module) principal()
