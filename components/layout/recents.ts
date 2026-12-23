'use client'

import { useEffect } from 'react'
import { useSuiviActif } from './suivi'
import { noter, oublier, validerRecents, type Recent } from '@/lib/data/recents'
import { useEtatGarde } from '@/lib/hooks/etatGarde'

// Derniers dossiers ouverts sur cet appareil (lot 3 de la reprise de l'interface, décembre 2026) : barre latérale et
// recherche. Gardés avec les filtres (capsul.filtre.*) : ils portent des noms de clients, et s'effacent donc à la
// déconnexion et au changement de compte. Règles : lib/data/recents.ts.

const CLE = 'capsul.filtre.recents'
const AUCUN: Recent[] = []

export function useRecents(): Recent[] {
  return useEtatGarde<Recent[]>(CLE, AUCUN, { valider: validerRecents })[0]
}

/**
 * Appelé par la page d'un dossier. `r` : le dossier, une fois lu (null pendant la lecture) ; un nom changé suit.
 * `introuvable` : l'identifiant d'un dossier qui n'existe plus, à retirer de la liste. Sans effet, suivi éteint.
 */
export function useNoterRecent(r: Recent | null, introuvable?: Pick<Recent, 'type' | 'id'> | null) {
  const suivi = useSuiviActif()
  const [, changer] = useEtatGarde<Recent[]>(CLE, AUCUN, { valider: validerRecents })
  const { type, id, titre, detail } = r ?? {}
  useEffect(() => {
    if (suivi && type && id && titre) changer((l) => noter(l, { type, id, titre, detail: detail ?? null }))
  }, [suivi, type, id, titre, detail, changer])
  const typePerdu = introuvable?.type, idPerdu = introuvable?.id
  useEffect(() => {
    if (suivi && typePerdu && idPerdu) changer((l) => oublier(l, typePerdu, idPerdu))
  }, [suivi, typePerdu, idPerdu, changer])
}
