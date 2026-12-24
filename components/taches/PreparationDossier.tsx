'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { CaseTache } from './LigneTache'
import { Alerte } from '@/components/clients/champs'
import { Feuille, FeuilleContenu } from '@/components/ui/feuille'
import { Initiales } from '@/components/ui/initiales'
import type { Compte } from '@/lib/supabase/charge'
import { lireModelesEtape, messageErreurTache, preparerTaches, type TacheProposee } from '@/lib/supabase/taches'

// Dossier ouvert avant les tâches (repris de Notion) : « Cochez ce qui est déjà fait, Studio suit le reste » (v2, sprint 4,
// réponse d'Alvin du 23 décembre 2026 : rien ne se crée tout seul). Un dossier à la fois ; depuis « Aujourd'hui », ses
// dossiers s'enchaînent. Les tâches cochées sont enregistrées faites, les autres suivies ; une échéance déjà passée
// devient « dans 7 jours » (base : preparer_taches_etape).

export interface DossierAPreparer {
  operationId: string
  adresse: string
  /** « Compromis depuis le 16 novembre ». */
  situation: string
}

export default function PreparationDossier({ dossiers, onFermer, onPrepare, comptes, moi, enPlace = false }: {
  /** Dossiers à la suite ; null : fermé. */
  dossiers: DossierAPreparer[] | null
  onFermer: () => void
  /** Un dossier vient d'être préparé : `reste` tâches à suivre. */
  onPrepare: (d: DossierAPreparer, reste: number) => void
  comptes: Compte[]
  moi: string | null
  /** Ouverte sur la fiche du dossier : pas de lien vers elle. */
  enPlace?: boolean
}) {
  return (
    <Feuille open={!!dossiers} onOpenChange={(o) => { if (!o) onFermer() }}>
      {dossiers && dossiers.length > 0 && <Suite dossiers={dossiers} onFermer={onFermer} onPrepare={onPrepare} comptes={comptes} moi={moi} enPlace={enPlace} />}
    </Feuille>
  )
}

type PropsSuite = Omit<Parameters<typeof PreparationDossier>[0], 'dossiers'> & { dossiers: DossierAPreparer[] }

function Suite({ dossiers: initiaux, onFermer, onPrepare, comptes, moi, enPlace }: PropsSuite) {
  // Figés à l'ouverture : la liste de la page se raccourcit à chaque dossier préparé
  const [dossiers] = useState(initiaux)
  const [rang, setRang] = useState(0)
  const [taches, setTaches] = useState<{ pour: string; liste: TacheProposee[] } | null>(null)
  const [faites, setFaites] = useState<ReadonlySet<string>>(new Set())
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const d = dossiers[rang]

  useEffect(() => {
    let annule = false
    lireModelesEtape(d.operationId)
      .then((liste) => { if (!annule) setTaches({ pour: d.operationId, liste }) })
      .catch((err) => { if (!annule) setErreur(messageErreurTache(err)) })
    return () => { annule = true }
  }, [d.operationId])

  const liste = taches?.pour === d.operationId ? taches.liste : null
  const reste = liste ? liste.filter((t) => !faites.has(t.modeleId)).length : 0
  const suivant = () => {
    setErreur(null)
    setFaites(new Set())
    if (rang + 1 < dossiers.length) setRang(rang + 1)
    else onFermer()
  }
  const enregistrer = async () => {
    setErreur(null)
    setEnvoi(true)
    try {
      onPrepare(d, await preparerTaches(d.operationId, [...faites]))
      suivant()
    } catch (err) {
      setErreur(messageErreurTache(err))
    } finally {
      setEnvoi(false)
    }
  }
  const basculer = (id: string) => setFaites((f) => { const g = new Set(f); if (!g.delete(id)) g.add(id); return g })

  return (
    <FeuilleContenu
      titre={d.adresse}
      surtitre={dossiers.length > 1 ? `Dossier ${rang + 1} sur ${dossiers.length}` : undefined}
      description={<>{d.situation}. Cochez ce qui est déjà fait, Studio suit le reste.{!enPlace && <> <Link href={`/operations/${d.operationId}`} className="cs-link">Voir le dossier</Link></>}</>}
      pied={(
        <>
          <button type="button" className="cs-btn cs-btn-lg px-4" disabled={envoi} onClick={suivant}>Plus tard</button>
          <button type="button" className="cs-btn cs-btn-primary cs-btn-lg flex-1 px-5 sm:flex-none" disabled={envoi || !liste} onClick={() => void enregistrer()}>
            {envoi ? 'Enregistrement…' : !liste ? 'Suivre' : reste === 0 ? 'Tout est fait' : faites.size === 0 ? `Suivre les ${reste} tâches` : reste === 1 ? 'Suivre la dernière' : `Suivre les ${reste} autres`}
          </button>
        </>
      )}
    >
      {!liste ? (
        !erreur && <div className="space-y-2" aria-hidden="true">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-10 animate-pulse rounded-lg" style={{ backgroundColor: 'var(--cs-stone)' }} />)}</div>
      ) : (
        <ul>
          {liste.map((t) => {
            const faite = faites.has(t.modeleId)
            const compte = comptes.find((c) => c.id === t.assigneId) ?? null
            return (
              <li key={t.modeleId} className="border-t border-[var(--cs-line-soft)] first:border-t-0">
                {/* Toute la ligne coche : le titre reprend le libellé de la case */}
                <div className="flex cursor-pointer items-center gap-3 py-2.5" onClick={() => basculer(t.modeleId)}>
                  <span onClick={(e) => e.stopPropagation()}><CaseTache cochee={faite} libelle={`Déjà fait : ${t.titre}`} onChange={() => basculer(t.modeleId)} /></span>
                  <span className={`min-w-0 flex-1 text-[14.5px] leading-snug [overflow-wrap:anywhere] ${faite ? 'font-medium' : 'font-semibold'}`} style={{ color: faite ? 'var(--cs-mist)' : 'var(--cs-navy)' }}>{t.titre}</span>
                  {!faite && t.assigneId !== moi && (
                    <span className="shrink-0">
                      <Initiales nom={compte?.nom ?? null} titre={compte ? `Pour ${compte.nom}` : 'À attribuer'} />
                      <span className="sr-only">{compte ? `pour ${compte.nom}` : 'à attribuer'}</span>
                    </span>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {erreur && <Alerte ton="erreur" className="mt-3">{erreur}</Alerte>}
    </FeuilleContenu>
  )
}
