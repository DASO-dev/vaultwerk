import { t } from '../../../shared/sprache'

/** Welche Notizen eine Ansicht auslässt, zum Beispiel "384 Notizen sind nicht dabei: 06 Archiv (384)" */
export function Fehlende({ fehlt }: { fehlt: { ordner: string; anzahl: number }[] }) {
  if (!fehlt.length) return null
  return (
    <p className="leise graph-fehlt">
      {t('graph.nichtDabei', {
        n: fehlt.reduce((n, f) => n + f.anzahl, 0),
        wo: fehlt
          .slice(0, 4)
          .map((f) => `${f.ordner || t('allgemein.hauptordner')} (${f.anzahl})`)
          .concat(fehlt.length > 4 ? ['…'] : [])
          .join(', ')
      })}
    </p>
  )
}
