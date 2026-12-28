'use client'

import { useMemo, useState } from 'react'
import { Feuille, FeuilleContenu, FeuilleFermer } from '@/components/ui/feuille'
import ChoixClient from '@/components/clients/ChoixClient'
import { useGarderFiche } from '@/components/documents/AjoutDocuments'
import { CaseExpliquee } from '@/components/ui/case-expliquee'
import { Alerte, Champ, GroupePuces, Puce, SaisieMontant } from '@/components/clients/champs'
import {
  ETAPES, LIBELLES_DATE, LIBELLES_ETAPE, LIBELLES_MOTIF_ABANDON, MOTIFS_ABANDON_SAISIS, etapeSuivante, jalon, rangEtape,
  type DateOperation, type Etape, type MotifAbandon,
} from '@/lib/data/suivi'
import { LIMITES_OPERATION, type ColonnesOperation, type Operation } from '@/lib/supabase/operations'
import { aujourdhuiParis } from '@/lib/utils/dates'

// Feuilles d'action d'une opération (spécification v2, section 3) : changement
// d'étape avec ses jalons, « Financement obtenu », abandon avec motif, et la
// question posée quand le dernier dossier d'un client se termine. Chaque feuille
// rend la main à la page, qui écrit et relit l'opération.

type Envoi = () => Promise<boolean>

/** Bouton d'envoi d'une feuille : désactivé pendant l'écriture. */
function BoutonEnvoi({ envoyer, desactive, children }: { envoyer: Envoi; desactive?: boolean; children: React.ReactNode }) {
  const [envoi, setEnvoi] = useState(false)
  return (
    <button
      type="button"
      className="cs-btn cs-btn-primary cs-btn-lg px-5"
      disabled={desactive || envoi}
      onClick={async () => {
        setEnvoi(true)
        try { await envoyer() } finally { setEnvoi(false) }
      }}
    >
      {envoi ? 'Enregistrement…' : children}
    </button>
  )
}

function SaisieDate({ id, valeur, onChange }: { id: string; valeur: string; onChange: (v: string) => void }) {
  return <input id={id} type="date" value={valeur} onChange={(e) => onChange(e.target.value)} className="cs-input" />
}

// ─── Changement d'étape ───────────────────────────────────────────────────────

/**
 * « Passer à : Compromis » : la date de l'événement est obligatoire, préremplie
 * à aujourd'hui ; les dates prévues sont proposées, facultatives. On avance
 * librement, étapes sautées comprises ; reculer demande une confirmation et ne
 * crée ni ne supprime rien.
 */
export function FeuilleEtape({ ouverte, onOuverte, operation, cibleInitiale, onValider }: {
  ouverte: boolean
  onOuverte: (o: boolean) => void
  operation: Operation
  cibleInitiale: Etape | null
  onValider: (etape: Etape, complement: ColonnesOperation) => Promise<boolean>
}) {
  return (
    <Feuille open={ouverte} onOpenChange={onOuverte}>
      {ouverte && (
        <ContenuEtape
          key={`${operation.id}:${operation.etape}:${cibleInitiale}`}
          operation={operation} cibleInitiale={cibleInitiale ?? etapeSuivante(operation.etape) ?? operation.etape} onValider={onValider}
        />
      )}
    </Feuille>
  )
}

