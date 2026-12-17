'use client'

import { useState } from 'react'
import { PlusIcon } from 'lucide-react'
import { Alerte, Champ, GroupePuces, Puce, Selecteur, decritPar, styleErreur } from './champs'
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog'
import {
  CATEGORIES_PARTENAIRE, LIBELLES_CATEGORIE_PARTENAIRE, LIBELLES_ORIGINE, ORIGINES_SAISIES,
  type CategoriePartenaire,
} from '@/lib/data/suivi'
import { LIMITES_CLIENT, erreursOrigine, messageErreurClient, type SaisieOrigine } from '@/lib/supabase/clients'
import { creerPartenaire, type Partenaire } from '@/lib/supabase/partenaires'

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

/** Fenêtre « Ajouter un partenaire », ouverte par un bouton (jamais depuis une liste déroulante). */
function AjoutPartenaire({ onCree }: { onCree: (partenaire: Partenaire) => void }) {
  const [ouverte, setOuverte] = useState(false)
  const [nom, setNom] = useState('')
  const [categories, setCategories] = useState<CategoriePartenaire[]>([])
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  const ouvrir = (o: boolean) => {
    setOuverte(o)
    if (o) { setNom(''); setCategories([]); setErreur(null) }
  }

  const ajouter = async (e: React.FormEvent) => {
    e.preventDefault()
    e.stopPropagation() // formulaire dans la fenêtre : ne pas soumettre celui de la page
    const n = nom.trim()
    if (n.length < 2) { setErreur('Le nom fait au moins 2 caractères.'); return }
    setEnvoi(true)
    setErreur(null)
    try {
      onCree(await creerPartenaire({ nom: n, categories }))
      setOuverte(false)
    } catch (err) {
      setErreur(messageErreurClient(err))
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <Dialog open={ouverte} onOpenChange={ouvrir}>
      <DialogTrigger asChild>
        <button type="button" className="cs-btn shrink-0">
          <PlusIcon size={15} strokeWidth={2.2} aria-hidden="true" />
          Ajouter un partenaire
        </button>
      </DialogTrigger>
      <DialogContent titre="Ajouter un partenaire" description="Il sera proposé à toute l’équipe." className="max-w-[480px]">
        <form onSubmit={ajouter} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto px-6 py-5">
            {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
            <Champ id="partenaire-nom" label="Nom" requis>
              <input
                id="partenaire-nom" value={nom} onChange={(e) => setNom(e.target.value)}
                maxLength={120} autoComplete="off" autoFocus placeholder="VANETYS" className="cs-input"
              />
            </Champ>
            <GroupePuces id="partenaire-categories" legende="Catégories" aide="Facultatif.">
              {CATEGORIES_PARTENAIRE.map((c) => (
                <Puce
                  key={c} actif={categories.includes(c)}
                  onClick={() => setCategories((liste) => {
                    // Toujours dans l'ordre de la base
                    const choisies = liste.includes(c) ? liste.filter((x) => x !== c) : [...liste, c]
                    return CATEGORIES_PARTENAIRE.filter((x) => choisies.includes(x))
                  })}
                >
                  {LIBELLES_CATEGORIE_PARTENAIRE[c]}
                </Puce>
              ))}
            </GroupePuces>
          </div>
          <div className="flex justify-end gap-2 border-t border-[var(--cs-line-soft)] px-6 py-3.5" style={{ backgroundColor: '#FBFAF7' }}>
            <button type="button" className="cs-btn h-10 px-4" onClick={() => setOuverte(false)} disabled={envoi}>Annuler</button>
            <button type="submit" className="cs-btn cs-btn-gold h-10 px-5" disabled={envoi}>
              {envoi ? 'Ajout…' : 'Ajouter'}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
