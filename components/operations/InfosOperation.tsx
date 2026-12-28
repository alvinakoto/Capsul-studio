'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowUpRightIcon, FileDownIcon } from 'lucide-react'
import { GestionEquipe, GestionFiche, GestionPartenaires, resumeFiche } from './EquipeOperation'
import {
  EditeurAdresse, EditeurDate, EditeurLiens, EditeurModeFinancement, EditeurMontants, EditeurNature, EditeurProjetSupp, EditeurToutesDates,
  EditeurTypeBien, EditeurVille, LIENS_OPERATION, type EnregistrerColonnes,
} from './editeurs'
import { useGarderFiche } from '@/components/documents/AjoutDocuments'
import { SectionPanneau } from '@/components/suivi/edition'
import { BoutonAjout, BoutonSection, CarteInfos, LigneInfo, PanneauxInfos, SectionInfos, useSaisieGardee, type DefinitionPanneau } from '@/components/suivi/fiche'
import { Initiales } from '@/components/ui/initiales'
import { datesASuivre, datesDeLaColonne } from '@/lib/data/ficheOperation'
import { nomMention } from '@/lib/data/mentions'
import {
  LIBELLES_DATE, LIBELLES_EXPLOITATION, LIBELLES_MODE_FINANCEMENT, LIBELLES_NATURE, LIBELLES_ROLE_INTERVENANT, LIBELLES_ROLE_PARTENAIRE,
  DATES_OPERATION, ROLES_INTERVENANT, type DateOperation, type MontantOperation, type RoleIntervenant, type RolePartenaireOperation,
} from '@/lib/data/suivi'
import { libelleTypeBien } from '@/lib/data/typesBien'
import type { Ville } from '@/lib/data/villes'
import type { Compte } from '@/lib/supabase/charge'
import type { Partenaire } from '@/lib/supabase/partenaires'
import { prochaineEcheance, villeOperation, type FicheResume, type Intervenant, type LigneTableau, type Operation, type PartenaireOperation } from '@/lib/supabase/operations'
import { dateLongue } from '@/lib/utils/dates'
import { euros } from '@/lib/utils/format'

// Colonne des infos d'une opération (fiche, lot 2 de la reprise de l'interface) : ce qui est renseigné, en lecture.
// Un clic sur une ligne la modifie sur place, « Modifier » ouvre la section entière, ce qui manque s'ajoute en or. Le
// prix et les dates du bandeau n'y sont répétés que sur téléphone, où le bandeau ne s'affiche pas.

export interface Bareme {
  achat: number
  travaux: number
  total: number
  /** Montant saisi à la main sur la fiche (honoraires_override) : pas de décomposition. */
  force: boolean
}

interface Props {
  operation: Operation
  ligne: LigneTableau
  intervenants: Intervenant[]
  partenairesOperation: PartenaireOperation[]
  moi: Compte | null
  comptes: Compte[]
  villes: Ville[]
  partenaires: Partenaire[]
  fichesClient: FicheResume[]
  bareme: Bareme | null
  lectureSeule: boolean
  peutChangerReferent: boolean
  enregistrer: EnregistrerColonnes
  agir: (action: () => Promise<unknown>) => Promise<boolean>
  onFinancement?: () => void
  actions: {
    changerReferent: (chargeId: string) => Promise<unknown>
    rejoindre: () => Promise<unknown>
    ajouterIntervenant: (userId: string, role: Exclude<RoleIntervenant, 'charge'>) => Promise<unknown>
    retirerIntervenant: (userId: string) => Promise<unknown>
    ajouterPartenaire: (partenaireId: string, role: RolePartenaireOperation) => Promise<unknown>
    retirerPartenaire: (partenaireId: string, role: RolePartenaireOperation) => Promise<unknown>
    retenirFiche: (ficheId: string | null) => Promise<unknown>
  }
}

/** Sections qui s'ouvrent en entier dans un panneau. */
type Panneau = 'prix' | 'dates' | 'equipe' | 'financement' | 'bien' | 'partenaires' | 'fiche' | 'liens'
type PropsSection = Props & { ouvrir: (p: Panneau) => void }

