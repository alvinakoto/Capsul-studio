'use client'

import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import Link from 'next/link'
import {
  CalendarIcon, FileTextIcon, FlagIcon, HandshakeIcon, HistoryIcon, InfoIcon, LinkIcon, ListTodoIcon, MailIcon, MilestoneIcon, PencilIcon,
  PlusIcon, Trash2Icon, UserIcon, UserMinusIcon, UserPlusIcon, type LucideIcon,
} from 'lucide-react'
import { Alerte } from '@/components/clients/champs'
import { useNouvelleTache } from '@/components/taches/NouvelleTache'
import { Initiales } from '@/components/ui/initiales'
import { ElementMenu, MenuActions } from '@/components/ui/menu'
import { Quand } from '@/components/ui/quand'
import CompositeurCommentaire from './CompositeurCommentaire'
import LectureMail from '@/components/mails/LectureMail'
import { LienDocument } from '@/components/documents/LienDocument'
import { texteDocuments, texteEvenement, type ContexteFil, type DocumentFil, type MailFil } from '@/lib/data/activites'
import { estEvenementDocument } from '@/lib/data/documents'
import { fusionnerPage, integrer, ordreFil, regrouperDocuments } from '@/lib/data/fil'
import { contenuAvecJetons, morceauxCommentaire, texteDeSaisie, type CompteMention } from '@/lib/data/mentions'
import { tacheDepuisCommentaire } from '@/lib/data/taches'
import { useFilTempsReel } from '@/lib/hooks/filTempsReel'
import { prevenirDocuments, surDocumentsModifies } from '@/lib/supabase/documents'
import { messageErreurCommentaire, modifierCommentaire, publierCommentaire, retirerCommentaire } from '@/lib/supabase/fil'
import { prevenirMails, surMailsModifies } from '@/lib/supabase/mails'
import { PAGE_FIL, listerFil, messageErreurOperation, type Evenement } from '@/lib/supabase/operations'

// Fil d'activité d'une opération ou d'un client (spécification v2, section 4) : commentaires (sprint 3) et
// événements écrits par la base seule, avec l'auteur, l'avant et l'après, du plus récent au plus ancien, par
// pages de 30, filtrables (Tout, Commentaires, Événements). Chacun commente ce qu'il voit, mentionne avec « @ »,
// modifie ou retire ses propres commentaires, et fait une tâche de n'importe lequel. Les ajouts des autres arrivent en
// temps réel ; le fil est relu à l'abonnement, au retour au premier plan et au retour du réseau. Les commentaires
// ressortent (initiales, nom, texte en noir) ; un événement tient sur une ligne grise, avec un pictogramme. Textes des
// événements : lib/data/activites.ts ; mentions et liens : lib/data/mentions.ts.
// Au centre des deux fiches, dans sa carte ; sous 1 120 px, dans l'onglet « Fil », à même la page.

type Vue = 'tout' | 'commentaires' | 'evenements'
const VUES: { id: Vue; libelle: string }[] = [
  { id: 'tout', libelle: 'Tout' },
  { id: 'commentaires', libelle: 'Commentaires' },
  { id: 'evenements', libelle: 'Événements' },
]
const seulementDe = (vue: Vue) => (vue === 'commentaires' ? 'commentaire' as const : vue === 'evenements' ? 'evenement' as const : undefined)

/**
 * En faire une tâche, modifier, supprimer : dans le coin du message, sans déplacer le nom ni l'opération. Des
 * pictogrammes à la souris, nommés au survol ; au doigt, un menu « … » qui les nomme.
 */
