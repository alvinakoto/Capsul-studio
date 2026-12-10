'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Alerte } from '@/components/clients/champs'
import { IndicateurEnregistrement, useEnregistrementAuto, type StatutEnregistrement } from '@/lib/hooks/enregistrementAuto'

// Blocs enregistrés seuls, partagés par la fiche client et la fiche opération :
// chaque bloc s'enregistre 0,8 s après la dernière frappe (useEnregistrementAuto),
// affiche son état, et s'inscrit pour être vidé avant une action explicite
// (changement de chargé, d'étape…) qui pourrait sinon croiser ses écritures.
// Importer, ne jamais recopier.

export type Inscrire = (vider: () => Promise<boolean>) => () => void

/** Registre des blocs d'une fiche : `toutEnregistrer` vide ce qui reste en attente dans chacun. */
export function useInscriptions(): { inscrire: Inscrire; toutEnregistrer: () => Promise<boolean> } {
  const vidages = useRef(new Set<() => Promise<boolean>>())
  const inscrire = useCallback<Inscrire>((vider) => {
    vidages.current.add(vider)
    return () => { vidages.current.delete(vider) }
  }, [])
  const toutEnregistrer = useCallback(
    async () => (await Promise.all([...vidages.current].map((vider) => vider()))).every(Boolean),
    [],
  )
  return { inscrire, toutEnregistrer }
}

/**
 * useEnregistrementAuto pour un bloc : garde le message d'erreur traduit de la
 * dernière écriture, et inscrit le bloc pour qu'il soit vidé avant une action
 * explicite. `payload` null : saisie à corriger, rien ne part.
 */
export function useBloc<T>(
  payload: T | null,
  enregistrer: (p: T) => Promise<void>,
  inscrire: Inscrire,
  traduire: (err: unknown) => string,
) {
  const [erreur, setErreur] = useState<string | null>(null)
  const enregistrerEtTraduire = useCallback(async (p: T) => {
    try {
      await enregistrer(p)
      setErreur(null)
    } catch (err) {
      setErreur(traduire(err))
      throw err
    }
  }, [enregistrer, traduire])
  const { statut, enregistrerMaintenant } = useEnregistrementAuto(payload, enregistrerEtTraduire)
  useEffect(() => inscrire(enregistrerMaintenant), [inscrire, enregistrerMaintenant])
  return { statut, enregistrerMaintenant, erreur }
}

/** État d'un bloc : à corriger (rien ne part), sinon celui de l'enregistrement automatique. */
export function EtatBloc({ statut, aCorriger, lectureSeule, onReessayer }: {
  statut: StatutEnregistrement
  aCorriger: boolean
  lectureSeule: boolean
  onReessayer: () => void
}) {
  if (lectureSeule) return null
  if (aCorriger) return <span className="text-[12px] font-semibold" style={{ color: 'var(--cs-gold-ink)' }}>À corriger, non enregistré</span>
  return <IndicateurEnregistrement statut={statut} onReessayer={onReessayer} />
}

export function ErreurBloc({ statut, erreur }: { statut: StatutEnregistrement; erreur: string | null }) {
  if (statut !== 'error' || !erreur) return null
  return <Alerte ton="erreur" className="mt-4">{erreur}</Alerte>
}

/** Valeur en lecture seule : libellé et texte. */
export function Lecture({ libelle, children }: { libelle: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="cs-label">{libelle}</p>
      <div className="mt-1 text-[14px] font-medium [overflow-wrap:anywhere]" style={{ color: 'var(--cs-ink)' }}>{children}</div>
    </div>
  )
}

export const Vide = ({ children = 'Non renseigné' }: { children?: ReactNode }) => (
  <span style={{ color: 'var(--cs-mist)' }}>{children}</span>
)
