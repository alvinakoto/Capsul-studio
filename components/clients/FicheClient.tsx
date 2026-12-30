'use client'

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { CheckIcon, FilePlusIcon, FolderPenIcon, HousePlusIcon, ListTodoIcon, MailIcon, PhoneIcon } from 'lucide-react'
import {
  EditeurCharge, EditeurCriteres, EditeurNom, EditeurNouvellePersonne, EditeurOrigine, EditeurPersonne, EditeurSignature, EditeurStatut,
  EditeurTypeClient,
} from './editeurs'
import InfosClient, { apporteurDuClient, type PanneauClient } from './InfosClient'
import OperationsClient from './OperationsClient'
import PastilleStatut from './PastilleStatut'
import { Alerte } from './champs'
import CarteDocuments from '@/components/documents/CarteDocuments'
import ZoneDepot from '@/components/documents/ZoneDepot'
import { useEcrireMail } from '@/components/mails/EcrireMail'
import { MailsIncertains } from '@/components/mails/EnvoiIncertain'
import type { AmorceMail } from '@/components/mails/redaction'
import FilActivite from '@/components/operations/FilActivite'
import { BoutonAppel, BoutonWhatsapp, personneAAppeler } from '@/components/suivi/contact'
import { ChampModifiable } from '@/components/suivi/edition'
import { Ajouter, Bandeau, CelluleBandeau, CorpsFiche, EnTeteFiche, LARGEUR_FICHE, OngletsFiche, useSaisieGardee, type OngletFiche } from '@/components/suivi/fiche'
import { useNouvelleTache } from '@/components/taches/NouvelleTache'
import TachesOperation from '@/components/taches/TachesOperation'
import { ElementMenu, LienMenu, MenuActions, SeparateurMenu } from '@/components/ui/menu'
import type { ContexteFil } from '@/lib/data/activites'
import { envoisDesFiches, rangerDocuments, type DocumentDossier } from '@/lib/data/documents'
import { LIBELLES_MANQUE, manquesClient, rechercheClient, resumeOperations, trierOperationsClient, type ManqueClient } from '@/lib/data/ficheClient'
import { destinatairesLisibles } from '@/lib/data/mails'
import { nomMention } from '@/lib/data/mentions'
import { LIBELLES_ORIGINE, LIBELLES_TYPE_CLIENT } from '@/lib/data/suivi'
import type { Tache } from '@/lib/data/taches'
import type { Ville } from '@/lib/data/villes'
import type { Compte } from '@/lib/supabase/charge'
import {
  messageErreurClient, modifierClient, nomPersonne, peutModifierClient, peutReattribuerClient, sansChargeActif, statutAfficheDe, type Client,
} from '@/lib/supabase/clients'
import {
  delierFiche, fichesRetenues, lierFiche, liensEcrire, listerFichesClient, listerMesFichesLibres, listerOperationsClient, messageErreurOperation,
  type Evenement, type FicheResume, type LigneTableau,
} from '@/lib/supabase/operations'
import type { MailDossier } from '@/lib/supabase/mails'
import type { Partenaire } from '@/lib/supabase/partenaires'
import { surTachesModifiees } from '@/lib/supabase/taches'
import { dateLongue } from '@/lib/utils/dates'
import { euros } from '@/lib/utils/format'
import { afficherTelephone, lienTel } from '@/lib/utils/telephone'
import { useDocumentsDossier } from '@/lib/hooks/documentsDossier'
import { parmi, useEtatGarde } from '@/lib/hooks/etatGarde'
import { useMailsDossier } from '@/lib/hooks/mailsDossier'
import { useTachesDossier } from '@/lib/hooks/tachesDossier'
import { Nom } from '@/components/ui/nom'

