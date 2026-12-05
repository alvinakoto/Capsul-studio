// Vue Gantt des opérations : règles de lib/data/gantt.ts. Lancer avec : npx tsx test/gantt.ts
//   1. Jours, semaines ISO, libellés.
//   2. Dates retenues : réelles, prévues, estimées (jamais en retard).
//   3. Segments (étape en cours coupée à aujourd'hui, retard), jalons, limite de prêt, chevauchements.
//   4. Glisser : retarder décale les dates prévues suivantes, avancer ne décale rien, « seule », butées, chantier.
//   5. Référence initiale lue dans le fil, dérive.
//   6. Échelle, fenêtre et charge.

import {
  CHAINE, DUREES_ESTIMEES, MARGE_ESTIMATION, bornes, charge, chevauchements, decaler, derive, ecart, echeancePret, estGlissable,
  etendue, fenetre, isoDe, jalons, jalonsParPeriode, jourCourt, jourDe, jourLong, prochaineDate, referencesInitiales, segments,
  semaineIso, unites, valeurDe, type OperationGantt,
} from '../lib/data/gantt'

let echecs = 0
let verifications = 0
const verifier = (libelle: string, obtenu: unknown, attendu: unknown) => {
  verifications++
  const a = JSON.stringify(obtenu)
  const b = JSON.stringify(attendu)
  if (a !== b) { console.error(`❌ ${libelle} : ${a}, attendu ${b}`); echecs++ }
}

const AUJ = jourDe('2026-12-05')
const j = (n: number) => isoDe(AUJ + n)
const op = (etape: OperationGantt['etape'], dates: Record<string, number>, statut: OperationGantt['statut'] = 'en_cours', creeLe = j(-18)): OperationGantt =>
  ({ etape, statut, creeLe, dates: Object.fromEntries(Object.entries(dates).map(([k, v]) => [k, j(v)])) })

// ─── 1. Jours ─────────────────────────────────────────────────────────────────

verifier('Aller-retour d’une date', isoDe(jourDe('2027-02-28')), '2027-02-28')
verifier('Un horodatage se lit à l’heure de Paris (23 h 10 UTC le 5 = le 6 à Paris)', jourDe('2026-12-05T23:10:00Z'), AUJ + 1)
verifier('Un horodatage de l’après-midi : même jour', jourDe('2026-12-05T14:00:00Z'), AUJ)
verifier('Semaine ISO du 7 décembre 2026', semaineIso(jourDe('2026-12-07')), 50)
verifier('Semaine ISO du 28 décembre 2026 (année de 53 semaines)', semaineIso(jourDe('2026-12-28')), 53)
verifier('Semaine ISO du 4 janvier 2027', semaineIso(jourDe('2027-01-04')), 1)
verifier('Jour court, espace insécable', jourCourt(jourDe('2027-02-12')), '12 févr.')
verifier('Jour long', jourLong(jourDe('2027-02-12')), 'ven. 12 févr. 2027')
verifier('Écarts', [ecart(14), ecart(-3), ecart(0)], ['+14 j', '−3 j', '0 j'])

// ─── 2. Dates retenues ────────────────────────────────────────────────────────

const compromis = op('compromis', { date_offre_validee: -50, date_compromis: -35, date_limite_pret: 10, date_acte_prevue: 55, date_debut_travaux: 70, date_fin_travaux_prevue: 130, date_livraison_prevue: 160 })
const b1 = bornes(compromis, AUJ)
verifier('Compromis : compromis réel, acte prévu', [b1.compromis?.nature, b1.acte?.nature, b1.acte?.cle], ['reel', 'prevu', 'date_acte_prevue'])
verifier('Compromis : travaux et livraison prévus', [b1.debutTravaux?.nature, b1.finTravaux?.nature, b1.livraison?.nature], ['prevu', 'prevu', 'prevu'])

