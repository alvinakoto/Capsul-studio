'use client'

import { useCallback, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { ChampTitre, ChoixPersonne, ChoixQuand } from './ChoixTache'
import { Alerte, Champ } from '@/components/clients/champs'
import type { AmorceDocuments } from '@/components/documents/AjoutDocuments'
import { AjoutPourTache } from '@/components/documents/AjoutPourTache'
import { EcrirePourTache } from '@/components/mails/EcrirePourTache'
import type { AmorceMail } from '@/components/mails/redaction'
import { ErreurBloc, EtatBloc, useBloc, useInscriptions, type Inscrire } from '@/components/suivi/blocs'
import { Feuille, FeuilleContenu } from '@/components/ui/feuille'
import { Textarea } from '@/components/ui/textarea'
import { morceauxCommentaire, nomMention } from '@/lib/data/mentions'
import { LIMITES_TACHE, blocsAide, origineEcheance, type Tache } from '@/lib/data/taches'
import type { Compte } from '@/lib/supabase/charge'
import { messageErreurTache, modifierTaches, peutSupprimerTache, supprimerTache, type ColonnesTache } from '@/lib/supabase/taches'
import { jourEtMois } from '@/lib/utils/dates'

// Panneau d'une tâche (v2, sprint 4), ouvert par un appui sur son titre : son aide, pour qui, pour quand, et ce qu'on en fait.
// En bas de l'écran sur téléphone, au centre au-delà (components/ui/feuille.tsx). Personne et date s'enregistrent seules
// (useBloc) ; fermer enregistre ce qui reste. Une tâche de la liste ne se supprime pas : elle passe « sans objet ».

export interface PropsPanneauTache {
  /** null : fermé. */
  tache: Tache | null
  onFermer: () => void
  /** Dossier, sous le titre : « 51 rue de Venise · Maxime Jolivet ». */
  dossier: string | null
  /** Vers le dossier, quand on n'y est pas déjà. */
  lienDossier?: string
  /** Sur la fiche du dossier : montre dans le fil le commentaire d'où vient la tâche. */
  onVoirCommentaire?: (id: number) => void
  jour: string
  moi: Compte | null
  comptes: Compte[]
  modifiable: boolean
  onModifiee: (t: Tache) => void
  onCocher: (t: Tache) => void
  onRouvrir: (t: Tache) => void
  /** Passée « sans objet », ou supprimée : la liste se relit. */
  onRetiree: (t: Tache) => void
  /** Où ranger le document que la tâche attend (« + Ajouter un devis »). */
  depot: Pick<AmorceDocuments, 'dossier' | 'noms'> | null
  /** À qui écrire, si la tâche demande un mail (« Écrire le mail »). */
  mail?: Pick<AmorceMail, 'client' | 'operation' | 'onClient'> | null
}

export default function PanneauTache({ tache: t, onFermer, ...props }: PropsPanneauTache) {
  const { inscrire, toutEnregistrer } = useInscriptions()
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const { moi, modifiable, dossier, lienDossier, onVoirCommentaire, depot, mail } = props

  const fermer = async () => {
    if (!(await toutEnregistrer())) return false
    setErreur(null)
    onFermer()
    return true
  }
  /** Bouton du bas : ce qui reste s'enregistre, l'action part, le panneau se ferme si tout a réussi. */
  const agir = (action: () => Promise<unknown> | void) => async () => {
    setErreur(null)
    setEnvoi(true)
    try {
      if (!(await toutEnregistrer())) return
      await action()
      onFermer()
    } catch (err) {
      setErreur(messageErreurTache(err))
    } finally {
      setEnvoi(false)
    }
  }

  const supprimable = !!t && peutSupprimerTache(t, moi)
  const large = 'cs-btn cs-btn-lg'
  const pied = t && modifiable && (t.statut === 'a_faire' ? (
    <>
      {supprimable
        ? <button type="button" className={`${large} cs-btn-danger px-4`} disabled={envoi} onClick={agir(async () => { await supprimerTache(t.id); props.onRetiree(t) })}>Supprimer</button>
        : <button type="button" className={`${large} px-4`} disabled={envoi} title="Elle ne concerne pas ce dossier" onClick={agir(async () => { const [m] = await modifierTaches([t.id], { statut: 'sans_objet' }); props.onRetiree(m ?? t) })}>Sans objet</button>}
      <button type="button" className={`${large} cs-btn-primary flex-1 px-5 sm:flex-none`} disabled={envoi} onClick={agir(() => props.onCocher(t))}>Marquer comme faite</button>
    </>
  ) : (
    <button type="button" className={`${large} cs-btn-primary px-5`} disabled={envoi} onClick={agir(() => props.onRouvrir(t))}>Rouvrir</button>
  ))

  return (
    <Feuille open={!!t} onOpenChange={(o) => { if (!o) void fermer() }}>
      {t && (
        <FeuilleContenu
          titre={t.titre}
          description={dossier && (lienDossier
            ? <Link href={lienDossier} className="font-medium underline-offset-2 hover:underline">{dossier}</Link>
            : dossier)}
          pied={pied || undefined}
        >
          <Contenu key={t.id} t={t} inscrire={inscrire} {...props} />
          {modifiable && (
            <div className="mt-4 empty:hidden">
              {mail && <EcrirePourTache tache={t} mail={mail} onCocher={props.onCocher} onChoix={() => void fermer()} />}
              {depot && <AjoutPourTache tache={t} depot={depot} onCocher={props.onCocher} onChoix={() => void fermer()} />}
            </div>
          )}
          {t.activiteSourceId !== null && (onVoirCommentaire || lienDossier) && (
            <p className="mt-4 text-[13.5px]" style={{ color: 'var(--cs-mist)' }}>
              Créée depuis un commentaire.{' '}
              {lienDossier
                ? <Link href={`${lienDossier}?activite=${t.activiteSourceId}`} className="cs-link cs-cible">Le voir</Link>
                : <button type="button" className="cs-link cs-cible" onClick={async () => { const id = t.activiteSourceId; if (await fermer() && id !== null) onVoirCommentaire?.(id) }}>Le voir</button>}
            </p>
          )}
          {erreur && <Alerte ton="erreur" className="mt-4">{erreur}</Alerte>}
        </FeuilleContenu>
      )}
    </Feuille>
  )
}

function Contenu({ t, jour, moi, comptes, modifiable, onModifiee, inscrire }: Omit<PropsPanneauTache, 'tache' | 'onFermer'> & { t: Tache; inscrire: Inscrire }) {
  // Ce qui a été touché, et rien d'autre : une échéance recalculée entre-temps par la base n'est pas réécrite
  const [saisie, setSaisie] = useState<ColonnesTache>({})
  const [dateEnCours, setDateEnCours] = useState(false)
  const libre = t.modeleId === null
  const titre = saisie.titre ?? t.titre
  const detail = saisie.description !== undefined ? saisie.description ?? '' : t.description ?? ''
  const assigneId = saisie.assigne_id !== undefined ? saisie.assigne_id : t.assigneId
  const echeance = saisie.echeance !== undefined ? saisie.echeance : t.echeance
  const erreurTitre = titre.trim() ? null : 'Dites en quelques mots ce qu’il y a à faire.'
  const payload = useMemo<ColonnesTache | null>(() => (erreurTitre ? null : {
    ...saisie,
    ...(saisie.titre !== undefined ? { titre: saisie.titre.trim() } : {}),
    ...(saisie.description !== undefined ? { description: saisie.description?.trim() || null } : {}),
  }), [saisie, erreurTitre])
  const enregistrer = useCallback(async (colonnes: ColonnesTache) => {
    const [m] = await modifierTaches([t.id], colonnes)
    if (m) onModifiee(m)
  }, [t.id, onModifiee])
  const { statut, enregistrerMaintenant, erreur } = useBloc(payload, enregistrer, inscrire, messageErreurTache, dateEnCours)

  const nom = (id: string | null) => (id === moi?.id ? 'vous' : comptes.find((c) => c.id === id)?.nom ?? 'un ancien compte')
  const compte = comptes.find((c) => c.id === assigneId && c.actif) ?? null
  const origine = saisie.echeance === undefined ? origineEcheance(t) : null
  const ouverte = t.statut === 'a_faire'

  return (
    <div className="space-y-4">
      {t.description && !(libre && modifiable) && <Aide texte={t.description} comptes={comptes} />}

      {libre && modifiable && ouverte && (
        <>
          <ChampTitre id="tache-titre" valeur={titre} erreur={erreurTitre} onChange={(t) => setSaisie((s) => ({ ...s, titre: t }))} />
          <Champ id="tache-detail" label="Détail">
            <Textarea
              id="tache-detail" value={detail} minRows={2} maxLength={LIMITES_TACHE.description}
              onChange={(e) => setSaisie((s) => ({ ...s, description: e.target.value }))}
            />
          </Champ>
        </>
      )}

      {ouverte && modifiable ? (
        <>
          <ChoixPersonne
            valeur={assigneId} onChange={(id) => setSaisie((s) => ({ ...s, assigne_id: id }))} comptes={comptes} moi={moi?.id ?? null}
            aide={assigneId !== t.assigneId && compte && compte.id !== moi?.id ? `${nomMention(compte, comptes)} recevra une notification.` : null}
          />
          <ChoixQuand
            valeur={echeance} onChange={(date) => setSaisie((s) => ({ ...s, echeance: date }))} onEnCours={setDateEnCours} jour={jour}
            aide={origine && (echeance
              ? `Prévue ${origine}. Une date choisie ici ne suivra plus le dossier.`
              : `Se calculera ${origine}, dès que la date sera saisie.`)}
          />
          {((statut !== 'idle' && !dateEnCours) || !!erreurTitre) && (
            <div className="flex min-h-5 items-center" aria-live="polite">
              <EtatBloc statut={statut} aCorriger={!!erreurTitre} lectureSeule={false} onReessayer={enregistrerMaintenant} />
            </div>
          )}
          <ErreurBloc statut={statut} erreur={erreur} />
        </>
      ) : (
        <dl className="grid gap-1.5 text-[14px]" style={{ color: 'var(--cs-ink)' }}>
          <Info nom="Pour qui">{t.assigneId ? nom(t.assigneId) : 'à attribuer'}</Info>
          {t.echeance && <Info nom="Échéance">{jourEtMois(t.echeance)}</Info>}
          {t.traiteeLe && (
            <Info nom={t.statut === 'faite' ? 'Faite' : 'Sans objet'}>
              {t.traiteePar ? `par ${nom(t.traiteePar)}, ` : ''}le {jourEtMois(t.traiteeLe.slice(0, 10))}
            </Info>
          )}
        </dl>
      )}
      {!modifiable && ouverte && <p className="cs-hint">Seuls son responsable, son auteur, ceux qui interviennent sur le dossier et les admins la modifient.</p>}
    </div>
  )
}

const Info = ({ nom, children }: { nom: string; children: ReactNode }) => (
  <div className="flex gap-2"><dt className="w-[92px] shrink-0" style={{ color: 'var(--cs-mist)' }}>{nom}</dt><dd className="min-w-0 font-semibold">{children}</dd></div>
)

/** Aide de la liste ou détail d'une tâche, sur fond clair : points numérotés, liens cliquables. */
function Aide({ texte, comptes }: { texte: string; comptes: Compte[] }) {
  const lire = (t: string) => morceauxCommentaire(t, comptes).map((m, i) => (m.type === 'lien'
    ? <a key={i} href={m.url} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-2" style={{ color: 'var(--cs-navy)' }}>{m.texte}</a>
    : <span key={i}>{m.type === 'mention' ? m.nom : m.texte}</span>))
  return (
    <div className="space-y-2.5 rounded-xl px-4 py-3.5 text-[14px] leading-snug [overflow-wrap:anywhere]" style={{ backgroundColor: 'var(--cs-ivory)', color: 'var(--cs-ink)' }}>
      {blocsAide(texte).map((b, i) => (b.type === 'texte'
        ? <p key={i} className="whitespace-pre-wrap">{lire(b.texte)}</p>
        : (
          <ol key={i} className="list-decimal space-y-1.5 pl-[18px]">
            {b.points.map((p, k) => <li key={k}>{p.titre && <strong className="font-semibold" style={{ color: 'var(--cs-navy)' }}>{p.titre} : </strong>}{lire(p.texte)}</li>)}
          </ol>
        )))}
    </div>
  )
}
