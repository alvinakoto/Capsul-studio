'use client'

import { useEffect, useId, useState } from 'react'
import { CheckIcon } from 'lucide-react'
import ChoixPartenaire from './ChoixPartenaire'
import { useCoches } from './coches'
import { CARTE_TACHES, CaseTache, Deplier, LigneTache, MARGE_TACHE, TitreGroupe } from './LigneTache'
import { BoutonTache, type AmorceTache } from './NouvelleTache'
import PanneauTache from './PanneauTache'
import PreparationDossier, { type DossierAPreparer } from './PreparationDossier'
import { Alerte } from '@/components/clients/champs'
import { AjoutPourTache } from '@/components/documents/AjoutPourTache'
import { EcrirePourTache } from '@/components/mails/EcrirePourTache'
import type { AmorceMail } from '@/components/mails/redaction'
import { Nombre } from '@/components/ui/filtres'
import { LIBELLES_ETAPE, type Etape } from '@/lib/data/suivi'
import { tachesOperation, type Tache } from '@/lib/data/taches'
import { booleen, useEtatGarde } from '@/lib/hooks/etatGarde'
import { useJour } from '@/lib/hooks/jour'
import type { Compte } from '@/lib/supabase/charge'
import { lireModelesEtape, messageErreurTache, modifierTaches, peutModifierTache } from '@/lib/supabase/taches'

// « À faire » sur la fiche d'une opération (v2, sprint 4) : les tâches de l'étape en cours et les tâches libres, les plus
// pressées d'abord. Les autres étapes et les tâches faites sont repliées, avec ce qui y reste. Au-dessus du fil à partir de
// 1 120 px ; en dessous, premier onglet (titre et nombre sont alors dans l'onglet).
// Aussi sur la fiche d'un client, pour ses tâches à lui (`etape` null) : au-dessus du fil à toutes les tailles, et réduites
// à une ligne quand il ne reste rien à faire.

interface Props {
  taches: Tache[]
  /** Étape en cours ; null : fiche d'un client. */
  etape: Etape | null
  moi: Compte | null
  comptes: Compte[]
  /** Droit sur le dossier : cocher ou confier les tâches des autres, préparer la liste. */
  peutModifier: boolean
  suspendue?: boolean
  dossier: NonNullable<AmorceTache['dossier']>
  /** Opération ouverte dont l'étape n'a pas encore de liste : à préparer. */
  aPreparer?: DossierAPreparer | null
  onEcrites: (taches: Tache[]) => void
  onRelire: () => void
  /** Partenaire ajouté depuis une tâche cochée. */
  onPartenaire?: () => void
  /** Tâche ouverte dans son panneau (lien d'une notification, appui sur son titre). */
  ouverte: string | null
  onOuverte: (id: string | null) => void
  /** « Voir le commentaire » d'où vient une tâche. */
  onVoirCommentaire: (id: number) => void
  /** Noms des documents du dossier, pour signaler un doublon à l'ajout. */
  nomsDocuments?: string[]
  /** À qui écrire depuis une tâche qui demande un mail ; absent : sans droit d'écrire au client depuis Studio. */
  mail?: Pick<AmorceMail, 'client' | 'operation' | 'onClient'>
}

