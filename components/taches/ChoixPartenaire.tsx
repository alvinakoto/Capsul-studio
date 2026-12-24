'use client'

import { useEffect, useId, useState } from 'react'
import { Alerte, Selecteur } from '@/components/clients/champs'
import { ChampModifiable, EnteteEditeur, useEdition } from '@/components/suivi/edition'
import { TexteAjout } from '@/components/suivi/fiche'
import { LIBELLES_ROLE_PARTENAIRE, type CategoriePartenaire, type RolePartenaireOperation } from '@/lib/data/suivi'
import { ajouterPartenaireOperation, messageErreurOperation, partenaireDuRole } from '@/lib/supabase/operations'
import { listerPartenaires, type Partenaire } from '@/lib/supabase/partenaires'

// « + Choisir le courtier », sur une tâche qu'on vient de cocher (spécification, section 3) : facultatif, il remplit le
// bloc Partenaires de l'opération. Rien ne s'affiche si l'opération a déjà un partenaire de ce rôle.

const LE: Partial<Record<RolePartenaireOperation, string>> = {
  courtier: 'le courtier', assurance_emprunteur: 'l’assurance de prêt', gestion_locative: 'l’agence de gestion', expert_comptable: 'l’expert-comptable',
}
const CATEGORIE: Partial<Record<RolePartenaireOperation, CategoriePartenaire>> = {
  courtier: 'courtier', assurance_emprunteur: 'assurance', gestion_locative: 'gestion_locative', expert_comptable: 'expert_comptable',
}

export default function ChoixPartenaire({ operationId, role, onOuvert, onAjoute }: {
  operationId: string
  role: RolePartenaireOperation
  /** Fenêtre ouverte : la ligne cochée reste en place. */
  onOuvert: (ouvert: boolean) => void
  onAjoute?: () => void
}) {
  const [manque, setManque] = useState(false)
  const [ajoute, setAjoute] = useState<string | null>(null)
  useEffect(() => {
    let annule = false
    partenaireDuRole(operationId, role).then((p) => { if (!annule) setManque(!p) }).catch(() => undefined)
    return () => { annule = true }
  }, [operationId, role])

  if (ajoute) return <span className="mt-0.5 block text-[13.5px] font-semibold" style={{ color: 'var(--cs-pos)' }}>{LIBELLES_ROLE_PARTENAIRE[role]} : {ajoute}</span>
  if (!manque) return null
  const libelle = `Choisir ${LE[role] ?? 'le partenaire'}`
  return (
    <span className="mt-0.5 block">
      <ChampModifiable
        fiche libelleVisible apparence="cs-ajout" largeur={340} libelle={libelle} onOuvert={onOuvert} valeur={<TexteAjout>{libelle}</TexteAjout>}
        contenu={() => <Editeur operationId={operationId} role={role} titre={libelle} onAjoute={(nom) => { setAjoute(nom); onAjoute?.() }} />}
      />
    </span>
  )
}

function Editeur({ operationId, role, titre, onAjoute }: { operationId: string; role: RolePartenaireOperation; titre: string; onAjoute: (nom: string) => void }) {
  const id = useId()
  const { fermer } = useEdition()
  const [partenaires, setPartenaires] = useState<Partenaire[] | null>(null)
  const [choix, setChoix] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  useEffect(() => {
    let annule = false
    listerPartenaires().then((l) => { if (!annule) setPartenaires(l.filter((p) => p.actif)) }).catch((err) => { if (!annule) setErreur(messageErreurOperation(err)) })
    return () => { annule = true }
  }, [])
  const categorie = CATEGORIE[role]
  const duMetier = partenaires?.filter((p) => categorie && p.categories.includes(categorie)) ?? []
  const autres = partenaires?.filter((p) => !duMetier.includes(p)) ?? []
  const ajouter = async () => {
    const p = partenaires?.find((x) => x.id === choix)
    if (!p) return
    setErreur(null)
    setEnvoi(true)
    try {
      await ajouterPartenaireOperation(operationId, p.id, role)
      await fermer()
      onAjoute(p.nom)
    } catch (err) {
      setErreur(messageErreurOperation(err))
      setEnvoi(false)
    }
  }
  return (
    <>
      <EnteteEditeur titre={titre} />
      <label htmlFor={`${id}-partenaire`} className="sr-only">Partenaire</label>
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <Selecteur id={`${id}-partenaire`} valeur={choix} onChange={setChoix} disabled={!partenaires}>
            <option value="">{partenaires ? 'Choisir…' : 'Chargement…'}</option>
            {duMetier.map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}
            {autres.length > 0 && (
              <optgroup label={duMetier.length > 0 ? 'Autres partenaires' : 'Partenaires'}>
                {autres.map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}
              </optgroup>
            )}
          </Selecteur>
        </div>
        <button type="button" className="cs-btn cs-btn-primary shrink-0" disabled={!choix || envoi} onClick={() => void ajouter()}>{envoi ? 'Ajout…' : 'Ajouter'}</button>
      </div>
      {erreur && <Alerte ton="erreur" className="mt-3">{erreur}</Alerte>}
    </>
  )
}
