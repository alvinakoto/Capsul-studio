'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import EnvoiIncertain from './EnvoiIncertain'
import Redaction, { QUI_RELIT } from './Redaction'
import VueJoindre from './VueJoindre'
import VueModele, { type ModeleOuvert } from './VueModele'
import VueSignature from './VueSignature'
import { rendreClavier, retenirTouche } from './clavier'
import { lireDonnees } from './lectures'
import { clePiece, pieceDocument, pieceFormulaire, type AmorceMail, type DonneesMail } from './redaction'
import { useRedaction } from './useRedaction'
import { Alerte } from '@/components/clients/champs'
import { useAjoutDocuments } from '@/components/documents/AjoutDocuments'
import ZoneDepot from '@/components/documents/ZoneDepot'
import { useModeMails } from '@/components/layout/suivi'
import { useUtilisateur } from '@/components/layout/utilisateur'
import { Feuille, FeuilleContenu, PiedFeuille } from '@/components/ui/feuille'
import { MessageFlottant } from '@/components/ui/message'
import { cleModele, destinatairesLisibles, versModele } from '@/lib/data/mails'
import type { ModeMails } from '@/lib/serveur/modeMails'
import { messageErreurClient, modifierClient, type Client } from '@/lib/supabase/clients'
import { messageErreurTache, modifierTaches } from '@/lib/supabase/taches'

// Écrire un mail à un client sans quitter Studio (v2, sprint 5, étape 3, docs/v2/sprint-5/README.md, section 10) : la même
// fenêtre depuis la fiche d'un client, une opération, une fiche d'analyse ou une tâche. Le mail part de la boîte Outlook de la
// personne (app/api/mails), fiches allégées jointes, et reste dans le fil et les documents. Rien ne se perd : fenêtre fermée
// ou envoi refusé, le texte attend là où on l'a laissé (brouillon, 7 jours) ; un double clic ou une coupure n'envoient jamais
// deux mails. Règles : lib/data/mails.ts et redaction.ts ; état et envoi : useRedaction.ts.

const Contexte = createContext<((a: AmorceMail) => void) | null>(null)
/** Ouvre la fenêtre « Écrire à … » ; null : les mails partent d'Outlook, comme avant (envoi éteint, compte inactif). */
export const useEcrireMail = () => useContext(Contexte)

interface Message { texte: string; erreur?: boolean; action?: { libelle: string; faire: () => void } }
const DUREE_MESSAGE = 6000

export function EcrireMailProvider({ children }: { children: ReactNode }) {
  const mode = useModeMails()
  const { actif, id } = useUtilisateur()
  const permis = mode !== 'absent' && actif === true && id !== null
  const [ouverte, setOuverte] = useState<AmorceMail | null>(null)
  const [message, setMessage] = useState<Message | null>(null)
  // Mail en train de partir : ni Échap ni la croix, le temps de savoir
  const occupee = useRef(false)
  const occuper = useCallback((o: boolean) => { occupee.current = o }, [])
  /** Une fenêtre déjà ouverte garde la place : une demande arrivée en retard changerait de client sous les yeux de la personne. */
  const ouvrir = useCallback((a: AmorceMail) => { setMessage(null); setOuverte((o) => o ?? a) }, [])
  const fermer = useCallback(() => { if (!occupee.current) setOuverte(null) }, [])

  useEffect(() => {
    if (!message) return
    const minuterie = window.setTimeout(() => setMessage(null), message.action ? DUREE_MESSAGE * 2 : DUREE_MESSAGE)
    return () => window.clearTimeout(minuterie)
  }, [message])

  /** Parti : la fenêtre se ferme, le message le dit et propose la suite. */
  const envoye = (amorce: AmorceMail, client: Client, texte: string, proposer: boolean) => {
    occupee.current = false
    setOuverte(null)
    const passer = async () => {
      try {
        await modifierClient(client.id, { statut: 'sous_proposition' })
        amorce.onClient?.({ statut: 'sous_proposition' })
        setMessage({ texte: `${client.nom} est en Sous proposition.` })
      } catch (err) {
        setMessage({ texte: messageErreurClient(err), erreur: true })
      }
    }
    setMessage({ texte, ...(proposer ? { action: { libelle: 'Passer en Sous proposition', faire: () => void passer() } } : {}) })
  }

  const terminer = (id: string) => { modifierTaches([id], { statut: 'faite' }).catch((err) => setMessage({ texte: `Le mail est traité, mais la tâche n’a pas été cochée. ${messageErreurTache(err)}`, erreur: true })) }

  return (
    <Contexte.Provider value={permis ? ouvrir : null}>
      {children}
      {permis && (
        <Feuille open={!!ouverte} onOpenChange={(o) => { if (!o) fermer() }}>
          {ouverte && <Fenetre amorce={ouverte} mode={mode} moi={id} onFermer={fermer} onOccupee={occuper} onTache={terminer} onEnvoye={(client, texte, proposer) => envoye(ouverte, client, texte, proposer)} />}
        </Feuille>
      )}
      {message && (
        <MessageFlottant
          texte={message.texte} erreur={message.erreur}
          action={message.action && <button type="button" onClick={message.action.faire} className="cs-cible shrink-0 font-semibold underline underline-offset-2">{message.action.libelle}</button>}
        />
      )}
    </Contexte.Provider>
  )
}

