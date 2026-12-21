'use client'

import { useEffect, useRef } from 'react'
import { parmi, useEtatGarde } from '@/lib/hooks/etatGarde'
import { WizardState } from './WizardShell'
import { prixProjetDepuisSaisie, alerteApportDepuisSaisie } from './calculsSaisie'
import AlerteApport from '@/components/projects/AlerteApport'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { euros } from '@/lib/utils/format'

interface Props {
  state: WizardState
  setField: <K extends keyof WizardState>(field: K, value: WizardState[K]) => void
}

function FieldInput({
  id, label, value, onChange, suffix, step = 1, hint, estimate,
}: {
  id: string
  label: string
  value: number | ''
  onChange: (v: number | '') => void
  suffix?: string
  step?: number
  hint?: string
  estimate?: { checked: boolean; onChange: (v: boolean) => void }
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id} className="whitespace-nowrap">{label}</Label>
        {estimate && (
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[11px] font-semibold" style={{ color: estimate.checked ? 'var(--cs-gold-ink)' : 'var(--cs-mist)' }}>Estimation</span>
            <Switch checked={estimate.checked} onCheckedChange={estimate.onChange} />
          </div>
        )}
      </div>
      <div className="relative">
        <Input
          id={id}
          type="number"
          min={0}
          step={step}
          value={value}
          onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
          className={(suffix ? 'pr-8' : '') + (estimate?.checked ? ' bg-[#FCF8F0] border-[#E9D9BC]' : '')}
        />
        {suffix && (
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
            {suffix}
          </span>
        )}
      </div>
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  )
}

const DUREES = [10, 15, 20, 25]

// Apport en € ou en % : le dernier choix est gardé sur l'appareil (lib/hooks/etatGarde.ts) ; sans prix de
// projet, la saisie en % n'est pas possible.
const validerModeApport = parmi<'eur' | 'pct'>(['eur', 'pct'])