function ContenuEtape({ operation, cibleInitiale, onValider }: {
  operation: Operation
  cibleInitiale: Etape
  onValider: (etape: Etape, complement: ColonnesOperation) => Promise<boolean>
}) {
  const [cible, setCible] = useState<Etape>(cibleInitiale)
  const [dates, setDates] = useState<Partial<Record<DateOperation, string>>>({})
  const [comptant, setComptant] = useState(operation.financementMode === 'comptant')
  const [prixRevente, setPrixRevente] = useState<number | ''>(operation.montants.prix_revente ?? '')
  const recul = rangEtape(cible) < rangEtape(operation.etape)
  const { evenement, prevues } = jalon(cible, operation.nature)
  // Le compromis est signé sur ces chiffres : la fiche se garde telle qu'elle est (spécification, section 5)
  const garderFiche = useGarderFiche()
  const [garder, setGarder] = useState(true)
  const ficheAGarder = !!garderFiche && !!operation.ficheId && rangEtape(operation.etape) < rangEtape('compromis') && rangEtape(cible) >= rangEtape('compromis')
  const prevuesAffichees = prevues.filter((d) => !(cible === 'compromis' && comptant && d === 'date_limite_pret'))

  // Valeur affichée : la saisie, sinon ce qui est en base, sinon aujourd'hui pour la date de l'événement
  const valeur = (d: DateOperation) => dates[d] ?? operation.dates[d] ?? (d === evenement && !recul ? aujourdhuiParis() : '')
  const dateEvenement = evenement ? valeur(evenement) : ''
  const manqueDate = !recul && !!evenement && !dateEvenement
  const reventeInvalide = prixRevente !== '' && (prixRevente < 0 || prixRevente > LIMITES_OPERATION.montantMax)

  const envoyer = async () => {
    const complement: ColonnesOperation = {}
    if (!recul) {
      if (evenement) complement[evenement] = dateEvenement
      for (const d of prevuesAffichees) complement[d] = valeur(d) || null
      if (cible === 'compromis') {
        if (comptant) {
          complement.financement_mode = 'comptant'
          complement.date_limite_pret = null
        } else if (operation.financementMode === 'comptant') {
          complement.financement_mode = null
        }
      }
      if (cible === 'terminee' && operation.nature === 'marchand') complement.prix_revente = prixRevente === '' ? null : prixRevente
    }
    const ok = await onValider(cible, complement)
    if (ok && ficheAGarder && garder) garderFiche(operation.id)
    return ok
  }

  return (
    <FeuilleContenu
      titre={recul ? `Revenir à : ${LIBELLES_ETAPE[cible]}` : `Passer à : ${LIBELLES_ETAPE[cible]}`}
      description={`Étape actuelle : ${LIBELLES_ETAPE[operation.etape]}`}
      pied={(
        <>
          <FeuilleFermer className="cs-btn cs-btn-lg px-5">Annuler</FeuilleFermer>
          <BoutonEnvoi envoyer={envoyer} desactive={manqueDate || reventeInvalide || cible === operation.etape}>
            {recul ? `Revenir à ${LIBELLES_ETAPE[cible]}` : `Passer à ${LIBELLES_ETAPE[cible]}`}
          </BoutonEnvoi>
        </>
      )}
    >
      <div className="space-y-5">
        <GroupePuces id="etape-cible" legende="Étape">
          {ETAPES.filter((e) => e !== operation.etape).map((e) => (
            <Puce key={e} actif={cible === e} onClick={() => setCible(e)}>{LIBELLES_ETAPE[e]}</Puce>
          ))}
        </GroupePuces>

        {recul ? (
          <Alerte ton="attention">
            Revenir à {LIBELLES_ETAPE[cible]} ne crée et ne supprime rien : les dates déjà saisies restent. Le fil garde la trace du retour.
          </Alerte>
        ) : (
          <>
            {cible === 'terminee' && (
              <Alerte ton="attention">
                {operation.nature === 'marchand'
                  ? 'Pour un achat-revente, Terminée veut dire revendu.'
                  : 'L’opération sera terminée : elle quitte le tableau des opérations en cours.'}
              </Alerte>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              {evenement && (
                <Champ id={`date-${evenement}`} label={LIBELLES_DATE[evenement]} requis erreur={manqueDate ? 'La date de l’étape est obligatoire.' : null}>
                  <SaisieDate id={`date-${evenement}`} valeur={dateEvenement} onChange={(v) => setDates({ ...dates, [evenement]: v })} />
                </Champ>
              )}
              {prevuesAffichees.map((d) => (
                <Champ key={d} id={`date-${d}`} label={LIBELLES_DATE[d]} aide={d === 'date_debut_travaux' ? 'Si elle est connue.' : 'Facultative.'}>
                  <SaisieDate id={`date-${d}`} valeur={valeur(d)} onChange={(v) => setDates({ ...dates, [d]: v })} />
                </Champ>
              ))}
              {cible === 'terminee' && operation.nature === 'marchand' && (
                <Champ id="prix-revente" label="Prix de revente" erreur={reventeInvalide ? 'Montant invalide.' : null}>
                  <SaisieMontant id="prix-revente" valeur={prixRevente} onChange={setPrixRevente} />
                </Champ>
              )}
            </div>
            {cible === 'compromis' && (
              <Puce actif={comptant} onClick={() => setComptant(!comptant)}>Achat comptant</Puce>
            )}
            {ficheAGarder && (
              <CaseExpliquee cochee={garder} titre="Garder la fiche d’analyse en PDF" onChange={() => setGarder((g) => !g)}>
                Rangée dans les documents : les chiffres montrés au client ne bougeront plus, même si la fiche change.
              </CaseExpliquee>
            )}
          </>
        )}
      </div>
    </FeuilleContenu>
  )
}

// ─── Financement obtenu ───────────────────────────────────────────────────────

/** Pose la date d'accord du prêt et, en option, son montant ; coupe les alertes de condition de prêt. */
export function FeuilleFinancement({ ouverte, onOuverte, operation, onValider }: {
  ouverte: boolean
  onOuverte: (o: boolean) => void
  operation: Operation
  onValider: (date: string, montant: number | null) => Promise<boolean>
}) {
  const [date, setDate] = useState(aujourdhuiParis())
  const [montant, setMontant] = useState<number | ''>(operation.montants.montant_pret ?? '')
  const montantInvalide = montant !== '' && (montant <= 0 || montant > LIMITES_OPERATION.montantMax)
  return (
    <Feuille open={ouverte} onOpenChange={onOuverte}>
      <FeuilleContenu
        titre="Financement obtenu"
        description="Date de l’accord de prêt et, si vous le connaissez, son montant."
        pied={(
          <>
            <FeuilleFermer className="cs-btn cs-btn-lg px-5">Annuler</FeuilleFermer>
            <BoutonEnvoi envoyer={() => onValider(date, montant === '' ? null : montant)} desactive={!date || montantInvalide}>
              Enregistrer l’accord
            </BoutonEnvoi>
          </>
        )}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Champ id="date-accord" label={LIBELLES_DATE.date_accord_pret} requis erreur={!date ? 'La date est obligatoire.' : null}>
            <SaisieDate id="date-accord" valeur={date} onChange={setDate} />
          </Champ>
          <Champ id="montant-pret" label="Montant du prêt" aide="Facultatif." erreur={montantInvalide ? 'Montant invalide.' : null}>
            <SaisieMontant id="montant-pret" valeur={montant} onChange={setMontant} />
          </Champ>
        </div>
      </FeuilleContenu>
    </Feuille>
  )
}

// ─── Abandon ──────────────────────────────────────────────────────────────────

export function FeuilleAbandon({ ouverte, onOuverte, onValider }: {
  ouverte: boolean
  onOuverte: (o: boolean) => void
  onValider: (motif: MotifAbandon) => Promise<boolean>
}) {
  const [motif, setMotif] = useState<MotifAbandon | null>(null)
  return (
    <Feuille open={ouverte} onOpenChange={onOuverte}>
      <FeuilleContenu
        titre="Abandonner l’opération"
        description="Elle reste consultable dans l’onglet Abandonnées, et peut être rouverte."
        pied={(
          <>
            <FeuilleFermer className="cs-btn cs-btn-lg px-5">Annuler</FeuilleFermer>
            <BoutonEnvoi envoyer={() => (motif ? onValider(motif) : Promise.resolve(false))} desactive={!motif}>
              Abandonner
            </BoutonEnvoi>
          </>
        )}
      >
        <GroupePuces id="motif-abandon" legende="Motif" requis>
          {MOTIFS_ABANDON_SAISIS.map((m) => (
            <Puce key={m} actif={motif === m} onClick={() => setMotif(m)}>{LIBELLES_MOTIF_ABANDON[m]}</Puce>
          ))}
        </GroupePuces>
      </FeuilleContenu>
    </Feuille>
  )
}

// ─── Fin du dernier dossier d'un client ───────────────────────────────────────

/**
 * Quand la dernière opération en cours d'un client se termine : « Le client
 * cherche-t-il un autre bien ? ». Oui : Libre, pour un prochain projet supp.
 * Non : Terminé. Aucun trigger ne réécrit un statut saisi.
 */
export function FeuilleFinDossier({ ouverte, onOuverte, nomClient, onChoisir }: {
  ouverte: boolean
  onOuverte: (o: boolean) => void
  nomClient: string
  onChoisir: (statut: 'libre' | 'termine') => Promise<boolean>
}) {
  return (
    <Feuille open={ouverte} onOpenChange={onOuverte}>
      <FeuilleContenu
        titre="Le client cherche-t-il un autre bien ?"
        description={`C’était la dernière opération en cours de ${nomClient}.`}
        pied={(
          <>
            <FeuilleFermer className="cs-btn cs-btn-lg px-5">Plus tard</FeuilleFermer>
            <BoutonEnvoi envoyer={() => onChoisir('termine')}>Non : Terminé</BoutonEnvoi>
            <BoutonEnvoi envoyer={() => onChoisir('libre')}>Oui : Libre</BoutonEnvoi>
          </>
        )}
      />
    </Feuille>
  )
}

// ─── Rattachement à un autre client (admins) ──────────────────────────────────

/**
 * Corrige le client d'une opération (admins seulement, la base le vérifie) : son
 * fil, ses tâches, ses documents et ses mails suivent (clés composites en
 * cascade). La fiche retenue, propre à l'ancien client, n'est plus retenue.
 */
export function FeuilleRattachement({ ouverte, onOuverte, clients, clientActuel, ficheRetenue, onValider }: {
  ouverte: boolean
  onOuverte: (o: boolean) => void
  clients: { id: string; nom: string }[] | null
  clientActuel: string
  ficheRetenue: boolean
  onValider: (clientId: string) => Promise<boolean>
}) {
  const [cible, setCible] = useState('')
  const proposes = useMemo(() => (clients ?? []).filter((c) => c.id !== clientActuel), [clients, clientActuel])
  return (
    <Feuille open={ouverte} onOpenChange={onOuverte}>
      <FeuilleContenu
        titre="Rattacher à un autre client"
        description="Réservé aux admins. Le fil, les tâches, les documents et les mails de l’opération suivent."
        pied={(
          <>
            <FeuilleFermer className="cs-btn cs-btn-lg px-5">Annuler</FeuilleFermer>
            <BoutonEnvoi envoyer={() => onValider(cible)} desactive={!cible}>Rattacher</BoutonEnvoi>
          </>
        )}
      >
        <div className="space-y-4">
          <Champ id="rattacher-client" label="Nouveau client" requis>
            <ChoixClient id="rattacher-client" valeur={cible} onChange={setCible} clients={proposes} desactive={!clients} />
          </Champ>
          {ficheRetenue && (
            <Alerte ton="attention">La fiche retenue appartient à l’ancien client : elle ne sera plus retenue. Retenez ensuite une fiche du nouveau client.</Alerte>
          )}
        </div>
      </FeuilleContenu>
    </Feuille>
  )
}