function ActionsMessage({ onTache, onModifier, onSupprimer }: { onTache?: () => void; onModifier?: () => void; onSupprimer?: () => void }) {
  const actions = [
    { libelle: 'En faire une tâche', icone: ListTodoIcon, onChoisir: onTache },
    { libelle: 'Modifier', icone: PencilIcon, onChoisir: onModifier },
    { libelle: 'Supprimer', icone: Trash2Icon, onChoisir: onSupprimer, danger: true },
  ].flatMap(({ onChoisir, ...a }) => (onChoisir ? [{ ...a, onChoisir }] : []))
  if (actions.length === 0) return null
  return (
    <>
      <span className="absolute right-2 top-2 flex gap-0.5 pointer-coarse:hidden" role="group" aria-label="Actions sur ce message">
        {actions.map(({ libelle, icone: Icone, onChoisir }) => (
          <button
            key={libelle} type="button" onClick={onChoisir} aria-label={libelle} title={libelle}
            className="cs-cible inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-[var(--cs-ivory)] hover:text-[var(--cs-navy)] focus-visible:outline-2 focus-visible:outline-[var(--cs-navy)]"
          >
            <Icone size={14} strokeWidth={2} aria-hidden="true" />
          </button>
        ))}
      </span>
      <span className="absolute right-0 top-0 hidden pointer-coarse:block">
        <MenuActions libelle="Actions sur ce message" className="!border-transparent !bg-transparent !text-[var(--cs-mist)]">
          {actions.map(({ libelle, icone, danger, onChoisir }) => <ElementMenu key={libelle} icone={icone} danger={danger} onChoisir={onChoisir}>{libelle}</ElementMenu>)}
        </MenuActions>
      </span>
    </>
  )
}

/** Pictogramme d'un événement : la nature du changement se voit avant de lire la ligne. */
const ICONES: Record<string, LucideIcon> = {
  operation_creee: PlusIcon, client_cree: PlusIcon, etape: MilestoneIcon, statut: FlagIcon, statut_client: FlagIcon,
  charge: UserIcon, client_charge: UserIcon, membre_ajoute: UserPlusIcon, membre_retire: UserMinusIcon,
  partenaire_ajoute: HandshakeIcon, fiche_liee: LinkIcon, document_ajoute: FileTextIcon, document_supprime: FileTextIcon, document_retabli: FileTextIcon,
  tache_creee: ListTodoIcon, email_envoye: MailIcon, import_notion: HistoryIcon,
}
function iconeEvenement(ev: Evenement): LucideIcon {
  if (ev.evenement !== 'modification') return ICONES[ev.evenement ?? ''] ?? InfoIcon
  return Object.keys(ev.donnees ?? {}).some((cle) => cle.startsWith('date_')) ? CalendarIcon : PencilIcon
}

const convient = (e: Evenement, vue: Vue) => vue === 'tout' || (vue === 'commentaires') === (e.type === 'commentaire')

/** Pages lues pour retrouver un commentaire ancien, au plus (30 lignes chacune). */
const PAGES_CHERCHEES = 20