export default function BlocD({ state, setField }: Props) {
  const [modeApport, setApportMode] = useEtatGarde<'eur' | 'pct'>('capsul.pref.saisie-apport', 'eur', { valider: validerModeApport })
  const apportAvantComptant = useRef<number | ''>('')

  const { prixProjetTotal } = prixProjetDepuisSaisie(state)
  const apportMode = modeApport === 'pct' && prixProjetTotal > 0 ? 'pct' : 'eur'
  const apportEuros = Number(state.apport) || 0
  const apportPct = prixProjetTotal > 0 ? Math.round((apportEuros / prixProjetTotal) * 1000) / 10 : 0

  // Achat comptant = financement 100% fonds propres : l'apport est asservi
  // au prix total du projet et reste verrouillé tant que ce mode est actif,
  // pour éviter qu'il ne garde un reliquat saisi en mode bancaire.
  useEffect(() => {
    if (state.is_comptant && state.apport !== prixProjetTotal) {
      setField('apport', prixProjetTotal)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.is_comptant, prixProjetTotal])

  return (
    <div className="space-y-6">

      {/* Toggle mode financement */}
      <div>
        <Label className="mb-2 block text-sm font-medium">Mode de financement</Label>
        <div
          className="flex rounded-lg overflow-hidden"
          style={{ border: '1px solid var(--cs-line)' }}
        >
          <button
            type="button"
            onClick={() => {
              setField('is_comptant', false)
              setField('apport', apportAvantComptant.current)
            }}
            className="flex-1 py-3 text-sm font-semibold transition-colors"
            style={{
              backgroundColor: !state.is_comptant ? '#0E2240' : '#F7F5F1',
              color: !state.is_comptant ? '#fff' : '#6E6E73',
            }}
          >
            Financement bancaire
          </button>
          <button
            type="button"
            onClick={() => {
              apportAvantComptant.current = state.apport
              setField('is_comptant', true)
              setField('apport', prixProjetTotal)
            }}
            className="flex-1 py-3 text-sm font-semibold transition-colors"
            style={{
              backgroundColor: state.is_comptant ? '#0E2240' : '#F7F5F1',
              color: state.is_comptant ? '#fff' : '#6E6E73',
              borderLeft: '1px solid var(--cs-line)',
            }}
          >
            Achat comptant
          </button>
        </div>
      </div>

      {/* Apport — toujours visible */}
      <Card>
        <CardHeader>
          <CardTitle>
            {state.is_comptant ? 'Apport' : 'Apport & durée'}
          </CardTitle>
        </CardHeader>
        <CardContent className={`grid grid-cols-1 gap-4 ${!state.is_comptant ? 'md:grid-cols-2' : ''}`}>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="apport" className="whitespace-nowrap">Apport personnel</Label>
              <div className="flex rounded-md border text-xs shrink-0" style={{ borderColor: 'var(--cs-line)' }}>
                <button
                  type="button"
                  disabled={state.is_comptant}
                  onClick={() => setApportMode('eur')}
                  className="cs-cible-y px-2 py-1 transition first:rounded-l-[5px] last:rounded-r-[5px]"
                  style={{
                    backgroundColor: apportMode === 'eur' ? '#0E2240' : '#F7F5F1',
                    color: apportMode === 'eur' ? '#fff' : '#6E6E73',
                    cursor: state.is_comptant ? 'not-allowed' : 'pointer',
                  }}
                >€</button>
                <button
                  type="button"
                  disabled={state.is_comptant}
                  onClick={() => prixProjetTotal > 0 && setApportMode('pct')}
                  className="cs-cible-y px-2 py-1 transition first:rounded-l-[5px] last:rounded-r-[5px]"
                  style={{
                    backgroundColor: apportMode === 'pct' ? '#0E2240' : '#F7F5F1',
                    color: apportMode === 'pct' ? '#fff' : prixProjetTotal > 0 ? '#6E6E73' : '#C0BDB7',
                    borderLeft: '1px solid var(--cs-line)',
                    cursor: state.is_comptant || prixProjetTotal === 0 ? 'not-allowed' : 'pointer',
                  }}
                >%</button>
              </div>
            </div>
            <div className="relative">
              <Input
                id="apport"
                type="number"
                min={0}
                step={apportMode === 'eur' ? 1000 : 1}
                value={apportMode === 'eur' ? state.apport : apportPct}
                disabled={state.is_comptant}
                onChange={(e) => {
                  const v = e.target.value === '' ? '' : Number(e.target.value)
                  if (apportMode === 'eur') {
                    setField('apport', v)
                  } else if (prixProjetTotal > 0) {
                    setField('apport', Math.round((Number(v) / 100) * prixProjetTotal))
                  }
                }}
                className="pr-8 disabled:opacity-70 disabled:cursor-not-allowed"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                {apportMode === 'eur' ? '€' : '%'}
              </span>
            </div>
            {apportMode === 'eur' && prixProjetTotal > 0 && apportEuros > 0 && (
              <p className="text-[11px] text-muted-foreground">
                soit {apportPct.toFixed(1)}{'\u00a0'}% du projet
              </p>
            )}
            {apportMode === 'pct' && (
              <p className="text-[11px] text-muted-foreground">
                soit {euros(apportEuros)}
              </p>
            )}
            {state.is_comptant && (
              <p className="text-[11px] text-muted-foreground">
                {'Financement 100\u00a0% fonds propres'}, calculé automatiquement et non modifiable
              </p>
            )}
          </div>

          <AlerteApport alerte={alerteApportDepuisSaisie(state)} className="md:col-span-2 md:order-last" />

          {!state.is_comptant && (
            <div className="space-y-1.5">
              <Label>Durée du crédit</Label>
              <div className="flex gap-2">
                {DUREES.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setField('duree_annees', d)}
                    className="flex-1 py-2 pointer-coarse:min-h-11 rounded-md text-sm border transition"
                    style={
                      state.duree_annees === d
                        ? { backgroundColor: '#0E2240', color: '#fff', borderColor: '#0E2240', fontWeight: 600 }
                        : { backgroundColor: '#fff', color: '#0E2240', borderColor: 'var(--cs-line)' }
                    }
                  >
                    {d} ans
                  </button>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Encadré comptant ou carte taux */}
      {state.is_comptant ? (
        <div
          className="rounded-xl px-5 py-4 text-sm"
          style={{ backgroundColor: '#EDE9E1', border: '1px solid var(--cs-line)' }}
        >
          <p className="font-semibold" style={{ color: '#0E2240' }}>
            Achat comptant sélectionné
          </p>
          <p className="mt-1" style={{ color: '#6E6E73' }}>
            Aucun recours au crédit : les champs taux, durée et assurance
            ne s'appliquent pas. Le moteur de calcul et les PDF
            s'adapteront automatiquement.
          </p>
        </div>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Taux</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <FieldInput
              id="taux_interet"
              label="Taux d'intérêt"
              value={state.taux_interet_pct}
              onChange={(v) => setField('taux_interet_pct', v)}
              suffix="%"
              step={0.01}
              hint="Taux nominal annuel hors assurance"
              estimate={{
                checked: state.taux_interet_estime,
                onChange: (v) => setField('taux_interet_estime', v),
              }}
            />
            <FieldInput
              id="taux_assurance"
              label="Taux assurance"
              value={state.taux_assurance_pct}
              onChange={(v) => setField('taux_assurance_pct', Number(v) || 0)}
              suffix="%"
              step={0.01}
              hint="Optionnel : inclus dans la mensualité si renseigné"
              estimate={{
                checked: state.taux_assurance_estime,
                onChange: (v) => setField('taux_assurance_estime', v),
              }}
            />
          </CardContent>
        </Card>
      )}

    </div>
  )
}
