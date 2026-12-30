'use client'

import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { usePreparationFiches } from './fichesJointes'
import { lireDossier, relireAvantEnvoi } from './lectures'
import {
  Redacteur, adresseAjoutee, confronter, documentsAjoutes, empreinte, estMailGarde, ficheARefaire, modeleEnregistre, modeleRetire, origineDe, pdfAttendu, phraseDebloquees,
  type AmorceMail, type DonneesMail, type Etat, type EtatFenetre, type MailGarde, type Obstacle, type Piece,
} from './redaction'
import type { DocumentRange } from '@/lib/data/documents'
import { RAISON_DEJA_PARTI, RAISON_JAMAIS_PARTI, RAISON_SANS_NOUVELLE, memeContenu, messageErreurMail, phraseEnvoye, type EtatEnvoi, type ModeleMail } from '@/lib/data/mails'
import type { ImageSignature } from '@/lib/data/signature'
import { brouillonsDe, effacerBrouillon, useBrouillon, type Brouillon } from '@/lib/hooks/brouillon'
import { memeCompte } from '@/lib/hooks/etatGarde'
import { useRelecture } from '@/lib/hooks/relecture'
import type { ModeMails } from '@/lib/serveur/modeMails'
import type { Client } from '@/lib/supabase/clients'
import { prevenirDocuments, surDocumentsModifies } from '@/lib/supabase/documents'
import { ReponsePerdue, envoyerEtSuivre, prevenirMails, suiteEnvoi } from '@/lib/supabase/mails'

// L'état vivant d'un mail : ce qu'on écrit (redaction.ts), gardé en brouillon à chaque frappe, puis envoyé. Rien ne part sans que
// le dossier ait été relu, et rien ne se dit « envoyé » que la base ne l'ait dit de ce mail-là. Tout ce qui répond plus tard (PDF
// prêt, adresse enregistrée, fichier rangé) s'ajoute à l'état du moment, jamais à celui d'avant.

type Phase = 'saisie' | 'verification' | 'envoi' | 'incertain'
/** Un mail commencé, gardé sur l'appareil. `tacheFaite` : ce que la personne a choisi pour sa tâche, s'il n'a pas quitté la fenêtre. */
export type MailEnAttente = Brouillon<MailGarde> & { cle: string; tacheFaite?: boolean | null }

/** Où en est ce mail : son brouillon, et son envoi. */
interface Suivi {
  /** Un brouillon par mail : deux fenêtres ouvertes sur le même client ne s'écrasent pas. `note` : ce qu'il faut en savoir. */
  garde: { cle: string; origine: string; reprise: MailEnAttente | null; note: string | null }
  /** Clé de l'envoi : la même demande, répétée, n'envoie qu'un mail. */
  cle: string
  /** Un envoi est parti avec cette clé, sans réponse connue. */
  tente: boolean
  phase: Phase
  incertain: EtatEnvoi | null
  /** Repris pour savoir s'il est parti, pas pour l'écrire : une fois qu'on le sait, la fenêtre reste, pour le mail d'après. */
  enPassant: boolean
  /** Le mail qu'on écrivait quand on a demandé si celui-ci était parti : il revient ensuite. */
  avant: MailEnAttente | null
  /** Une fois parti, il coche la tâche qui l'attend ; null : la personne n'a rien choisi, Studio propose (parDefaut). */
  tacheFaite: boolean | null
}

/** Un message arrivé de lui-même, au retour sur la fenêtre, juste avant un clic déjà lancé : le temps qu'il faut pour l'avoir lu. */
const TEMPS_DE_LIRE = 1000

/** Dernier mail ouvert dans cet onglet, par endroit d'où l'on écrit : rouverte, la fenêtre le retrouve, même si un autre onglet en a commencé un depuis. */
const derniers = new Map<string, string>()