export default function FilActivite({
  filtre, clientId, nomDossier, initial, version, ctx, nomOperation, comptes, moi, cible = null, pointChantier = false, invite,
}: {
  filtre: { operationId: string } | { clientId: string }
  /** Client des commentaires publiés ici (celui de l'opération, ou le client lui-même). */
  clientId: string
  /** Dossier d'un commentaire, tel que la tâche qu'on en fait le rappelle : « 51 rue de Venise · Maxime Jolivet ». */
  nomDossier: (operationId: string | null) => string
  initial: Evenement[]
  /** Incrémenté par la page après une écriture : le fil relit sa première page. */
  version: number
  ctx: ContexteFil
  /** Sur la fiche client : l'opération concernée par chaque élément, en lien. */
  nomOperation?: (id: string) => string | null
  /** Comptes de l'équipe (anciens compris) : noms des mentions, liste « @ » (actifs seulement). */
  comptes: CompteMention[]
  moi: { id: string; actif: boolean } | null
  /** Commentaire à montrer : lien d'une notification, ou « Voir le commentaire » d'une tâche (un objet neuf à chaque demande). */
  cible?: { id: number } | null
  /** Bouton « Point chantier » dans la saisie (opération à partir des travaux). */
  pointChantier?: boolean
  /** Ce que propose la saisie vide (« Note d'appel ou commentaire » sur un client). */
  invite?: string
}) {
  const [vue, setVue] = useState<Vue>('tout')
  const [elements, setElements] = useState(initial)
  const [complet, setComplet] = useState(initial.length < PAGE_FIL)
  const [chargement, setChargement] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [edition, setEdition] = useState<number | null>(null)
  const [aRetirer, setARetirer] = useState<number | null>(null)
  const [retrait, setRetrait] = useState(false)
  // Mail relu en entier, depuis sa ligne
  const [mailOuvert, setMailOuvert] = useState<string | null>(null)
  const derniereLecture = useRef(0)
  const cibleMontree = useRef<{ id: number } | null>(null)
  const cibleCherchee = useRef<{ id: number } | null>(null)
  const recu = useRef(false)
  const ouvrirTache = useNouvelleTache()
  const operationId = 'operationId' in filtre ? filtre.operationId : null
  const cle = 'operationId' in filtre ? `o:${filtre.operationId}` : `c:${filtre.clientId}`
  const peutCommenter = !!moi?.actif

  /** Première page de la vue : remplace le fil (changement de vue) ou s'y fond (relecture). */
  const lirePremierePage = useCallback((v: Vue, remplacer: boolean) => {
    const n = ++derniereLecture.current
    const f = cle.startsWith('o:') ? { operationId: cle.slice(2) } : { clientId: cle.slice(2) }
    listerFil(f, undefined, seulementDe(v))
      .then((page) => {
        if (n !== derniereLecture.current) return
        setElements((liste) => (remplacer ? page : fusionnerPage(liste, page)))
        if (remplacer || page.length < PAGE_FIL) setComplet(page.length < PAGE_FIL)
        setErreur(null)
      })
      .catch((err) => {
        if (n === derniereLecture.current) setErreur(messageErreurOperation(err))
      })
  }, [cle])

  // Après une écriture de la page (version) : relecture de la vue en cours (lue sans être une raison de relire,
  // le changement de vue relit lui-même)
  const vueCourante = useEffectEvent(() => vue)
  useEffect(() => {
    if (version > 0) lirePremierePage(vueCourante(), false)
  }, [version, lirePremierePage])

  useFilTempsReel(filtre, {
    onLigne: (e) => {
      if (convient(e, vue)) setElements((liste) => integrer(liste, e, complet))
      const mail = e.evenement === 'email_envoye'
      if (!mail && !estEvenementDocument(e.evenement)) return
      // La carte Documents, et les noms cités ici : le fil, lui, a déjà la ligne
      recu.current = true
      prevenirDocuments()
      if (mail) prevenirMails()
      recu.current = false
    },
    relire: () => lirePremierePage(vue, false),
  })

  // Document ajouté, supprimé ou rétabli ici, mail envoyé : sa ligne s'inscrit sans attendre le temps réel
  const relireApres = useEffectEvent(() => { if (!recu.current) lirePremierePage(vue, false) })
  useEffect(() => surDocumentsModifies(() => relireApres()), [])
  useEffect(() => surMailsModifies(() => relireApres()), [])

  // Commentaire demandé : montré et brièvement mis en valeur. Plus ancien que les pages lues, il est cherché plus loin
  const chercher = useEffectEvent(async (id: number) => {
    let liste = vue === 'tout' ? elements : await listerFil(filtre)
    let fini = vue === 'tout' ? complet : liste.length < PAGE_FIL
    for (let n = 0; n < PAGES_CHERCHEES && !fini && !liste.some((e) => e.id === id); n++) {
      const dernier = liste[liste.length - 1]
      const page = await listerFil(filtre, { creeLe: dernier.creeLe, id: dernier.id })
      liste = [...liste, ...page]
      fini = page.length < PAGE_FIL
    }
    if (!liste.some((e) => e.id === id)) return
    setVue('tout')
    setElements((l) => [...l, ...liste.filter((x) => !l.some((y) => y.id === x.id))].sort(ordreFil))
    setComplet(fini)
  })
  useEffect(() => {
    if (!cible || cibleMontree.current === cible) return
    if (montrer(cible.id)) {
      cibleMontree.current = cible
    } else if (cibleCherchee.current !== cible) {
      cibleCherchee.current = cible
      chercher(cible.id).catch(() => undefined)
    }
  }, [cible, elements])

  const changerVue = (v: Vue) => {
    if (v === vue) return
    setVue(v)
    setEdition(null)
    setARetirer(null)
    lirePremierePage(v, true)
  }

  const suite = async () => {
    const dernier = elements[elements.length - 1]
    if (!dernier) return
    setChargement(true)
    try {
      const page = await listerFil(filtre, { creeLe: dernier.creeLe, id: dernier.id }, seulementDe(vue))
      setElements((liste) => [...liste, ...page.filter((p) => !liste.some((x) => x.id === p.id))])
      setComplet(page.length < PAGE_FIL)
      setErreur(null)
    } catch (err) {
      setErreur(messageErreurOperation(err))
    } finally {
      setChargement(false)
    }
  }

  const publier = async (texte: string): Promise<boolean> => {
    setErreur(null)
    try {
      const e = await publierCommentaire({ clientId, operationId }, contenuAvecJetons(texte, comptes))
      if (vue === 'evenements') changerVue('tout')
      else setElements((liste) => integrer(liste, e, true))
      return true
    } catch (err) {
      setErreur(messageErreurCommentaire(err))
      return false
    }
  }

  const enregistrerModification = async (id: number, texte: string): Promise<boolean> => {
    setErreur(null)
    try {
      const e = await modifierCommentaire(id, contenuAvecJetons(texte, comptes))
      setElements((liste) => integrer(liste, e, true))
      setEdition(null)
      return true
    } catch (err) {
      setErreur(messageErreurCommentaire(err))
      return false
    }
  }

  const retirer = async (id: number) => {
    setErreur(null)
    setRetrait(true)
    try {
      const e = await retirerCommentaire(id)
      setElements((liste) => integrer(liste, e, true))
      setARetirer(null)
    } catch (err) {
      setErreur(messageErreurCommentaire(err))
    } finally {
      setRetrait(false)
    }
  }

  const faireUneTache = (ev: Evenement) => {
    const { titre, description, assigneId } = tacheDepuisCommentaire(ev.contenu ?? '', comptes)
    ouvrirTache?.({
      dossier: { clientId, operationId: ev.operationId, nom: nomDossier(ev.operationId) },
      titre, description, assigneId: assigneId ?? undefined, activiteSourceId: ev.id,
      onCreee: () => lirePremierePage(vue, false),
    })
  }

  const vide = vue === 'tout'
    ? 'Rien pour l’instant : les commentaires, et chaque changement d’étape, de date ou d’intervenant, s’inscrivent ici.'
    : vue === 'commentaires' ? 'Aucun commentaire.' : 'Aucun événement.'

  return (
    <section className="flex flex-col fiche:rounded-[14px] fiche:border fiche:border-[var(--cs-line)] fiche:bg-white fiche:px-5 fiche:py-[18px] fiche:shadow-[var(--cs-shadow)]" aria-labelledby="fil-titre">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1 max-fiche:order-2 max-fiche:mb-1">
        <h2 id="fil-titre" className="cs-h2 max-fiche:sr-only">Fil d’activité</h2>
        <div className="flex gap-4" role="group" aria-label="Afficher dans le fil">
          {VUES.map((v) => (
            <button
              key={v.id} type="button" aria-pressed={vue === v.id} onClick={() => changerVue(v.id)}
              className={`cs-cible border-b-2 pb-0.5 text-[13px] font-semibold transition-colors hover:text-[var(--cs-navy)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cs-navy)] ${vue === v.id ? 'border-[var(--cs-gold)] text-[var(--cs-navy)]' : 'border-transparent text-[var(--cs-mist)]'}`}
            >
              {v.libelle}
            </button>
          ))}
        </div>
      </div>
      {peutCommenter && (
        <div className="mb-3 max-fiche:order-1">
          <CompositeurCommentaire
            cleBrouillon={`commentaire.${cle}`}
            comptes={comptes}
            moi={moi?.id ?? null}
            onEnvoyer={publier}
            pointChantier={pointChantier}
            placeholder={invite}
          />
        </div>
      )}
      <div className="order-3">
      {erreur && <Alerte ton="erreur" className="mb-3">{erreur}</Alerte>}
      {elements.length === 0 ? (
        <p className="cs-hint">{vide}</p>
      ) : (
        <ol>
          {regrouperDocuments(elements).map((ensemble) => {
            const ev = ensemble[ensemble.length - 1]
            const operation = nomOperation && ev.operationId ? nomOperation(ev.operationId) : null
            const lienOperation = operation && ev.operationId && (
              <Link href={`/operations/${ev.operationId}`} className="font-medium text-[var(--cs-navy)] hover:underline">{operation}</Link>
            )
            const nom = ev.auteurId ? ctx.nomCompte(ev.auteurId) ?? 'Un ancien compte' : null
            if (ev.type === 'commentaire') {
              const deMoi = !!moi && ev.auteurId === moi.id
              const libre = !ev.supprimeLe && edition !== ev.id && aRetirer !== ev.id
              // Place des actions, à droite du nom
              const marge = !libre ? '' : deMoi ? 'pr-[86px] pointer-coarse:pr-11' : ouvrirTache ? 'pr-7 pointer-coarse:pr-11' : ''
              return (
                <li key={ev.id} id={`activite-${ev.id}`} className="relative -mx-2 flex gap-3 rounded-[10px] px-2 py-2.5">
                  <Initiales nom={nom ?? 'Un ancien compte'} grand />
                  <div className="min-w-0 flex-1">
                    <div className={`flex flex-wrap items-baseline gap-x-2 text-[13px] ${marge}`} style={{ color: 'var(--cs-mist)' }}>
                      <span className="text-[14px] font-bold" style={{ color: 'var(--cs-navy)' }}>{deMoi ? 'Vous' : nom ?? 'Un ancien compte'}</span>
                      <span><Quand iso={ev.creeLe} />{ev.modifieLe && !ev.supprimeLe && ' · modifié'}</span>
                      {lienOperation}
                      {libre && (
                        <ActionsMessage
                          onTache={ouvrirTache ? () => faireUneTache(ev) : undefined}
                          onModifier={deMoi ? () => { setEdition(ev.id); setARetirer(null) } : undefined}
                          onSupprimer={deMoi ? () => { setARetirer(ev.id); setEdition(null) } : undefined}
                        />
                      )}
                    </div>
                    {ev.supprimeLe ? (
                      <p className="text-[13px]" style={{ color: 'var(--cs-mist)' }}>Message supprimé</p>
                    ) : edition === ev.id && ev.contenu !== null ? (
                      <div className="mt-1.5">
                        <CompositeurCommentaire
                          cleBrouillon={null}
                          comptes={comptes}
                          moi={moi?.id ?? null}
                          valeurInitiale={texteDeSaisie(ev.contenu, comptes)}
                          onEnvoyer={(texte) => enregistrerModification(ev.id, texte)}
                          onAnnuler={() => setEdition(null)}
                          libelleEnvoyer="Enregistrer"
                          autoFocus
                        />
                      </div>
                    ) : (
                      <TexteCommentaire contenu={ev.contenu ?? ''} comptes={comptes} moi={moi?.id ?? null} />
                    )}
                    {deMoi && aRetirer === ev.id && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5" role="group" aria-label="Confirmer la suppression">
                        <span className="text-[13px]" style={{ color: 'var(--cs-ink)' }}>Supprimer ce message ?</span>
                        <button type="button" onClick={() => void retirer(ev.id)} disabled={retrait} className="cs-btn">{retrait ? 'Suppression…' : 'Supprimer'}</button>
                        <button type="button" onClick={() => setARetirer(null)} disabled={retrait} className="cs-cible cs-hint font-semibold hover:underline">Annuler</button>
                      </div>
                    )}
                  </div>
                </li>
              )
            }
            const { titre, details, documents = [], caches = 0, mail } = ensemble.length > 1 ? texteDocuments(ensemble, ctx) : texteEvenement(ev, ctx)
            const Icone = iconeEvenement(ev)
            return (
              <li key={ev.id} id={`activite-${ev.id}`} className="-mx-2 flex gap-3 rounded-[10px] px-2 py-1 text-[13px] leading-normal" style={{ color: 'var(--cs-mist)' }}>
                <span className="flex w-8 shrink-0 justify-center pt-[2.5px]"><Icone size={15} strokeWidth={1.9} aria-hidden="true" /></span>
                <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <p>
                    {titre}{documents.length > 0 && <> : <NomsDocuments documents={documents} caches={caches} /></>}
                    {mail && <> : <button type="button" aria-haspopup="dialog" className="cs-cible-y text-left font-semibold text-[var(--cs-navy)] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-[var(--cs-navy)]" onClick={() => setMailOuvert(mail.id)}>{mail.objet}</button></>} · {moi && ev.auteurId === moi.id ? 'vous' : nom ?? 'automatique'} · <Quand iso={ev.creeLe} />
                    {lienOperation && <> · {lienOperation}</>}
                  </p>
                  {mail && mail.pieces.length > 0 && <p><PiecesMail mail={mail} document={ctx.document} /></p>}
                  {details.length > 0 && (
                    // Une interaction reprise de Notion porte un vrai texte (note d'appel) : il se lit comme un message
                    <ul style={{ color: ev.evenement === 'import_notion' ? 'var(--cs-ink)' : undefined }}>
                      {details.map((d, i) => <li key={i}>{d}</li>)}
                    </ul>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      )}
      {!complet && (
        <button type="button" onClick={suite} disabled={chargement} className="cs-btn mt-4">
          {chargement ? 'Chargement…' : 'Voir les plus anciens'}
        </button>
      )}
      </div>
      <LectureMail mail={mailOuvert ? ctx.mail(mailOuvert) : null} moi={moi?.id ?? null} ctx={ctx} onFermer={() => setMailOuvert(null)} />
    </section>
  )
}

/** Pièces d'un mail, sous sa ligne : en lien tant qu'elles sont au dossier. */
function PiecesMail({ mail, document }: { mail: MailFil; document: ContexteFil['document'] }) {
  return (
    <>
      Avec {mail.pieces.map((p, i) => {
        const d = document(p.id)
        return (
          <span key={p.id}>
            {i > 0 && (i === mail.pieces.length - 1 ? ' et ' : ', ')}
            {d && !d.supprimeLe ? <LienDocument d={d} className="font-semibold text-[var(--cs-navy)] underline-offset-2 hover:underline">{p.nom}</LienDocument> : <span className="font-medium">{p.nom}</span>}
          </span>
        )
      })}
    </>
  )
}

/** Documents nommés avant « et 7 autres ». */
const NOMMES = 4

/** Noms des documents d'une ligne, en lien ; à la corbeille, le nom seul. `caches` : ceux qu'on n'a pas le droit de voir. */
function NomsDocuments({ documents, caches }: { documents: DocumentFil[]; caches: number }) {
  const montres = documents.length > NOMMES + 1 ? documents.slice(0, NOMMES) : documents
  const reste = documents.length - montres.length
  const fin = reste > 0 ? `${reste + caches} autres` : caches > 0 ? `${caches} confidentiel${caches > 1 ? 's' : ''}` : ''
  return (
    <>
      {montres.map((d, i) => (
        <span key={d.id}>
          {i > 0 && (i === montres.length - 1 && !fin ? ' et ' : ', ')}
          {d.supprimeLe
            ? <span className="font-medium">{d.nom}</span>
            : <LienDocument d={d} className="font-semibold text-[var(--cs-navy)] underline-offset-2 hover:underline">{d.nom}</LienDocument>}
        </span>
      ))}
      {fin && ` et ${fin}`}
    </>
  )
}

/** Amène un élément du fil au milieu de l'écran, un instant sur fond doré ; faux s'il n'est pas affiché. */
function montrer(id: number): boolean {
  const el = document.getElementById(`activite-${id}`)
  if (!el) return false
  el.scrollIntoView({ block: 'center' })
  el.animate([{ backgroundColor: 'rgba(201, 148, 58, 0.22)' }, { backgroundColor: 'rgba(201, 148, 58, 0)' }], { duration: 2600, easing: 'ease-out' })
  return true
}

/** Texte d'un commentaire : retours à la ligne gardés, mentions au nom actuel, liens cliquables. */
function TexteCommentaire({ contenu, comptes, moi }: { contenu: string; comptes: CompteMention[]; moi: string | null }) {
  return (
    <p className="whitespace-pre-wrap text-[14px] leading-relaxed [overflow-wrap:anywhere]" style={{ color: 'var(--cs-ink)' }}>
      {morceauxCommentaire(contenu, comptes).map((m, i) => {
        if (m.type === 'mention') {
          return (
            <span
              key={i}
              className={`font-semibold ${m.id === moi ? 'rounded px-0.5' : ''}`}
              style={{ color: 'var(--cs-navy)', backgroundColor: m.id === moi ? 'rgba(201, 148, 58, 0.22)' : undefined }}
            >
              @{m.nom}
            </span>
          )
        }
        if (m.type === 'lien') {
          return (
            <a key={i} href={m.url} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-2" style={{ color: 'var(--cs-navy)' }}>
              {m.texte}
            </a>
          )
        }
        return <span key={i}>{m.texte}</span>
      })}
    </p>
  )
}
