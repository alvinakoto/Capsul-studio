'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ChevronDownIcon, DownloadIcon, FolderPenIcon, LockIcon, MailIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useAjoutDocuments } from './AjoutDocuments'
import CorbeilleDocuments from './CorbeilleDocuments'
import { IconeDocument } from './icones'
import { LienDocument } from './LienDocument'
import RangementDocument, { type Rangement } from './RangementDocument'
import { Alerte } from '@/components/clients/champs'
import { BoutonAjout } from '@/components/suivi/fiche'
import { Deplier, libelleSuite } from '@/components/taches/LigneTache'
import { Nombre } from '@/components/ui/filtres'
import { ElementMenu, LienMenu, MenuActions } from '@/components/ui/menu'
import { adresseDocument, detailDocument, rangerDocuments, type DocumentDossier } from '@/lib/data/documents'
import { nomMention } from '@/lib/data/mentions'
import { booleen, useEtatGarde } from '@/lib/hooks/etatGarde'
import { useGardeListe } from '@/lib/hooks/gardeListe'
import type { Compte } from '@/lib/supabase/charge'
import { messageErreurDocument, peutModifierDocument, retablirDocument, supprimerDocument } from '@/lib/supabase/documents'

// Documents d'une opération ou d'un client (v2, sprint 5, spécification section 5) : en haut de la colonne de droite, ou dans
// l'onglet « Documents » sous 1 120 px. Un appui sur le nom ouvre le document dans un nouvel onglet ; le menu « … »
// télécharge, renomme et range, supprime. Supprimé, il reste en place le temps d'« Annuler », puis 30 jours à la corbeille.
// Sur une opération, les documents du client (fiche de renseignements) suivent ; sur un client, le nombre de ceux de
// chaque opération. Les fiches parties avec un mail attendent dans un groupe replié. Règles : lib/data/documents.ts.

/** Documents montrés au-dessus des infos avant « Afficher les 9 autres » ; tous, dans l'onglet d'un petit écran. */
const MONTRES = 5
/** « Annuler » reste proposé ce temps-là après une suppression, plus longtemps sous la souris ou le clavier. */
const DELAI_ANNULER = 7000