// Fiche d'un client (spécification v2, section 9, écran 5 ; lot 2 de la reprise de l'interface, docs/v2/interface) :
// même modèle que la fiche d'une opération. Son numéro et l'essentiel en tête, ses opérations, ses tâches (sprint 4) et le
// fil au centre, ses documents (sprint 5) et les infos à droite, en lecture. Une info se modifie d'un clic et s'enregistre seule ; ce qui manque est
// une action en or.
// Lier une fiche, changer de chargé ou de personne principale restent des actions explicites. Sans droit de
// modification (option 2), tout est en lecture. Sous 1 120 px, le fil, les documents et les infos sont en onglets.

interface Props {
  clientInitial: Client
  moi: Compte | null
  comptes: Compte[]
  villes: Ville[]
  partenaires: Partenaire[]
  /** Clients proposés comme parrain (tous sauf celui-ci). */
  parrains: { id: string; nom: string }[]
  /** Arrivée depuis « Nouveau client » : message de confirmation. */
  cree: boolean
  /** Statut affiché (vue clients_liste) : déduit de ses opérations, sinon le statut saisi. */
  statutInitial: string
  /** Je suis intervenant de l'une de ses opérations : je peux le modifier (option 2), pas le réattribuer. */
  intervient: boolean
  operations: LigneTableau[]
  fiches: FicheResume[]
  /** Mes fiches sans client, à lier. */
  mesFiches: FicheResume[]
  /** Fiches retenues par une opération. */
  retenues: Set<string>
  filInitial: Evenement[]
  tachesInitiales: Tache[]
  /** Ses documents et ceux de ses opérations ; null : leur lecture a échoué. */
  documentsInitiaux: DocumentDossier[] | null
  /** Mails qu'on a le droit de lire, opérations comprises. */
  mailsInitiaux: MailDossier[]
  /** Commentaire à montrer, ou tâche à ouvrir, à l'arrivée (lien d'une notification). */
  activiteCiblee?: number | null
  tacheCiblee?: string | null
  /** Nom modifié : l'onglet du navigateur suit. */
  onTitre?: (titre: string) => void
}

// Onglet Fil | Documents | Infos (petit écran), gardé pour l'onglet du navigateur (lib/hooks/etatGarde.ts) ; le fil d'abord
const ONGLETS: OngletFiche[] = ['fil', 'documents', 'infos']
const validerOnglet = parmi<OngletFiche>(ONGLETS)

