'use client'

import { useState, type ReactNode } from 'react'
import { CalendarPlusIcon, ClockIcon } from 'lucide-react'
import { EditeurDate, EditeurMontants, EditeurMotif, type EnregistrerColonnes } from './editeurs'
import { ChampModifiable } from '@/components/suivi/edition'
import { Bandeau, CelluleBandeau } from '@/components/suivi/fiche'
import { datesDuBandeau, friseOperation, type PasFrise } from '@/lib/data/ficheOperation'
import { AJOUTER_DATE } from '@/lib/data/listeOperations'
import { LIBELLES_DATE, LIBELLES_MOTIF_ABANDON, type DateOperation, type Etape } from '@/lib/data/suivi'
import { joursEntre, prochaineEcheance, texteEcheance, type LigneTableau, type Operation } from '@/lib/supabase/operations'
import { aujourdhuiParis, dateLongue, jourEtMois } from '@/lib/utils/dates'
import { euros } from '@/lib/utils/format'

// Où en est l'opération (fiche, lot 2 de la reprise de l'interface) : la frise des étapes avec leurs dates, puis la
// prochaine échéance, la date suivante, le prix et les travaux. Une date ou un montant se modifie d'un clic ; ce qui
// manque est proposé en or. Sur téléphone : une barre de progression, l'échéance avec son bouton, et c'est tout, le
// reste est dans l'onglet Infos.

interface Props {
  operation: Operation
  /** L'opération vue comme une ligne des listes : mêmes règles d'échéance partout. */
  ligne: LigneTableau
  lectureSeule: boolean
  enregistrer: EnregistrerColonnes
  /** Ouvre « Financement obtenu » ; absent quand il n'y a pas de prêt à attendre. */
  onFinancement?: () => void
}

const PREVU: Record<Etape, string> = {
  sous_offre: '', offre_validee: 'prévue le', compromis: 'prévu le', acte_authentique: 'prévu le', travaux: 'prévus le', decoration: 'prévue le', terminee: 'prévue le',
}

/** « 12 juin », « depuis le 15 octobre », « prévue le 16 janvier 2027 » ; null sans date. */
function texteDuPas(p: PasFrise, vive: boolean): string | null {
  if (p.etape === 'sous_offre') return vive ? 'en attente de réponse' : null
  if (!p.date) return null
  const date = jourEtMois(p.date, true)
  if (p.etat === 'avenir') return `${PREVU[p.etape]} ${date}`
  return p.etat === 'ici' && vive ? `depuis le ${date}` : date
}

const PHRASES_ECHEANCE: Partial<Record<DateOperation, string>> = {
  date_compromis_prevue: 'Prévu le',
  date_limite_pret: 'À obtenir avant le',
  date_acte_prevue: 'Prévu le',
  date_debut_travaux: 'Prévu le',
  date_fin_travaux_prevue: 'Prévue le',
  date_livraison_prevue: 'Prévue le',
}

export default function AvancementOperation({ operation: o, ligne, lectureSeule, enregistrer, onFinancement }: Props) {
  const pas = friseOperation(o)
  const vive = o.statut === 'en_cours'
  const actuelle = prochaineEcheance(ligne)
  const aujourdhui = { echeance: actuelle, ...datesDuBandeau(o, actuelle?.cle ?? null, !!actuelle) }
  // Figé pendant une saisie : la date qu'on tape peut devenir la prochaine échéance, et les deux dates du bandeau
  // changeraient de place sous la fenêtre ouverte (elle écrirait alors dans l'autre)
  const [fige, setFige] = useState<typeof aujourdhui | null>(null)
  const { echeance, premiere, seconde } = fige ?? aujourdhui
  const onOuvert = (ouvert: boolean) => setFige(ouvert ? { echeance, premiere, seconde } : null)
  const editeurDate = (cle: DateOperation) => {
    const saisie = () => <EditeurDate cle={cle} valeur={o.dates[cle]} enregistrer={enregistrer} />
    return saisie
  }
  const commun = { pas, vive, echeance, premiere, lectureSeule, editeurDate, onFinancement, onOuvert }

  return (
    <>
      <SurTelephone {...commun} operation={o} enregistrer={enregistrer} />
      <div className="cs-card max-sm:hidden">
        <Frise {...commun} terminee={o.statut === 'terminee'} />
        <Bandeau>
          <CellulePrincipale {...commun} operation={o} enregistrer={enregistrer} />
          {seconde && (
            <CelluleBandeau
              libelle={LIBELLES_DATE[seconde]} lectureSeule={lectureSeule} largeur={300} ajout="Ajouter la date"
              valeur={o.dates[seconde] ? jourEtMois(o.dates[seconde]) : null}
              detail={o.dates[seconde] ? dansCombien(o.dates[seconde]) : undefined}
              contenu={editeurDate(seconde)} onOuvert={onOuvert}
            />
          )}
          <CelluleBandeau
            libelle="Prix d’achat" lectureSeule={lectureSeule} largeur={400} nom="Prix"
            valeur={o.montants.prix_achat !== null ? euros(o.montants.prix_achat) : null}
            detail={detailPrix(o)}
            contenu={() => (
              <EditeurMontants
                titre="Prix" montants={o.montants} enregistrer={enregistrer}
                champs={['prix_achat', 'prix_affiche', ...(o.nature === 'marchand' ? ['prix_revente' as const] : [])]}
              />
            )}
          />
          <CelluleBandeau
            libelle="Travaux" lectureSeule={lectureSeule} largeur={400} nom="Budgets"
            valeur={o.montants.budget_travaux !== null ? euros(o.montants.budget_travaux) : null}
            detail={o.montants.budget_decoration ? `${o.montants.budget_travaux !== null ? '+ ' : ''}${euros(o.montants.budget_decoration)} de déco` : undefined}
            contenu={() => <EditeurMontants titre="Budgets" champs={['budget_travaux', 'budget_decoration']} montants={o.montants} enregistrer={enregistrer} />}
          />
        </Bandeau>
      </div>
    </>
  )
}

