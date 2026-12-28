'use client'

import { useState } from 'react'
import { LockIcon } from 'lucide-react'
import { Alerte, Champ, Selecteur } from '@/components/clients/champs'
import { CaseExpliquee } from '@/components/ui/case-expliquee'
import { Feuille, FeuilleContenu, FeuilleFermer } from '@/components/ui/feuille'
import {
  CATEGORIES_DOCUMENT, NOM_DOCUMENT_MAX, QUI_VOIT_CONFIDENTIEL, estConfidentielle, libelleCategorie, partiesNom, tailleFichier,
  type CategorieDocument, type DocumentDossier,
} from '@/lib/data/documents'
import type { Compte } from '@/lib/supabase/charge'
import { messageErreurDocument, modifierDocument, peutDeclasser, type ColonnesDocument } from '@/lib/supabase/documents'

// « Renommer et ranger » un document (v2, sprint 5) : son nom, son type, sa place dans le dossier et qui le voit. Un vrai
// bouton d'enregistrement, contrairement aux infos d'une fiche : changer le type peut cacher le document à toute l'équipe.

/** Où ranger un document : une opération du client, ou le client lui-même (null). */
export interface Rangement { id: string | null; nom: string }

interface Props {
  rangements: Rangement[]
  moi: Compte | null
  onEcrit: (d: DocumentDossier) => void
  onFermer: () => void
}

export default function RangementDocument({ document: d, ...props }: Props & { document: DocumentDossier | null }) {
  // Pendant l'enregistrement, la fenêtre reste : un échec se dit ici, et la suivante ne se fermerait pas à sa place
  const [envoi, setEnvoi] = useState(false)
  return (
    <Feuille open={!!d} onOpenChange={(o) => { if (!o && !envoi) props.onFermer() }}>
      {d && <Formulaire key={d.id} d={d} envoi={envoi} onEnvoi={setEnvoi} {...props} />}
    </Feuille>
  )
}

function Formulaire({ d, rangements, moi, envoi, onEnvoi, onEcrit, onFermer }: Props & { d: DocumentDossier; envoi: boolean; onEnvoi: (e: boolean) => void }) {
  const { base, suffixe } = partiesNom(d.nom)
  const [nom, setNom] = useState(base)
  const [categorie, setCategorie] = useState<CategorieDocument>(d.categorie)
  const [place, setPlace] = useState(d.operationId ?? '')
  const [confidentiel, setConfidentiel] = useState(d.confidentiel)
  const [erreur, setErreur] = useState<string | null>(null)
  const impose = estConfidentielle(categorie)
  const auClient = categorie === 'fiche_renseignements'
  // Seuls l'auteur et les admins montrent à toute l'équipe un document confidentiel
  const verrouille = impose || (d.confidentiel && !peutDeclasser(d, moi))
  const cache = impose || confidentiel
  const erreurNom = nom.trim() ? null : 'Donnez un nom à ce document.'

  const enregistrer = async () => {
    if (erreurNom) return
    const c: ColonnesDocument = {}
    if (nom.trim() !== base) c.nom = `${nom.trim()}${suffixe}`
    if (categorie !== d.categorie) c.categorie = categorie
    const operationId = auClient ? null : place || null
    if (operationId !== d.operationId) c.operation_id = operationId
    if (cache !== d.confidentiel) c.confidentiel = cache
    if (Object.keys(c).length === 0) return onFermer()
    setErreur(null)
    onEnvoi(true)
    try {
      onEcrit(await modifierDocument(d.id, c))
      onFermer()
    } catch (err) {
      setErreur(messageErreurDocument(err))
    } finally {
      onEnvoi(false)
    }
  }

  return (
    <FeuilleContenu
      titre="Renommer et ranger" description={[d.nom, d.taille && tailleFichier(d.taille)].filter(Boolean).join(', ')}
      pied={(
        <>
          <FeuilleFermer className="cs-btn cs-btn-lg px-4" disabled={envoi}>Annuler</FeuilleFermer>
          <button type="submit" form="rangement-document" className="cs-btn cs-btn-primary cs-btn-lg flex-1 px-5 sm:flex-none" disabled={envoi}>{envoi ? 'Enregistrement…' : 'Enregistrer'}</button>
        </>
      )}
    >
      <form id="rangement-document" className="space-y-4" onSubmit={(e) => { e.preventDefault(); void enregistrer() }}>
        <Champ id="document-nom" label="Nom" erreur={erreurNom}>
          <div className="flex items-center gap-2">
            <input id="document-nom" className="cs-input min-w-0 flex-1" value={nom} maxLength={NOM_DOCUMENT_MAX - suffixe.length} autoComplete="off" onChange={(e) => setNom(e.target.value)} />
            {suffixe && <span className="shrink-0 text-[14px] font-medium" style={{ color: 'var(--cs-mist)' }}>{suffixe}</span>}
          </div>
        </Champ>
        <Champ id="document-type" label="Type">
          <Selecteur id="document-type" valeur={categorie} onChange={(v) => setCategorie(v as CategorieDocument)}>
            {CATEGORIES_DOCUMENT.map((c) => <option key={c} value={c}>{c === 'autre' ? 'Autre document' : libelleCategorie(c)}</option>)}
          </Selecteur>
        </Champ>
        <Champ id="document-place" label="Rangé dans" aide={auClient ? 'Une fiche de renseignements vaut pour toutes les opérations du client.' : null}>
          <Selecteur id="document-place" valeur={auClient ? '' : place} onChange={setPlace} disabled={auClient} aide={auClient ? 'oui' : null}>
            {/* Rangé dans une autre opération du client, que cette page ne connaît pas */}
            {d.operationId && !rangements.some((r) => r.id === d.operationId) && <option value={d.operationId}>Une autre opération</option>}
            {rangements.map((r) => <option key={r.id ?? ''} value={r.id ?? ''}>{r.nom}</option>)}
          </Selecteur>
        </Champ>
        <CaseExpliquee cochee={cache} titre="Confidentiel" icone={LockIcon} desactivee={verrouille} onChange={() => setConfidentiel((c) => !c)}>
          Vu par {QUI_VOIT_CONFIDENTIEL}.{' '}
          {impose ? 'Toujours le cas pour ce type.' : verrouille ? 'Seuls la personne qui l’a ajouté et les admins peuvent le montrer à toute l’équipe.' : ''}
        </CaseExpliquee>
      </form>
      {erreur && <Alerte ton="erreur" className="mt-4">{erreur}</Alerte>}
    </FeuilleContenu>
  )
}
