// ============================================================
// Mail du matin : ce qu'il dit, et à qui (v2, sprint 4, spécification section 6)
// ============================================================
// Du lundi au vendredi à 7 h 30. Il dit la même chose qu'« Aujourd'hui », avec les mêmes règles (tachesDuJour,
// dossiersDuJour) : ses tâches en retard et du jour, ses échéances dépassées ou dans les 15 jours. Les admins ont en plus
// l'équipe, et le lundi ce qui dort. Rien à dire : pas de mail. Une mention n'y est pas répétée, elle est déjà partie en
// mail rapide. Ni montant ni document : des titres, des adresses et des liens.
// Envoi : lib/serveur/mailDuMatin.ts. Aperçu : page Notifications. Tests : test/mailDuMatin.ts.
// Importer, ne jamais recopier.

import { dossiersDuJour } from './aujourdhui'
import { bonjour, habillerMail, lienAbsolu, lignesMail, phraseMail, titreMail, type LigneMail, type Mail } from './mail'
import { ETAPES, LIBELLES_ETAPE_COURTS, type RoleIntervenant } from './suivi'
import { JOURS_A_SUIVRE, tachesDuJour, type TacheDossier } from './taches'
import { joursEntre, prochaineEcheance, type LigneTableau } from '@/lib/supabase/operations'

export interface DonneesMatin {
  /** Date du jour à Paris (« 2026-12-24 »). */
  jour: string
  /** Opérations en cours et en standby de toute l'équipe. */
  operations: LigneTableau[]
  /** Rôle de la personne sur celles où elle intervient. */
  roles: ReadonlyMap<string, RoleIntervenant>
  /** Ses tâches à faire. */
  taches: TacheDossier[]
  /** Admins seulement. */
  equipe: DonneesEquipe | null
}

export interface DonneesEquipe {
  /** Tâches à faire que personne n'a. */
  aAttribuer: number
  /** Nom affiché d'un compte. */
  nomCompte: (id: string) => string | null
  /** Le lundi ; null les autres jours. */
  semaine: PointDeLaSemaine | null
}

export interface PointDeLaSemaine {
  clientsSansCharge: number
  clientsACompleter: number
  /** Mails rapides abandonnés après 5 essais, sur 7 jours. */
  mailsEnEchec: number
  /** Mails écrits à un client qui ne sont pas partis, ou dont on ne sait rien, sur 7 jours. */
  mailsClients: number
  /** Incidents des tâches planifiées, sur 7 jours. */
  incidents: number
}

type LigneMatin = Omit<LigneMail, 'url'> & { lien: string }

export interface SectionMatin {
  titre: string
  /** Au-dessus des lignes : « 33 opérations ouvertes : 3 en Sous offre, … ». */
  intro?: string
  lignes: LigneMatin[]
  /** En dessous : « Et 5 autres. 14 tâches dans les 7 jours. » */
  suite?: string
}

export interface ContenuMatin {
  objet: string
  sections: SectionMatin[]
}

const MAX_LIGNES = 10
/** Un dossier en cours sans activité depuis trois semaines se signale le lundi. */
export const JOURS_SANS_ACTIVITE = 21

export const estLundi = (jour: string): boolean => new Date(`${jour}T12:00:00Z`).getUTCDay() === 1

