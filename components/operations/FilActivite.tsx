'use client'

import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import Link from 'next/link'
import { Alerte } from '@/components/clients/champs'
import CompositeurCommentaire from './CompositeurCommentaire'
import { horodatage, texteEvenement, type ContexteFil } from '@/lib/data/activites'
import { fusionnerPage, integrer } from '@/lib/data/fil'
import { contenuAvecJetons, morceauxCommentaire, texteDeSaisie, type CompteMention } from '@/lib/data/mentions'
import { useFilTempsReel } from '@/lib/hooks/filTempsReel'
import { messageErreurCommentaire, modifierCommentaire, publierCommentaire, retirerCommentaire } from '@/lib/supabase/fil'
import { PAGE_FIL, listerFil, messageErreurOperation, type Evenement } from '@/lib/supabase/operations'

// Fil d'activité d'une opération ou d'un client (spécification v2, section 4) : commentaires (sprint 3) et
// événements écrits par la base seule, avec l'auteur, l'avant et l'après, du plus récent au plus ancien, par
// pages de 30, filtrables (Tout, Commentaires, Événements). Chacun commente ce qu'il voit, mentionne avec « @ »,
// modifie ou retire ses propres commentaires. Les ajouts des autres arrivent en temps réel ; le fil est relu à
// l'abonnement, au retour au premier plan et au retour du réseau. Textes des événements : lib/data/activites.ts ;
// mentions et liens : lib/data/mentions.ts.

type Vue = 'tout' | 'commentaires' | 'evenements'
const VUES: { id: Vue; libelle: string }[] = [
  { id: 'tout', libelle: 'Tout' },
  { id: 'commentaires', libelle: 'Commentaires' },
  { id: 'evenements', libelle: 'Événements' },
]
const seulementDe = (vue: Vue) => (vue === 'commentaires' ? 'commentaire' as const : vue === 'evenements' ? 'evenement' as const : undefined)
const convient = (e: Evenement, vue: Vue) => vue === 'tout' || (vue === 'commentaires') === (e.type === 'commentaire')

