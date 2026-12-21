'use client'

import { useState } from 'react'
import { PlusIcon } from 'lucide-react'
import { Alerte, Champ, GroupePuces, Puce } from '@/components/clients/champs'
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog'
import { CATEGORIES_PARTENAIRE, LIBELLES_CATEGORIE_PARTENAIRE, type CategoriePartenaire } from '@/lib/data/suivi'
import { LIMITES_PARTENAIRE, erreurNomPartenaire } from '@/lib/data/partenaires'
import { creerPartenaire, messageErreurPartenaire, type Partenaire } from '@/lib/supabase/partenaires'

// Création d'un partenaire, partagée par l'origine d'un client et l'écran Partenaires. Importer, ne jamais
// recopier.

/** Catégories en puces, toujours dans l'ordre de la base. */
export function ChoixCategories({ id, valeur, onChange, aide, disabled }: {
  id: string
  valeur: CategoriePartenaire[]
  onChange: (categories: CategoriePartenaire[]) => void
  aide?: string
  disabled?: boolean
}) {
  return (
    <GroupePuces id={id} legende="Catégories" aide={aide}>
      {CATEGORIES_PARTENAIRE.map((c) => (
        <Puce
          key={c} actif={valeur.includes(c)} disabled={disabled}
          onClick={() => {
            const choisies = valeur.includes(c) ? valeur.filter((x) => x !== c) : [...valeur, c]
            onChange(CATEGORIES_PARTENAIRE.filter((x) => choisies.includes(x)))
          }}
        >
          {LIBELLES_CATEGORIE_PARTENAIRE[c]}
        </Puce>
      ))}
    </GroupePuces>
  )
}

/** Fenêtre « Ajouter un partenaire », ouverte par un bouton (jamais depuis une liste déroulante). */
export function AjoutPartenaire({ onCree, libelle = 'Ajouter un partenaire', principal = false }: {
  onCree: (partenaire: Partenaire) => void
  libelle?: string
  /** Bouton principal de la page (écran Partenaires) plutôt que bouton secondaire à côté d'une liste. */
  principal?: boolean
}) {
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
    const erreurNom = erreurNomPartenaire(nom)
    if (erreurNom) { setErreur(erreurNom); return }
    setEnvoi(true)
    setErreur(null)
    try {
      onCree(await creerPartenaire({ nom: nom.trim(), categories }))
      setOuverte(false)
    } catch (err) {
      setErreur(messageErreurPartenaire(err))
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <Dialog open={ouverte} onOpenChange={ouvrir}>
      <DialogTrigger asChild>
        <button type="button" className={principal ? 'cs-btn cs-btn-primary h-10 px-4' : 'cs-btn shrink-0'}>
          <PlusIcon size={15} strokeWidth={principal ? 2.4 : 2.2} aria-hidden="true" />
          {libelle}
        </button>
      </DialogTrigger>
      <DialogContent titre="Ajouter un partenaire" description="Il sera proposé à toute l’équipe." className="max-w-[480px]">
        <form onSubmit={ajouter} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto px-6 py-5">
            {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
            <Champ id="partenaire-nom" label="Nom" requis>
              <input
                id="partenaire-nom" value={nom} onChange={(e) => setNom(e.target.value)}
                maxLength={LIMITES_PARTENAIRE.nom} autoComplete="off" autoFocus placeholder="VANETYS" className="cs-input"
              />
            </Champ>
            <ChoixCategories id="partenaire-categories" valeur={categories} onChange={setCategories} aide="Facultatif." />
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