export default function InfosOperation(props: Props) {
  const [panneau, setPanneau] = useState<Panneau | null>(null)
  // Opération quittée depuis son propre panneau d'équipe : plus rien n'est modifiable, il se referme
  if (props.lectureSeule && panneau) setPanneau(null)
  const section: PropsSection = { ...props, ouvrir: setPanneau }
  return (
    <>
      <CarteInfos>
        <SectionPrix {...section} />
        <SectionDates {...section} />
        <SectionEquipe {...section} />
        <SectionFinancement {...section} />
        <SectionBien {...section} />
        <SectionPartenaires {...section} />
        <SectionFiche {...section} />
        <SectionLiens {...section} />
        {!props.lectureSeule && <ResteAAjouter {...section} />}
      </CarteInfos>
      <PanneauxInfos ouvert={panneau} onFermer={() => setPanneau(null)} panneaux={panneaux(props)} />
    </>
  )
}

// ─── Panneaux ─────────────────────────────────────────────────────────────────

const MONTANTS_FINANCEMENT: [MontantOperation, string][] = [
  ['montant_pret', 'Montant du prêt'], ['honoraires_achat_factures', 'Honoraires d’acquisition'], ['honoraires_travaux_factures', 'Honoraires travaux'],
  ['retro_commission_travaux', 'Rétro-commission'], ['commission_courtier', 'Commission courtier'],
]

/** Saisies d'une opération, prêtes à s'ouvrir depuis une ligne ou dans un panneau. */
const saisiesBien = ({ operation: o, villes, enregistrer }: Pick<Props, 'operation' | 'villes' | 'enregistrer'>) => ({
  adresse: () => <EditeurAdresse adresse={o.adresse} enregistrer={enregistrer} />,
  ville: () => <EditeurVille villeId={o.villeId} villeAutre={o.villeAutre} villes={villes} enregistrer={enregistrer} />,
  type: () => <EditeurTypeBien typeBien={o.typeBien} enregistrer={enregistrer} />,
  nature: () => (
    <EditeurNature nature={o.nature} exploitations={o.exploitations} revente={!!o.dates.date_revente || o.montants.prix_revente !== null} enregistrer={enregistrer} />
  ),
  supp: () => <EditeurProjetSupp projetSupp={o.projetSupp} enregistrer={enregistrer} />,
})