// ─── Fenêtre ──────────────────────────────────────────────────────────────────

type Vue = { type: 'mail' } | { type: 'joindre' } | { type: 'signature' } | ({ type: 'modele' } & ModeleOuvert)

interface PropsFenetre {
  amorce: AmorceMail
  mode: ModeMails
  moi: string
  onFermer: () => void
  onOccupee: (o: boolean) => void
  onTache: (id: string) => void
  /** `proposer` : le client passerait bien en Sous proposition. */
  onEnvoye: (client: Client, texte: string, proposer: boolean) => void
}

function Fenetre(props: PropsFenetre) {
  const { amorce, moi, onFermer } = props
  const [donnees, setDonnees] = useState<DonneesMail | null>(null)
  const [echec, setEchec] = useState(false)
  const [essai, setEssai] = useState(0)
  const [vue, setVue] = useState<Vue>({ type: 'mail' })
  useEffect(() => {
    let annule = false
    lireDonnees(amorce, moi)
      .then((d) => { if (!annule) setDonnees(d) })
      .catch((err) => { console.error('Ouverture d’un mail échouée :', err); if (!annule) setEchec(true) })
    return () => { annule = true }
  }, [amorce, moi, essai])

  const tete = {
    mail: { titre: `Écrire à ${donnees?.client.nom ?? amorce.client.nom}`, description: <span className="max-sm:sr-only">{QUI_RELIT}</span> },   // sur téléphone, plus bas : le texte a besoin de la place
    joindre: { titre: 'Joindre au mail', description: amorce.operation ? `${amorce.operation.adresse} · ${amorce.client.nom}` : amorce.client.nom },
    modele: { titre: vue.type !== 'modele' ? '' : vue.texte ? 'Garder ce texte comme modèle' : `Modifier « ${vue.modele?.nom} »`, description: 'Pour vos prochains mails. Vos collègues gardent le leur.' },
    signature: { titre: 'Ma signature', description: 'Au bas de tous les mails que vous envoyez depuis Studio.' },
  }[vue.type]

  return (
    <FeuilleContenu titre={tete.titre} description={tete.description} moyenne retenue piedLibre>
      <div data-ecrire-mail onKeyDownCapture={retenirTouche}>
        {donnees ? <Mail {...props} donnees={donnees} vue={vue} onVue={setVue} />
          : echec ? (
            <>
              <Alerte ton="erreur">Ce client ne se charge pas. Vérifiez la connexion, puis réessayez.</Alerte>
              <PiedFeuille>
                <button type="button" className="cs-btn cs-btn-lg px-4" onClick={onFermer}>Fermer</button>
                <button type="button" className="cs-btn cs-btn-primary cs-btn-lg px-5" onClick={() => { setEchec(false); setEssai((n) => n + 1) }}>Réessayer</button>
              </PiedFeuille>
            </>
          ) : (
            <div className="space-y-3 pb-2" role="status" aria-label="Ouverture">
              {[38, 38, 38, 220].map((h, i) => <div key={i} className="animate-pulse rounded-lg motion-reduce:animate-none" style={{ height: h, backgroundColor: 'var(--cs-ivory)' }} />)}
            </div>
          )}
        {!donnees && <ZoneDepot place="mail" onFichiers={null} />}
      </div>
    </FeuilleContenu>
  )
}

