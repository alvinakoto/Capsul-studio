import { stripNbsp } from '@/lib/pdf/helpers';

export function fmtInt(value: number | string | undefined | null): string {
  const n = toNumber(value);
  if (n === null) return '—';
  return stripNbsp(Math.round(n).toLocaleString('fr-FR'));
}

export function fmtDec(value: number | string | undefined | null, decimals = 2): string {
  const n = toNumber(value);
  if (n === null) return '—';
  return stripNbsp(n.toLocaleString('fr-FR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }));
}

export function fmtPct(value: number | string | undefined | null): string {
  return fmtDec(value, 1);
}

export function toNumber(value: number | string | undefined | null): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = typeof value === 'number' ? value : parseFloat(String(value).replace(',', '.'));
  return Number.isNaN(n) ? null : n;
}

// Formats du rapport. Montserrat n'a pas d'espace insécable : un montant cité dans
// une phrase passe par `bloc()` (composants.tsx) pour ne jamais être coupé.

/** « 121 650 € » */
export const eur = (n: number) => `${fmtInt(n)} €`;
/** « 8,9 % » */
export const pct = (n: number) => `${fmtPct(n)} %`;
/** Montant signé, avec un vrai signe moins : « −633 € », « +105 € ». */
export const eurSigne = (n: number) => (n < 0 ? `−${fmtInt(Math.abs(n))} €` : `+${fmtInt(n)} €`);
/** Étiquette courte de graphique : « 286 k€ » à partir de 10 000 €. */
export const eurCourt = (n: number) => (Math.abs(n) >= 10000 ? `${fmtInt(Math.round(n / 1000))} k€` : eur(n));