const sansActe = op('compromis', { date_offre_validee: -40, date_compromis: -28 })
verifier('Acte prévu absent : estimé, compromis + 90 j', [bornes(sansActe, AUJ).acte?.jour, bornes(sansActe, AUJ).acte?.nature], [AUJ - 28 + DUREES_ESTIMEES.compromis, 'estime'])
verifier('Pas de travaux tant que rien n’est saisi en Compromis', bornes(sansActe, AUJ).debutTravaux, null)
const offreAncienne = op('offre_validee', { date_offre_validee: -16 })
verifier('Estimation dans le passé : repoussée à aujourd’hui + 7', bornes(offreAncienne, AUJ).compromis?.jour, AUJ + MARGE_ESTIMATION)
const acte = op('acte_authentique', { date_offre_validee: -130, date_compromis: -115, date_acte: -15 })
const b2 = bornes(acte, AUJ)
verifier('Acte passé sans début des travaux : estimé, acte + 21 j (ici repoussé à aujourd’hui + 7)', [b2.debutTravaux?.jour, b2.debutTravaux?.nature],
  [Math.max(AUJ - 15 + DUREES_ESTIMEES.attente, AUJ + MARGE_ESTIMATION), 'estime'])
verifier('Acte plus ancien : acte + 21 j exactement', bornes(op('acte_authentique', { date_compromis: -115, date_acte: -2 }), AUJ).debutTravaux?.jour, AUJ - 2 + DUREES_ESTIMEES.attente)
verifier('Puis fin des travaux et livraison estimées à la suite', [b2.finTravaux?.nature, b2.livraison?.nature], ['estime', 'estime'])
const travaux = op('travaux', { date_offre_validee: -180, date_compromis: -165, date_acte: -70, date_debut_travaux: -50, date_fin_travaux_prevue: 40, date_livraison_prevue: 70 })
verifier('Travaux : le début des travaux est réel (même colonne, prévue avant l’étape)', bornes(travaux, AUJ).debutTravaux?.nature, 'reel')
verifier('Avant les travaux, la même colonne est prévue', bornes(compromis, AUJ).debutTravaux?.nature, 'prevu')

// ─── 3. Segments, jalons, échéances, chevauchements ───────────────────────────

const s1 = segments(compromis, AUJ)
verifier('Compromis : offre pleine, compromis coupé à aujourd’hui, puis avant travaux, travaux, décoration à venir',
  s1.map((s) => `${s.phase}:${s.style}${s.coupe ? ':' + s.coupe : ''}`),
  ['offre:reel', 'compromis:reel:gauche', 'compromis:prevu:droite', 'attente:prevu', 'travaux:prevu', 'deco:prevu'])
verifier('Le libellé va à la moitié la plus large de l’étape en cours (55 j à venir contre 35 passés)', s1.filter((s) => s.phase === 'compromis').map((s) => !!s.muet), [true, false])
const enRetard = op('compromis', { date_offre_validee: -95, date_compromis: -80, date_limite_pret: -20, date_acte_prevue: -5 })
const retard = segments(enRetard, AUJ).find((s) => s.style === 'retard')
verifier('Acte prévu dépassé : retard de 5 j jusqu’à aujourd’hui', [retard?.debut, retard?.fin, retard?.retard, retard?.cle], [AUJ - 5, AUJ, 5, 'date_acte_prevue'])
verifier('Une estimation n’est jamais en retard', segments(offreAncienne, AUJ).some((s) => s.style === 'retard'), false)
verifier('Étape à venir estimée : pointillé', segments(acte, AUJ).filter((s) => s.phase === 'travaux').map((s) => s.style), ['estime'])
const sous = op('sous_offre', {}, 'en_cours', j(-18))
verifier('Sous offre : pointillé de la création à aujourd’hui', segments(sous, AUJ), [{ phase: 'sous_offre', debut: AUJ - 18, fin: AUJ, style: 'sous_offre' }])
verifier('Sous offre : aucun jalon', jalons(sous, AUJ), [])

verifier('Jalons du compromis : acte prévu (glissable), livraison', jalons(compromis, AUJ).map((x) => `${x.type}:${x.nature}:${x.cle ?? '-'}`),
  ['acte:prevu:date_acte_prevue', 'livraison:prevu:date_livraison_prevue'])