function panneaux(props: Props): Record<Panneau, DefinitionPanneau> {
  const { operation: o, intervenants, moi, comptes, partenaires, partenairesOperation, fichesClient, bareme, peutChangerReferent, enregistrer, agir, actions } = props
  const bien = saisiesBien(props)
  return {
    prix: {
      titre: 'Prix et budgets',
      contenu: () => (
        <EditeurMontants
          titre={null} montants={o.montants} enregistrer={enregistrer}
          champs={['prix_achat', 'prix_affiche', 'budget_travaux', 'budget_decoration', ...(o.nature === 'marchand' ? ['prix_revente' as const] : [])]}
        />
      ),
    },
    dates: { titre: 'Dates', contenu: () => <EditeurToutesDates dates={o.dates} nature={o.nature} enregistrer={enregistrer} /> },
    equipe: {
      titre: 'Équipe', description: 'Le référent est toujours intervenant ; la déco rejoint d’office une opération locative ou RP.',
      contenu: () => (
        <GestionEquipe
          operation={o} intervenants={intervenants} moi={moi} comptes={comptes} peutModifier peutChangerReferent={peutChangerReferent} agir={agir}
          onChangerReferent={actions.changerReferent} onRejoindre={actions.rejoindre} onAjouter={actions.ajouterIntervenant} onRetirer={actions.retirerIntervenant}
        />
      ),
    },
    financement: {
      titre: 'Financement et honoraires',
      contenu: () => (
        <>
          <SectionPanneau><EditeurModeFinancement mode={o.financementMode} enregistrer={enregistrer} /></SectionPanneau>
          <SectionPanneau>
            <EditeurMontants
              titre="Montants" aide="Vides tant qu’ils ne sont pas connus ; 0 si rien n’a été facturé." champs={MONTANTS_FINANCEMENT.map(([m]) => m)}
              montants={o.montants} enregistrer={enregistrer}
            />
          </SectionPanneau>
          {bareme && <div className="pt-1"><BlocBareme bareme={bareme} /></div>}
        </>
      ),
    },
    bien: { titre: 'Bien', contenu: () => (['adresse', 'ville', 'type', 'nature', 'supp'] as const).map((s) => <SectionPanneau key={s}>{bien[s]()}</SectionPanneau>) },
    partenaires: {
      titre: 'Partenaires', description: 'Courtier, assurance emprunteur, entreprise de travaux…',
      contenu: () => (
        <GestionPartenaires
          partenairesOperation={partenairesOperation} partenaires={partenaires} peutModifier agir={agir}
          onAjouter={actions.ajouterPartenaire} onRetirer={actions.retirerPartenaire}
        />
      ),
    },
    fiche: {
      titre: 'Fiche retenue', description: 'La fiche d’analyse du client qui a mené à cette opération.',
      contenu: () => <GestionFiche operation={o} fichesClient={fichesClient} comptes={comptes} agir={agir} onRetenir={actions.retenirFiche} />,
    },
    liens: {
      titre: 'Liens',
      contenu: () => <EditeurLiens liens={{ lien_whatsapp: o.lienWhatsapp, lien_canva: o.lienCanva, lien_3d: o.lien3d }} enregistrer={enregistrer} />,
    },
  }
}

// ─── Prix (téléphone : le bandeau ne s'y affiche pas) ─────────────────────────

const LIBELLES_PRIX = {
  prix_achat: 'Prix d’achat', prix_affiche: 'Prix affiché', budget_travaux: 'Travaux', budget_decoration: 'Décoration', prix_revente: 'Prix de revente',
} as const satisfies Partial<Record<MontantOperation, string>>

function SectionPrix({ operation: o, lectureSeule, enregistrer, ouvrir }: PropsSection) {
  const { gardee, suivre } = useSaisieGardee<MontantOperation>()
  // Le prix et les travaux se lisent toujours, « + Ajouter » s'ils manquent ; le reste quand il est renseigné
  const lignes = (Object.keys(LIBELLES_PRIX) as (keyof typeof LIBELLES_PRIX)[])
    .filter((m) => o.montants[m] !== null || gardee(m) || m === 'prix_achat' || m === 'budget_travaux')
  return (
    <SectionInfos id="prix" titre="Prix et budgets" className="sm:hidden" action={!lectureSeule && <BoutonSection titre="Prix et budgets" onClick={() => ouvrir('prix')} />}>
      {lignes.map((m) => (
        <LigneInfo
          key={m} libelle={LIBELLES_PRIX[m]} valeur={o.montants[m] === null ? null : euros(o.montants[m])} lectureSeule={lectureSeule} onOuvert={suivre(m)}
          contenu={() => <EditeurMontants titre={LIBELLES_PRIX[m]} champs={[m]} montants={o.montants} enregistrer={enregistrer} />}
        />
      ))}
    </SectionInfos>
  )
}

// ─── Dates ────────────────────────────────────────────────────────────────────

const LIBELLES_COURTS_DATE: Partial<Record<DateOperation, string>> = {
  date_fin_travaux_prevue: 'Fin prévue', date_limite_pret: 'Limite de prêt', date_acte: 'Acte',
}