export default function TachesOperation({ taches, etape, moi, comptes, peutModifier, suspendue = false, dossier, aPreparer = null, onEcrites, onRelire, onPartenaire, ouverte, onOuverte, onVoirCommentaire, nomsDocuments, mail }: Props) {
  const jour = useJour()
  const id = useId()
  // Par dossier : déplier celui-ci ne déplie pas les autres
  const cleDossier = dossier.operationId ?? dossier.clientId
  const [autresOuvertes, setAutresOuvertes] = useEtatGarde(`capsul.taches.autres-etapes.${cleDossier}`, false, { portee: 'onglet', valider: booleen })
  const [faitesOuvertes, setFaitesOuvertes] = useEtatGarde(`capsul.taches.faites.${cleDossier}`, false, { portee: 'onglet', valider: booleen })
  const [preparation, setPreparation] = useState<DossierAPreparer[] | null>(null)
  const [erreurLot, setErreurLot] = useState<string | null>(null)
  const { aFaire, autres, traitees } = tachesOperation(taches, etape ?? 'sous_offre')
  const { affichees, reste, cocher, rouvrir, erreur, annonce, proprietes, retenir } = useCoches(aFaire, onEcrites)
  const enPlace = new Set(affichees.map((a) => a.tache.id))
  // Cochée à l'instant dans « Autres étapes » : elle est déjà parmi les tâches montrées en haut
  const rangees = traitees.filter((t) => !enPlace.has(t.id))
  const ailleurs = autres.map((g) => ({ ...g, taches: g.taches.filter((t) => !enPlace.has(t.id)) })).filter((g) => g.taches.length > 0)
  const nbAilleurs = ailleurs.reduce((n, g) => n + g.taches.length, 0)
  const nbFaites = rangees.filter((t) => t.statut === 'faite').length
  const nbSansObjet = rangees.length - nbFaites
  const nbPrevues = useNombrePrevu(aPreparer)
  const enPanneau = taches.find((t) => t.id === ouverte) ?? null
  const duClient = etape === null
  const seulementFaites = duClient && affichees.length === 0

  if (!jour) return null
  const depot = { dossier, noms: nomsDocuments }
  const ligne = (t: Tache, { coche = false, sortante = false } = {}) => (
    <LigneTache
      key={t.id} tache={t} jour={jour} moi={moi?.id ?? null} comptes={comptes} modifiable={peutModifierTache(t, moi, peutModifier)} coche={coche} sortante={sortante}
      suspendue={suspendue} onCocher={() => cocher(t)} onAnnuler={() => rouvrir(t)} onOuvrir={() => onOuverte(t.id)}
      complement={coche && t.rolePartenaire && t.operationId && peutModifier && <ChoixPartenaire operationId={t.operationId} role={t.rolePartenaire} onOuvert={retenir} onAjoute={onPartenaire} />}
      action={peutModifierTache(t, moi, peutModifier) && (
        <>
          {mail && <EcrirePourTache tache={t} mail={mail} onCocher={cocher} />}
          <AjoutPourTache tache={t} depot={depot} onCocher={cocher} />
        </>
      )}
    />
  )
  const toutSansObjet = async (liste: Tache[]) => {
    setErreurLot(null)
    try { onEcrites(await modifierTaches(liste.map((t) => t.id), { statut: 'sans_objet' })) } catch (err) { setErreurLot(messageErreurTache(err)) }
  }

  return (
    <section aria-label="À faire">
      <div className={`${CARTE_TACHES} @container fiche:[--cs-tache-x:20px]`} {...proprietes}>
        {!seulementFaites && (
          <div className={`flex items-baseline justify-between gap-3 pb-1 pt-4 ${duClient ? '' : 'max-fiche:hidden'} ${MARGE_TACHE}`}>
            <h2 className="cs-h2">À faire{reste > 0 && <> <span className="text-[var(--cs-mist)]"><Nombre n={reste} /></span></>}</h2>
            <BoutonTache amorce={{ dossier }} />
          </div>
        )}
        {(erreur || erreurLot) && <Alerte ton="erreur" className="mx-4 my-3">{erreur ?? erreurLot}</Alerte>}

        {affichees.length > 0 && <ul>{affichees.map(({ tache, coche, sortante }) => ligne(tache, { coche, sortante }))}</ul>}

        {aPreparer && peutModifier && nbPrevues !== null && nbPrevues > 0 ? (
          <div className={`flex flex-wrap items-center justify-between gap-x-5 gap-y-3 py-3.5 ${MARGE_TACHE} ${affichees.length > 0 ? 'border-t border-[var(--cs-line-soft)]' : ''}`}>
            <p className="min-w-0 flex-[1_1_260px] text-[14px] leading-snug" style={{ color: 'var(--cs-ink)' }}>
              {nbPrevues} tâches prévues à cette étape. Cochez ce qui est déjà fait, Studio suit le reste.
            </p>
            <button type="button" aria-haspopup="dialog" className="cs-btn cs-btn-primary" onClick={() => setPreparation([aPreparer])}>Préparer la liste</button>
          </div>
        ) : affichees.length === 0 && !duClient && (
          <p className={`flex items-center gap-2.5 py-3.5 text-[14px] ${MARGE_TACHE}`} style={{ color: 'var(--cs-mist)' }}>
            {rangees.length > 0 && <CheckIcon size={17} strokeWidth={2.4} className="shrink-0" style={{ color: 'var(--cs-pos)' }} aria-hidden="true" />}
            {etape && nbAilleurs > 0 ? 'Rien à faire à cette étape.' : 'Rien à faire pour l’instant.'}
          </p>
        )}

        {nbAilleurs > 0 && (
          <div className="border-t border-[var(--cs-line-soft)]">
            <Deplier ouvert={autresOuvertes} controle={`${id}-autres`} onClick={() => setAutresOuvertes((o) => !o)}>Autres étapes, {nbAilleurs} à faire</Deplier>
            <div id={`${id}-autres`} hidden={!autresOuvertes}>
              {ailleurs.map((g) => (
                <div key={g.etape} className="border-t border-[var(--cs-line-soft)]">
                  <TitreGroupe action={peutModifier && g.taches.length > 1 && (
                    <button type="button" className="cs-cible text-[13px] font-semibold text-[var(--cs-mist)] hover:text-[var(--cs-navy)] hover:underline" onClick={() => void toutSansObjet(g.taches)} aria-label={`Tout passer sans objet : ${LIBELLES_ETAPE[g.etape]}`}>
                      Tout passer sans objet
                    </button>
                  )}>{LIBELLES_ETAPE[g.etape]}</TitreGroupe>
                  <ul>{g.taches.map((t) => ligne(t))}</ul>
                </div>
              ))}
            </div>
          </div>
        )}

        {rangees.length > 0 && (
          <div className="border-t border-[var(--cs-line-soft)] first:border-t-0">
            <Deplier discret ouvert={faitesOuvertes} controle={`${id}-faites`} onClick={() => setFaitesOuvertes((o) => !o)}>
              {/* Sans le titre au-dessus, la ligne dit de quoi elle parle */}
              {seulementFaites && 'Tâches : '}
              {[nbFaites > 0 && `${nbFaites} faite${nbFaites > 1 ? 's' : ''}`, nbSansObjet > 0 && `${nbSansObjet} sans objet`].filter(Boolean).join(', ')}
            </Deplier>
            <ul id={`${id}-faites`} hidden={!faitesOuvertes}>
              {rangees.map((t) => (
                <LigneRangee key={t.id} t={t} comptes={comptes} moi={moi} modifiable={peutModifierTache(t, moi, peutModifier)} onRouvrir={() => rouvrir(t)} onOuvrir={() => onOuverte(t.id)} />
              ))}
            </ul>
          </div>
        )}
      </div>
      <p className="sr-only" role="status">{annonce}</p>
      {!duClient && <div className="px-1 pt-1.5 fiche:hidden"><BoutonTache amorce={{ dossier }} /></div>}

      <PanneauTache
        tache={enPanneau} onFermer={() => onOuverte(null)} dossier={null} jour={jour} moi={moi} comptes={comptes}
        modifiable={!!enPanneau && peutModifierTache(enPanneau, moi, peutModifier)}
        onModifiee={(t) => onEcrites([t])} onCocher={cocher} onRouvrir={rouvrir} onRetiree={onRelire} onVoirCommentaire={onVoirCommentaire} depot={depot} mail={mail}
      />
      <PreparationDossier dossiers={preparation} onFermer={() => setPreparation(null)} onPrepare={onRelire} comptes={comptes} moi={moi?.id ?? null} enPlace />
    </section>
  )
}

