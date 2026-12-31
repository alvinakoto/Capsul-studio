// ============================================================
// Habillage des mails de Studio (v2, spécification section 6)
// ============================================================
// Commun au mail rapide (lib/data/notifications.ts) et au mail du matin (lib/data/mailDuMatin.ts) : bandeau, bonjour,
// corps, bouton. Des tableaux, et les styles sur chaque élément : l'équipe lit ses mails dans Outlook, qui ne connaît
// ni flex, ni feuille de style. Pas d'image ni de pixel de suivi. Importer, ne jamais recopier.

export interface Mail {
  objet: string
  texte: string
  html: string
}

/** Couleurs de l'écran, en dur : un mail ne lit pas app/globals.css. */
export const COULEURS_MAIL = { marine: '#0E2240', or: '#C9943A', orEncre: '#855E1E', encre: '#1C2433', gris: '#5F5F64', trait: '#EAE5DA', rouge: '#B23A2E' } as const

export const echapper = (t: string) =>
  t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

/** « Bonjour Quentin, » */
export function bonjour(nom: string | null): string {
  const prenom = nom?.trim().split(/\s+/)[0]
  return prenom ? `Bonjour ${prenom},` : 'Bonjour,'
}

/** Adresse absolue d'un chemin de Studio. */
export function lienAbsolu(origine: string, chemin: string): string {
  return `${origine.replace(/\/+$/, '')}/${chemin.replace(/^\/+/, '')}`
}

/** Mail complet. `corps` : HTML déjà échappé. */
export function habillerMail({ nom, corps, bouton, pied }: {
  nom: string | null
  corps: string
  bouton: { libelle: string; url: string }
  /** Dernière ligne, en gris. */
  pied?: string
}): string {
  const c = COULEURS_MAIL
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:#F7F5F1">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F7F5F1"><tr><td align="center" style="padding:24px 12px">
<!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#ffffff;border:1px solid #E5E0D6;border-radius:12px;text-align:left;font-family:Montserrat,'Segoe UI',Arial,sans-serif;font-size:15px;line-height:1.4;color:${c.encre}">
<tr><td style="background:${c.marine};border-radius:11px 11px 0 0;padding:15px 24px;color:#ffffff;font-weight:700;letter-spacing:.04em">CAPSUL <span style="color:${c.or}">STUDIO</span></td></tr>
<tr><td style="padding:22px 24px 26px">
<p style="margin:0 0 16px">${echapper(bonjour(nom))}</p>
${corps}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px"><tr><td style="background:${c.marine};border-radius:9px"><a href="${echapper(bouton.url)}" style="display:inline-block;padding:12px 20px;color:#ffffff;text-decoration:none;font-weight:600">${echapper(bouton.libelle)}</a></td></tr></table>
${pied ? `<p style="margin:18px 0 0;color:${c.gris};font-size:13px">${echapper(pied)}</p>` : ''}
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body></html>`
}

export interface LigneMail {
  titre: string
  /** Sous le titre, en gris : le dossier. */
  detail?: string | null
  /** Puis une ligne chacun : « À faire pour le vendredi 8 janvier », les tâches annoncées. */
  suite?: string[]
  /** À droite : « hier », « dans 3 j ». */
  quand?: string | null
  /** En rouge. */
  alerte?: boolean
  url: string
}

/** Lignes cliquables, séparées d'un trait. */
export function lignesMail(lignes: LigneMail[]): string {
  const c = COULEURS_MAIL
  const cellule = `border-top:1px solid ${c.trait};vertical-align:top`
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${lignes.map((l) => `<tr><td style="${cellule};padding:11px 12px 11px 0"><a href="${echapper(l.url)}" style="color:${c.marine};font-weight:600;text-decoration:none">${echapper(l.titre)}</a>${l.detail ? `<br><span style="color:${c.gris};font-size:13px">${echapper(l.detail)}</span>` : ''}${(l.suite ?? []).map((t) => `<br><span style="font-size:14px">${echapper(t)}</span>`).join('')}</td><td align="right" style="${cellule};padding:11px 0;white-space:nowrap;font-size:14px;font-weight:600;color:${l.alerte ? c.rouge : c.encre}">${l.quand ? echapper(l.quand) : ''}</td></tr>`).join('\n')}
</table>`
}

/** « À faire », « Échéances » : au-dessus des lignes d'une section. */
export const titreMail = (titre: string) =>
  `<p style="margin:22px 0 8px;color:${COULEURS_MAIL.orEncre};font-size:14px;font-weight:700">${echapper(titre)}</p>`

/** Phrase en gris, au-dessus ou en dessous des lignes : « Et 5 autres. » */
export const phraseMail = (texte: string) =>
  `<p style="margin:8px 0;color:${COULEURS_MAIL.gris};font-size:13px">${echapper(texte)}</p>`
