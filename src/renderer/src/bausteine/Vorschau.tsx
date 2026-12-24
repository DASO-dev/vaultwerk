import { useState } from 'react'
import type { Erscheinung } from '../../../shared/schnittstelle'

export const vorschautage = {
  heute: { name: 'Heute', zeit: null },
  auftrag: { name: 'Mo 04.01.2027, 10:20', zeit: new Date(2027, 0, 4, 10, 20) },
  pruefung: { name: 'Mi 17.03.2027, 07:00', zeit: new Date(2027, 2, 17, 7, 0) }
} satisfies Record<string, { name: string; zeit: Date | null }>
export type Vorschautag = keyof typeof vorschautage

/** Nur mit der Testkopie sichtbar: Startseite an einem anderen Tag ansehen */
export function Vorschau({ tag, waehle }: { tag: Vorschautag; waehle: (tag: Vorschautag) => void }) {
  const [erscheinung, setErscheinung] = useState<Erscheinung>('system')
  return (
    <div className="vorschau">
      <p>Testkopie</p>
      <select aria-label="Tag" value={tag} onChange={(e) => waehle(e.target.value as Vorschautag)}>
        {Object.entries(vorschautage).map(([id, t]) => (
          <option key={id} value={id}>
            {t.name}
          </option>
        ))}
      </select>
      <select
        aria-label="Erscheinungsbild"
        value={erscheinung}
        onChange={(e) => {
          const wert = e.target.value as Erscheinung
          setErscheinung(wert)
          void window.dashboard.setzeErscheinung(wert)
        }}
      >
        <option value="system">Wie das System</option>
        <option value="light">Hell</option>
        <option value="dark">Dunkel</option>
      </select>
    </div>
  )
}
