'use client'

import { useEffect, useRef, useState } from 'react'
import { ExternalLinkIcon, PencilIcon, PlusIcon, SendIcon } from 'lucide-react'
import PiecesJointes from './PiecesJointes'
import { ApercuSignature } from './VueSignature'
import { CurseurTenu, clavierPerdu, donnerClavier, montrerPassage, prendreClavier, rendreClavier } from './clavier'
import { AdresseManquante, SaisieCopies } from './destinataires'
import { PuceRetirable, Puces, Rang } from './puces'
import { clePiece, destinataire, joignable, type AmorceMail, type Obstacle } from './redaction'
import type { RedactionMail } from './useRedaction'
import { Alerte, Puce } from '@/components/clients/champs'
import { BandeauBrouillon } from '@/components/ui/bandeau-brouillon'
import { CaseExpliquee } from '@/components/ui/case-expliquee'
import { PiedFeuille } from '@/components/ui/feuille'
import { Textarea } from '@/components/ui/textarea'
import { CORPS_MAX, OBJET_MAX, cleModele, messageErreurMail } from '@/lib/data/mails'
import type { ModeMails } from '@/lib/serveur/modeMails'
import { nomPersonne, type Personne } from '@/lib/supabase/clients'
import { liensEcrire } from '@/lib/supabase/operations'

/** Qui pourra relire le mail (décision d'Alvin, 30 décembre 2026) : dit avant l'envoi. */
export const QUI_RELIT = 'Part de votre boîte Outlook. Le chargé du client, le référent et les admins pourront le relire.'

const BANDEAUX: Partial<Record<ModeMails, string>> = {
  simulation: 'Recette : l’envoi est simulé, aucun client ne reçoit rien.',
  essai: 'Essai : le mail part vers la boîte d’essai, jamais vers le client.',
}
const JOUR_ET_HEURE = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })
/** Où compléter ce qui manque, quand ce n'est ni l'objet ni le texte. */
const CHAMP_MANQUANT: Partial<Record<Obstacle['champ'], string>> = {
  a: '[data-puces]', refus: '[data-refus]', personne: '[data-adresse-personne]', copie: '[data-adresse-copie]', pieces: '[data-pieces] [data-puce]',
}