verifier('Acte prévu dépassé : losange en rouge', jalons(enRetard, AUJ).find((x) => x.type === 'acte')?.depasse, true)
verifier('Offre validée : losange du compromis prévu', jalons(op('offre_validee', { date_offre_validee: -9, date_compromis_prevue: 6 }), AUJ).map((x) => x.type), ['compromis'])
verifier('Après l’acte, l’acte est réel et ne se glisse plus', jalons(acte, AUJ).find((x) => x.type === 'acte')?.cle, undefined)

verifier('Limite de prêt à 10 j : pas encore en alerte', echeancePret(compromis, AUJ)?.alerte, false)
verifier('Limite de prêt à 2 j sans accord : en alerte', echeancePret(op('compromis', { date_compromis: -45, date_limite_pret: 2 }), AUJ)?.alerte, true)
verifier('Limite dépassée sans accord : en alerte', echeancePret(enRetard, AUJ)?.alerte, true)
verifier('Prêt accordé : plus d’alerte', echeancePret(op('compromis', { date_compromis: -58, date_limite_pret: -3, date_accord_pret: -6 }), AUJ), { jour: AUJ - 3, accordee: true, alerte: false })
verifier('Après l’acte : plus de limite de prêt', echeancePret(op('acte_authentique', { date_acte: -8, date_limite_pret: -60 }), AUJ), null)

verifier('Travaux prévus avant l’acte prévu : chevauchement',
  chevauchements(op('compromis', { date_offre_validee: -30, date_compromis: -20, date_acte_prevue: 70, date_debut_travaux: 66 }), AUJ).map((c) => c.texte),
  ['Début des travaux avant acte'])
verifier('Limite de prêt après l’acte prévu : chevauchement',
  chevauchements(op('compromis', { date_compromis: -20, date_limite_pret: 80, date_acte_prevue: 70 }), AUJ).map((c) => c.texte),
  ['Limite de prêt après l’acte prévu'])
verifier('Dates dans l’ordre : aucun chevauchement', chevauchements(compromis, AUJ), [])

// ─── 4. Glisser ───────────────────────────────────────────────────────────────

const d1 = decaler(compromis, 'date_acte_prevue', 14, AUJ)
verifier('Retarder l’acte de 14 j décale les trois dates prévues suivantes', d1.changements,
  { date_acte_prevue: j(69), date_debut_travaux: j(84), date_fin_travaux_prevue: j(144), date_livraison_prevue: j(174) })
verifier('… et les nomme', d1.suivantes, ['date_debut_travaux', 'date_fin_travaux_prevue', 'date_livraison_prevue'])
verifier('« Seule » : l’acte seul', decaler(compromis, 'date_acte_prevue', 14, AUJ, true).changements, { date_acte_prevue: j(69) })
verifier('Avancer ne décale rien d’autre', decaler(compromis, 'date_acte_prevue', -10, AUJ).changements, { date_acte_prevue: j(45) })
const bute = decaler(compromis, 'date_acte_prevue', -200, AUJ)
verifier('Butée : l’acte prévu ne recule pas avant le compromis', [bute.changements, bute.ecart], [{ date_acte_prevue: j(-34) }, -89])
verifier('Limite de prêt : jamais de propagation', decaler(compromis, 'date_limite_pret', 20, AUJ).changements, { date_limite_pret: j(30) })
const chantier = decaler(compromis, 'chantier', 7, AUJ)
verifier('Chantier : début et fin des travaux ensemble, puis la livraison', chantier.changements,
  { date_debut_travaux: j(77), date_fin_travaux_prevue: j(137), date_livraison_prevue: j(167) })
verifier('Glisser une estimation la crée', decaler(offreAncienne, 'date_compromis_prevue', 3, AUJ).changements, { date_compromis_prevue: j(10) })
verifier('Une estimation suivante n’est pas écrite : elle suit d’elle-même',
  Object.keys(decaler(sansActe, 'date_acte_prevue', 10, AUJ).changements), ['date_acte_prevue'])
verifier('Valeur d’une date absente du dessin', valeurDe(sous, 'date_acte_prevue', AUJ), null)
verifier('Une date absente ne se glisse pas (aucun changement)', decaler(sous, 'date_acte_prevue', 5, AUJ).changements, {})