function SectionDates({ operation: o, ligne, lectureSeule, enregistrer, ouvrir }: PropsSection) {
  const { gardee, suivre } = useSaisieGardee<DateOperation>()
  const echeance = prochaineEcheance(ligne)
  const montrees = datesDeLaColonne(o)
  const attendues = lectureSeule ? [] : datesASuivre(o).filter((d) => !o.dates[d])
  if (lectureSeule && montrees.length === 0) return null
  return (
    <SectionInfos id="dates" titre="Dates" action={!lectureSeule && <BoutonSection libelle="Tout modifier" titre="Dates" onClick={() => ouvrir('dates')} />}>
      {DATES_OPERATION.filter((d) => montrees.includes(d) || attendues.includes(d) || gardee(d)).map((d) => (
        <LigneInfo
          key={d} libelle={LIBELLES_COURTS_DATE[d] ?? LIBELLES_DATE[d]} nom={LIBELLES_DATE[d]} valeur={o.dates[d] ? dateLongue(o.dates[d]) : null}
          lectureSeule={lectureSeule} largeur={300} alerte={!!echeance?.alerte && echeance.cle === d} onOuvert={suivre(d)}
          contenu={() => <EditeurDate cle={d} valeur={o.dates[d]} enregistrer={enregistrer} />}
          // Une date attendue se propose dans le bandeau sur grand écran, ici sur téléphone
          className={montrees.includes(d) || gardee(d) ? '' : 'sm:!hidden'}
        />
      ))}
      {montrees.length === 0 && <p className={`cs-hint py-[5px] ${attendues.length > 0 ? 'max-sm:hidden' : ''}`}>Aucune date à venir.</p>}
    </SectionInfos>
  )
}

// ─── Équipe ───────────────────────────────────────────────────────────────────