function dansCombien(date: string): string {
  const n = joursEntre(aujourdhuiParis(), date)
  return n === 0 ? 'aujourd’hui' : n === 1 ? 'demain' : n > 0 ? `dans ${n}\u00a0j` : `retard de ${-n}\u00a0j`
}

function detailPrix(o: Operation): string | undefined {
  const { prix_affiche: affiche, prix_achat: achat, prix_revente: revente } = o.montants
  if (revente !== null) return `revendu ${euros(revente)}`
  if (affiche === null) return undefined
  return affiche === achat ? 'au prix affiché' : `affiché ${euros(affiche)}`
}

type Commun = {
  pas: PasFrise[]
  vive: boolean
  echeance: ReturnType<typeof prochaineEcheance>
  premiere: DateOperation | null
  lectureSeule: boolean
  editeurDate: (cle: DateOperation) => () => ReactNode
  onFinancement?: () => void
  onOuvert: (ouvert: boolean) => void
}

// ─── Frise ────────────────────────────────────────────────────────────────────

function Frise({ pas, vive, terminee, lectureSeule, editeurDate }: Commun & { terminee: boolean }) {
  return (
    <ol className="cs-frise" data-arret={!vive && !terminee ? '' : undefined} data-termine={terminee ? '' : undefined} aria-label="Étapes de l’opération">
      {pas.map((p) => {
        const texte = texteDuPas(p, vive)
        const date = <span className="font-medium" style={{ color: 'var(--cs-mist)' }}>{texte ?? 'sans date'}</span>
        return (
          <li key={p.etape} data-etat={p.etat} aria-current={p.etat === 'ici' ? 'step' : undefined}>
            <span className="block">{p.libelle}</span>
            {p.etat === 'avenir' || !p.cle || lectureSeule
              ? texte && date
              : <ChampModifiable fiche libelle={LIBELLES_DATE[p.cle]} largeur={300} valeur={date} contenu={editeurDate(p.cle)} />}
          </li>
        )
      })}
    </ol>
  )
}

// ─── Première cellule du bandeau : ce qui presse ──────────────────────────────

const LienFinancement = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="cs-ajout" onClick={onClick}>Financement obtenu</button>
)

function CellulePrincipale({ operation: o, enregistrer, echeance: e, premiere, lectureSeule, editeurDate, onFinancement, onOuvert }: Commun & Pick<Props, 'operation' | 'enregistrer'>) {
  if (o.statut === 'terminee') {
    return <CelluleBandeau libelle="Terminée le" valeur={o.dateCloture ? dateLongue(o.dateCloture) : 'Sans date'} lectureSeule />
  }
  if (o.statut === 'abandonnee') {
    return (
      <CelluleBandeau
        libelle={o.dateCloture ? `Abandonnée le ${jourEtMois(o.dateCloture)}` : 'Abandonnée'} nom="Motif d’abandon" largeur={380} lectureSeule={lectureSeule}
        valeur={o.motifAbandon ? LIBELLES_MOTIF_ABANDON[o.motifAbandon] : 'Sans motif'}
        contenu={() => <EditeurMotif motif={o.motifAbandon} enregistrer={enregistrer} />}
      />
    )
  }
  if (e) {
    return (
      <CelluleBandeau
        libelle="Prochaine échéance" valeur={texteEcheance(e)} alerte={e.alerte} lectureSeule={lectureSeule || !e.cle} largeur={300}
        nom={e.cle ? LIBELLES_DATE[e.cle] : undefined}
        detail={(
          <>
            {(e.cle && PHRASES_ECHEANCE[e.cle]) ?? 'Le'} {jourEtMois(e.date)}
            {!lectureSeule && e.cle && <> · <span className="font-semibold" style={{ color: 'var(--cs-gold-ink)' }}>changer la date</span></>}
          </>
        )}
        contenu={e.cle ? editeurDate(e.cle) : undefined} onOuvert={onOuvert}
        complement={e.cle === 'date_limite_pret' && onFinancement && !lectureSeule ? <LienFinancement onClick={onFinancement} /> : undefined}
      />
    )
  }
  if (premiere) {
    return (
      <CelluleBandeau
        libelle="Prochaine échéance" valeur={null} ajout={AJOUTER_DATE[premiere] ?? LIBELLES_DATE[premiere]} nom={LIBELLES_DATE[premiere]} largeur={300}
        lectureSeule={lectureSeule} contenu={editeurDate(premiere)} onOuvert={onOuvert} detail={lectureSeule ? undefined : 'Pour situer le dossier dans la liste et le Gantt.'}
      />
    )
  }
  return <CelluleBandeau libelle="Prochaine échéance" valeur="Offre en attente" detail="Les dates viendront avec l’offre validée." lectureSeule />
}

