import path from 'path'

// Coordonnées et interlocuteur affichés dans le rapport du simulateur.
// Le lien de rendez-vous porte ses propres paramètres UTM pour distinguer, dans
// Calendly, les rendez-vous venus du PDF de ceux venus du site.

export const CALENDLY_RAPPORT =
  'https://calendly.com/lucasulmann/15min?utm_source=rapport-simulateur&utm_medium=pdf&utm_campaign=rapport-rentabilite'

export const TELEPHONE = '09 78 81 03 30'
export const EMAIL_CONTACT = 'contact@capsul-france.com'

export const CONSEILLER = {
  prenom: 'Lucas',
  nom: 'Lucas Ulmann',
  role: 'Dirigeant de Capsul, votre interlocuteur',
  portrait: path.join(process.cwd(), 'public', 'rapport', 'lucas-ulmann.jpg'),
}

/** Chiffres de preuve, les mêmes que sur capsul-france.com. */
export const PREUVES: [string, string][] = [
  ['200+', 'projets accompagnés'],
  ['30+ M€', 'investis par nos clients'],
  ['4,9/5', 'sur Google, 49 avis'],
]