function SectionEquipe({ operation: o, intervenants, moi, comptes, lectureSeule, ouvrir }: PropsSection) {
  const compte = (id: string) => comptes.find((c) => c.id === id) ?? null
  const nom = (id: string) => { const c = compte(id); return c ? nomMention(c, comptes) : 'Un ancien compte' }
  const tries = [...intervenants].sort((a, b) =>
    ROLES_INTERVENANT.indexOf(a.role) - ROLES_INTERVENANT.indexOf(b.role) || nom(a.userId).localeCompare(nom(b.userId), 'fr'))
  return (
    <SectionInfos id="equipe" titre="Équipe" action={!lectureSeule && <BoutonSection titre="Équipe" onClick={() => ouvrir('equipe')} />}>
      {tries.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-2 pb-0.5 pt-1.5">
          {tries.map((i) => (
            <li key={i.userId} className="flex items-center gap-2 text-[13.5px]" title={compte(i.userId)?.nom}>
              <Initiales nom={compte(i.userId)?.nom ?? 'Ancien compte'} />
              <span>
                <span className="font-semibold">{i.userId === moi?.id ? 'Vous' : nom(i.userId)}</span>
                <span style={{ color: 'var(--cs-mist)' }}>, {LIBELLES_ROLE_INTERVENANT[i.role].toLowerCase()}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {tries.length === 0 && o.intervenantsHistoriques.length === 0 && <p className="cs-hint py-[5px]">Personne pour l’instant.</p>}
      {o.intervenantsHistoriques.length > 0 && <p className="cs-hint mt-1">Anciens collaborateurs (Notion) : {o.intervenantsHistoriques.join(', ')}</p>}
    </SectionInfos>
  )
}

// ─── Financement et honoraires ────────────────────────────────────────────────

function BlocBareme({ bareme }: { bareme: Bareme }) {
  return (
    <div className="mb-2 rounded-xl border px-4 py-3" style={{ borderColor: 'var(--cs-line)', backgroundColor: 'var(--cs-ivory)' }}>
      <p className="cs-label">Honoraires au barème actuel, d’après la fiche liée</p>
      <p className="mt-1 text-[14px] font-semibold" style={{ color: 'var(--cs-navy)' }}>{euros(bareme.total)}</p>
      <p className="cs-hint mt-0.5">
        {bareme.force
          ? 'Montant saisi à la main sur la fiche.'
          : `Acquisition ${euros(bareme.achat)}${bareme.travaux > 0 ? `, travaux ${euros(bareme.travaux)}` : ''}. Montant théorique : les honoraires facturés font foi.`}
      </p>
    </div>
  )
}

function SectionFinancement({ operation: o, bareme, lectureSeule, enregistrer, onFinancement, ouvrir }: PropsSection) {
  const { gardee, suivre } = useSaisieGardee<string>()
  const facture = o.montants.honoraires_achat_factures !== null || o.montants.honoraires_travaux_factures !== null
  const accord = o.dates.date_accord_pret
  const montants = MONTANTS_FINANCEMENT.filter(([m]) => o.montants[m] !== null || gardee(m))
  const baremeMontre = bareme && !facture
  if (lectureSeule && !o.financementMode && !accord && montants.length === 0 && !baremeMontre) return null
  return (
    <SectionInfos id="financement" titre="Financement" action={!lectureSeule && <BoutonSection titre="Financement et honoraires" onClick={() => ouvrir('financement')} />}>
      <LigneInfo
        libelle="Mode" nom="Mode de financement" valeur={o.financementMode ? LIBELLES_MODE_FINANCEMENT[o.financementMode] : null} lectureSeule={lectureSeule}
        contenu={() => <EditeurModeFinancement mode={o.financementMode} enregistrer={enregistrer} />}
      />
      {(accord || gardee('accord')) && (
        <LigneInfo
          libelle="Accord de prêt" valeur={accord ? dateLongue(accord) : null} lectureSeule={lectureSeule} largeur={300} onOuvert={suivre('accord')}
          contenu={() => <EditeurDate cle="date_accord_pret" valeur={accord} enregistrer={enregistrer} />}
        />
      )}
      {montants.map(([m, libelle]) => (
        <LigneInfo
          key={m} libelle={libelle} valeur={o.montants[m] === null ? null : euros(o.montants[m])} lectureSeule={lectureSeule} onOuvert={suivre(m)}
          contenu={() => <EditeurMontants titre={libelle} champs={[m]} montants={o.montants} enregistrer={enregistrer} />}
        />
      ))}
      {/* Ce qu'il y aurait à facturer, tant que rien ne l'est */}
      {baremeMontre && <LigneInfo libelle="Barème actuel" valeur={<>{euros(bareme.total)} <span className="font-normal" style={{ color: 'var(--cs-mist)' }}>d’honoraires, d’après la fiche</span></>} />}
      {onFinancement && <BoutonAjout onClick={onFinancement}>Financement obtenu</BoutonAjout>}
    </SectionInfos>
  )
}

// ─── Bien ─────────────────────────────────────────────────────────────────────

function SectionBien({ operation: o, villes, lectureSeule, enregistrer, ouvrir }: PropsSection) {
  const saisies = saisiesBien({ operation: o, villes, enregistrer })
  const exploitation = o.exploitations.map((e) => LIBELLES_EXPLOITATION[e]).join(', ')
  return (
    <SectionInfos id="bien" titre="Bien" action={!lectureSeule && <BoutonSection titre="Bien" onClick={() => ouvrir('bien')} />}>
      {/* Dans l'en-tête sur grand écran */}
      <LigneInfo libelle="Adresse" valeur={o.adresse} lectureSeule={lectureSeule} contenu={saisies.adresse} className="sm:!hidden" />
      <LigneInfo libelle="Ville" valeur={villeOperation(o, villes)} lectureSeule={lectureSeule} contenu={saisies.ville} className="sm:!hidden" />
      <LigneInfo libelle="Type" nom="Type de bien" valeur={libelleTypeBien(o.typeBien)} lectureSeule={lectureSeule} largeur={320} contenu={saisies.type} />
      <LigneInfo libelle="Nature" nom="Nature et exploitation" valeur={[LIBELLES_NATURE[o.nature], exploitation].filter(Boolean).join(', ')} lectureSeule={lectureSeule} largeur={420} contenu={saisies.nature} />
      {o.projetSupp && <LigneInfo libelle="Projet supp." valeur="Oui" lectureSeule={lectureSeule} largeur={300} contenu={saisies.supp} />}
    </SectionInfos>
  )
}

// ─── Partenaires, fiche d'analyse, liens ──────────────────────────────────────

const LIEN_INFO = 'inline-flex items-center gap-1 hover:underline underline-offset-2 pointer-coarse:-my-[13px] pointer-coarse:py-[13px]'

function SectionPartenaires({ partenairesOperation, partenaires, lectureSeule, ouvrir }: PropsSection) {
  if (partenairesOperation.length === 0) return null
  return (
    <SectionInfos id="partenaires" titre="Partenaires" action={!lectureSeule && <BoutonSection titre="Partenaires" onClick={() => ouvrir('partenaires')} />}>
      {partenairesOperation.map((p) => (
        <LigneInfo
          key={`${p.partenaireId}:${p.role}`} libelle={LIBELLES_ROLE_PARTENAIRE[p.role]}
          valeur={<Link href={`/partenaires/${p.partenaireId}`} className={LIEN_INFO}>{partenaires.find((x) => x.id === p.partenaireId)?.nom ?? 'Un partenaire'}</Link>}
        />
      ))}
    </SectionInfos>
  )
}

function SectionFiche({ operation: o, fichesClient, comptes, lectureSeule, ouvrir }: PropsSection) {
  const garder = useGarderFiche()
  if (!o.ficheId) return null
  const retenue = fichesClient.find((f) => f.id === o.ficheId) ?? null
  return (
    <SectionInfos id="fiche" titre="Fiche d’analyse" action={!lectureSeule && <BoutonSection titre="Fiche d’analyse" onClick={() => ouvrir('fiche')} />}>
      <div className="py-[5px] text-[13.5px] leading-snug pointer-coarse:py-[13px]">
        <Link href={`/projets/${o.ficheId}`} className={`font-semibold text-[var(--cs-navy)] [overflow-wrap:anywhere] ${LIEN_INFO}`}>{retenue?.nom ?? 'Ouvrir la fiche'}</Link>
        {retenue && <p className="cs-hint mt-0.5">{resumeFiche(retenue, comptes)}</p>}
        {garder && (
          <button type="button" className="cs-ajout mt-1" title="Range dans les documents la fiche telle qu’elle est aujourd’hui" onClick={() => garder(o.id)}>
            <FileDownIcon size={14} strokeWidth={2.2} className="shrink-0" aria-hidden="true" />
            Garder la fiche en PDF
          </button>
        )}
      </div>
    </SectionInfos>
  )
}

function SectionLiens({ operation: o, lectureSeule, ouvrir }: PropsSection) {
  const liens = LIENS_OPERATION.filter((l) => o[l.champ])
  if (liens.length === 0) return null
  return (
    <SectionInfos id="liens" titre="Liens" action={!lectureSeule && <BoutonSection titre="Liens" onClick={() => ouvrir('liens')} />}>
      {liens.map((l) => (
        <LigneInfo
          key={l.cle} libelle={l.libelle}
          valeur={(
            <a href={o[l.champ]!} target="_blank" rel="noopener noreferrer" className={LIEN_INFO} aria-label={`Ouvrir ${l.libelle} (nouvel onglet)`}>
              Ouvrir
              <ArrowUpRightIcon size={14} strokeWidth={2.2} aria-hidden="true" />
            </a>
          )}
        />
      ))}
    </SectionInfos>
  )
}

/** Dernière ligne de la colonne : ce que l'opération n'a pas encore, à ajouter d'un clic. */
function ResteAAjouter({ operation: o, partenairesOperation, ouvrir }: PropsSection) {
  const sansLien = LIENS_OPERATION.every((l) => !o[l.champ])
  if (partenairesOperation.length > 0 && o.ficheId && !sansLien) return null
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-0.5 px-[18px] py-3">
      {partenairesOperation.length === 0 && <BoutonAjout onClick={() => ouvrir('partenaires')}>Partenaire</BoutonAjout>}
      {!o.ficheId && <BoutonAjout onClick={() => ouvrir('fiche')}>Fiche d’analyse</BoutonAjout>}
      {sansLien && <BoutonAjout onClick={() => ouvrir('liens')}>Lien</BoutonAjout>}
    </div>
  )
}