export default function FilActivite({
  filtre, clientId, initial, version, ctx, nomOperation, comptes, moi, activiteCiblee = null, pointChantier = false,
}: {
  filtre: { operationId: string } | { clientId: string }
  /** Client des commentaires publiés ici (celui de l'opération, ou le client lui-même). */
  clientId: string
  initial: Evenement[]
  /** Incrémenté par la page après une écriture : le fil relit sa première page. */
  version: number
  ctx: ContexteFil
  /** Sur la fiche client : l'opération concernée par chaque élément, en lien. */
  nomOperation?: (id: string) => string | null
  /** Comptes de l'équipe (anciens compris) : noms des mentions, liste « @ » (actifs seulement). */
  comptes: CompteMention[]
  moi: { id: string; actif: boolean } | null
  /** Commentaire à montrer à l'arrivée (lien d'une notification). */
  activiteCiblee?: number | null
  /** Bouton « Point chantier » dans la saisie (opération à partir des travaux). */
  pointChantier?: boolean
}) {
  const [vue, setVue] = useState<Vue>('tout')
  const [elements, setElements] = useState(initial)
  const [complet, setComplet] = useState(initial.length < PAGE_FIL)
  const [chargement, setChargement] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [edition, setEdition] = useState<number | null>(null)
  const [aRetirer, setARetirer] = useState<number | null>(null)
  const [retrait, setRetrait] = useState(false)
  const derniereLecture = useRef(0)
  const cibleMontree = useRef(false)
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
    },
    relire: () => lirePremierePage(vue, false),
  })

  // Arrivée depuis une notification : le commentaire est montré et brièvement mis en valeur
  useEffect(() => {
    if (!activiteCiblee || cibleMontree.current) return
    const el = document.getElementById(`activite-${activiteCiblee}`)
    if (!el) return
    cibleMontree.current = true
    el.scrollIntoView({ block: 'center' })
    el.animate([{ backgroundColor: 'rgba(201, 148, 58, 0.22)' }, { backgroundColor: 'rgba(201, 148, 58, 0)' }], { duration: 2600, easing: 'ease-out' })
  }, [activiteCiblee, elements])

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

  const vide = vue === 'tout'
    ? 'Rien pour l’instant : les commentaires, et chaque changement d’étape, de date ou d’intervenant, s’inscrivent ici.'
    : vue === 'commentaires' ? 'Aucun commentaire.' : 'Aucun événement.'

  return (
    <div>
      {peutCommenter && (
        <div className="mb-4">
          <CompositeurCommentaire
            cleBrouillon={`commentaire.${cle}`}
            comptes={comptes}
            moi={moi?.id ?? null}
            onEnvoyer={publier}
            pointChantier={pointChantier}
          />
        </div>
      )}
      <div className="cs-seg mb-4" role="group" aria-label="Afficher dans le fil">
        {VUES.map((v) => (
          <button key={v.id} type="button" aria-pressed={vue === v.id} onClick={() => changerVue(v.id)}>{v.libelle}</button>
        ))}
      </div>
      {erreur && <Alerte ton="erreur" className="mb-3">{erreur}</Alerte>}
      {elements.length === 0 ? (
        <p className="cs-hint">{vide}</p>
      ) : (
        <ol className="relative space-y-4 border-l pl-4" style={{ borderColor: 'var(--cs-line)' }}>
          {elements.map((ev) => {
            const operation = nomOperation && ev.operationId ? nomOperation(ev.operationId) : null
            const lienOperation = operation && ev.operationId && (
              <Link href={`/operations/${ev.operationId}`} className="cs-hint font-semibold hover:underline">{operation}</Link>
            )
            if (ev.type === 'commentaire') {
              const auteur = ev.auteurId ? ctx.nomCompte(ev.auteurId) ?? 'Un ancien compte' : 'Un ancien compte'
              const mien = !!moi && ev.auteurId === moi.id && !ev.supprimeLe
              return (
                <li key={ev.id} id={`activite-${ev.id}`} className="relative rounded-[10px]">
                  <span className="absolute -left-[21px] top-2.5 h-2.5 w-2.5 rounded-full" style={{ backgroundColor: 'var(--cs-gold)' }} aria-hidden="true" />
                  {lienOperation}
                  {edition === ev.id && ev.contenu !== null ? (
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
                  ) : (
                    <div className="rounded-[10px] px-3 py-2" style={{ backgroundColor: 'var(--cs-ivory)' }}>
                      <p className="text-[12.5px] font-semibold" style={{ color: 'var(--cs-navy)' }}>{auteur}</p>
                      {ev.supprimeLe ? (
                        <p className="text-[13px]" style={{ color: 'var(--cs-mist)' }}>Message supprimé</p>
                      ) : (
                        <TexteCommentaire contenu={ev.contenu ?? ''} comptes={comptes} moi={moi?.id ?? null} />
                      )}
                    </div>
                  )}
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <p className="cs-hint">
                      <time dateTime={ev.creeLe}>{horodatage(ev.creeLe)}</time>
                      {ev.modifieLe && !ev.supprimeLe && ' · modifié'}
                    </p>
                    {mien && edition !== ev.id && aRetirer !== ev.id && (
                      <>
                        <button type="button" onClick={() => { setEdition(ev.id); setARetirer(null) }} className="cs-cible cs-hint font-semibold hover:underline">Modifier</button>
                        <button type="button" onClick={() => { setARetirer(ev.id); setEdition(null) }} className="cs-cible cs-hint font-semibold hover:underline">Supprimer</button>
                      </>
                    )}
                    {mien && aRetirer === ev.id && (
                      <span className="flex items-center gap-2" role="group" aria-label="Confirmer la suppression">
                        <span className="text-[12.5px]" style={{ color: 'var(--cs-ink)' }}>Supprimer ce message ?</span>
                        <button type="button" onClick={() => void retirer(ev.id)} disabled={retrait} className="cs-btn">{retrait ? 'Suppression…' : 'Supprimer'}</button>
                        <button type="button" onClick={() => setARetirer(null)} disabled={retrait} className="cs-cible cs-hint font-semibold hover:underline">Annuler</button>
                      </span>
                    )}
                  </div>
                </li>
              )
            }
            const { titre, details } = texteEvenement(ev, ctx)
            const auteur = ev.auteurId ? ctx.nomCompte(ev.auteurId) ?? 'Un ancien compte' : 'Automatique'
            return (
              <li key={ev.id} id={`activite-${ev.id}`} className="relative">
                <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 bg-white" style={{ borderColor: 'var(--cs-navy)' }} aria-hidden="true" />
                {lienOperation}
                <p className="text-[13.5px] font-semibold leading-snug [overflow-wrap:anywhere]" style={{ color: 'var(--cs-ink)' }}>{titre}</p>
                {details.length > 0 && (
                  <ul className="mt-1 space-y-0.5">
                    {details.map((d, i) => <li key={i} className="text-[12.5px] [overflow-wrap:anywhere]" style={{ color: 'var(--cs-ink)' }}>{d}</li>)}
                  </ul>
                )}
                <p className="cs-hint mt-0.5">{auteur} · <time dateTime={ev.creeLe}>{horodatage(ev.creeLe)}</time></p>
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
  )
}

/** Texte d'un commentaire : retours à la ligne gardés, mentions au nom actuel, liens cliquables. */
function TexteCommentaire({ contenu, comptes, moi }: { contenu: string; comptes: CompteMention[]; moi: string | null }) {
  return (
    <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed [overflow-wrap:anywhere]" style={{ color: 'var(--cs-ink)' }}>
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