/** Le mail et ses vues : tout ce qu'elles changent passe par useRedaction. */
function Mail({ amorce, mode, moi, donnees: lues, vue, onVue, onFermer, onOccupee, onTache, onEnvoye }: PropsFenetre & { donnees: DonneesMail; vue: Vue; onVue: (v: Vue) => void }) {
  const m = useRedaction({ amorce, mode, moi, donnees: lues, enVue: vue.type === 'mail', onOccupee, onTache, onEnvoye })
  const { donnees, etat, r } = m
  const { client } = donnees
  const { operation } = amorce
  const haut = useRef<HTMLDivElement>(null)
  const ajouter = useAjoutDocuments()
  const dossier = { clientId: client.id, operationId: operation?.id ?? null, nom: operation ? `${operation.adresse} · ${client.nom}` : client.nom }
  const ajouterFichiers = ajouter && ((fichiers?: File[]) => ajouter({ dossier, noms: donnees.documents.filter((d) => !d.supprimeLe).map((d) => d.nom), fichiers, onRanges: m.joindreRanges }))

  const revenir = () => { onVue({ type: 'mail' }); haut.current?.scrollIntoView({ block: 'start' }); rendreClavier(`[data-vue="${vue.type}"]`) }
  const ouvrirModele = (garderTexte: boolean) => {
    const c = r.contexte(etat)
    onVue({ type: 'modele', modele: r.modeles.find((x) => cleModele(x) === etat.modele) ?? null, ...(garderTexte ? { texte: { objet: versModele(etat.objet, c), corps: versModele(etat.corps, c) } } : {}) })
  }
  const ecrits = m.incertain?.inscrit

  return (
    <>
      <div ref={haut} />
      {/* « Ma signature » a la sienne */}
      {vue.type !== 'signature' && <ZoneDepot dossier={dossier} place="mail" titre="Déposez pour joindre au mail" onFichiers={m.fige || vue.type === 'modele' ? null : ajouterFichiers} />}
      {m.phase === 'incertain' && m.incertain ? (
        <EnvoiIncertain
          id={m.incertain.id!} noms={destinatairesLisibles(ecrits?.destinataires ?? r.adresses(etat), client.personnes)} objet={ecrits?.objet ?? etat.objet}
          onFermer={onFermer} onTranche={m.trancher}
        />
      ) : vue.type === 'joindre' ? (
        <VueJoindre
          donnees={donnees} operationId={dossier.operationId} jointes={etat.pieces.map(clePiece)} onFichier={ajouterFichiers && (() => ajouterFichiers())} onRetour={revenir}
          onFiche={(f, oui) => m.modifier((x, e) => x.changer(e, { pieces: oui ? x.avecFiches(e.pieces, [f]) : e.pieces.filter((p) => clePiece(p) !== f.id) }))}
          onFormulaire={(oui) => m.modifier((x, e) => x.changer(e, { pieces: oui ? [...e.pieces, pieceFormulaire(false)] : e.pieces.filter((p) => p.type !== 'formulaire') }))}
          onDocument={(d, oui) => m.modifier((x, e) => x.changer(e, { pieces: oui ? [...e.pieces, pieceDocument(d)] : e.pieces.filter((p) => clePiece(p) !== d.id) }))}
        />
      ) : vue.type === 'modele' ? (
        <VueModele
          key={vue.modele?.id ?? vue.modele?.base ?? ''} moi={moi} ouvert={vue} contexte={r.contexte(etat)} onOccupee={onOccupee} onRetour={revenir}
          onGarde={m.garderModele} onRetire={m.retirerModele}
          nomsClient={[...client.personnes.flatMap((p) => [p.prenom ?? '', p.nom ?? '']), ...donnees.fiches.map((f) => f.adresse ?? f.nom), operation?.adresse ?? '']}
        />
      ) : vue.type === 'signature' ? (
        <VueSignature moi={moi} signataire={donnees.signataire} image={donnees.image} onOccupee={onOccupee} onImage={m.poserImage} onRetour={revenir} />
      ) : (
        <Redaction m={m} amorce={amorce} mode={mode} onJoindre={() => { onVue({ type: 'joindre' }); m.relire() }} onModele={ouvrirModele} onSignature={() => onVue({ type: 'signature' })} onFermer={onFermer} />
      )}
    </>
  )
}