export default function FicheClient({
  clientInitial, moi, comptes, villes, partenaires: partenairesInitiaux, parrains, cree, statutInitial, intervient, operations: operationsInitiales,
  fiches: fichesInitiales, mesFiches: mesFichesInitiales, retenues: retenuesInitiales, filInitial, tachesInitiales, documentsInitiaux, mailsInitiaux, activiteCiblee = null, tacheCiblee = null,
  onTitre,
}: Props) {
  const [client, setClient] = useState(clientInitial)
  const [statutAffiche, setStatutAffiche] = useState(statutInitial)
  const [partenaires, setPartenaires] = useState(partenairesInitiaux)
  const [fiches, setFiches] = useState({ liees: fichesInitiales, libres: mesFichesInitiales, retenues: retenuesInitiales })
  const [versionFil, setVersionFil] = useState(0)
  const [erreur, setErreur] = useState<string | null>(null)
  const [panneau, setPanneau] = useState<PanneauClient | null>(null)
  const [completion, setCompletion] = useState(false)
  const [proposerSousProposition, setProposerSousProposition] = useState(false)
  const [ongletGarde, setOnglet] = useEtatGarde<OngletFiche>('capsul.client.onglet-mobile', 'fil', { portee: 'onglet', valider: validerOnglet })
  const [ongletChoisi, setOngletChoisi] = useState(false)
  const onglet = (activiteCiblee || tacheCiblee) && !ongletChoisi ? 'fil' : ongletGarde
  const choisirOnglet = (o: OngletFiche) => { setOnglet(o); setOngletChoisi(true) }
  const { taches, relire: relireTaches, remplacer: remplacerTaches } = useTachesDossier({ clientId: clientInitial.id }, tachesInitiales)
  const { documents, relire: relireDocuments, remplacer: remplacerDocument } = useDocumentsDossier({ clientId: clientInitial.id, operationId: null }, documentsInitiaux)
  const nomsDocuments = useMemo(() => rangerDocuments(documents ?? [], null).dossier.map((d) => d.nom), [documents])
  const envois = useMemo(() => envoisDesFiches(documents ?? []), [documents])
  const { mails, relire: relireMails } = useMailsDossier({ clientId: clientInitial.id, operationId: null }, mailsInitiaux)
  const ouvrirMail = useEcrireMail()
  const ouvrirNouvelleTache = useNouvelleTache()
  const [tacheOuverte, setTacheOuverte] = useState<string | null>(tacheCiblee)
  const [cibleVue, setCibleVue] = useState(tacheCiblee)
  if (tacheCiblee !== cibleVue) {
    setCibleVue(tacheCiblee)
    if (tacheCiblee) setTacheOuverte(tacheCiblee)
  }
  // Commentaire montré dans le fil : celui d'une notification, ou celui d'où vient une tâche
  const [commentaire, setCommentaire] = useState(activiteCiblee ? { id: activiteCiblee } : null)
  // Relues quand une tâche change ici : « 3 à faire » sur chaque opération
  const [operationsLues, setOperationsLues] = useState(operationsInitiales)
  useEffect(() => surTachesModifiees(() => {
    listerOperationsClient(clientInitial.id).then(setOperationsLues).catch(() => undefined)
  }), [clientInitial.id])
  const operations = useMemo(() => trierOperationsClient(operationsLues), [operationsLues])

  /** Ce qui vient d'être enregistré : reporté à l'écran, le fil relu, et le statut affiché s'il a pu changer. */
  const onEnregistre = useCallback((m: Partial<Client>) => {
    setClient((c) => ({ ...c, ...m }))
    setVersionFil((v) => v + 1)
    if (m.nom) onTitre?.(m.nom)
    if (m.chargeId !== undefined) void relireDocuments()   // le chargé voit les pièces confidentielles
    if (m.statut) statutAfficheDe(clientInitial.id).then((s) => setStatutAffiche(s ?? m.statut!)).catch(() => setStatutAffiche(m.statut!))
  }, [clientInitial.id, onTitre, relireDocuments])

  const peutModifier = peutModifierClient(client.chargeId, moi, comptes, intervient)
  const peutReattribuer = peutReattribuerClient(client.chargeId, moi, comptes)
  const lectureSeule = !peutModifier
  if (lectureSeule && panneau) setPanneau(null)
  const charge = comptes.find((c) => c.id === client.chargeId) ?? null
  const sansCharge = sansChargeActif(client.chargeId, comptes)

  const ajouterPartenaire = useCallback((p: Partenaire) =>
    setPartenaires((liste) => [...liste, p].sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' }))), [])

  // ─── Fiches d'analyse : actions explicites, puis relecture ──────────────────

  const agirSurFiches = async (action: () => Promise<unknown>): Promise<boolean> => {
    setErreur(null)
    try {
      await action()
      const [liees, libres, retenues] = await Promise.all([
        listerFichesClient(client.id), moi?.actif ? listerMesFichesLibres(moi.id) : Promise.resolve([]), fichesRetenues(client.id),
      ])
      setFiches({ liees, libres, retenues })
      setVersionFil((v) => v + 1)
      return true
    } catch (err) {
      setErreur(messageErreurOperation(err))
      return false
    }
  }
  const lier = async (ficheId: string) => {
    const premiere = fiches.liees.length === 0
    const ok = await agirSurFiches(() => lierFiche(ficheId, client.id))
    if (ok && premiere && client.statut === 'libre' && peutModifier) setProposerSousProposition(true)
    return ok
  }

  const marquerComplet = async () => {
    setErreur(null)
    setCompletion(true)
    try {
      await modifierClient(client.id, { aCompleter: false })
      onEnregistre({ aCompleter: false })
    } catch (err) {
      setErreur(messageErreurClient(err))
    } finally {
      setCompletion(false)
    }
  }

  // ─── Fil ────────────────────────────────────────────────────────────────────

  const ctx = useMemo<ContexteFil>(() => ({
    nomCompte: (id) => comptes.find((c) => c.id === id)?.nom ?? null,
    nomPartenaire: (id) => partenaires.find((p) => p.id === id)?.nom ?? null,
    nomVille: (id) => villes.find((v) => v.id === id)?.nom ?? null,
    nomFiche: (id) => fiches.liees.find((f) => f.id === id)?.nom ?? null,
    nomClient: (id) => (id === client.id ? client.nom : null),
    document: (id) => documents?.find((d) => d.id === id) ?? null,
    mail: (id) => { const m = mails.find((x) => x.id === id); return m ? { ...m, a: destinatairesLisibles(m.destinataires, client.personnes) } : null },
  }), [comptes, partenaires, villes, fiches.liees, client.id, client.nom, client.personnes, documents, mails])
  const nomOperation = useCallback((id: string) => operations.find((o) => o.id === id)?.adresse ?? null, [operations])
  const nomDossier = useCallback((id: string | null) => {
    const adresse = id && nomOperation(id)
    return adresse ? `${adresse} · ${client.nom}` : client.nom
  }, [nomOperation, client.nom])
  // Fermer la tâche d'un lien le retire de l'adresse : la page rechargée ne la rouvre pas
  const ouvrirTache = (id: string | null) => {
    setTacheOuverte(id)
    if (!id && tacheCiblee) window.history.replaceState(null, '', `/clients/${client.id}`)
  }

  // ─── Éditeurs ouverts par l'en-tête, le bandeau et la liste de ce qui manque ─

  const dossier = { clientId: client.id, operationId: null, nom: client.nom }
  const commun = { client, onEnregistre }
  const saisies: Record<ManqueClient, () => ReactNode> = {
    personne: () => <EditeurNouvellePersonne {...commun} />,
    telephone: () => <EditeurPersonne {...commun} personne={client.personnes[0]} contact={false} />,
    mail: () => <EditeurPersonne {...commun} personne={client.personnes[0]} contact={false} />,
    charge: () => <EditeurCharge {...commun} moi={moi} comptes={comptes} peutReattribuer={peutReattribuer} />,
    origine: () => <EditeurOrigine {...commun} partenaires={partenaires} onPartenaireCree={ajouterPartenaire} parrains={parrains} />,
    budget: () => <EditeurCriteres {...commun} villes={villes} parties={['budget']} />,
    exploitations: () => <EditeurCriteres {...commun} villes={villes} parties={['exploitations']} />,
    villes: () => <EditeurCriteres {...commun} villes={villes} parties={['villes']} />,
    signature: () => <EditeurSignature {...commun} />,
  }
  const manques = client.aCompleter ? manquesClient(client, { statut: statutAffiche, sansCharge }) : []
  // Une saisie ouverte reste dans la liste jusqu'à sa fermeture, même une fois enregistrée
  const { gardee, suivre } = useSaisieGardee<ManqueClient>()
  const demandes = (Object.keys(LIBELLES_MANQUE) as ManqueClient[]).filter((m) => manques.includes(m) || gardee(m))

  const appel = personneAAppeler(client.personnes)
  const autresAppels = client.personnes.filter((p) => p.telephone && p.id !== appel?.id)
  const liensMail = liensEcrire(client.personnes.map((p) => p.email ?? ''), '')
  const resume = resumeOperations(operations)
  const cherche = rechercheClient(client, villes)
  const apporteur = apporteurDuClient(client, partenaires, parrains)

  // Depuis Studio si l'envoi est allumé et que je peux modifier le client ; sinon dans Outlook, comme avant
  const mail: Pick<AmorceMail, 'client' | 'onClient'> | undefined = ouvrirMail && peutModifier ? { client: { id: client.id, nom: client.nom }, onClient: onEnregistre } : undefined
  const boutonMail = (icone: boolean) => {
    const classe = `cs-btn shrink-0 ${icone ? 'w-[52px] px-0' : ''}`
    const contenu = <><MailIcon size={icone ? 19 : 15} strokeWidth={2} aria-hidden="true" />{!icone && 'Mail'}</>
    if (mail && ouvrirMail) return <button type="button" aria-haspopup="dialog" className={classe} aria-label={`Écrire un mail à ${client.nom}`} onClick={() => ouvrirMail(mail)}>{contenu}</button>
    return liensMail && <a href={liensMail.mailto} className={classe} aria-label={`Écrire un mail à ${client.nom}`}>{contenu}</a>
  }
  const menu = (
    <MenuActions libelle="Autres actions">
      {autresAppels.map((p) => (
        <LienMenu key={p.id} icone={PhoneIcon} href={lienTel(p.telephone!)} detail={afficherTelephone(p.telephone!)}>Appeler {nomPersonne(p) || 'l’autre personne'}</LienMenu>
      ))}
      {liensMail && <LienMenu icone={MailIcon} href={liensMail.outlook} externe>Écrire depuis Outlook sur le web</LienMenu>}
      {(autresAppels.length > 0 || liensMail) && (peutModifier || moi?.actif) && <SeparateurMenu />}
      {ouvrirNouvelleTache && <ElementMenu icone={ListTodoIcon} onChoisir={() => ouvrirNouvelleTache({ dossier })}>Nouvelle tâche</ElementMenu>}
      {peutModifier && <LienMenu icone={HousePlusIcon} href={`/operations/nouvelle?client=${client.id}`}>Nouvelle opération</LienMenu>}
      {moi?.actif && <LienMenu icone={FilePlusIcon} href={`/projets/nouveau?client=${client.id}`}>Nouvelle fiche d’analyse</LienMenu>}
      {peutModifier && <ElementMenu icone={FolderPenIcon} onChoisir={() => setPanneau('dossier')}>Modifier le dossier</ElementMenu>}
    </MenuActions>
  )

  // Dossier repris sans fiche client : ce qui manque, à remplir d'un clic. Au-dessus du bandeau ; sur téléphone, en
  // tête de l'onglet Infos, pour laisser la place aux opérations et au fil
  const aCompleter = client.aCompleter && !lectureSeule && (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border px-4 py-2 pointer-coarse:gap-y-1 pointer-coarse:py-1" style={{ backgroundColor: 'var(--cs-gold-wash)', borderColor: '#E9D9BC' }} role="group" aria-label="Dossier à compléter">
      <span className="text-[13px] font-bold" style={{ color: 'var(--cs-gold-deep)' }}>{demandes.length > 0 ? 'Il manque :' : 'Rien ne manque : le dossier est complet.'}</span>
      {demandes.map((m) => (
        <Ajouter key={m} libelle={LIBELLES_MANQUE[m]} largeur={m === 'villes' || m === 'origine' ? 480 : 420} contenu={saisies[m]} onOuvert={suivre(m)} className="!text-[var(--cs-gold-deep)] hover:!bg-[#EFE2C8]" />
      ))}
      <button type="button" className="cs-ajout !text-[var(--cs-navy)] hover:!bg-[#EFE2C8] disabled:opacity-60 sm:ml-auto" disabled={completion} onClick={marquerComplet}>
        <CheckIcon size={15} strokeWidth={2.4} aria-hidden="true" />
        {completion ? 'Enregistrement…' : 'Marquer comme complété'}
      </button>
    </div>
  )

  return (
    <div className={`${LARGEUR_FICHE} pb-16 pt-4 sm:pt-8`}>
      <EnTeteFiche
        retour={{ href: '/clients', libelle: 'Clients' }}
        titre={<ChampModifiable carte crayon libelle="Nom affiché" lectureSeule={lectureSeule} largeur={420} valeur={<Nom>{client.nom}</Nom>} contenu={() => <EditeurNom {...commun} />} />}
        infos={(
          <>
            <ChampModifiable
              carte libelle="Statut" lectureSeule={lectureSeule} largeur={360} valeur={<PastilleStatut statut={statutAffiche} />}
              contenu={() => <EditeurStatut {...commun} statutAffiche={statutAffiche} />}
            />
            {client.typeClient !== 'particulier' && (
              <ChampModifiable carte libelle="Type de client" lectureSeule={lectureSeule} largeur={340} valeur={LIBELLES_TYPE_CLIENT[client.typeClient]} contenu={() => <EditeurTypeClient {...commun} />} />
            )}
            <ChampModifiable
              carte libelleVisible libelle="Chargé" lectureSeule={lectureSeule} largeur={400} contenu={saisies.charge}
              valeur={sansCharge
                ? <span className="font-semibold" style={{ color: 'var(--cs-gold-ink)' }}>Sans chargé</span>
                : <>Chargé : <span className="font-semibold" style={{ color: 'var(--cs-navy)' }}>{charge && (charge.id === moi?.id ? 'vous' : nomMention(charge, comptes))}</span></>}
            />
            {client.dateSignature && (
              <span className="max-sm:hidden">
                <ChampModifiable carte libelleVisible libelle="Date de signature" lectureSeule={lectureSeule} largeur={300} valeur={`Client depuis le ${dateLongue(client.dateSignature)}`} contenu={saisies.signature} />
              </span>
            )}
          </>
        )}
        actions={(
          <>
            {appel && <BoutonAppel personne={appel} numero />}
            <BoutonWhatsapp personne={appel} />
            {boutonMail(false)}
            {menu}
          </>
        )}
        menu={menu}
      />

      {/* Sur téléphone, joindre le client en un appui */}
      <div className="mt-3 flex gap-2 empty:hidden sm:hidden">
        {appel && <BoutonAppel personne={appel} numero className="min-w-0 flex-1 !text-[14.5px]" />}
        <BoutonWhatsapp personne={appel} icone className="w-[52px]" />
        {boutonMail(true)}
      </div>

      <div className="mt-4 space-y-3 empty:hidden">
        {cree && <Alerte ton="succes">Client créé. Un clic sur une info la complète : critères, notes, autres personnes. Tout s’enregistre au fil de la saisie.</Alerte>}
        {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
        <MailsIncertains mails={mails} moi={moi?.id ?? null} onTranche={() => void relireMails()} />
        {lectureSeule && (
          <Alerte ton="attention">
            {moi && !moi.actif
              ? 'Lecture seule : votre compte n’est pas activé.'
              : `Lecture seule : seuls ${charge ? `son chargé (${charge.nom})` : 'son chargé'}, les intervenants de ses opérations et les admins modifient ce client.`}
          </Alerte>
        )}
        {aCompleter && <div className="max-sm:hidden">{aCompleter}</div>}
      </div>

      <div className="cs-card mt-5 overflow-hidden max-sm:hidden">
        <Bandeau entier>
          <CelluleBandeau libelle="Opérations" valeur={resume.valeur} detail={resume.detail ?? undefined} lectureSeule />
          <CelluleBandeau libelle="Budget" valeur={client.budget !== null ? euros(client.budget) : null} lectureSeule={lectureSeule} largeur={320} contenu={saisies.budget} />
          <CelluleBandeau
            libelle="Cherche" lectureSeule={lectureSeule} largeur={480} nom="Ce que le client cherche"
            valeur={cherche.exploitations ?? cherche.villes} detail={cherche.exploitations && cherche.villes ? cherche.ou : undefined}
            contenu={() => <EditeurCriteres {...commun} villes={villes} parties={['exploitations', 'villes']} />}
          />
          <CelluleBandeau
            libelle="Origine" lectureSeule={lectureSeule} largeur={480} ajout="À préciser"
            valeur={client.origine === 'inconnue' ? null : LIBELLES_ORIGINE[client.origine]} detail={client.originePrecision?.trim() || undefined} contenu={saisies.origine}
            complement={apporteur && <Link href={apporteur.href} className="text-[13px] font-semibold text-[var(--cs-navy)] hover:underline underline-offset-2">{apporteur.nom}</Link>}
          />
        </Bandeau>
      </div>

      <OperationsClient operations={operations} clientId={client.id} peutCreer={peutModifier} className="mt-4 sm:mt-5 fiche:hidden" />

      <div className="mt-3 sm:mt-5">
        <OngletsFiche onglets={ONGLETS} actif={onglet} onChange={choisirOnglet} libelle="Contenu de la fiche" documents={nomsDocuments.length} aCompleter={lectureSeule ? 0 : manques.length} />
      </div>
      <CorpsFiche
        onglet={onglet}
        fil={(
          <>
            <OperationsClient operations={operations} clientId={client.id} peutCreer={peutModifier} className="max-fiche:hidden" />
            {taches.length > 0 && (
              <TachesOperation
                taches={taches} etape={null} moi={moi} comptes={comptes} peutModifier={peutModifier} dossier={dossier} nomsDocuments={nomsDocuments}
                onEcrites={remplacerTaches} onRelire={() => void relireTaches()} ouverte={tacheOuverte} onOuverte={ouvrirTache}
                onVoirCommentaire={(id) => setCommentaire({ id })} mail={mail}
              />
            )}
            <FilActivite
              filtre={{ clientId: client.id }} clientId={client.id} nomDossier={nomDossier} initial={filInitial} version={versionFil} ctx={ctx}
              // Une seule opération : son nom à chaque ligne n'apprendrait rien, elle est juste au-dessus
              nomOperation={operations.length > 1 ? nomOperation : undefined}
              comptes={comptes} moi={moi} cible={commentaire} invite="Note d’appel ou commentaire"
            />
          </>
        )}
        documents={(
          <CarteDocuments
            documents={documents} dossier={dossier} moi={moi} comptes={comptes} peutModifier={peutModifier} operations={operations.map((o) => ({ id: o.id, adresse: o.adresse }))}
            onEcrit={remplacerDocument} onRelire={() => void relireDocuments()}
          />
        )}
        infos={(
          <>
            {aCompleter && <div className="mb-4 sm:hidden">{aCompleter}</div>}
            <InfosClient
              panneau={panneau} ouvrir={setPanneau}
              client={client} statutAffiche={statutAffiche} moi={moi} comptes={comptes} villes={villes} partenaires={partenaires} onPartenaireCree={ajouterPartenaire}
              parrains={parrains} fiches={fiches.liees} mesFiches={fiches.libres} retenues={fiches.retenues} lectureSeule={lectureSeule} peutReattribuer={peutReattribuer}
              onEnregistre={onEnregistre} onLierFiche={lier} onDelierFiche={(id) => agirSurFiches(() => delierFiche(id))} envois={envois}
              onEnvoyerFiche={mail && ouvrirMail ? (ficheId) => ouvrirMail({ ...mail, modele: 'proposition', ficheId }) : undefined}
              proposition={proposerSousProposition && (
                <Alerte ton="succes" className="my-2">
                  <span className="block">Première fiche liée : passer le client en Sous proposition ?</span>
                  <span className="mt-2 flex flex-wrap items-center gap-3">
                    <button
                      type="button" className="cs-btn !h-[34px]"
                      onClick={async () => {
                        try {
                          await modifierClient(client.id, { statut: 'sous_proposition' })
                          onEnregistre({ statut: 'sous_proposition' })
                          setProposerSousProposition(false)
                        } catch (err) {
                          setErreur(messageErreurClient(err))
                        }
                      }}
                    >
                      Passer en Sous proposition
                    </button>
                    <button type="button" className="cs-link text-[13px]" onClick={() => setProposerSousProposition(false)}>Non merci</button>
                  </span>
                </Alerte>
              )}
            />
          </>
        )}
      />
      <ZoneDepot dossier={dossier} noms={nomsDocuments} />
    </div>
  )
}