export default function CarteDocuments({ documents, dossier, moi, comptes, peutModifier, operations, onEcrit, onRelire }: {
  /** null : la lecture a échoué. */
  documents: DocumentDossier[] | null
  dossier: { clientId: string; operationId: string | null; nom: string }
  moi: Compte | null
  comptes: Compte[]
  /** Droit sur le dossier : renommer, ranger ou supprimer les documents des autres. */
  peutModifier: boolean
  /** Opérations du client, où ranger un document : celle-ci seulement sur la fiche d'une opération. */
  operations: { id: string; adresse: string }[]
  /** Document modifié, supprimé ou rétabli, tel que la base l'a enregistré. */
  onEcrit: (d: DocumentDossier) => void
  onRelire: () => void
}) {
  const ajouter = useAjoutDocuments()
  const { operationId } = dossier
  const [entiere, setEntiere] = useEtatGarde(`capsul.documents.entiere.${operationId ?? dossier.clientId}`, false, { portee: 'onglet', valider: booleen })
  const [envoyesOuverts, setEnvoyesOuverts] = useEtatGarde(`capsul.documents.envoyes.${operationId ?? dossier.clientId}`, false, { portee: 'onglet', valider: booleen })
  const [aRanger, setARanger] = useState<DocumentDossier | null>(null)
  const [corbeilleOuverte, setCorbeilleOuverte] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const { retenus, retenir, relacher, zone } = useSupprimes()

  // Supprimé à l'instant : gardé à sa place, avec « Annuler »
  const affiches = (documents ?? []).map((d) => (retenus.has(d.id) && d.supprimeLe ? { ...d, supprimeLe: null } : d))
  const { dossier: siens, client: duClient, envoyes, parOperation, corbeille } = rangerDocuments(affiches, operationId)
  // Le dernier rétabli : la corbeille n'a plus rien à montrer
  if (corbeilleOuverte && corbeille.length === 0) setCorbeilleOuverte(false)
  const nombre = siens.length + duClient.length - [...siens, ...duClient].filter((d) => retenus.has(d.id)).length
  const longue = siens.length > MONTRES + 1
  const nom = (id: string | null) => {
    if (!id) return null
    const c = comptes.find((x) => x.id === id)
    return id === moi?.id ? 'vous' : c ? nomMention(c, comptes) : 'un ancien compte'
  }
  const rangements: Rangement[] = [...operations.map((o) => ({ id: o.id, nom: o.adresse })), { id: null, nom: 'Le client, pour toutes ses opérations' }]
  const ouvrirAjout = ajouter && documents ? () => ajouter({ dossier, noms: documents.filter((d) => !d.supprimeLe).map((d) => d.nom) }) : null

  const agir = async (action: () => Promise<unknown>) => {
    setErreur(null)
    try { await action() } catch (err) { setErreur(messageErreurDocument(err)) }
  }
  const supprimer = (d: DocumentDossier) => agir(async () => {
    retenir(d.id)
    try { onEcrit(await supprimerDocument(d.id)) } catch (err) { relacher(d.id); throw err }
  })
  const annuler = (d: DocumentDossier) => agir(async () => { onEcrit(await retablirDocument(d.id)); relacher(d.id) })

  const ligne = (d: DocumentDossier, rang: number) => (
    <LigneDocument
      key={d.id} d={d} className={longue && !entiere && rang >= MONTRES && d.operationId === operationId ? 'fiche:hidden' : ''} detail={detailDocument(d, nom(d.ajoutePar))} supprime={retenus.has(d.id)} modifiable={peutModifierDocument(d, moi, peutModifier)}
      onRanger={() => setARanger(d)} onSupprimer={() => void supprimer(d)} onAnnuler={() => void annuler(d)}
    />
  )
  const autres = operationId ? [] : operations.filter((o) => parOperation.has(o.id))
  const vide = siens.length === 0 && duClient.length === 0 && envoyes.length === 0 && autres.length === 0

  return (
    <section aria-label="Documents">
      {ouvrirAjout && (
        <button type="button" className="cs-btn mb-3 !h-12 w-full justify-center !text-[15px] fiche:hidden" onClick={ouvrirAjout}>
          <PlusIcon size={17} strokeWidth={2.3} aria-hidden="true" />
          Ajouter un document
        </button>
      )}
      <div ref={zone} className="cs-card overflow-hidden">
        {/* Sur petit écran, l'onglet porte le titre et le nombre ; le titre reste pour les lecteurs d'écran */}
        <div className="flex items-center justify-between gap-3 px-[18px] pb-1.5 pt-2.5 max-fiche:p-0">
          <h2 className="cs-h3 max-fiche:sr-only">Documents{nombre > 0 && <> <span className="text-[var(--cs-mist)]"><Nombre n={nombre} /></span></>}</h2>
          {ouvrirAjout && <span className="max-fiche:hidden"><BoutonAjout onClick={ouvrirAjout}>Ajouter</BoutonAjout></span>}
        </div>
        {erreur && <Alerte ton="erreur" className="mx-4 my-3">{erreur}</Alerte>}
        {documents === null ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--cs-line-soft)] px-[18px] py-3.5 text-[13.5px] max-fiche:border-t-0" style={{ color: 'var(--cs-mist)' }}>
            Les documents ne se chargent pas.
            <button type="button" className="cs-btn" onClick={onRelire}>Réessayer</button>
          </div>
        ) : vide && (
          <p className="border-t border-[var(--cs-line-soft)] px-[18px] py-3.5 text-[13.5px] leading-snug max-fiche:border-t-0" style={{ color: 'var(--cs-mist)' }}>
            Aucun document.{ouvrirAjout && <span className="pointer-coarse:hidden"> Vous pouvez aussi en déposer depuis votre ordinateur, n’importe où sur la page.</span>}
          </p>
        )}

        {siens.length > 0 && <ul className="border-t border-[var(--cs-line-soft)] max-fiche:border-t-0">{siens.map(ligne)}</ul>}
        {longue && (
          <div className="border-t border-[var(--cs-line-soft)] max-fiche:hidden">
            <Deplier ouvert={entiere} onClick={() => setEntiere((e) => !e)}>{libelleSuite(entiere, siens.length - MONTRES)}</Deplier>
          </div>
        )}
        {duClient.length > 0 && (
          <div className={siens.length > 0 ? 'border-t border-[var(--cs-line-soft)]' : 'fiche:border-t fiche:border-[var(--cs-line-soft)]'}>
            <h3 className="px-[18px] pb-0.5 pt-2.5 text-[13px] font-semibold max-fiche:px-4" style={{ color: 'var(--cs-mist)' }}>Du client</h3>
            <ul>{duClient.map(ligne)}</ul>
          </div>
        )}
        {autres.length > 0 && (
          <div className={siens.length > 0 ? 'border-t border-[var(--cs-line-soft)]' : 'fiche:border-t fiche:border-[var(--cs-line-soft)]'}>
            <h3 className="px-[18px] pb-0.5 pt-2.5 text-[13px] font-semibold max-fiche:px-4" style={{ color: 'var(--cs-mist)' }}>De ses opérations</h3>
            <ul className="pb-2">
              {autres.map((o) => (
                <li key={o.id}>
                  <Link
                    href={`/operations/${o.id}?onglet=documents`}
                    className="flex min-h-9 items-baseline justify-between gap-3 px-[18px] py-1.5 text-[14px] leading-snug hover:bg-[var(--cs-ivory)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--cs-navy)] max-fiche:px-4 pointer-coarse:min-h-11 pointer-coarse:py-3"
                  >
                    <span className="min-w-0 font-semibold [overflow-wrap:anywhere]" style={{ color: 'var(--cs-navy)' }}>{o.adresse}</span>
                    <span className="shrink-0 text-[13px] font-medium tabular-nums" style={{ color: 'var(--cs-mist)' }}>{parOperation.get(o.id)} document{parOperation.get(o.id)! > 1 ? 's' : ''}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        {envoyes.length > 0 && (
          <div className={siens.length + duClient.length + autres.length > 0 ? 'border-t border-[var(--cs-line-soft)]' : 'fiche:border-t fiche:border-[var(--cs-line-soft)]'}>
            <button
              type="button" aria-expanded={envoyesOuverts} onClick={() => setEnvoyesOuverts((o) => !o)}
              className="flex min-h-[53px] w-full items-center gap-3 px-[18px] py-2 text-left transition-colors hover:bg-[var(--cs-ivory)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--cs-navy)] max-fiche:px-4 pointer-coarse:min-h-16"
            >
              <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[9px] border border-[var(--cs-line-soft)] bg-[var(--cs-ivory)]" style={{ color: 'var(--cs-navy)' }} aria-hidden="true"><MailIcon size={16} strokeWidth={2} /></span>
              <span className="min-w-0 flex-1 text-[14px] font-semibold leading-snug pointer-coarse:text-[15px]" style={{ color: 'var(--cs-navy)' }}>
                Fiches envoyées par mail <span className="text-[var(--cs-mist)]"><Nombre n={envoyes.length} /></span>
              </span>
              <ChevronDownIcon size={16} strokeWidth={2.2} className={`mr-1.5 shrink-0 transition-transform motion-reduce:transition-none ${envoyesOuverts ? 'rotate-180' : ''}`} style={{ color: 'var(--cs-mist)' }} aria-hidden="true" />
            </button>
            {envoyesOuverts && <ul className="border-t border-[var(--cs-line-soft)]">{envoyes.map((d) => ligne(d, 0))}</ul>}
          </div>
        )}
        {corbeille.length > 0 && (
          <div className="border-t border-[var(--cs-line-soft)]">
            <button
              type="button" aria-haspopup="dialog" onClick={() => setCorbeilleOuverte(true)}
              className="flex min-h-10 w-full items-center justify-center gap-1.5 px-4 text-[13px] font-semibold text-[var(--cs-mist)] transition-colors hover:bg-[var(--cs-ivory)] hover:text-[var(--cs-navy)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--cs-navy)] pointer-coarse:min-h-11"
            >
              <Trash2Icon size={14} strokeWidth={2.1} aria-hidden="true" />
              Corbeille, {corbeille.length} document{corbeille.length > 1 ? 's' : ''}
            </button>
          </div>
        )}
      </div>

      <RangementDocument document={aRanger} rangements={rangements} moi={moi} onEcrit={onEcrit} onFermer={() => setARanger(null)} />
      <CorbeilleDocuments ouverte={corbeilleOuverte} onOuverte={setCorbeilleOuverte} documents={corbeille} nom={nom} moi={moi} peutModifier={peutModifier} onEcrit={onEcrit} />
    </section>
  )
}

function LigneDocument({ d, className, detail, supprime, modifiable, onRanger, onSupprimer, onAnnuler }: {
  d: DocumentDossier
  className: string
  detail: string
  /** Vient d'être supprimé : barré, avec « Annuler ». */
  supprime: boolean
  modifiable: boolean
  onRanger: () => void
  onSupprimer: () => void
  onAnnuler: () => void
}) {
  if (supprime) {
    return (
      <li className={`flex min-h-[53px] items-center gap-3 border-t border-[var(--cs-line-soft)] px-[18px] py-2 first:border-t-0 max-fiche:px-4 pointer-coarse:min-h-16 ${className}`}>
        <span className="min-w-0 flex-1 truncate text-[14px] font-medium line-through" style={{ color: 'var(--cs-mist)' }}>{d.nom}</span>
        <button type="button" className="cs-btn !h-8 shrink-0" onClick={onAnnuler} aria-label={`Annuler la suppression de ${d.nom}`}>Annuler</button>
      </li>
    )
  }
  return (
    <li className={`flex items-center gap-3 border-t border-[var(--cs-line-soft)] py-2 pl-[18px] pr-2 first:border-t-0 max-fiche:pl-4 pointer-coarse:min-h-16 ${className}`}>
      <LienDocument d={d} className="group flex min-w-0 flex-1 items-center gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cs-navy)]">
        <IconeDocument mime={d.mime} nom={d.nom} confidentiel={d.confidentiel} />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-[14px] font-semibold leading-snug underline-offset-2 [overflow-wrap:anywhere] group-hover:underline pointer-coarse:text-[15px]" style={{ color: 'var(--cs-navy)' }} title={d.nom}>{d.nom}</span>
          <span className="mt-px block text-[13px] font-medium leading-snug pointer-coarse:text-[13.5px]" style={{ color: 'var(--cs-mist)' }}>
            {d.confidentiel && <><LockIcon size={13} strokeWidth={2.2} className="-mt-0.5 mr-1 inline-block" style={{ color: 'var(--cs-gold-ink)' }} aria-hidden="true" /><span className="sr-only">Confidentiel, </span></>}
            {detail}
          </span>
        </span>
      </LienDocument>
      <MenuActions libelle={`Actions sur ${d.nom}`} className="!h-9 !w-9 !border-transparent !bg-transparent !text-[var(--cs-mist)] hover:!bg-[var(--cs-ivory)]">
        <LienMenu icone={DownloadIcon} href={adresseDocument(d.id, true)} telechargement>Télécharger</LienMenu>
        {modifiable && <ElementMenu icone={FolderPenIcon} onChoisir={onRanger}>Renommer et ranger</ElementMenu>}
        {modifiable && <ElementMenu icone={Trash2Icon} danger onChoisir={onSupprimer}>Supprimer</ElementMenu>}
      </MenuActions>
    </li>
  )
}

/** Documents qu'on vient de supprimer : gardés en place quelques secondes, jamais retirés sous la souris ni sous le clavier. */
function useSupprimes() {
  const [retenus, setRetenus] = useState<ReadonlyMap<string, number>>(new Map())
  const { zone, visee } = useGardeListe()
  const actifs = retenus.size > 0
  useEffect(() => {
    if (!actifs) return
    const minuterie = window.setInterval(() => {
      if (visee()) return
      setRetenus((m) => (Math.max(...m.values()) + DELAI_ANNULER < Date.now() ? new Map() : m))
    }, 500)
    return () => window.clearInterval(minuterie)
  }, [actifs, visee])
  return {
    retenus,
    retenir: (id: string) => setRetenus((m) => new Map(m).set(id, Date.now())),
    relacher: (id: string) => setRetenus((m) => new Map([...m].filter(([x]) => x !== id))),
    zone,
  }
}
