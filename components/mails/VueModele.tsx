'use client'

import { useEffect, useRef, useState } from 'react'
import { RetourMail } from './RetourMail'
import { Alerte, Champ, Puce } from '@/components/clients/champs'
import { BandeauBrouillon } from '@/components/ui/bandeau-brouillon'
import { PiedFeuille } from '@/components/ui/feuille'
import { Textarea } from '@/components/ui/textarea'
import {
  CHAMPS, CORPS_MODELE_MAX, NOMS_CHAMP, NOM_MODELE_MAX, OBJET_MAX, cleModele, enumerer, passagesACompleter, remplirChamps, restesDuClient, type ContexteMail, type ModeleMail, type NomChamp,
} from '@/lib/data/mails'
import { effacerBrouillon, lireBrouillon, useBrouillon } from '@/lib/hooks/brouillon'
import { enregistrerModele, messageErreurMails, supprimerModele } from '@/lib/supabase/mails'

// Modèles de mails de la personne (demande d'Alvin, 30 décembre 2026) : les textes de base sont un point de départ, chacun écrit
// sa version, en ajoute, et revient au texte de base quand il veut. Personne d'autre ne les voit (table modeles_mails).

export interface ModeleOuvert {
  /** null : un nouveau modèle. */
  modele: ModeleMail | null
  /** « Garder ce texte comme modèle » : le texte du mail en cours, ses prénoms et ses biens redevenus des champs. */
  texte?: { objet: string; corps: string }
}

/** Ce qu'on écrit dans cette vue, gardé sur l'appareil comme le mail ; `origine` : le texte dont on est parti. */
interface SaisieModele { nom: string; objet: string; corps: string; nouveau: boolean }
type ModeleGarde = SaisieModele & { origine: string }

const LIBELLES: Record<NomChamp, string> = { prenoms: 'Prénoms', nombre: 'Nombre de biens', biens: 'Liste des biens', ville: 'Ville', adresse: 'Adresse du projet' }

