import { useMemo } from 'react'
import { ausIso, isoTag } from '../../../../shared/heute'
import { ausKalender, planeTermine, unklareTermine, vaultTermine, type Termin } from '../../../../shared/termine'
import { minuten, tageBis } from '../../../../shared/zeit'
import { datumsformat, t } from '../../../../shared/sprache'
import { Inline } from '../../bausteine/Inline'
import { Karte } from '../../bausteine/Karte'
import { Quelle, type Oeffne } from '../../bausteine/Quelle'
import { Satz } from '../../bausteine/Satz'
import type { NotizKontext } from '../../notiz/kontext'
import { Kalenderfuss, useKalender } from './Kalenderwahl'

const tagName = datumsformat({ weekday: 'long', day: '2-digit', month: '2-digit' })
const kurzTag = datumsformat({ weekday: 'short', day: '2-digit', month: '2-digit' })

interface Eigenschaften {
  texte: ReadonlyMap<string, string>
  jetzt: Date
  kontext: NotizKontext
  oeffne: Oeffne
  melde: (hinweis: string) => void
}

export function Termine({ texte, jetzt, kontext, oeffne, melde }: Eigenschaften) {
  const heute = isoTag(jetzt)
  const { stand, lies } = useKalender(heute)
  const plan = useMemo(
    () => planeTermine(vaultTermine(texte), ausKalender(stand?.termine ?? []), heute),
    [texte, stand, heute]
  )
  const { danach } = plan
  const unklar = useMemo(() => unklareTermine(texte), [texte])

  const tagesname = (tag: string): string => {
    const abstand = tageBis(jetzt, ausIso(tag))
    return abstand === 0 ? t('termine.heute') : abstand === 1 ? t('termine.morgen') : tagName.format(ausIso(tag))
  }
  const vorbei = ({ bisTag, von, bis }: Termin): boolean =>
    bisTag === heute && !!(bis || von) && minuten(bis || von) <= jetzt.getHours() * 60 + jetzt.getMinutes()

  return (
    <Karte titel={t('termine.titel')} zusatz={t('termine.zeitraum')}>
      {plan.tage.map(({ tag, termine }) => (
        <div className="gruppe termintag" key={tag}>
          <h3>{tagesname(tag)}</h3>
          <ul>
            {termine.map((t, i) => (
              <li key={i} className={tag === heute && vorbei(t) ? 'vorbei' : undefined}>
                <span className="uhrzeit">{zeitspanne(t, tag)}</span>
                <span>
                  <Inline text={t.titel} kontext={kontext} />{' '}
                  <span className="leise">{t.pfad ? <Quelle name={t.quelle} pfad={t.pfad} oeffne={oeffne} /> : t.quelle}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {!plan.tage.length && <p className="leise">{t('termine.nichts')}</p>}
      {danach && (
        <p className="termin-danach leise">
          <Satz
            text="termine.danach"
            n={tageBis(jetzt, ausIso(danach.tag))}
            teile={{ titel: <Inline text={danach.titel} kontext={kontext} />, quelle: danach.quelle, tag: kurzTag.format(ausIso(danach.tag)) }}
          />
        </p>
      )}
      {unklar.length > 0 && (
        <p className="leise">
          {t('termine.unklar', { n: unklar.length })} <Quelle name={unklar[0]!.zeile} pfad={unklar[0]!.pfad} oeffne={oeffne} />
        </p>
      )}

      <Kalenderfuss stand={stand} lies={lies} melde={melde} />
    </Karte>
  )
}

/** tag ist der Tag, unter dem der Termin steht. Bei Laufendem zählt nur das Ende. */
export function zeitspanne({ tag: erster, bisTag, von, bis }: Termin, tag: string): string {
  if (bisTag > tag) return t('zeit.bis', { bis: kurzTag.format(ausIso(bisTag)) })
  if (erster < tag) return bis ? t('zeit.bis', { bis }) : t('termine.letzterTag')
  if (!von) return t('termine.ganztaegig')
  return bis ? t('zeit.spanne', { von, bis }) : von
}