/** Nombre de tâches que l'étape créerait, quand le dossier est à préparer ; null tant qu'il n'est pas lu. */
function useNombrePrevu(d: DossierAPreparer | null): number | null {
  const [lu, setLu] = useState<{ situation: string; nombre: number } | null>(null)
  const { operationId, situation } = d ?? {}
  useEffect(() => {
    if (!operationId || !situation) return
    let annule = false
    lireModelesEtape(operationId).then((l) => { if (!annule) setLu({ situation, nombre: l.length }) }).catch(() => undefined)
    return () => { annule = true }
  }, [operationId, situation])
  return lu && lu.situation === situation ? lu.nombre : null
}

/** Tâche faite ou sans objet : qui, quand, et une case pour la rouvrir. */
function LigneRangee({ t, comptes, moi, modifiable, onRouvrir, onOuvrir }: { t: Tache; comptes: Compte[]; moi: Compte | null; modifiable: boolean; onRouvrir: () => void; onOuvrir: () => void }) {
  const qui = t.traiteePar === moi?.id ? 'vous' : comptes.find((c) => c.id === t.traiteePar)?.nom.split(/\s+/)[0] ?? null
  return (
    <li className={`flex items-start gap-3 border-t border-[var(--cs-line-soft)] ${MARGE_TACHE}`}>
      <span className="pt-[9px] pointer-coarse:pt-2.5">
        {t.statut === 'faite' ? <CaseTache cochee libelle={t.titre} desactivee={!modifiable} onChange={onRouvrir} /> : (
          <button type="button" aria-label={`Rouvrir : ${t.titre}`} title="Rouvrir" disabled={!modifiable} onClick={onRouvrir} className="cs-case cs-cible" data-sans-objet>
            <span className="h-[2.4px] w-2.5 rounded-full bg-current" aria-hidden="true" />
          </button>
        )}
      </span>
      <button type="button" aria-haspopup="dialog" onClick={onOuvrir} className="group flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 rounded-md py-2.5 text-left text-[14px] leading-snug focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--cs-navy)] pointer-coarse:py-3" style={{ color: 'var(--cs-mist)' }}>
        <span className="min-w-0 flex-[1_1_200px] font-medium [overflow-wrap:anywhere] group-hover:underline underline-offset-2">{t.titre}</span>
        <span className="text-[13px]">{t.statut === 'sans_objet' ? 'sans objet' : 'faite'}{qui && ` par ${qui}`}</span>
      </button>
    </li>
  )
}