export default function VueModele({ moi, ouvert, contexte, nomsClient, onOccupee, onRetour, onGarde, onRetire }: {
  /** Compte à qui sont les modèles. */
  moi: string
  ouvert: ModeleOuvert
  /** Noms des personnes et adresses des biens de ce client : ils n'ont rien à faire dans un modèle. */
  nomsClient: string[]
  /** Pour l'aperçu : ce que le modèle donnerait pour ce client. */
  contexte: ContexteMail
  /** Un enregistrement est en route : la fenêtre ne se ferme pas, un échec passerait inaperçu. */
  onOccupee: (o: boolean) => void
  onRetour: () => void
  onGarde: (m: ModeleMail) => void
  onRetire: (m: ModeleMail) => void
}) {
  const { modele, texte } = ouvert
  // Un texte à garder fait d'abord un nouveau modèle : « Relance » enregistrée à la place de « Proposition » la ferait disparaître
  const [depart] = useState<SaisieModele>({ nom: texte ? '' : modele?.nom ?? '', objet: texte?.objet ?? modele?.objet ?? '', corps: texte?.corps ?? modele?.corps ?? '', nouveau: !!texte || !modele })
  const origine = JSON.stringify(depart)
  const cleGarde = `modele-mail.${texte ? 'texte' : modele ? cleModele(modele) : 'nouveau'}`
  const [reprise, setReprise] = useState(() => { const b = lireBrouillon<ModeleGarde>(cleGarde); return b?.valeurs.origine === origine ? b : null })
  const [{ nom, objet, corps, nouveau }, setSaisie] = useState<SaisieModele>(() => reprise?.valeurs ?? depart)
  const saisir = (m: Partial<SaisieModele>) => setSaisie((s) => ({ ...s, ...m }))
  /** Un nouveau modèle se nomme, un modèle à soi se renomme ; un texte de base garde son nom, c'est à lui que Studio le reconnaît. */
  const nomme = nouveau || (!texte && !modele?.base)
  const [idNeuf] = useState(() => crypto.randomUUID())
  const { effacer } = useBrouillon<ModeleGarde>(cleGarde, { nom, objet, corps, nouveau, origine }, { modifie: JSON.stringify({ nom, objet, corps, nouveau }) !== origine })
  const [action, setAction] = useState<'enregistrer' | 'retirer' | null>(null)
  useEffect(() => { onOccupee(action !== null); return () => onOccupee(false) }, [action, onOccupee])
  const [confirmer, setConfirmer] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const champNom = useRef<HTMLInputElement>(null)
  const champObjet = useRef<HTMLInputElement>(null)
  const champCorps = useRef<HTMLTextAreaElement>(null)
  const dernier = useRef<'objet' | 'corps'>('corps')

  const inserer = (jeton: string) => {
    const cible = dernier.current
    const champ = cible === 'objet' ? champObjet.current : champCorps.current
    const valeur = cible === 'objet' ? objet : corps
    const [debut, fin] = [champ?.selectionStart ?? valeur.length, champ?.selectionEnd ?? valeur.length]
    saisir({ [cible]: valeur.slice(0, debut) + jeton + valeur.slice(fin) })
    requestAnimationFrame(() => {
      champ?.focus({ preventScroll: true })
      champ?.setSelectionRange(debut + jeton.length, debut + jeton.length)
    })
  }

  const enregistrer = async () => {
    if (nomme && !nom.trim()) {
      champNom.current?.focus()
      return setErreur('Donnez un nom à ce modèle.')
    }
    if (!corps.trim()) return setErreur('Il manque le texte du modèle.')
    setAction('enregistrer')
    setErreur(null)
    try {
      const cible = nouveau ? null : modele
      const garde = await enregistrerModele(moi, { id: cible?.id ?? idNeuf, existe: !!cible?.id, base: cible?.base ?? null, nom: nomme ? nom.trim() : cible!.nom, objet: objet.trim(), corps: corps.trim() })
      effacer()
      onGarde(garde)
      onRetour()
    } catch (err) {
      setErreur(messageErreurMails(err))
      setAction(null)
    }
  }
  const retirer = async () => {
    if (!modele?.id) return
    setAction('retirer')
    setErreur(null)
    try {
      await supprimerModele(moi, modele.id)
      effacer()
      onRetire(modele)
      onRetour()
    } catch (err) {
      setErreur(messageErreurMails(err))
      setAction(null)
      setConfirmer(false)
    }
  }

  // Ce que Studio ne remplira pas, chez ce client en tout cas : à compléter à chaque mail
  const restants = [...new Set(passagesACompleter(remplirChamps(`${objet}\n${corps}`, { prenoms: ['x'], biens: [{ adresse: 'x', ville: 'x' }], villes: [], adresse: 'x' })).map((p) => p.texte))]
  const restes = texte ? restesDuClient(`${objet}\n${corps}`, nomsClient) : []
  return (
    <div>
      <RetourMail onRetour={onRetour} attend={action !== null} />
      {reprise && (
        <div className="mb-4">
          <BandeauBrouillon modification enregistreLe={reprise.enregistreLe} onRepartir={() => { effacerBrouillon(cleGarde); setSaisie(depart); setReprise(null) }} />
        </div>
      )}
      <fieldset disabled={action !== null} className="grid min-w-0 gap-4">
        <legend className="sr-only">Modèle</legend>
        {texte && modele && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Où garder ce texte">
            <Puce actif={nouveau} onClick={() => saisir({ nouveau: true })}>En faire un nouveau</Puce>
            <Puce actif={!nouveau} onClick={() => saisir({ nouveau: false })}>Remplacer « {modele.nom} »</Puce>
          </div>
        )}
        {nomme && (
          <Champ id="modele-nom" label="Nom du modèle">
            <input id="modele-nom" ref={champNom} className="cs-input" value={nom} maxLength={NOM_MODELE_MAX} autoComplete="off" placeholder="Après une visite" onChange={(e) => saisir({ nom: e.target.value })} />
          </Champ>
        )}
        <Champ id="modele-objet" label="Objet">
          <input id="modele-objet" ref={champObjet} className="cs-input" value={objet} maxLength={OBJET_MAX} autoComplete="off" onFocus={() => { dernier.current = 'objet' }} onChange={(e) => saisir({ objet: e.target.value })} />
        </Champ>
        <Champ id="modele-texte" label="Texte">
          <Textarea id="modele-texte" ref={champCorps} minRows={9} maxLength={CORPS_MODELE_MAX} className="text-[14px] leading-[1.55]" value={corps} onFocus={() => { dernier.current = 'corps' }} onChange={(e) => saisir({ corps: e.target.value })} />
        </Champ>
        {restes.length > 0 && (
          <Alerte ton="attention">Reste de ce client : {enumerer(restes)}. À remplacer ou à retirer : ce modèle servira à d’autres.</Alerte>
        )}
        <div>
          <p className="cs-field-label">Ajouter un passage que Studio remplit</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {/* mousedown : le champ garde le curseur, là où le passage doit se poser */}
            {NOMS_CHAMP.map((c) => (
              <button
                key={c} type="button" title={`Devient, par exemple : ${CHAMPS[c].exemple}`} onMouseDown={(e) => e.preventDefault()} onClick={() => inserer(CHAMPS[c].jeton)}
                className="inline-flex min-h-9 items-center rounded-full border border-dashed border-[#CFC4AC] bg-white px-3.5 text-[13px] font-semibold text-[var(--cs-ink)] transition-colors hover:border-[var(--cs-mist)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cs-navy)] pointer-coarse:min-h-11"
              >
                {LIBELLES[c]}
              </button>
            ))}
          </div>
          <p className="cs-hint mt-2">
            {restants.length > 0
              ? <>Studio ne connaît pas {restants.join(', ')} : à compléter à chaque mail. Si c’est toujours la même chose, écrivez-la ici une fois pour toutes.</>
              : 'Un autre passage entre crochets reste à compléter à chaque mail. Studio vous le rappelle avant l’envoi.'}
          </p>
        </div>
        <details className="rounded-xl px-4 open:pb-4" style={{ backgroundColor: 'var(--cs-ivory)' }}>
          <summary className="cursor-pointer rounded-md py-3 text-[13.5px] font-semibold leading-5 focus-visible:outline-2 focus-visible:outline-[var(--cs-navy)]" style={{ color: 'var(--cs-navy)' }}>Aperçu pour ce client</summary>
          <p className="text-[14px] font-semibold [overflow-wrap:anywhere]" style={{ color: 'var(--cs-navy)' }}>{remplirChamps(objet, contexte) || 'Sans objet'}</p>
          <p className="mt-1.5 whitespace-pre-wrap text-[14px] leading-relaxed [overflow-wrap:anywhere]" style={{ color: 'var(--cs-ink)' }}>{remplirChamps(corps, contexte)}</p>
        </details>
      </fieldset>
      <PiedFeuille>
        {erreur && <div className="mb-1 w-full"><Alerte ton="erreur">{erreur}</Alerte></div>}
        {modele?.id && !nouveau && (
          <span className="mr-auto flex flex-wrap items-center gap-2">
            {confirmer ? (
              <>
                <button type="button" className="cs-btn cs-btn-lg cs-btn-danger-plein" disabled={action !== null} onClick={() => void retirer()}>{modele.base ? 'Oui, effacer ma version' : 'Oui, supprimer'}</button>
                <button type="button" className="cs-btn cs-btn-lg" disabled={action !== null} onClick={() => setConfirmer(false)}>Non</button>
              </>
            ) : <button type="button" className="cs-btn cs-btn-lg cs-btn-danger" disabled={action !== null} onClick={() => setConfirmer(true)}>{modele.base ? 'Revenir au texte de base' : 'Supprimer'}</button>}
          </span>
        )}
        <button type="button" className="cs-btn cs-btn-primary cs-btn-lg px-5 max-sm:flex-1" disabled={action !== null} onClick={() => void enregistrer()}>{action === 'enregistrer' ? 'Enregistrement…' : 'Enregistrer'}</button>
      </PiedFeuille>
    </div>
  )
}
