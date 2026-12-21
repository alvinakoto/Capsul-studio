'use client'

import { useState } from 'react'
import { Champ, GroupePuces, Puce, Selecteur, decritPar, styleErreur } from './champs'
import { AjoutPartenaire } from '@/components/partenaires/AjoutPartenaire'
import { LIBELLES_ORIGINE, ORIGINES_SAISIES } from '@/lib/data/suivi'
import { LIMITES_CLIENT, erreursOrigine, type SaisieOrigine } from '@/lib/supabase/clients'
import type { Partenaire } from '@/lib/supabase/partenaires'

// Origine du client en puces (obligatoire), avec l'apporteur : le partenaire pour
// l'origine « partenaire » (et « Ajouter un partenaire », un bouton à côté de la
// liste, jamais une option qui ouvrirait une fenêtre), le client parrain pour une
// recommandation. Partagé par la création d'un client et sa fiche.

export default function OrigineClient({ id, valeur, onChange, partenaires, onPartenaireCree, parrains, forcerErreurs = false }: {
  id: string
  valeur: SaisieOrigine
  onChange: (valeur: SaisieOrigine) => void
  partenaires: Partenaire[]
  onPartenaireCree: (partenaire: Partenaire) => void
  /** Clients proposés comme parrain (sans le client lui-même). */
  parrains: { id: string; nom: string }[]
  forcerErreurs?: boolean
}) {
  const [precisionQuittee, setPrecisionQuittee] = useState(false)
  const erreurs = erreursOrigine(valeur)
  const erreurOrigine = forcerErreurs ? erreurs.origine : null
  const erreurApporteur = forcerErreurs ? erreurs.apporteur : null
  const erreurPrecision = forcerErreurs || precisionQuittee ? erreurs.originePrecision : null
  // Partenaires actifs, plus l'apporteur déjà choisi s'il a été désactivé depuis
  const proposes = partenaires.filter((p) => p.actif || p.id === valeur.apporteurPartenaireId)

  return (
    <div className="grid gap-5">
      <GroupePuces
        id={`${id}-origine`} legende="Origine" requis erreur={erreurOrigine}
        aide={valeur.origine === 'inconnue'
          ? 'Origine inconnue (reprise de Notion) : choisissez-la si vous la connaissez.'
          : null}
      >
        {ORIGINES_SAISIES.map((o) => (
          <Puce key={o} actif={valeur.origine === o} onClick={() => onChange({ ...valeur, origine: o })}>
            {LIBELLES_ORIGINE[o]}
          </Puce>
        ))}
      </GroupePuces>

      {valeur.origine === 'partenaire' && (
        <Champ id={`${id}-apporteur`} label="Partenaire apporteur" requis erreur={erreurApporteur}>
          <div className="flex flex-wrap gap-2">
            <div className="min-w-[200px] flex-[1_1_240px]">
              <Selecteur
                id={`${id}-apporteur`} valeur={valeur.apporteurPartenaireId} erreur={erreurApporteur}
                onChange={(apporteurPartenaireId) => onChange({ ...valeur, apporteurPartenaireId })}
              >
                <option value="">{proposes.length ? 'Choisir un partenaire' : 'Aucun partenaire : ajoutez-le'}</option>
                {proposes.map((p) => (
                  <option key={p.id} value={p.id}>{p.nom}{p.actif ? '' : ' (désactivé)'}</option>
                ))}
              </Selecteur>
            </div>
            <AjoutPartenaire
              onCree={(p) => {
                onPartenaireCree(p)
                onChange({ ...valeur, apporteurPartenaireId: p.id })
              }}
            />
          </div>
        </Champ>
      )}

      {valeur.origine === 'recommandation_client' && (
        <Champ id={`${id}-parrain`} label="Client qui l’a recommandé" aide="Facultatif.">
          <Selecteur
            id={`${id}-parrain`} valeur={valeur.parrainClientId} aide="Facultatif."
            onChange={(parrainClientId) => onChange({ ...valeur, parrainClientId })}
          >
            <option value="">{parrains.length ? 'Choisir un client' : 'Aucun autre client pour l’instant'}</option>
            {parrains.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
          </Selecteur>
        </Champ>
      )}

      {valeur.origine && (
        <Champ
          id={`${id}-precision`} label="Précision" erreur={erreurPrecision}
          aide="Facultatif : salon, campagne, nom de la personne qui l’a recommandé…"
        >
          <input
            id={`${id}-precision`}
            value={valeur.originePrecision}
            onChange={(e) => onChange({ ...valeur, originePrecision: e.target.value })}
            onBlur={() => setPrecisionQuittee(true)}
            maxLength={LIMITES_CLIENT.originePrecision}
            autoComplete="off"
            aria-invalid={erreurPrecision ? true : undefined}
            aria-describedby={decritPar(`${id}-precision`, erreurPrecision, 'aide')}
            style={styleErreur(erreurPrecision)}
            className="cs-input"
          />
        </Champ>
      )}
    </div>
  )
}
