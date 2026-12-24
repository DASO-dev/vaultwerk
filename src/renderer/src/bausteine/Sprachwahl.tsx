import { sprachen, t } from '../../../shared/sprache'
import { dokumente } from '../zustand/dokumente'

/** Auswahl der Sprache. Danach beginnen alle Fenster in der neuen Sprache von vorn. */
export function Sprachwahl({ melde }: { melde: (hinweis: string) => void }) {
  const { wahl, mac } = window.dashboard.sprache
  const alle = sprachen()
  const setze = async (neu: string): Promise<void> => {
    try {
      // Beim Neuzeichnen darf nichts Getipptes verloren gehen.
      if ((await dokumente.sichereAlle()).length) throw new Error('Noch nicht gespeichert')
      await window.dashboard.setzeSprache(neu)
    } catch {
      melde(t('sprachwahl.fehler'))
    }
  }
  return (
    <select className="sprachwahl" aria-label={t('sprachwahl.titel')} value={wahl} onChange={(e) => void setze(e.target.value)}>
      <option value="">{t('sprachwahl.system', { name: alle.find((s) => s.code === mac)?.name ?? mac })}</option>
      {alle.map((s) => (
        <option key={s.code} value={s.code}>
          {s.name}
        </option>
      ))}
    </select>
  )
}