/** Le mail : à qui, le modèle, l'objet, le texte et les pièces. Ce qu'il contient et ce qu'il devient : useRedaction.ts. */
export default function Redaction({ m, amorce, mode, onJoindre, onModele, onSignature, onFermer }: {
  m: RedactionMail
  amorce: AmorceMail
  mode: ModeMails
  onJoindre: () => void
  /** Modifier le modèle choisi, ou garder ce texte comme modèle. */
  onModele: (garderTexte: boolean) => void
  onSignature: () => void
  onFermer: () => void
}) {
  const { donnees, etat, r, fige, tache } = m
  const { client } = donnees
  const champObjet = useRef<HTMLInputElement>(null)
  const champCorps = useRef<HTMLTextAreaElement>(null)
  const boutonEnvoyer = useRef<HTMLButtonElement>(null)
  const rangModeles = useRef<HTMLDivElement>(null)
  /** « + Copie » touché : le champ prend le clavier. De retour d'une autre vue, il ne le prend plus. */
  const [copieOuverte, setCopieOuverte] = useState(false)

  // « Envoyer », grisé le temps de l'envoi, a perdu le clavier : refusé, il le reprend
  const phaseAvant = useRef(m.phase)
  useEffect(() => {
    if (phaseAvant.current === 'envoi' && m.phase === 'saisie' && clavierPerdu()) prendreClavier(boutonEnvoyer.current)
    phaseAvant.current = m.phase
  }, [m.phase])
  // Sur téléphone, les modèles défilent : celui qui est choisi se voit
  useEffect(() => {
    const rang = rangModeles.current
    const choisi = rang?.querySelector<HTMLElement>(`[data-modele="${etat.modele}"] button`)
    if (rang && choisi) rang.scrollLeft = choisi.offsetLeft - (rang.clientWidth - choisi.offsetWidth) / 2
  }, [etat.modele])

  const montrer = (o: Obstacle) => {
    if (CHAMP_MANQUANT[o.champ]) return donnerClavier(CHAMP_MANQUANT[o.champ]!)
    const champ = o.champ === 'objet' ? champObjet.current : champCorps.current
    prendreClavier(champ)
    if (champ && o.passage) montrerPassage(champ, o.passage)
    else champ?.scrollIntoView({ block: 'center' })
  }
  const auModele = (modele: string) => rendreClavier(`[data-modele="${modele}"] button`)
  const ecrireA = (p: Personne) => { m.modifier((x, e) => x.changer(e, { a: [...e.a, destinataire(p)] })); rendreClavier(`[data-puce="${p.id}"]`) }
  const nePasEcrireA = (id: string) => m.modifier((x, e) => x.changer(e, { a: e.a.filter((d) => d.id !== id) }))

  const courant = r.modeles.find((x) => cleModele(x) === etat.modele) ?? null
  const lien = liensEcrire(r.adresses(etat), etat.objet, { copies: r.poserCopies(etat).copies, corps: etat.corps })
  const sansPieces = etat.pieces.length > 0 ? ' (sans les pièces jointes)' : ''
  const versOutlook = lien && (
    <>
      <a href={lien.outlook} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-[13.5px] font-semibold text-[var(--cs-navy)] underline-offset-2 hover:underline pointer-coarse:hidden">
        Ouvrir dans Outlook{sansPieces}<ExternalLinkIcon size={13} strokeWidth={2.2} className="shrink-0" aria-hidden="true" />
      </a>
      <a href={lien.mailto} className="hidden min-h-11 items-center gap-1.5 text-[14px] font-semibold text-[var(--cs-navy)] pointer-coarse:inline-flex">
        Ouvrir dans mon application de mail{sansPieces}<ExternalLinkIcon size={13} strokeWidth={2.2} className="shrink-0" aria-hidden="true" />
      </a>
    </>
  )
  const { autre, efface } = m
  const tropLourd = r.tropLourd(etat)
  return (
    <>
      <fieldset disabled={fige} className="min-w-0">
        <legend className="sr-only">Mail</legend>
        <div className="mb-2 space-y-2 empty:hidden">
          {BANDEAUX[mode] && <Alerte ton="attention">{BANDEAUX[mode]}</Alerte>}
          {!donnees.peutEcrire && <Alerte ton="attention">{messageErreurMail('acces_refuse')} Vous pouvez ouvrir ce mail dans Outlook.</Alerte>}
          {amorce.ficheId && !m.reprise && !donnees.fiches.some((f) => f.id === amorce.ficheId) && <Alerte ton="attention">Cette fiche n’est plus liée à ce client : elle n’est pas jointe.</Alerte>}
          {m.reprise && !fige && <BandeauBrouillon enregistreLe={m.reprise.enregistreLe} detail={m.note ?? undefined} onRepartir={() => { m.repartir(); rendreClavier('[data-remettre]') }} />}
          {efface && (
            <Alerte ton="attention">
              {efface.valeurs.objet.trim() ? `« ${efface.valeurs.objet.trim()} » est effacé.` : 'Votre mail est effacé.'}
              <button type="button" data-remettre className="cs-cible ml-2 underline underline-offset-2" onClick={() => m.remettre(efface)}>Le remettre</button>
            </Alerte>
          )}
          {autre && (
            <Alerte ton="attention">
              {autre.valeurs.tente ? 'Un envoi à ce client est resté sans réponse' : 'Un autre mail à ce client attend, commencé'} le {JOUR_ET_HEURE.format(autre.enregistreLe)}{autre.valeurs.objet.trim() && <> : « {autre.valeurs.objet.trim()} »</>}.
              <span className="mt-1.5 flex flex-wrap gap-2">
                <button type="button" className="cs-btn !h-[34px]" onClick={() => m.reprendre(autre)}>{autre.valeurs.tente ? 'Voir s’il est parti' : 'Le reprendre'}</button>
                <button type="button" className="cs-btn !h-[34px]" onClick={() => { m.supprimer(autre); rendreClavier('[data-remettre]') }}>Le supprimer</button>
              </span>
            </Alerte>
          )}
          {m.gardeRefusee && <Alerte ton="attention">Ce navigateur ne garde pas votre texte : envoyez-le avant de fermer cette fenêtre.</Alerte>}
        </div>

        <Rang libelle="À">
          <Puces libelle="Destinataires">
            {etat.a.map((d) => ({ ...d, refus: r.sansAdresse(d)?.court })).filter((d) => d.refus).map((d) => (
              <PuceRetirable key={d.id} cle={d.id} refus={d.refus} retrait={`Ne pas écrire à ${d.nom}`} onRetirer={() => nePasEcrireA(d.id)}>{d.nom}</PuceRetirable>
            ))}
            {client.personnes.map((p) => {
              const nom = nomPersonne(p)
              if (!joignable(p)) {
                return (
                  <AdresseManquante
                    key={p.id} personne={p} saisie={etat.enSaisie.adresses[p.id]}
                    onSaisie={(texte) => m.modifier((_, e) => ({ ...e, enSaisie: { ...e.enSaisie, adresses: { ...e.enSaisie.adresses, [p.id]: texte } } }))}
                    onAdresse={(email) => { m.poserAdresse(p.id, email); rendreClavier(`[data-puce="${p.id}"]`) }}
                  />
                )
              }
              return etat.a.some((d) => d.id === p.id)
                ? <PuceRetirable key={p.id} cle={p.id} titre={p.email} retrait={`Ne pas écrire à ${nom}`} onRetirer={() => nePasEcrireA(p.id)}>{nom}</PuceRetirable>
                : <button key={p.id} type="button" className="cs-ajout" onClick={() => ecrireA(p)}><PlusIcon size={14} strokeWidth={2.4} aria-hidden="true" />{nom}</button>
            })}
            {client.personnes.length === 0 && <p className="py-1.5 text-[13.5px]" style={{ color: 'var(--cs-mist)' }}>Aucune personne sur ce client. Ajoutez-en une depuis sa fiche.</p>}
            {etat.copies.length === 0 && etat.enSaisie.copie === null && client.personnes.some((p) => p.email) && (
              <button type="button" className="cs-ajout sm:ml-auto" onClick={() => { setCopieOuverte(true); m.modifier((_, e) => ({ ...e, enSaisie: { ...e.enSaisie, copie: '' } })) }}><PlusIcon size={14} strokeWidth={2.4} aria-hidden="true" />Copie</button>
            )}
          </Puces>
        </Rang>
        {(etat.copies.length > 0 || etat.enSaisie.copie !== null) && (
          <Rang libelle="Copie">
            <SaisieCopies
              copies={etat.copies} saisie={etat.enSaisie.copie ?? ''} refus={r.copieRefusee(etat)} equipe={donnees.equipe} ouverte={copieOuverte}
              onSaisie={(copie) => m.modifier((_, e) => ({ ...e, enSaisie: { ...e.enSaisie, copie } }))} onPoser={(texte) => m.modifier((x, e) => x.poserCopies(e, texte))}
              onRetirer={(c) => m.modifier((_, e) => ({ ...e, copies: e.copies.filter((x) => x !== c), enSaisie: { ...e.enSaisie, copie: e.enSaisie.copie ?? '' } }))}
            />
          </Rang>
        )}

        <Rang libelle="Modèle" bord>
          <div ref={rangModeles} className="flex items-center gap-2 max-sm:-mx-5 max-sm:overflow-x-auto max-sm:px-5 max-sm:[scrollbar-width:none] sm:flex-wrap" role="group" aria-label="Modèle">
            {[{ cle: '', nom: 'Aucun' }, ...r.modeles.map((x) => ({ cle: cleModele(x), nom: x.nom }))].map((x) => (
              <span key={x.cle} data-modele={x.cle} className="contents"><Puce actif={x.cle === etat.modele} onClick={() => m.choisirModele(x.cle)}>{x.nom}</Puce></span>
            ))}
            {courant && (
              <button type="button" data-vue="modele" className="cs-ajout !text-[var(--cs-mist)] hover:!bg-[var(--cs-ivory)] hover:!text-[var(--cs-navy)] max-sm:hidden" aria-label={`Modifier le modèle ${courant.nom}`} onClick={() => onModele(false)}>
                <PencilIcon size={13} strokeWidth={2.2} aria-hidden="true" />Modifier
              </button>
            )}
          </div>
          {m.remplacement !== null && (
            <RemplacerTexte
              par={m.remplacement === '' ? 'un mail vide' : `« ${r.texte(m.remplacement).nom} »`}
              onOui={() => { m.appliquer(m.remplacement!); auModele(m.remplacement!) }} onNon={() => { m.garderTexte(); auModele(etat.modele) }}
            />
          )}
        </Rang>

        <Rang libelle="Objet" pour="mail-objet">
          <input
            ref={champObjet} id="mail-objet" className="cs-input font-semibold" style={{ color: 'var(--cs-navy)' }} value={etat.objet} maxLength={OBJET_MAX} autoComplete="off"
            onChange={(ev) => { const objet = ev.target.value; m.modifier((_, e) => ({ ...e, objet })) }}
          />
          <CurseurTenu champ={champObjet} texte={etat.objet} />
        </Rang>

        <div className="mt-1 rounded-xl border border-[var(--cs-line)] bg-white transition-[border-color,box-shadow] has-[textarea:focus-visible]:border-[var(--cs-navy)] has-[textarea:focus-visible]:shadow-[0_0_0_3px_rgba(14,34,64,.08)]">
          <Textarea
            ref={champCorps} aria-label="Texte du mail" minRows={8} maxLength={CORPS_MAX} value={etat.corps}
            onChange={(ev) => { const corps = ev.target.value; m.modifier((_, e) => ({ ...e, corps })) }}
            className="rounded-xl border-0 bg-transparent px-4 pb-2 pt-3.5 text-[14px] leading-[1.55] focus-visible:border-0 focus-visible:shadow-none"
          />
          <CurseurTenu champ={champCorps} texte={etat.corps} />
          <div className="mx-4 flex items-end justify-between gap-3 border-t border-[var(--cs-line-soft)] py-3 max-sm:flex-col max-sm:items-start max-sm:gap-1 max-sm:pb-1">
            <ApercuSignature signataire={donnees.signataire} image={donnees.image} />
            <button type="button" data-vue="signature" className="cs-ajout shrink-0 !text-[var(--cs-mist)] hover:!bg-[var(--cs-ivory)] hover:!text-[var(--cs-navy)]" aria-label="Modifier ma signature" onClick={onSignature}>
              {donnees.image ? 'Modifier' : 'Ma signature'}
            </button>
          </div>
        </div>
        <div className="mt-1.5 flex flex-wrap gap-x-5 empty:hidden">
          {m.retouche && etat.corps.trim() && <button type="button" className="cs-ajout" onClick={() => onModele(true)}>Garder ce texte comme modèle</button>}
          {/* Sur téléphone, les modèles défilent : ce bouton y serait hors de l'écran */}
          {courant && (
            <button type="button" data-vue="modele" className="cs-ajout !text-[var(--cs-mist)] sm:hidden" onClick={() => onModele(false)}>
              <PencilIcon size={13} strokeWidth={2.2} aria-hidden="true" />Modifier le modèle « {courant.nom} »
            </button>
          )}
        </div>

        {/* Trop lourd : dit ici, puis en bas à côté d'« Envoyer » une fois l'envoi demandé */}
        <PiecesJointes
          etat={r.poserCopies(etat)} r={r} envois={donnees.envois} tropLourd={m.obstacle?.texte === tropLourd ? null : tropLourd} onJoindre={onJoindre} onReessayer={(id) => { m.reessayerFiche(id); rendreClavier(`[data-puce="${id}"]`) }}
          onRetirer={(cle) => m.modifier((x, e) => x.changer(e, { pieces: e.pieces.filter((p) => clePiece(p) !== cle) }))}
        />

        {tache && (
          <CaseExpliquee className="mt-4" cochee={m.tacheFaite} titre="Marquer la tâche comme faite" libelle={`Marquer comme faite : ${tache.titre}`} desactivee={fige} onChange={m.basculerTache}>
            {tache.titre}
          </CaseExpliquee>
        )}
        <div className="mt-1 sm:hidden">
          {versOutlook}
          <p className="cs-hint mt-1 pb-2" aria-hidden="true">{QUI_RELIT}</p>
        </div>
      </fieldset>

      <PiedFeuille>
        {(m.retour || m.obstacle) && (
          <div className="mb-1 w-full">
            {m.retour ? <Alerte ton={m.retour.ton}>{m.retour.texte}</Alerte>
              : m.obstacle?.passage ? (
                <Alerte ton="attention" className="max-sm:!py-2">
                  À compléter avant l’envoi : {m.obstacle.texte}{' '}
                  <button type="button" className="cs-cible ml-1 underline underline-offset-2 disabled:opacity-50" disabled={m.bloque} onClick={() => m.valider(true, montrer)}>Envoyer tel quel</button>
                </Alerte>
              ) : m.obstacle && <Alerte ton="erreur">{m.obstacle.texte}</Alerte>}
          </div>
        )}
        <span className="mr-auto max-sm:hidden">{versOutlook}</span>
        <button type="button" className="cs-btn cs-btn-lg px-4 max-sm:hidden" disabled={m.phase === 'envoi'} onClick={onFermer}>Fermer</button>
        <button ref={boutonEnvoyer} type="button" className="cs-btn cs-btn-primary cs-btn-lg px-5 max-sm:flex-1" disabled={m.bloque} onClick={() => m.valider(false, montrer)}>
          {m.phase === 'envoi' ? 'Envoi…' : m.phase === 'verification' ? 'Vérification…' : m.preparation ? 'Préparation des fiches…' : <><SendIcon size={16} strokeWidth={2.1} aria-hidden="true" />Envoyer</>}
        </button>
      </PiedFeuille>
      <p className="sr-only" role="status">{m.phase === 'envoi' ? 'Envoi du mail.' : m.preparation ? 'Préparation des fiches.' : ''}</p>
    </>
  )
}

/** « Remplacer votre texte par « Proposition » ? » : le clavier y va, la question se lit. */
function RemplacerTexte({ par, onOui, onNon }: { par: string; onOui: () => void; onNon: () => void }) {
  const question = `Remplacer votre texte par ${par} ?`
  return (
    <div ref={prendreClavier} tabIndex={-1} data-question role="group" aria-label={question} className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl px-3.5 py-2.5 text-[13.5px] outline-none" style={{ backgroundColor: 'var(--cs-ivory)', color: 'var(--cs-ink)' }}>
      <span className="min-w-0 flex-1 font-medium">{question}</span>
      <button type="button" className="cs-btn" onClick={onOui}>Remplacer</button>
      <button type="button" className="cs-btn" onClick={onNon}>Garder mon texte</button>
    </div>
  )
}
