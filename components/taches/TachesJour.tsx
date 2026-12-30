'use client'

import { useState, type ReactNode } from 'react'
import { CheckIcon, ChevronRightIcon } from 'lucide-react'
import ChoixPartenaire from './ChoixPartenaire'
import { useCoches, type TacheAffichee } from './coches'
import { CARTE_TACHES, Deplier, LigneTache, TitreGroupe, libelleSuite } from './LigneTache'
import PanneauTache from './PanneauTache'
import PreparationDossier, { type DossierAPreparer } from './PreparationDossier'
import { SectionJour } from '@/components/aujourdhui/sections'
import { Alerte } from '@/components/clients/champs'
import { Initiales } from '@/components/ui/initiales'
import { BoutonTache } from './NouvelleTache'
import { JOURS_A_SUIVRE, dossierTache, estSuspendue, tachesDuJour, tachesParPersonne, type Tache, type TacheDossier } from '@/lib/data/taches'
import { booleen, texte, useEtatGarde } from '@/lib/hooks/etatGarde'
import type { Compte } from '@/lib/supabase/charge'
import { peutModifierTache } from '@/lib/supabase/taches'

// Tâches d'« Aujourd'hui » (v2, sprint 4) : les miennes, en retard, du jour, dans les 7 jours, puis le reste replié ; et,
// pour les admins, celles de l'équipe par personne. Elles se cochent sur place ; un appui sur le titre ouvre la tâche.
// Règles : lib/data/taches.ts.

interface Commun {
  jour: string
  moi: Compte | null
  comptes: Compte[]
}

/** Lignes d'une liste qui mêle plusieurs dossiers, avec le panneau de la tâche ouverte. */
function useLignes(taches: TacheDossier[], { jour, moi, comptes }: Commun) {
  const coches = useCoches(taches)
  // Gardée telle quelle : confiée à quelqu'un d'autre, elle quitte ma liste sans fermer le panneau
  const [ouverte, setOuverte] = useState<TacheDossier | null>(null)
  const ligne = ({ tache: t, coche, sortante }: TacheAffichee<TacheDossier>, { sansDate = false, sansPersonne = false } = {}) => (
    <LigneTache
      key={t.id} tache={t} jour={jour} moi={moi?.id ?? null} comptes={comptes} coche={coche} sortante={sortante} sansDate={sansDate} sansPersonne={sansPersonne}
      modifiable={peutModifierTache(t, moi, !!moi?.admin)} suspendue={estSuspendue(t)} dossier={dossierTache(t)}
      onCocher={() => coches.cocher(t)} onAnnuler={() => coches.rouvrir(t)} onOuvrir={() => setOuverte(t)}
      complement={coche && t.rolePartenaire && t.operationId && <ChoixPartenaire operationId={t.operationId} role={t.rolePartenaire} onOuvert={coches.retenir} />}
    />
  )
  const panneau = (
    <PanneauTache
      tache={ouverte} onFermer={() => setOuverte(null)} jour={jour} moi={moi} comptes={comptes}
      dossier={ouverte && dossierTache(ouverte)} lienDossier={ouverte ? (ouverte.operationId ? `/operations/${ouverte.operationId}` : `/clients/${ouverte.clientId}`) : undefined}
      modifiable={!!ouverte && peutModifierTache(ouverte, moi, !!moi?.admin)}
      depot={ouverte && { dossier: { clientId: ouverte.clientId, operationId: ouverte.operationId, nom: dossierTache(ouverte) } }}
      mail={ouverte && { client: { id: ouverte.clientId, nom: ouverte.clientNom }, operation: ouverte.operationId && ouverte.adresse ? { id: ouverte.operationId, adresse: ouverte.adresse } : null }}
      onModifiee={(m: Tache) => setOuverte((o) => o && { ...o, ...m })}
      onCocher={(t) => { if (ouverte) coches.cocher({ ...ouverte, ...t }) }} onRouvrir={(t) => { if (ouverte) coches.rouvrir({ ...ouverte, ...t }) }} onRetiree={() => undefined}
    />
  )
  return { ...coches, ligne, panneau }
}