// ─── Téléphone ────────────────────────────────────────────────────────────────

function SurTelephone({ operation: o, pas, vive, echeance: e, premiere, lectureSeule, editeurDate, onFinancement, onOuvert }: Commun & Pick<Props, 'operation' | 'enregistrer'>) {
  const terminee = o.statut === 'terminee'
  const rang = pas.findIndex((p) => p.etat === 'ici')
  const ici = rang >= 0 ? pas[rang] : null
  const texte = terminee
    ? `Terminée${o.dateCloture ? ` le ${dateLongue(o.dateCloture)}` : ''}`
    : o.statut === 'abandonnee'
      ? `Abandonnée${o.dateCloture ? ` le ${jourEtMois(o.dateCloture)}` : ''}${o.motifAbandon ? ` : ${LIBELLES_MOTIF_ABANDON[o.motifAbandon].toLowerCase()}` : ''}`
      : ici ? [ici.libelle, texteDuPas(ici, vive)].filter(Boolean).join(', ') : ''
  const pret = e?.cle === 'date_limite_pret'

  return (
    <div className="sm:hidden">
      <div className="flex gap-1" aria-hidden="true">
        {pas.map((p) => (
          <span
            key={p.etape} className="h-[5px] flex-1 rounded-full"
            style={{ backgroundColor: p.etat === 'fait' ? (terminee ? 'var(--cs-pos)' : 'var(--cs-navy)') : p.etat === 'ici' ? (vive ? 'var(--cs-gold)' : '#8B877E') : 'var(--cs-line)' }}
          />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between gap-3 text-[13.5px] font-semibold leading-snug" style={{ color: 'var(--cs-navy)' }}>
        <span>{texte}</span>
        {ici && o.etape !== 'sous_offre' && vive && <span className="shrink-0" style={{ color: 'var(--cs-mist)' }}>étape {rang + 1} sur {pas.length}</span>}
      </div>

      {e && (
        <div
          className="mt-3 flex items-center gap-2.5 rounded-[14px] border px-3.5 py-2.5"
          style={e.alerte ? { backgroundColor: 'var(--cs-neg-wash)', borderColor: '#EBC3BC' } : { backgroundColor: '#fff', borderColor: 'var(--cs-line)' }}
        >
          <ClockIcon size={18} strokeWidth={2.1} className="shrink-0" style={{ color: e.alerte ? 'var(--cs-neg)' : 'var(--cs-navy)' }} aria-hidden="true" />
          <p className="min-w-0 flex-1 text-[14px] font-bold leading-snug" style={{ color: e.alerte ? 'var(--cs-neg)' : 'var(--cs-navy)' }}>
            {texteEcheance(e)}
            <span className="block text-[13px] font-medium" style={{ color: 'var(--cs-ink)' }}>{(e.cle && PHRASES_ECHEANCE[e.cle]) ?? 'Le'} {jourEtMois(e.date)}</span>
          </p>
          {!lectureSeule && pret && onFinancement && <button type="button" className="cs-btn shrink-0" onClick={onFinancement}>Prêt obtenu</button>}
          {!lectureSeule && e.cle && !pret && (
            <ChampModifiable
              fiche libelleVisible apparence="cs-btn shrink-0" libelle={LIBELLES_DATE[e.cle]} contenu={editeurDate(e.cle)} onOuvert={onOuvert}
              valeur={<>Changer<span className="sr-only"> la date : {LIBELLES_DATE[e.cle]}</span></>}
            />
          )}
        </div>
      )}
      {!e && premiere && !lectureSeule && (
        <ChampModifiable
          fiche libelleVisible libelle={LIBELLES_DATE[premiere]} contenu={editeurDate(premiere)} onOuvert={onOuvert}
          apparence="mt-3 flex min-h-12 w-full items-center gap-2.5 rounded-[14px] border border-[var(--cs-line)] bg-white px-3.5 py-2.5 text-left text-[14px] font-semibold text-[var(--cs-gold-ink)]"
          valeur={(
            <>
              <CalendarPlusIcon size={18} strokeWidth={2} className="shrink-0" aria-hidden="true" />
              <span>Ajouter : {(AJOUTER_DATE[premiere] ?? LIBELLES_DATE[premiere]).toLowerCase()}</span>
            </>
          )}
        />
      )}
    </div>
  )
}