const pluriel = (n: number, un: string, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`
const joindre = (parties: (string | null | false)[], par: string) => parties.filter(Boolean).join(par)

/** Section d'au plus dix lignes ; le reste se compte. */
function section(titre: string, lignes: LigneMatin[], { intro, ajout }: { intro?: string; ajout?: string | false } = {}): SectionMatin {
  const cachees = lignes.length - MAX_LIGNES
  const suite = joindre([cachees > 0 && `Et ${pluriel(cachees, 'autre')}.`, ajout ?? null], ' ')
  return { titre, lignes: lignes.slice(0, MAX_LIGNES), ...(intro ? { intro } : {}), ...(suite ? { suite } : {}) }
}

/** À droite d'une ligne, comme à l'écran : « retard de 24 j », « hier », « aujourd'hui », « demain », « dans 3 j ». */
function quand(jours: number): string {
  if (jours < -1) return `retard de ${-jours} j`
  return jours > 1 ? `dans ${jours} j` : jours === -1 ? 'hier' : jours === 0 ? 'aujourd’hui' : 'demain'
}

// ─── Échéances ────────────────────────────────────────────────────────────────

const lignesEcheances = (operations: LigneTableau[], jour: string, detail: (o: LigneTableau) => string): LigneMatin[] =>
  operations.flatMap((o) => {
    const e = prochaineEcheance(o, jour)
    return e ? [{ titre: e.libelle, detail: detail(o), quand: quand(e.jours), alerte: e.alerte, lien: `/operations/${o.id}` }] : []
  })

/** « 1 échéance dépassée, 2 à venir ». */
function direEcheances(depassees: number, aVenir: number): string {
  if (depassees === 0) return `${pluriel(aVenir, 'échéance')} à venir`
  return `${pluriel(depassees, 'échéance dépassée', 'échéances dépassées')}${aVenir > 0 ? `, ${aVenir} à venir` : ''}`
}

// ─── Ce qu'une personne lira ──────────────────────────────────────────────────

/** Contenu du mail d'une personne ; null : rien à lui dire ce matin. */
export function composerMatin({ jour, operations, roles, taches, equipe }: DonneesMatin): ContenuMatin | null {
  const { retard, jour: duJour, semaine } = tachesDuJour(taches, jour)
  const mes = dossiersDuJour(operations, roles, jour)
  const mesEcheances = [...mes.retard, ...mes.venir]
  const sections: SectionMatin[] = []
  if (retard.length + duJour.length > 0) {
    sections.push(section('À faire', [
      ...retard.map((t) => ligneTache(t, joursEntre(jour, t.echeance!))),
      ...duJour.map((t) => ligneTache(t, 0)),
    ], { ajout: semaine.length > 0 && `${pluriel(semaine.length, 'tâche')} dans les ${JOURS_A_SUIVRE} jours.` }))
  }
  if (mesEcheances.length > 0) sections.push(section('Échéances', lignesEcheances(mesEcheances, jour, (o) => o.adresse)))

  const pourMoi = sections.length > 0 && `Votre journée : ${
    retard.length > 0 ? `${pluriel(retard.length, 'tâche')} en retard${duJour.length > 0 ? `, ${duJour.length} pour aujourd’hui` : ''}`
      : duJour.length > 0 ? `${pluriel(duJour.length, 'tâche')} pour aujourd’hui`
        : direEcheances(mes.retard.length, mes.venir.length)}`
  const deLEquipe = equipe && composerEquipe(operations, new Set(mesEcheances.map((o) => o.id)), equipe, jour)
  if (deLEquipe) sections.push(...deLEquipe.sections)
  const objet = pourMoi || deLEquipe?.objet
  return objet ? { objet, sections } : null
}

/** Une tâche, avec son retard ; rien à droite pour celles du jour. */
const ligneTache = (t: TacheDossier, jours: number): LigneMatin => ({
  titre: t.titre, detail: t.adresse ?? t.clientNom, quand: jours < 0 ? quand(jours) : null, alerte: jours < 0,
  lien: `${t.operationId ? `/operations/${t.operationId}` : `/clients/${t.clientId}`}?tache=${t.id}`,
})

/** Partie des admins : les échéances des autres, ce que personne n'a, et le lundi ce qui dort ; null : rien à signaler. */
function composerEquipe(operations: LigneTableau[], dejaDites: ReadonlySet<string>, { aAttribuer, nomCompte, semaine: s }: DonneesEquipe, jour: string): ContenuMatin | null {
  const toutes = dossiersDuJour(operations, null, jour)
  const [depassees, aVenir] = [toutes.retard, toutes.venir].map((l) => l.filter((o) => !dejaDites.has(o.id)))
  const endormies = !s ? [] : operations
    .map((o) => ({ o, jours: joursEntre((o.derniereActivite ?? o.creeLe).slice(0, 10), jour) }))
    .filter(({ o, jours }) => o.statut === 'en_cours' && jours >= JOURS_SANS_ACTIVITE)
    .sort((a, b) => b.jours - a.jours)
  const points: LigneMatin[] = [
    ...(aAttribuer > 0 ? [{ titre: `${pluriel(aAttribuer, 'tâche')} à attribuer`, lien: '/aujourdhui' }] : []),
    ...(s?.clientsSansCharge ? [{ titre: `${pluriel(s.clientsSansCharge, 'client')} sans chargé`, lien: '/clients' }] : []),
    ...(s?.clientsACompleter ? [{ titre: `${pluriel(s.clientsACompleter, 'client')} à compléter`, lien: '/clients' }] : []),
    ...(s?.mailsClients ? [{ titre: `${s.mailsClients > 1 ? `${s.mailsClients} mails à des clients ne sont` : 'Un mail à un client n’est'} peut-être pas parti${s.mailsClients > 1 ? 's' : ''} cette semaine`, alerte: true, lien: '/notifications#planification' }] : []),
    ...(s?.mailsEnEchec ? [{ titre: `${s.mailsEnEchec > 1 ? `${s.mailsEnEchec} mails rapides n’ont` : 'Un mail rapide n’a'} pas pu partir cette semaine`, alerte: true, lien: '/notifications#planification' }] : []),
    ...(s?.incidents ? [{ titre: `${pluriel(s.incidents, 'incident')} des automatismes cette semaine`, alerte: true, lien: '/notifications#planification' }] : []),
  ]
  if (points.length + depassees.length + aVenir.length + endormies.length === 0) return null

  const referent = (o: LigneTableau) => o.chargeId && nomCompte(o.chargeId)
  const parEtape = ETAPES.map((e) => ({ e, n: operations.filter((o) => o.etape === e).length })).filter((x) => x.n > 0)
  const sections = [section('L’équipe', points, {
    intro: `${pluriel(operations.length, 'opération ouverte', 'opérations ouvertes')} : ${parEtape.map(({ e, n }) => `${n} en ${LIBELLES_ETAPE_COURTS[e]}`).join(', ')}.`,
  })]
  if (depassees.length + aVenir.length > 0) {
    sections.push(section('Échéances de l’équipe', lignesEcheances([...depassees, ...aVenir], jour, (o) => joindre([o.adresse, referent(o)], ' · '))))
  }
  if (endormies.length > 0) {
    sections.push(section(`Sans activité depuis ${JOURS_SANS_ACTIVITE} jours`, endormies.map(({ o, jours }) => ({
      titre: o.adresse, detail: joindre([o.clientNom, referent(o)], ' · '), quand: `${jours} j`, lien: `/operations/${o.id}`,
    }))))
  }
  const resume = joindre([
    depassees.length + aVenir.length > 0 && direEcheances(depassees.length, aVenir.length),
    aAttribuer > 0 && `${pluriel(aAttribuer, 'tâche')} à attribuer`,
    endormies.length > 0 && `${pluriel(endormies.length, 'dossier')} sans activité`,
  ], ', ')
  return { objet: `L’équipe ce matin : ${resume || 'le point de la semaine'}`, sections }
}

// ─── Mail ─────────────────────────────────────────────────────────────────────

/** Objet, texte et HTML. */
export function mailDuMatin(contenu: ContenuMatin, nom: string | null, origine: string): Mail {
  const pied = 'Rien ne part quand il n’y a rien à dire.'
  const accueil = lienAbsolu(origine, '/aujourdhui')
  const sections = contenu.sections.map((s) => ({ ...s, lignes: s.lignes.map(({ lien, ...l }) => ({ ...l, url: lienAbsolu(origine, lien) })) }))
  return {
    objet: contenu.objet,
    texte: [
      bonjour(nom), '',
      ...sections.flatMap((s) => [
        s.titre.toUpperCase(),
        ...(s.intro ? [s.intro] : []),
        ...s.lignes.flatMap((l) => [`- ${joindre([l.titre, l.detail ?? null], ', ')}${l.quand ? ` : ${l.quand}` : ''}`, `  ${l.url}`]),
        ...(s.suite ? [s.suite] : []), '',
      ]),
      `Ouvrir ma journée : ${accueil}`, '', pied,
    ].join('\n'),
    html: habillerMail({
      nom, pied, bouton: { libelle: 'Ouvrir ma journée', url: accueil },
      corps: sections.map((s) => [
        titreMail(s.titre), s.intro && phraseMail(s.intro), s.lignes.length > 0 && lignesMail(s.lignes), s.suite && phraseMail(s.suite),
      ].filter(Boolean).join('\n')).join('\n'),
    }),
  }
}