// ─── Mes tâches ───────────────────────────────────────────────────────────────

/** Tâches des 7 jours montrées avant « Afficher les 9 autres ». */
const MONTREES_SEMAINE = 5

export function MesTaches({ taches, aPreparer, onPrepare, ...commun }: Commun & {
  taches: TacheDossier[]
  /** Mes dossiers dont l'étape n'a pas encore de liste. */
  aPreparer: DossierAPreparer[]
  onPrepare: () => void
}) {
  const { jour, moi, comptes } = commun
  const { affichees, ligne, panneau, proprietes, erreur, annonce } = useLignes(taches, commun)
  const [suite, setSuite] = useEtatGarde('capsul.pref.aujourdhui-plus-tard', false, { valider: booleen })
  const [semaineEntiere, setSemaineEntiere] = useEtatGarde('capsul.pref.aujourdhui-semaine', false, { valider: booleen })
  const [preparation, setPreparation] = useState<DossierAPreparer[] | null>(null)
  const [prepares, setPrepares] = useState<{ dossiers: number; taches: number } | null>(null)
  const parId = new Map(affichees.map((a) => [a.tache.id, a]))
  const g = tachesDuJour(affichees.map((a) => a.tache), jour)
  const rendre = (liste: TacheDossier[], sansDate = false) => <ul>{liste.map((t) => ligne(parId.get(t.id)!, { sansDate }))}</ul>
  // En retard et du jour : tout se voit. La semaine se déplie au-delà de quelques lignes
  const autresSemaine = g.semaine.length > MONTREES_SEMAINE + 1 ? g.semaine.length - MONTREES_SEMAINE : 0
  const groupes: { cle: string; titre: string; taches: TacheDossier[]; alerte?: boolean; sansDate?: boolean }[] = [
    { cle: 'retard', titre: 'En retard', taches: g.retard, alerte: true },
    { cle: 'jour', titre: 'Aujourd’hui', taches: g.jour, sansDate: true },
    { cle: 'semaine', titre: `Dans les ${JOURS_A_SUIVRE} jours`, taches: autresSemaine > 0 && !semaineEntiere ? g.semaine.slice(0, MONTREES_SEMAINE) : g.semaine },
  ].filter((x) => x.taches.length > 0)
  const proches = [...g.retard, ...g.jour, ...g.semaine].filter((t) => !parId.get(t.id)!.coche).length

  return (
    <SectionJour id="taches" titre="À faire" nombre={proches} action={<BoutonTache />}>
      {aPreparer.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-xl border px-4 py-3" style={{ backgroundColor: 'var(--cs-gold-wash)', borderColor: '#E9D9BC' }}>
          <p className="min-w-0 flex-[1_1_240px] text-[13.5px] font-medium leading-snug" style={{ color: 'var(--cs-ink)' }}>
            <strong className="font-bold" style={{ color: 'var(--cs-gold-deep)' }}>{aPreparer.length === 1 ? 'Un dossier attend sa liste de tâches.' : `${aPreparer.length} dossiers attendent leur liste de tâches.`}</strong>{' '}
            Cochez ce qui est déjà fait, Studio suit le reste.
          </p>
          <button type="button" aria-haspopup="dialog" className="cs-btn cs-btn-primary" onClick={() => { setPrepares(null); setPreparation(aPreparer) }}>Commencer</button>
        </div>
      )}
      {prepares && !preparation && (
        <Alerte ton="succes" className="mb-3">
          {prepares.dossiers === 1 ? 'Un dossier préparé' : `${prepares.dossiers} dossiers préparés`}, {prepares.taches === 0 ? 'plus rien à suivre' : prepares.taches === 1 ? 'une tâche suivie' : `${prepares.taches} tâches suivies`}.
        </Alerte>
      )}
      {erreur && <Alerte ton="erreur" className="mb-3">{erreur}</Alerte>}

      <div className={CARTE_TACHES} {...proprietes}>
        {groupes.map((x) => (
          <div key={x.cle} role="group" aria-labelledby={`taches-${x.cle}`} className="border-t border-[var(--cs-line-soft)] first:border-t-0">
            <TitreGroupe id={`taches-${x.cle}`} alerte={x.alerte}>{x.titre}</TitreGroupe>
            {rendre(x.taches, x.sansDate)}
            {x.cle === 'semaine' && autresSemaine > 0 && (
              <div className="border-t border-[var(--cs-line-soft)]">
                <Deplier ouvert={semaineEntiere} onClick={() => setSemaineEntiere((s) => !s)}>{libelleSuite(semaineEntiere, autresSemaine)}</Deplier>
              </div>
            )}
          </div>
        ))}
        {groupes.length === 0 && (
          <p className="flex items-center gap-2.5 px-4 py-3.5 text-[14px]" style={{ color: 'var(--cs-mist)' }}>
            <CheckIcon size={17} strokeWidth={2.4} className="shrink-0" style={{ color: 'var(--cs-pos)' }} aria-hidden="true" />
            {g.plusTard.length > 0 ? `Rien d’ici ${JOURS_A_SUIVRE} jours.` : 'Rien à faire pour l’instant.'}
          </p>
        )}
        {g.plusTard.length > 0 && (
          <div className="border-t border-[var(--cs-line-soft)]">
            <Deplier ouvert={suite} controle="taches-plus-tard" onClick={() => setSuite((s) => !s)}>
              Plus tard, {g.plusTard.length} tâche{g.plusTard.length > 1 ? 's' : ''}
            </Deplier>
            <div id="taches-plus-tard" hidden={!suite} className="border-t border-[var(--cs-line-soft)]">{suite && rendre(g.plusTard)}</div>
          </div>
        )}
      </div>
      <p className="sr-only" role="status">{annonce}</p>
      {panneau}
      <PreparationDossier
        dossiers={preparation} comptes={comptes} moi={moi?.id ?? null}
        onPrepare={(_, reste) => { setPrepares((p) => ({ dossiers: (p?.dossiers ?? 0) + 1, taches: (p?.taches ?? 0) + reste })); onPrepare() }}
        onFermer={() => setPreparation(null)}
      />
    </SectionJour>
  )
}