export function useRedaction({ amorce, mode, moi, donnees: lues, enVue, onOccupee, onTache, onEnvoye }: {
  amorce: AmorceMail
  mode: ModeMails
  moi: string
  donnees: DonneesMail
  /** Le mail est à l'écran, pas l'une de ses vues (modèle, signature, pièces à joindre). */
  enVue: boolean
  /** Le mail part : la fenêtre ne se ferme pas. */
  onOccupee: (o: boolean) => void
  /** Cette tâche est faite : à enregistrer. */
  onTache: (id: string) => void
  /** `proposer` : le client passerait bien en Sous proposition. */
  onEnvoye: (client: Client, texte: string, proposer: boolean) => void
}) {
  const { operation } = amorce
  const debut = `mail.${amorce.client.id}.${operation?.id ?? ''}.`
  const ici = origineDe(amorce)
  /** Un mail neuf, ou celui-ci repris. `vide` : celui pour lequel la fenêtre s'est ouverte est parti. */
  const commencer = (r: Redacteur, b: MailEnAttente | null, { avant = null, vide = false }: { avant?: MailEnAttente | null; vide?: boolean } = {}): { etat: Etat; suivi: Suivi } => {
    const { origine, cle, tente } = b?.valeurs ?? { origine: ici, cle: crypto.randomUUID(), tente: false }
    const { etat, note } = b ? r.reprendre(b.valeurs, b.enregistreLe) : { etat: r.depart(vide), note: null }
    return {
      etat,
      suivi: {
        garde: { cle: b?.cle ?? debut + crypto.randomUUID(), origine, reprise: b, note }, cle, tente, phase: tente ? 'verification' : 'saisie', incertain: null, enPassant: tente, avant,
        tacheFaite: b?.tacheFaite ?? null,
      },
    }
  }

  const [ouverture] = useState(() => {
    const gardes = brouillonsDe(debut, estMailGarde)
    const deLa = gardes.filter((b) => b.valeurs.origine === ici)
    const reprise = deLa.find((b) => b.cle === derniers.get(debut + ici)) ?? deLa[0] ?? null
    return { ...commencer(new Redacteur(amorce, lues), reprise), autres: gardes.filter((b) => b !== reprise) }
  })
  const [fenetre, setFenetre] = useState<EtatFenetre>({ donnees: lues, etat: ouverture.etat, retour: null })
  const [suivi, setSuivi] = useState(ouverture.suivi)
  /** Autres mails commencés pour ce dossier : proposés, jamais repris d'eux-mêmes. */
  const [autres, setAutres] = useState(ouverture.autres)
  /** Le dernier mail effacé d'ici : un appui de trop se rattrape tant que la fenêtre est ouverte. */
  const [efface, setEfface] = useState<MailEnAttente | null>(null)
  /** L'envoi a été demandé : ce qui manque se dit, et se tait une fois fait. */
  const [demande, setDemande] = useState(false)
  /** Modèle qui remplacerait un texte retouché : la question est posée. */
  const [remplacement, setRemplacement] = useState<string | null>(null)
  /** Le mail pour lequel la fenêtre s'est ouverte est parti ; et sa tâche, cochée. */
  const [parti, setParti] = useState(false)
  const [tacheCochee, setTacheCochee] = useState(false)

  const { donnees, etat, retour } = fenetre
  const { phase, garde, tente } = suivi
  const r = useMemo(() => new Redacteur(amorce, donnees), [amorce, donnees])
  // Pour ce qui reprend la main après une attente : l'état du moment, pas celui du clic
  const courant = useRef({ fenetre, suivi, enVue })
  useLayoutEffect(() => { courant.current = { fenetre, suivi, enVue } }, [fenetre, suivi, enVue])

  useEffect(() => { derniers.set(debut + garde.origine, garde.cle) }, [debut, garde.origine, garde.cle])

  const vierge = useMemo(() => empreinte(r.depart(parti)), [r, parti])
  const modifie = tente || empreinte(etat) !== vierge
  const aGarder = r.garder(etat, { origine: garde.origine, cle: suivi.cle, tente })
  const { garde: gardePossible, effacer } = useBrouillon(garde.cle, aGarder, { modifie })

  /**
   * La tâche que ce mail peut cocher, et ce que Studio propose : celle d'où la fenêtre s'est ouverte, d'office si le mail suffit et si
   * c'est bien celui qu'elle attend ; sinon « Envoyer une première sélection », dès qu'une fiche est jointe. Jamais d'office pour un
   * mail envoyé à la boîte d'essai.
   */
  const tacheDe = ({ donnees: d, etat: e }: Pick<EtatFenetre, 'donnees' | 'etat'>, origine: string) => {
    const { tache } = amorce
    if (tache) return { ...tache, parDefaut: mode !== 'essai' && tache.suffit && origine === ici && !parti }
    const t = d.premiereSelection
    return t && e.pieces.some((p) => p.type === 'fiche') ? { titre: t.titre, cocher: () => onTache(t.id), parDefaut: mode !== 'essai' } : null
  }

  /** Un geste de la personne : ce qu'on lui disait ne vaut plus. */
  const modifier = (f: (r: Redacteur, e: Etat) => Etat) => setFenetre(({ donnees: d, etat: e }) => ({ donnees: d, etat: f(new Redacteur(amorce, d), e), retour: null }))
  const passerA = (m: Partial<Suivi>) => setSuivi((s) => ({ ...s, ...m }))

  // ─── Brouillons ─────────────────────────────────────────────────────────────

  const recommencer = (b: MailEnAttente | null, { retour = null, ...suite }: { avant?: MailEnAttente | null; vide?: boolean; retour?: EtatFenetre['retour'] } = {}) => {
    const { donnees: d } = courant.current.fenetre
    const neuf = commencer(new Redacteur(amorce, d), b, suite)
    setFenetre({ donnees: d, etat: neuf.etat, retour })
    setSuivi(neuf.suivi)
    setDemande(false)
    setRemplacement(null)
  }
  const celuiCi = (): MailEnAttente => ({ cle: garde.cle, valeurs: aGarder, enregistreLe: new Date(), photos: 0, tacheFaite: suivi.tacheFaite })
  const repartir = () => { setEfface(celuiCi()); effacer(); recommencer(null, { vide: parti }) }
  const ranger = (b: MailEnAttente | null) => setAutres((l) => l.filter((x) => x.cle !== b?.cle))
  /** Un autre mail prend la place ; celui-ci, s'il est commencé, attend à son tour. */
  const reprendre = (b: MailEnAttente) => {
    const avant = modifie ? celuiCi() : null
    ranger(b)
    if (avant) setAutres((l) => [avant, ...l])
    recommencer(b, { avant })
  }
  const supprimer = (b: MailEnAttente) => { effacerBrouillon(b.cle); ranger(b); setEfface(b) }
  /** Sous une autre clé : sous la sienne, effacée, plus rien ne s'écrit. */
  const remettre = (b: MailEnAttente) => { setEfface(null); reprendre({ ...b, cle: debut + crypto.randomUUID() }) }

  // ─── Fiches et dossier ──────────────────────────────────────────────────────

  usePreparationFiches({
    moi, clientId: amorce.client.id, operationId: operation?.id ?? null, attendues: useMemo(() => etat.pieces.filter((p) => r.enPreparation(p)), [r, etat.pieces]),
    onPdf: (attendu, m) => setFenetre((f) => {
      const vise = (p: Piece) => p.type === 'fiche' && p.pdf === null && p.erreur === null && pdfAttendu(p) === attendu
      if (!f.etat.pieces.some(vise)) return f
      return { ...f, etat: new Redacteur(amorce, f.donnees).changer(f.etat, { pieces: f.etat.pieces.map((p) => (vise(p) ? { ...p, ...m } as Piece : p)) }) }
    }),
  })
  const refaire = (vise: (p: Piece) => boolean) => (e: Etat): Etat => ({ ...e, pieces: e.pieces.map((p) => (p.type === 'fiche' && vise(p) ? ficheARefaire(p) : p)) })

  /** Adresses et fichiers enregistrés d'ici : une lecture partie avant eux dirait qu'ils n'existent pas. */
  const ecritures = useRef(0)

  // ─── Envoi ──────────────────────────────────────────────────────────────────

  const refuser = (texte: string, m: Partial<Suivi> = {}) => { setFenetre((f) => ({ ...f, retour: { ton: 'erreur', texte } })); passerA({ phase: 'saisie', ...m }) }

  /** Ce qu'on sait de l'envoi. `f` : le mail tel qu'il a été demandé, ou tel qu'il est à l'écran. */
  const conclure = (e: EtatEnvoi, f: EtatFenetre) => {
    if (e.id) prevenirMails()
    if (e.statut === 'envoye') prevenirDocuments()
    if (e.statut === 'incertain' && e.id) return passerA({ phase: 'incertain', incertain: e })
    const x = new Redacteur(amorce, f.donnees)
    // Parti sous cette clé, mais avant les dernières retouches (réponse perdue, autre onglet) : ne pas dire « envoyé » de celles-ci
    if (e.statut === 'envoye' && (!e.inscrit || memeContenu(e.inscrit, x.contenu(f.etat)))) {
      const { enPassant, avant, tacheFaite } = courant.current.suivi
      effacer()
      const tache = tacheDe(f, garde.origine)
      if (tache && (tacheFaite ?? tache.parDefaut) && !tacheCochee) { tache.cocher(); setTacheCochee(true) }
      const phrase = mode === 'essai' && e.simule ? 'Mail d’essai envoyé à la boîte d’essai, rien au client.' : phraseEnvoye(x.noms(f.etat.a), e.simule, enPassant ? f.etat.objet : undefined)
      if (!enPassant) return onEnvoye(f.donnees.client, phrase, f.donnees.statutAffiche === 'libre' && f.etat.pieces.some((p) => p.type === 'fiche'))
      const vide = parti || garde.origine === ici
      setParti(vide)
      ranger(avant)
      return recommencer(avant, { vide, retour: { ton: 'succes', texte: vide && !avant ? `${phrase} Vous pouvez en écrire un autre.` : phrase } })
    }
    // Une fiche préparée la veille s'est effacée dans la nuit : toutes se refont, il n'y a plus qu'à renvoyer
    if (e.code === 'piece_jointe_invalide') setFenetre((x) => ({ ...x, etat: refaire(() => true)(x.etat) }))
    // Déjà inscrit : le prochain essai est un autre mail. Jamais inscrit, la même clé resservira
    refuser(e.statut === 'envoye' ? RAISON_DEJA_PARTI : messageErreurMail(e.code, [...x.adresses(f.etat), ...f.etat.copies]), { tente: false, enPassant: false, incertain: null, ...(e.id ? { cle: crypto.randomUUID() } : {}) })
  }

  // Fenêtre rouverte sur un envoi resté sans réponse : la base dit s'il est parti, avant de proposer de le refaire
  const surVerification = useEffectEvent((e: EtatEnvoi | null) => {
    if (e) conclure(e, courant.current.fenetre)
    else passerA({ phase: 'saisie', tente: false, enPassant: false })
  })
  const surSilence = useEffectEvent(() => refuser(RAISON_SANS_NOUVELLE))
  useEffect(() => {
    if (phase !== 'verification') return
    let annule = false
    suiteEnvoi(suivi.cle).then((e) => { if (!annule) surVerification(e) }, () => { if (!annule) surSilence() })
    return () => { annule = true }
  }, [phase, suivi.cle])

  /** La dernière relecture demandée ; aucune une fois la fenêtre fermée : sa réponse fermerait celle d'un autre client. */
  const relecture = useRef<object | null>(null)
  useEffect(() => () => { relecture.current = null }, [])
  /** Ce mail est-il parti sans qu'on le sache (réponse perdue, autre onglet) ? Sinon, où en est le dossier ? Sans réseau : l'envoi relira. */
  const tenirAJour = async () => {
    const { cle } = suivi
    const [celleCi, avant] = [relecture.current = {}, ecritures.current]
    const encore = () => relecture.current === celleCi && courant.current.suivi.phase === 'saisie' && courant.current.suivi.cle === cle
    const deja = await suiteEnvoi(cle).catch(() => undefined)
    if (deja === undefined || !encore()) return
    if (deja) return courant.current.enVue ? conclure(deja, courant.current.fenetre) : undefined
    if (tente) {
      passerA({ tente: false, enPassant: false })
      setFenetre((f) => ({ ...f, retour: { ton: 'attention', texte: RAISON_JAMAIS_PARTI } }))
    }
    const lu = await lireDossier(amorce).catch(() => null)
    if (lu && encore() && ecritures.current === avant) setFenetre((f) => confronter(amorce, f, lu, Date.now()))
  }
  // De retour sur la fenêtre ou en ligne, ou un document changé : une adresse, une fiche ou un devis viennent peut-être d'être corrigés à côté
  const relire = () => { if (phase === 'saisie' && memeCompte()) void tenirAJour() }
  useRelecture(relire, surDocumentsModifies)

  /** `vu` : le mail tel qu'il était à l'écran au moment de l'envoyer. */
  const envoyer = async (vu: Etat, telQuel: boolean, montrer: (o: Obstacle) => void) => {
    passerA({ phase: 'envoi', enPassant: false })
    onOccupee(true)
    try {
      // Déjà parti sans qu'on le sache : on le dit, au lieu de prévenir que sa fiche « vient d'être envoyée »
      const [lu, deja] = await Promise.all([relireAvantEnvoi(amorce), suiteEnvoi(suivi.cle).catch((err) => { if (tente) throw err; return null })])
      const vue = { donnees: courant.current.fenetre.donnees, etat: vu, retour: null }
      if (deja) return conclure(deja, vue)
      const f = confronter(amorce, vue, lu, Date.now())
      const x = new Redacteur(amorce, f.donnees)
      const obstacle = x.obstacle(f.etat, telQuel)
      const debloquees = f.etat.pieces.flatMap((p) => (x.enPreparation(p) ? [p.nom] : []))
      const retour = f.retour ?? (debloquees.length > 0 && !obstacle ? { ton: 'attention' as const, texte: phraseDebloquees(debloquees) } : null)
      setFenetre({ ...f, retour })
      if (retour || obstacle) {   // quelque chose a changé : la personne regarde d'abord
        passerA({ phase: 'saisie' })
        return obstacle ? montrer(obstacle) : undefined
      }
      const contenu = x.demande(f.etat)
      passerA({ tente: true })
      conclure(await envoyerEtSuivre({ moi, mode, cle: suivi.cle, clientId: amorce.client.id, operationId: operation?.id ?? null, ...contenu }), f)
    } catch (err) {
      const code = err instanceof Error ? err.message : null
      refuser(err instanceof ReponsePerdue || (tente && code === 'sans_reponse') ? RAISON_SANS_NOUVELLE : messageErreurMail(code))
    } finally {
      onOccupee(false)
    }
  }

  const ditLe = useRef(0)
  useEffect(() => { if (retour) ditLe.current = performance.now() }, [retour])

  const preparation = etat.pieces.some((p) => r.enPreparation(p))
  const bloque = phase !== 'saisie' || preparation || !donnees.peutEcrire || donnees.client.personnes.length === 0

  /** « Envoyer ». `montrer` : ce qui manque, trouvé tout de suite, ou une fois le dossier relu. */
  const valider = (telQuel: boolean, montrer: (o: Obstacle) => void) => {
    if (bloque || (retour && performance.now() - ditLe.current < TEMPS_DE_LIRE)) return
    const vu = r.poserCopies(etat)   // une copie tapée, pas encore posée
    setFenetre((f) => ({ ...f, etat: vu, retour: null }))
    setDemande(true)
    const obstacle = r.obstacle(vu, telQuel)
    if (obstacle && !obstacle.dossier) montrer(obstacle)
    else void envoyer(vu, telQuel, montrer)   // ce qui tient au dossier se relit avant d'être refusé
  }

  // ─── Modèles ────────────────────────────────────────────────────────────────

  const retouche = r.retouche(etat)
  const tache = tacheCochee ? null : tacheDe(fenetre, garde.origine)
  const tacheFaite = suivi.tacheFaite ?? tache?.parDefaut ?? false
  const appliquer = (modele: string) => { setRemplacement(null); modifier((x, e) => x.appliquer(e, modele)) }

  return {
    donnees, etat, retour, r, phase, incertain: suivi.incertain, preparation, bloque, fige: phase !== 'saisie', retouche,
    obstacle: demande && phase === 'saisie' ? r.obstacle(etat) : null,
    modifier, valider, relire, trancher: (parti: boolean) => conclure({ ...suivi.incertain!, statut: parti ? 'envoye' : 'echec', code: parti ? null : 'non_parti' }, fenetre),

    reprise: garde.reprise, note: garde.note, autre: autres[0] ?? null, efface, gardeRefusee: !gardePossible && modifie, repartir, reprendre, supprimer, remettre,

    /** L'adresse d'une personne vient d'être enregistrée sur sa fiche. */
    poserAdresse: (id: string, email: string) => {
      ecritures.current++
      amorce.onClient?.({ personnes: adresseAjoutee(amorce, courant.current.fenetre, id, email).donnees.client.personnes })
      setFenetre((f) => adresseAjoutee(amorce, f, id, email))
    },
    poserImage: (image: ImageSignature | null) => setFenetre((f) => {
      const suite = { ...f.donnees, image }
      return { ...f, donnees: suite, etat: new Redacteur(amorce, suite).changer(f.etat, {}) }
    }),
    /** Des fichiers viennent d'être rangés au dossier depuis la fenêtre. */
    joindreRanges: (ranges: DocumentRange[]) => {
      ecritures.current++
      setFenetre((f) => documentsAjoutes(amorce, f, ranges))
    },
    reessayerFiche: (ficheId: string) => modifier((_, e) => refaire((p) => p.type === 'fiche' && p.ficheId === ficheId)(e)),

    /** La question ne se pose que s'il y a un texte à perdre. */
    remplacement: retouche && etat.corps.trim() ? remplacement : null,
    choisirModele: (modele: string) => { if (retouche && etat.corps.trim()) setRemplacement(modele); else if (retouche || modele !== etat.modele) appliquer(modele) },
    appliquer, garderTexte: () => setRemplacement(null),
    garderModele: (m: ModeleMail) => setFenetre((f) => modeleEnregistre(amorce, f, m)),
    /** Revenu au texte de base : le mail garde le sien, la personne dit si elle veut l'autre. */
    retirerModele: (m: ModeleMail) => {
      if (m.base && m.base === etat.modele) setRemplacement(m.base)
      setFenetre((f) => modeleRetire(f, m.id!))
    },

    /** La tâche que ce mail peut cocher ; null : aucune, ou c'est fait. */
    tache, tacheFaite, basculerTache: () => passerA({ tacheFaite: !tacheFaite }),
  }
}
export type RedactionMail = ReturnType<typeof useRedaction>
