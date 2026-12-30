'use client'

import { useCallback, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import {
  ArrowRightIcon, BanknoteIcon, CirclePauseIcon, CircleXIcon, ListChecksIcon, MailIcon, PhoneIcon, PlayIcon, RotateCcwIcon, UserPlusIcon, UsersIcon,
} from 'lucide-react'
import AvancementOperation from './AvancementOperation'
import FilActivite from './FilActivite'
import InfosOperation, { type Bareme } from './InfosOperation'
import { ChoixReferent } from './EquipeOperation'
import CarteDocuments from '@/components/documents/CarteDocuments'
import ZoneDepot from '@/components/documents/ZoneDepot'
import { EditeurAdresse, EditeurProjetSupp, EditeurTypeBien, EditeurVille } from './editeurs'
import TachesOperation from '@/components/taches/TachesOperation'
import { useEcrireMail } from '@/components/mails/EcrireMail'
import { MailsIncertains } from '@/components/mails/EnvoiIncertain'
import type { AmorceMail } from '@/components/mails/redaction'
import { FeuilleAbandon, FeuilleEtape, FeuilleFinancement, FeuilleFinDossier, FeuilleRattachement } from './FeuillesOperation'
import { PastilleStatutOperation } from './PastilleEtape'
import { Alerte } from '@/components/clients/champs'
import { useInscriptions } from '@/components/suivi/blocs'
import { BoutonAppel, BoutonWhatsapp, FeuilleEcrire, personneAAppeler, peutEcrire } from '@/components/suivi/contact'
import { ChampModifiable, EnteteEditeur, InscriptionsDeLaPage, useEdition } from '@/components/suivi/edition'
import { CorpsFiche, EnTeteFiche, LARGEUR_FICHE, OngletsFiche, TexteAjout, type OngletFiche } from '@/components/suivi/fiche'
import { ElementMenu, LienMenu, MenuActions, SeparateurMenu } from '@/components/ui/menu'
import type { ContexteFil } from '@/lib/data/activites'
import { rangerDocuments, type DocumentDossier } from '@/lib/data/documents'
import { situationEtape } from '@/lib/data/ficheOperation'
import { tachesOperation, type Tache } from '@/lib/data/taches'
import { LIBELLES_ETAPE, LIBELLES_ETAPE_COURTS, etapeSuivante, type Etape } from '@/lib/data/suivi'
import { destinatairesLisibles } from '@/lib/data/mails'
import { nomMention } from '@/lib/data/mentions'
import { libelleTypeBien } from '@/lib/data/typesBien'
import type { Ville } from '@/lib/data/villes'
import type { Compte } from '@/lib/supabase/charge'
import { listerNomsClients, modifierClient, nomPersonne, type Client } from '@/lib/supabase/clients'
import type { MailDossier } from '@/lib/supabase/mails'
import type { Partenaire } from '@/lib/supabase/partenaires'
import {
  abandonner, ajouterIntervenant, ajouterPartenaireOperation, appliquerColonnes, changerEtape, chargerOperation, financementObtenu,
  ligneDeLOperation, listerOperationsClient, messageErreurOperation, mettreEnStandby, modifierOperation, peutChangerReferent,
  peutModifierOperation, rejoindre, reprendre, retirerIntervenant, retirerPartenaireOperation, villeOperation,
  type ColonnesOperation, type Evenement, type FicheResume, type Operation, type OperationComplete,
} from '@/lib/supabase/operations'
import { afficherTelephone, lienTel } from '@/lib/utils/telephone'
import { useDocumentsDossier } from '@/lib/hooks/documentsDossier'
import { parmi, useEtatGarde } from '@/lib/hooks/etatGarde'
import { useMailsDossier } from '@/lib/hooks/mailsDossier'
import { useTachesDossier } from '@/lib/hooks/tachesDossier'
import { Nom } from '@/components/ui/nom'

// Fiche d'une opération (spécification v2, section 9, écran 3 ; lot 2 de la reprise de l'interface, docs/v2/interface) :
// où en est l'opération et ce qui presse, les tâches puis le fil au centre, les documents (sprint 5) puis les infos à
// droite, en lecture. Un seul bouton principal (« Passer à : … », « Reprendre », « Rouvrir », ou « Rejoindre » sans droit
// de modification) ; le reste est dans le menu « … ». Une info se modifie d'un clic et s'enregistre seule ; les actions (étape, statut, équipe, fiche
// retenue) enregistrent d'abord ce qui est en attente, écrivent, puis relisent l'opération et le fil.
// Sous 1 120 px, les tâches, le fil, les documents et les infos sont en onglets, les tâches d'abord (sprint 4).

interface Props {
  initiale: OperationComplete
  client: Client
  moi: Compte | null
  comptes: Compte[]
  villes: Ville[]
  partenaires: Partenaire[]
  intervientSurLeClient: boolean
  fichesClient: FicheResume[]
  filInitial: Evenement[]
  tachesInitiales: Tache[]
  /** null : leur lecture a échoué. */
  documentsInitiaux: DocumentDossier[] | null
  /** Mails de l'opération qu'on a le droit de lire. */
  mailsInitiaux: MailDossier[]
  bareme: Bareme | null
  /** Arrivée depuis « Nouvelle opération ». */
  creee: boolean
  /** Arrivée depuis une notification : commentaire à montrer dans le fil (onglet Fil sur téléphone). */
  activiteCiblee?: number | null
  /** Arrivée sur un onglet précis : tâches (?onglet=a-faire, lien d'une notification), documents (depuis la fiche du client). */
  versOnglet?: OngletFiche | null
  /** … ou vers une tâche précise (?tache=<id>). */
  tacheCiblee?: string | null
  /** Adresse modifiée : l'onglet du navigateur suit. */
  onTitre?: (titre: string) => void
}

type FeuilleOuverte = 'etape' | 'financement' | 'abandon' | 'fin' | 'rattacher' | 'ecrire' | null

// Onglet À faire | Fil | Documents | Infos (petit écran), gardé pour l'onglet du navigateur (lib/hooks/etatGarde.ts)
const ONGLETS: OngletFiche[] = ['taches', 'fil', 'documents', 'infos']
const validerOnglet = parmi<OngletFiche>(ONGLETS)

export default function FicheOperation({
  initiale, client: clientInitial, moi, comptes, villes, partenaires, intervientSurLeClient, fichesClient, filInitial, tachesInitiales, documentsInitiaux, mailsInitiaux, bareme, creee,
  activiteCiblee = null, versOnglet = null, tacheCiblee = null, onTitre,
}: Props) {
  const [operation, setOperation] = useState<Operation>(initiale.operation)
  const [intervenants, setIntervenants] = useState(initiale.intervenants)
  const [partenairesOp, setPartenairesOp] = useState(initiale.partenaires)
  const [client, setClient] = useState(clientInitial)
  const [version, setVersion] = useState(0)
  const [versionFil, setVersionFil] = useState(0)
  const [erreur, setErreur] = useState<string | null>(null)
  const [feuille, setFeuille] = useState<FeuilleOuverte>(null)
  const [cible, setCible] = useState<Etape | null>(null)
  const [ongletGarde, setOnglet] = useEtatGarde<OngletFiche | null>('capsul.operation.onglet-mobile', null, { portee: 'onglet', valider: validerOnglet })
  const { taches, relire: relireTaches, remplacer: remplacerTaches } = useTachesDossier({ operationId: operation.id }, tachesInitiales)
  const { aFaire } = tachesOperation(taches, operation.etape)
  const { documents, relire: relireDocuments, remplacer: remplacerDocument } = useDocumentsDossier({ clientId: operation.clientId, operationId: operation.id }, documentsInitiaux)
  const nomsDocuments = useMemo(() => {
    const { dossier: siens, client: duClient } = rangerDocuments(documents ?? [], operation.id)
    return [...siens, ...duClient].map((d) => d.nom)
  }, [documents, operation.id])
  const { mails, relire: relireMails } = useMailsDossier({ clientId: operation.clientId, operationId: operation.id }, mailsInitiaux)
  const ouvrirMail = useEcrireMail()
  const ouverte = operation.statut === 'en_cours' || operation.statut === 'standby'
  // Arrivée depuis une notification : son onglet, tant qu'aucun n'a été choisi. Sinon les tâches, ou le fil d'un dossier
  // fermé qui n'en a plus
  const [ongletChoisi, setOngletChoisi] = useState(false)
  const vise = ongletChoisi ? null : activiteCiblee ? 'fil' : tacheCiblee ? 'taches' : versOnglet
  const onglet = vise ?? ongletGarde ?? (ouverte || aFaire.length > 0 ? 'taches' : 'fil')
  // Tâche ouverte dans son panneau ; celle d'un lien s'ouvre à l'arrivée, et de nouveau si un autre lien en vise une autre
  const [tacheOuverte, setTacheOuverte] = useState<string | null>(tacheCiblee)
  const [cibleVue, setCibleVue] = useState(tacheCiblee)
  if (tacheCiblee !== cibleVue) {
    setCibleVue(tacheCiblee)
    if (tacheCiblee) setTacheOuverte(tacheCiblee)
  }
  // Commentaire montré dans le fil : celui d'une notification, ou celui d'où vient une tâche
  const [commentaire, setCommentaire] = useState(activiteCiblee ? { id: activiteCiblee } : null)
  const [clientsRattachement, setClientsRattachement] = useState<{ id: string; nom: string }[] | null>(null)
  const { inscrire, toutEnregistrer } = useInscriptions()

  const moiIntervenant = !!moi && intervenants.some((i) => i.userId === moi.id)
  const peutModifier = peutModifierOperation(client.chargeId, moi, comptes, intervientSurLeClient || moiIntervenant)
  const lectureSeule = !peutModifier
  const referentModifiable = peutChangerReferent(operation.chargeId, moi, comptes, peutModifier)
  const ville = villeOperation(operation, villes)
  const referent = comptes.find((c) => c.id === operation.chargeId) ?? null
  const ligne = useMemo(() => ligneDeLOperation(operation, { client: client.nom, ville }), [operation, client.nom, ville])

  const ctx = useMemo<ContexteFil>(() => ({
    nomCompte: (id) => comptes.find((c) => c.id === id)?.nom ?? null,
    nomPartenaire: (id) => partenaires.find((p) => p.id === id)?.nom ?? null,
    nomVille: (id) => villes.find((v) => v.id === id)?.nom ?? null,
    nomFiche: (id) => fichesClient.find((f) => f.id === id)?.nom ?? null,
    nomClient: (id) => (id === client.id ? client.nom : null),
    document: (id) => documents?.find((d) => d.id === id) ?? null,
    mail: (id) => { const m = mails.find((x) => x.id === id); return m ? { ...m, a: destinatairesLisibles(m.destinataires, client.personnes) } : null },
  }), [comptes, partenaires, villes, fichesClient, client.id, client.nom, client.personnes, documents, mails])

  /** Écriture d'un éditeur : la base, puis l'écran, et le fil qui en garde la trace. */
  const enregistrer = useCallback(async (colonnes: ColonnesOperation) => {
    await modifierOperation(operation.id, colonnes)
    setOperation((o) => appliquerColonnes(o, colonnes))
    setVersionFil((v) => v + 1)
    void relireTaches()   // une date du dossier peut avoir déplacé des échéances
    if (colonnes.adresse) onTitre?.(colonnes.adresse)
  }, [operation.id, onTitre, relireTaches])

  const recharger = useCallback(async () => {
    // Les documents aussi : un nouveau référent voit les pièces confidentielles, l'ancien ne les voit plus
    const [frais] = await Promise.all([chargerOperation(operation.id), relireTaches(), relireDocuments()])
    if (frais) {
      setOperation(frais.operation)
      setIntervenants(frais.intervenants)
      setPartenairesOp(frais.partenaires)
    }
    setVersion((v) => v + 1)
    setVersionFil((v) => v + 1)
  }, [operation.id, relireTaches, relireDocuments])

  /** Action explicite : blocs vidés, écriture, relecture. Rend vrai si tout a réussi. */
  const agir = useCallback(async (action: () => Promise<unknown>): Promise<boolean> => {
    setErreur(null)
    if (!(await toutEnregistrer())) {
      setErreur('Une modification en attente n’a pas pu être enregistrée : corrigez-la ou réessayez avant cette action.')
      return false
    }
    try {
      await action()
      await recharger()
      return true
    } catch (err) {
      setErreur(messageErreurOperation(err))
      await recharger().catch(() => undefined)
      return false
    }
  }, [toutEnregistrer, recharger])

  /** Changement d'étape ; au passage en Terminée, la question de fin du dernier dossier du client. */
  const passerEtape = async (etape: Etape, complement: ColonnesOperation) => {
    const ok = await agir(() => changerEtape(operation.id, etape, complement))
    if (!ok) return false
    setFeuille(null)
    if (etape === 'terminee') {
      const autres = await listerOperationsClient(client.id).catch(() => [])
      if (!autres.some((o) => o.id !== operation.id && (o.statut === 'en_cours' || o.statut === 'standby'))) setFeuille('fin')
    }
    return true
  }

  const choisirOnglet = (o: OngletFiche) => { setOnglet(o); setOngletChoisi(true) }
  const nomDossier = `${operation.adresse} · ${client.nom}`
  const dossier = { clientId: client.id, operationId: operation.id, nom: nomDossier }
  const ouvrirEtape = (e: Etape | null) => { setCible(e); setFeuille('etape') }
  // Fermer la tâche d'un lien le retire de l'adresse : la page rechargée ne la rouvre pas
  const ouvrirTache = (id: string | null) => {
    setTacheOuverte(id)
    if (!id && tacheCiblee) window.history.replaceState(null, '', `/operations/${operation.id}`)
  }
  const pretAttendu = ouverte && operation.etape === 'compromis' && !operation.dates.date_accord_pret && operation.financementMode !== 'comptant'
  const ouvrirFinancement = pretAttendu && !lectureSeule ? () => setFeuille('financement') : undefined
  const suivante = etapeSuivante(operation.etape)
  const appel = personneAAppeler(client.personnes)
  const autresAppels = client.personnes.filter((p) => p.telephone && p.id !== appel?.id)
  const typeBien = libelleTypeBien(operation.typeBien)

  // Le seul bouton principal, d'après le statut et les droits. `court` : « Acte » plutôt qu'« Acte authentique », sur téléphone
  const principal = (classe = '', court = false): ReactNode => {
    if (lectureSeule) {
      return moi?.actif && !moiIntervenant && (
        <button type="button" className={`cs-btn cs-btn-primary ${classe}`} onClick={() => void agir(() => rejoindre(operation.id, moi.id))}>
          <UserPlusIcon size={15} strokeWidth={2} aria-hidden="true" />
          Rejoindre l’opération
        </button>
      )
    }
    if (operation.statut === 'en_cours' && suivante) {
      return (
        <button type="button" className={`cs-btn cs-btn-primary ${classe}`} onClick={() => ouvrirEtape(suivante)}>
          Passer à : {(court ? LIBELLES_ETAPE_COURTS : LIBELLES_ETAPE)[suivante]}
          <ArrowRightIcon size={15} strokeWidth={2.2} aria-hidden="true" />
        </button>
      )
    }
    if (operation.statut === 'standby' || operation.statut === 'abandonnee') {
      return (
        <button type="button" className={`cs-btn cs-btn-primary ${classe}`} onClick={() => void agir(() => reprendre(operation.id))}>
          {operation.statut === 'standby' ? <PlayIcon size={15} strokeWidth={2} aria-hidden="true" /> : <RotateCcwIcon size={15} strokeWidth={2} aria-hidden="true" />}
          {operation.statut === 'standby' ? 'Reprendre' : 'Rouvrir'}
        </button>
      )
    }
    return null
  }

  // Depuis Studio si l'envoi est allumé et que je peux modifier l'opération ; sinon dans Outlook, comme avant
  const mail: Pick<AmorceMail, 'client' | 'operation' | 'onClient'> | undefined = ouvrirMail && peutModifier
    ? { client: { id: client.id, nom: client.nom }, operation: { id: operation.id, adresse: operation.adresse, ville }, onClient: (m) => setClient((c) => ({ ...c, ...m })) }
    : undefined
  const ecrire = !!mail || peutEcrire(client.personnes)
  const menu = (!lectureSeule || ecrire || autresAppels.length > 0) && (
    <MenuActions libelle="Autres actions">
      {autresAppels.map((p) => (
        <LienMenu key={p.id} icone={PhoneIcon} href={lienTel(p.telephone!)} detail={afficherTelephone(p.telephone!)}>Appeler {nomPersonne(p) || 'l’autre personne'}</LienMenu>
      ))}
      {ecrire && <ElementMenu icone={MailIcon} onChoisir={() => { if (mail && ouvrirMail) ouvrirMail(mail); else setFeuille('ecrire') }}>Écrire un mail</ElementMenu>}
      {!lectureSeule && (
        <>
          {(ecrire || autresAppels.length > 0) && <SeparateurMenu />}
          {ouvrirFinancement && <ElementMenu icone={BanknoteIcon} onChoisir={ouvrirFinancement}>Financement obtenu</ElementMenu>}
          {ouverte && <ElementMenu icone={ListChecksIcon} onChoisir={() => ouvrirEtape(null)}>Autre étape</ElementMenu>}
          {operation.statut === 'terminee' && <ElementMenu icone={RotateCcwIcon} onChoisir={() => ouvrirEtape(null)}>Revenir à une étape</ElementMenu>}
          {operation.statut === 'en_cours' && <ElementMenu icone={CirclePauseIcon} onChoisir={() => void agir(() => mettreEnStandby(operation.id))}>Mettre en standby</ElementMenu>}
          {moi?.admin && (
            <ElementMenu
              icone={UsersIcon}
              onChoisir={() => {
                setFeuille('rattacher')
                if (!clientsRattachement) listerNomsClients().then(setClientsRattachement).catch((err) => setErreur(messageErreurOperation(err)))
              }}
            >
              Rattacher à un autre client
            </ElementMenu>
          )}
          {ouverte && <ElementMenu icone={CircleXIcon} danger onChoisir={() => setFeuille('abandon')}>Abandonner</ElementMenu>}
        </>
      )}
    </MenuActions>
  )

  return (
    <InscriptionsDeLaPage.Provider value={inscrire}>
      <div className={`${LARGEUR_FICHE} pb-16 pt-4 sm:pt-8`}>
        <EnTeteFiche
          retour={{ href: '/operations', libelle: 'Opérations' }}
          titre={(
            <ChampModifiable
              carte crayon libelle="Adresse" lectureSeule={lectureSeule} largeur={420} valeur={operation.adresse}
              contenu={() => <EditeurAdresse adresse={operation.adresse} enregistrer={enregistrer} />}
            />
          )}
          infos={(
            <>
              <PastilleStatutOperation statut={operation.statut} />
              <Link href={`/clients/${client.id}`} className="cs-cible font-semibold hover:underline underline-offset-2" style={{ color: 'var(--cs-navy)' }}><Nom>{client.nom}</Nom></Link>
              <InfoEnTete libelle="Ville" valeur={ville} manque="Ville" lectureSeule={lectureSeule} contenu={() => <EditeurVille villeId={operation.villeId} villeAutre={operation.villeAutre} villes={villes} enregistrer={enregistrer} />} />
              <InfoEnTete libelle="Type de bien" valeur={typeBien} manque="Type de bien" lectureSeule={lectureSeule} contenu={() => <EditeurTypeBien typeBien={operation.typeBien} enregistrer={enregistrer} />} />
              <span className="max-sm:hidden">
                <ChampModifiable
                  carte libelleVisible libelle="Référent" largeur={360} lectureSeule={!referentModifiable}
                  valeur={(
                    <>
                      Référent : {referent
                        ? <span className="font-semibold" style={{ color: 'var(--cs-navy)' }}>{referent.id === moi?.id ? 'vous' : nomMention(referent, comptes)}</span>
                        : <span className="font-semibold" style={{ color: ouverte ? 'var(--cs-gold-ink)' : undefined }}>aucun</span>}
                    </>
                  )}
                  contenu={() => (
                    <EditeurReferent
                      operation={operation} moi={moi} comptes={comptes}
                      onConfier={(chargeId) => agir(() => modifierOperation(operation.id, { charge_id: chargeId }))}
                    />
                  )}
                />
              </span>
              {operation.projetSupp && (
                <ChampModifiable
                  carte libelle="Projet supp." lectureSeule={lectureSeule} largeur={300}
                  valeur={<span className="cs-pill" style={{ backgroundColor: 'var(--cs-ivory)', color: 'var(--cs-ink)', border: '1px solid var(--cs-line)' }}>Projet supp.</span>}
                  contenu={() => <EditeurProjetSupp projetSupp={operation.projetSupp} enregistrer={enregistrer} />}
                />
              )}
            </>
          )}
          actions={(
            <>
              {appel && <BoutonAppel personne={appel} />}
              <BoutonWhatsapp groupe={operation.lienWhatsapp} personne={appel} />
              {menu}
              {principal()}
            </>
          )}
          menu={menu}
        />

        <div className="mt-4 space-y-3 empty:hidden">
          {creee && <Alerte ton="succes">Opération créée. Un clic sur une info la complète : dates, montants, équipe. Tout s’enregistre au fil de la saisie.</Alerte>}
          {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
          <MailsIncertains mails={mails} moi={moi?.id ?? null} onTranche={() => void relireMails()} />
          {lectureSeule && (
            <Alerte ton="attention">
              {moi && !moi.actif
                ? 'Lecture seule : votre compte n’est pas activé.'
                : 'Lecture seule : rejoignez l’opération pour la modifier. Le chargé du client, ses intervenants et les admins le peuvent déjà.'}
            </Alerte>
          )}
        </div>

        <div className="mt-3.5 sm:mt-5">
          <AvancementOperation operation={operation} ligne={ligne} lectureSeule={lectureSeule} enregistrer={enregistrer} onFinancement={ouvrirFinancement} />
        </div>

        {/* Sur téléphone, joindre le client et passer à la suite, sous l'échéance */}
        <div className="mt-2.5 flex gap-2 empty:hidden sm:hidden">
          {appel && <BoutonAppel personne={appel} icone className="w-[52px]" />}
          <BoutonWhatsapp groupe={operation.lienWhatsapp} personne={appel} icone className="w-[52px]" />
          {principal('min-w-0 flex-1', true)}
        </div>

        <div className="mt-3 sm:mt-5">
          <OngletsFiche onglets={ONGLETS} actif={onglet} onChange={choisirOnglet} libelle="Contenu de l’opération" aFaire={aFaire.length} documents={nomsDocuments.length} />
        </div>
        <CorpsFiche
          onglet={onglet}
          taches={(
            <TachesOperation
              taches={taches} etape={operation.etape} moi={moi} comptes={comptes} peutModifier={peutModifier} suspendue={operation.statut === 'standby'}
              dossier={dossier} nomsDocuments={nomsDocuments} mail={mail}
              // Dossier ouvert avant les tâches (repris de Notion) : l'étape en cours n'a encore aucune tâche de la liste
              aPreparer={ouverte && !taches.some((t) => t.modeleId && t.etape === operation.etape) ? { operationId: operation.id, adresse: operation.adresse, situation: situationEtape(operation, (cle) => operation.dates[cle]) } : null}
              onEcrites={remplacerTaches} onRelire={() => void relireTaches()} onPartenaire={() => void recharger()}
              ouverte={tacheOuverte} onOuverte={ouvrirTache} onVoirCommentaire={(id) => { choisirOnglet('fil'); setCommentaire({ id }) }}
            />
          )}
          fil={(
            <FilActivite
              filtre={{ operationId: operation.id }} clientId={client.id} nomDossier={() => nomDossier} initial={filInitial} version={versionFil} ctx={ctx}
              comptes={comptes} moi={moi} cible={commentaire}
              pointChantier={operation.etape === 'travaux' || operation.etape === 'decoration' || operation.etape === 'terminee'}
            />
          )}
          documents={(
            <CarteDocuments
              documents={documents} dossier={dossier} moi={moi} comptes={comptes} peutModifier={peutModifier} operations={[{ id: operation.id, adresse: operation.adresse }]}
              onEcrit={remplacerDocument} onRelire={() => void relireDocuments()}
            />
          )}
          infos={(
            <InfosOperation
              operation={operation} ligne={ligne} intervenants={intervenants} partenairesOperation={partenairesOp} moi={moi} comptes={comptes} villes={villes}
              partenaires={partenaires} fichesClient={fichesClient} bareme={bareme} lectureSeule={lectureSeule} peutChangerReferent={referentModifiable}
              enregistrer={enregistrer} agir={agir} onFinancement={ouvrirFinancement}
              actions={{
                changerReferent: (chargeId) => modifierOperation(operation.id, { charge_id: chargeId }),
                rejoindre: () => (moi ? rejoindre(operation.id, moi.id) : Promise.resolve()),
                ajouterIntervenant: (userId, role) => ajouterIntervenant(operation.id, userId, role),
                retirerIntervenant: (userId) => retirerIntervenant(operation.id, userId),
                ajouterPartenaire: (partenaireId, role) => ajouterPartenaireOperation(operation.id, partenaireId, role),
                retirerPartenaire: (partenaireId, role) => retirerPartenaireOperation(operation.id, partenaireId, role),
                retenirFiche: (ficheId) => modifierOperation(operation.id, { fiche_id: ficheId }),
              }}
            />
          )}
        />

        <ZoneDepot dossier={dossier} noms={nomsDocuments} />
        <FeuilleEcrire
          ouverte={feuille === 'ecrire'} onOuverte={(o) => setFeuille(o ? 'ecrire' : null)} personnes={client.personnes}
          objet={[operation.adresse, ville].filter(Boolean).join(', ')}
        />
        <FeuilleEtape
          ouverte={feuille === 'etape'} onOuverte={(o) => setFeuille(o ? 'etape' : null)} operation={operation} cibleInitiale={cible}
          onValider={passerEtape}
        />
        <FeuilleFinancement
          key={`financement-${version}`}
          ouverte={feuille === 'financement'} onOuverte={(o) => setFeuille(o ? 'financement' : null)} operation={operation}
          onValider={async (date, montant) => {
            const ok = await agir(() => financementObtenu(operation.id, date, montant))
            if (ok) setFeuille(null)
            return ok
          }}
        />
        <FeuilleAbandon
          key={`abandon-${version}`}
          ouverte={feuille === 'abandon'} onOuverte={(o) => setFeuille(o ? 'abandon' : null)}
          onValider={async (motif) => {
            const ok = await agir(() => abandonner(operation.id, motif))
            if (ok) setFeuille(null)
            return ok
          }}
        />
        <FeuilleRattachement
          key={`rattacher-${version}`}
          ouverte={feuille === 'rattacher'} onOuverte={(o) => setFeuille(o ? 'rattacher' : null)}
          clients={clientsRattachement} clientActuel={client.id} ficheRetenue={!!operation.ficheId}
          onValider={async (clientId) => {
            const ok = await agir(async () => {
              if (operation.ficheId) await modifierOperation(operation.id, { fiche_id: null })
              await modifierOperation(operation.id, { client_id: clientId })
            })
            // Client, fiches et droits changent avec lui : la page se relit entièrement
            if (ok) window.location.assign(`/operations/${operation.id}`)
            return ok
          }}
        />
        <FeuilleFinDossier
          ouverte={feuille === 'fin'} onOuverte={(o) => setFeuille(o ? 'fin' : null)} nomClient={client.nom}
          onChoisir={async (statut) => {
            try {
              await modifierClient(client.id, { statut })
              setClient((c) => ({ ...c, statut }))
              setFeuille(null)
              setVersionFil((v) => v + 1)
              return true
            } catch (err) {
              setErreur(messageErreurOperation(err))
              setFeuille(null)
              return false
            }
          }}
        />
      </div>
    </InscriptionsDeLaPage.Provider>
  )
}

/** Info de l'en-tête (ville, type de bien) : modifiable sur grand écran, « + Ville » quand elle manque. */
function InfoEnTete({ libelle, valeur, manque, lectureSeule, contenu }: {
  libelle: string
  valeur: string | null
  manque: string
  lectureSeule: boolean
  contenu: () => ReactNode
}) {
  if (!valeur && lectureSeule) return null
  // Toujours le même élément : une ville hors catalogue s'enregistre pendant qu'on la tape, la fenêtre reste ouverte
  return (
    <span className={valeur ? undefined : 'max-sm:hidden'}>
      <ChampModifiable
        carte libelle={libelle} largeur={320} lectureSeule={lectureSeule} contenu={contenu} apparence={valeur ? undefined : 'cs-ajout'} libelleVisible={!valeur}
        valeur={valeur ?? <TexteAjout>{manque}</TexteAjout>}
      />
    </span>
  )
}

/** Confier l'opération, depuis l'en-tête : une action explicite, la fenêtre se ferme quand elle a réussi. */
function EditeurReferent({ operation, moi, comptes, onConfier }: {
  operation: Operation
  moi: Compte | null
  comptes: Compte[]
  onConfier: (chargeId: string) => Promise<boolean>
}) {
  const { fermer } = useEdition()
  const referent = comptes.find((c) => c.id === operation.chargeId) ?? null
  return (
    <>
      <EnteteEditeur titre="Référent" />
      <p className="text-[14px] font-medium" style={{ color: 'var(--cs-ink)' }}>
        {referent ? `${referent.nom}${referent.id === moi?.id ? ' (vous)' : ''}` : 'Aucun référent'}
      </p>
      <ChoixReferent
        className="mt-3" chargeId={operation.chargeId} moi={moi} comptes={comptes}
        onConfier={async (chargeId) => {
          const ok = await onConfier(chargeId)
          if (ok) void fermer()
          return ok
        }}
      />
    </>
  )
}
