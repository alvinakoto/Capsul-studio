'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Alerte } from '@/components/clients/champs'
import { horodatage, texteEvenement, type ContexteFil } from '@/lib/data/activites'
import { PAGE_FIL, listerFil, messageErreurOperation, type Evenement } from '@/lib/supabase/operations'

// Fil d'activité d'une opération ou d'un client (spécification v2, section 4) :
// événements écrits par la base seule, avec l'auteur, l'avant et l'après, du plus
// récent au plus ancien, par pages de 30. Les textes viennent de
// lib/data/activites.ts. Commentaires et mentions : sprint 3.

export default function FilActivite({ filtre, initial, version, ctx, nomOperation }: {
  filtre: { operationId: string } | { clientId: string }
  initial: Evenement[]
  /** Incrémenté par la page après une écriture : le fil relit sa première page. */
  version: number
  ctx: ContexteFil
  /** Sur la fiche client : l'opération concernée par chaque événement, en lien. */
  nomOperation?: (id: string) => string | null
}) {
  const [evenements, setEvenements] = useState(initial)
  const [complet, setComplet] = useState(initial.length < PAGE_FIL)
  const [chargement, setChargement] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const cle = 'operationId' in filtre ? `o:${filtre.operationId}` : `c:${filtre.clientId}`

  useEffect(() => {
    if (version === 0) return
    let annule = false
    const f = cle.startsWith('o:') ? { operationId: cle.slice(2) } : { clientId: cle.slice(2) }
    listerFil(f)
      .then((liste) => {
        if (annule) return
        setEvenements(liste)
        setComplet(liste.length < PAGE_FIL)
        setErreur(null)
      })
      .catch((err) => { if (!annule) setErreur(messageErreurOperation(err)) })
    return () => { annule = true }
  }, [version, cle])

  const suite = async () => {
    const dernier = evenements[evenements.length - 1]
    if (!dernier) return
    setChargement(true)
    try {
      const page = await listerFil(filtre, dernier.id)
      setEvenements((liste) => [...liste, ...page])
      setComplet(page.length < PAGE_FIL)
      setErreur(null)
    } catch (err) {
      setErreur(messageErreurOperation(err))
    } finally {
      setChargement(false)
    }
  }

  return (
    <div>
      {erreur && <Alerte ton="erreur" className="mb-3">{erreur}</Alerte>}
      {evenements.length === 0 ? (
        <p className="cs-hint">Rien pour l’instant : chaque changement d’étape, de date ou d’intervenant s’inscrit ici.</p>
      ) : (
        <ol className="relative space-y-4 border-l pl-4" style={{ borderColor: 'var(--cs-line)' }}>
          {evenements.map((ev) => {
            const { titre, details } = texteEvenement(ev, ctx)
            const auteur = ev.auteurId ? ctx.nomCompte(ev.auteurId) ?? 'Un ancien compte' : 'Automatique'
            const operation = nomOperation && ev.operationId ? nomOperation(ev.operationId) : null
            return (
              <li key={ev.id} className="relative">
                <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 bg-white" style={{ borderColor: 'var(--cs-navy)' }} aria-hidden="true" />
                {operation && ev.operationId && (
                  <Link href={`/operations/${ev.operationId}`} className="cs-hint font-semibold hover:underline">{operation}</Link>
                )}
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