verifier('Glissables en Compromis', [...CHAINE, 'date_limite_pret' as const].filter((c) => estGlissable(compromis, c)),
  ['date_acte_prevue', 'date_debut_travaux', 'date_fin_travaux_prevue', 'date_livraison_prevue', 'date_limite_pret'])
verifier('Glissables en Travaux', [...CHAINE].filter((c) => estGlissable(travaux, c)), ['date_fin_travaux_prevue', 'date_livraison_prevue'])
verifier('Prêt accordé : la limite ne se glisse plus', estGlissable(op('compromis', { date_compromis: -58, date_limite_pret: -3, date_accord_pret: -6 }), 'date_limite_pret'), false)
verifier('Sous offre : rien ne se glisse', [...CHAINE].filter((c) => estGlissable(sous, c)), [])

// Revue du 5 décembre 2026 : cas limites
const chevaucheEstime = op('compromis', { date_offre_validee: -30, date_compromis: -20, date_debut_travaux: 40, date_fin_travaux_prevue: 100, date_livraison_prevue: 130 })
verifier('Butée : reculer un chantier sous un acte estimé ne le pousse jamais en avant',
  decaler(chevaucheEstime, 'chantier', -3, AUJ).changements,
  { date_debut_travaux: j(37), date_fin_travaux_prevue: j(97) })
verifier('Aucun chevauchement signalé contre une estimation', chevauchements(chevaucheEstime, AUJ), [])
const dejaChevauche = op('compromis', { date_offre_validee: -30, date_compromis: -20, date_acte_prevue: 70, date_debut_travaux: 66, date_fin_travaux_prevue: 150 })
verifier('Une date qui chevauche déjà ne recule pas davantage, et ne saute pas en avant (flèche gauche)',
  decaler(dejaChevauche, 'date_debut_travaux', -1, AUJ).changements, {})
verifier('… et avance sans propagation inattendue', decaler(dejaChevauche, 'date_debut_travaux', 2, AUJ).changements,
  { date_debut_travaux: j(68), date_fin_travaux_prevue: j(152) })
verifier('Offre validée : retarder le compromis prévu décale aussi l’acte prévu saisi',
  Object.keys(decaler(op('offre_validee', { date_offre_validee: -9, date_compromis_prevue: 6, date_acte_prevue: 100, date_debut_travaux: 120 }), 'date_compromis_prevue', 30, AUJ).changements),
  ['date_compromis_prevue', 'date_acte_prevue', 'date_debut_travaux'])
verifier('Glisser puis revenir au départ : rien n’est écrit (pas de « 0 j »)', decaler(offreAncienne, 'date_compromis_prevue', 0, AUJ).changements, {})
const travauxEnRetard = op('travaux', { date_compromis: -165, date_acte: -95, date_debut_travaux: -80, date_fin_travaux_prevue: -5, date_livraison_prevue: 25 })
const deco = segments(travauxEnRetard, AUJ).find((x) => x.phase === 'deco')
verifier('Après un retard, l’étape suivante part d’aujourd’hui (les hachures restent visibles)', [deco?.debut, deco?.fin], [AUJ, AUJ + 25])
const sautee = op('travaux', { date_compromis: -100, date_acte: -40 })
verifier('Étape sautée sans date : la barre de l’étape en cours existe (repli sur la date d’avant)',
  segments(sautee, AUJ).filter((x) => x.phase === 'travaux').map((x) => x.style), ['reel', 'estime'])
const sansDate = op('compromis', {}, 'en_cours', j(-10))
verifier('Compromis sans aucune date : estimation depuis la création', bornes(sansDate, AUJ).acte?.jour, AUJ - 10 + DUREES_ESTIMEES.compromis)
const anciens = Array.from({ length: 6 }, () => op('compromis', { date_offre_validee: -200, date_compromis: -190 }))
verifier('Charge : un acte estimé ne compte pas comme jalon',
  charge(anciens, unites('semaine', AUJ, AUJ + 21, 9), AUJ).reduce((n, c) => n + c.jalons, 0), 0)
verifier('Jalons de l’équipe : les estimations ne comptent pas',
  jalonsParPeriode(anciens, unites('semaine', AUJ, AUJ + 21, 9), AUJ).reduce((n, c) => n + c.acte, 0), 0)