// ─── Équipe ───────────────────────────────────────────────────────────────────

const COLONNES = 'grid grid-cols-[minmax(0,1fr)_repeat(3,48px)_16px] items-center gap-x-1.5 px-4 @min-[33rem]:grid-cols-[minmax(0,1fr)_repeat(3,84px)_16px]'

export function TachesEquipe({ taches, aPreparer, ...commun }: Commun & {
  /** Toutes les tâches à faire de l'équipe. */
  taches: TacheDossier[]
  /** Dossiers sans liste, par référent, pour suivre la mise en route. */
  aPreparer: { nom: string; nombre: number }[]
}) {
  const { jour, moi, comptes } = commun
  const { affichees, ligne, panneau, proprietes, erreur, annonce } = useLignes(taches, commun)
  const [ouvert, setOuvert] = useEtatGarde<string | null>('capsul.aujourdhui.personne', null, { portee: 'onglet', valider: texte })
  const parId = new Map(affichees.map((a) => [a.tache.id, a]))
  const personnes = tachesParPersonne(affichees.map((a) => a.tache), comptes, jour)
  const total = aPreparer.reduce((n, p) => n + p.nombre, 0)

  return (
    <SectionJour id="taches" titre="À faire, par personne" action={<BoutonTache />}>
      {erreur && <Alerte ton="erreur" className="mb-3">{erreur}</Alerte>}
      <div className={`${CARTE_TACHES} @container`} {...proprietes}>
        {personnes.length === 0 ? (
          <p className="px-4 py-3.5 text-[14px]" style={{ color: 'var(--cs-mist)' }}>Aucune tâche à faire dans l’équipe.</p>
        ) : (
          <>
            <div className={`${COLONNES} min-h-10 text-[13px] font-semibold`} style={{ color: 'var(--cs-mist)' }} aria-hidden="true">
              <span>Personne</span>
              <Entete court="Retard" long="En retard" /><Entete court="Jour" long="Aujourd’hui" /><Entete court={`${JOURS_A_SUIVRE}\u00a0j`} long={`${JOURS_A_SUIVRE} jours`} />
            </div>
            <ul>
              {personnes.map(({ compte, groupes }) => {
                const cle = compte?.id ?? 'personne'
                const nom = compte ? (compte.id === moi?.id ? 'Vous' : compte.nom) : 'À attribuer'
                const deplie = ouvert === cle
                const liste = [...groupes.retard, ...groupes.jour, ...groupes.semaine, ...groupes.plusTard]
                const n = (l: TacheDossier[]) => l.filter((t) => !parId.get(t.id)!.coche).length
                const [retard, duJour, semaine] = [n(groupes.retard), n(groupes.jour), n(groupes.semaine)]
                return (
                  <li key={cle} className="border-t border-[var(--cs-line-soft)]">
                    <button
                      type="button" aria-expanded={deplie} aria-controls={`taches-de-${cle}`} onClick={() => setOuvert(deplie ? null : cle)}
                      aria-label={`${nom} : ${retard} en retard, ${duJour} aujourd’hui, ${semaine} dans les ${JOURS_A_SUIVRE} jours`}
                      className={`${COLONNES} min-h-[46px] w-full py-1.5 text-left transition-colors hover:bg-[var(--cs-ivory)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--cs-navy)]`}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <Initiales nom={compte?.nom ?? null} />
                        <span className="min-w-0 text-[14.5px] font-semibold leading-snug [overflow-wrap:anywhere]" style={{ color: compte ? 'var(--cs-navy)' : 'var(--cs-gold-ink)' }}>{nom}</span>
                      </span>
                      <Compteur n={retard} alerte /><Compteur n={duJour} /><Compteur n={semaine} />
                      <ChevronRightIcon size={16} strokeWidth={2.2} className={`transition-transform motion-reduce:transition-none ${deplie ? 'rotate-90' : ''}`} style={{ color: 'var(--cs-navy)' }} aria-hidden="true" />
                    </button>
                    <ul id={`taches-de-${cle}`} hidden={!deplie} className="border-t border-[var(--cs-line-soft)] bg-[#FCFBF9]">
                      {deplie && liste.map((t) => ligne(parId.get(t.id)!, { sansPersonne: true }))}
                    </ul>
                  </li>
                )
              })}
            </ul>
          </>
        )}
        {total > 0 && (
          <p className="border-t border-[var(--cs-line-soft)] px-4 py-3 text-[13px] leading-snug" style={{ color: 'var(--cs-mist)' }}>
            {total === 1 ? 'Un dossier attend' : `${total} dossiers attendent`} encore {total === 1 ? 'sa' : 'leur'} liste de tâches : {aPreparer.map((p) => `${p.nom} ${p.nombre}`).join(', ')}.
          </p>
        )}
      </div>
      <p className="sr-only" role="status">{annonce}</p>
      {panneau}
    </SectionJour>
  )
}

const Entete = ({ court, long }: { court: string; long: string }): ReactNode => (
  <span className="text-center"><span className="@min-[33rem]:hidden">{court}</span><span className="hidden @min-[33rem]:inline">{long}</span></span>
)
const Compteur = ({ n, alerte = false }: { n: number; alerte?: boolean }): ReactNode => (
  <span className="text-center text-[14px] tabular-nums" style={{ color: n === 0 ? 'var(--cs-mist)' : alerte ? 'var(--cs-neg)' : 'var(--cs-ink)', fontWeight: n === 0 ? 500 : alerte ? 700 : 600 }}>{n || '·'}</span>
)