verifier('Charge : une opération Sous offre ne compte pas', charge([sous], unites('semaine', AUJ - 7, AUJ + 7, 9), AUJ).map((c) => c.operations), [0, 0, 0])

// ─── 5. Référence initiale et dérive ──────────────────────────────────────────

const refs = referencesInitiales([
  { operationId: 'a', donnees: { date_acte_prevue: [null, '2027-01-19'], prix_achat: [1, 2] } },
  { operationId: 'a', donnees: { date_acte_prevue: ['2027-01-19', '2027-01-29'], date_livraison_prevue: ['2027-05-04', '2027-05-14'] } },
  { operationId: 'a', donnees: { date_livraison_prevue: ['2027-05-14', '2027-05-20'] } },
  { operationId: 'b', donnees: { adresse: ['x', 'y'] } },
])
verifier('Référence : nouvelle valeur quand l’ancienne était vide, ancienne sinon, première seulement',
  refs.get('a'), { date_acte_prevue: '2027-01-19', date_livraison_prevue: '2027-05-04' })
verifier('Sans modification de date : aucune référence', refs.get('b'), {})
verifier('Dérive de la livraison (dernière date de la chaîne)',
  derive(op('compromis', { date_compromis: -35, date_acte_prevue: 55, date_livraison_prevue: 160 }), { date_acte_prevue: j(45), date_livraison_prevue: j(150) }),
  { cle: 'date_livraison_prevue', jours: 10, depuis: j(150) })
verifier('Pas de dérive sans référence', derive(compromis, undefined), null)
verifier('Une date devenue réelle ne dérive plus', derive(travaux, { date_debut_travaux: j(-60) }), null)

// ─── 6. Échelle, fenêtre, charge ──────────────────────────────────────────────

const f = fenetre([etendue(compromis, AUJ)], AUJ)
verifier('Fenêtre : du 1er du mois, aujourd’hui compris', [isoDe(f.debut).slice(8), f.debut <= AUJ - 30, f.fin >= AUJ + 180], ['01', true, true])
const mois = unites('mois', jourDe('2026-11-01'), jourDe('2027-02-01'), 3.4)
verifier('Unités : trois mois, en toutes lettres à 3,4 px par jour', mois.map((u) => u.libelle), ['novembre', 'décembre', 'janvier'])
verifier('Unités : mois abrégés quand la colonne est étroite', unites('mois', jourDe('2026-11-01'), jourDe('2026-12-01'), 1.25).map((u) => u.libelle), ['nov.'])
verifier('Unités : trimestres alignés sur janvier, avril…', unites('trimestre', jourDe('2026-11-15'), jourDe('2027-05-01'), 1.25).map((u) => `${isoDe(u.debut)}:${u.libelle}`),
  ['2026-10-01:T4', '2027-01-01:T1', '2027-04-01:T2'])
verifier('Unités : semaines du lundi', unites('semaine', jourDe('2026-12-03'), jourDe('2026-12-15'), 9).map((u) => isoDe(u.debut)), ['2026-11-30', '2026-12-07', '2026-12-14'])
const periodes = unites('mois', jourDe('2026-12-01'), jourDe('2027-03-01'), 3.4)
verifier('Charge : opérations en cours et jalons par mois', charge([compromis, travaux], periodes, AUJ).map((c) => `${c.operations}/${c.jalons}`), ['2/0', '2/1', '2/1'])
verifier('Jalons de l’équipe par mois', jalonsParPeriode([compromis, travaux], periodes, AUJ).map((c) => `${c.compromis}${c.acte}${c.livraison}`), ['000', '010', '001'])
verifier('Tri : prochaine date à venir (la limite de prêt dans 10 j)', prochaineDate(compromis, AUJ), AUJ + 10)

if (echecs > 0) {
  console.error(`\n${echecs} échec(s) sur ${verifications} vérifications`)
  process.exit(1)
}
console.log(`✅ Vue Gantt : dates retenues, segments, glisser, référence, échelle et charge : ${verifications} vérifications, 0 échec`)
