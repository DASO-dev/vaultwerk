import { ausIso } from '../../shared/heute'
import type { Tagesauftrag } from './auftrag'
import { laufenderBlock, minuten, tageBis } from '../../shared/zeit'
import { Abhaken } from '../../renderer/src/bausteine/Abhaken'
import { Inline } from '../../renderer/src/bausteine/Inline'
import { Karte } from '../../renderer/src/bausteine/Karte'
import { Quelle, type Oeffne } from '../../renderer/src/bausteine/Quelle'
import type { NotizKontext } from '../../renderer/src/notiz/kontext'
import type { SetzeHaken } from '../../renderer/src/zustand/haken'

const kurzesDatum = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit' })

interface Eigenschaften {
  auftrag: Tagesauftrag
  jetzt: Date
  kontext: NotizKontext
  oeffne: Oeffne
  setze: SetzeHaken
}

/** Tagesauftrag mit Ablauf, am selben Tag zum Abhaken */
export function Auftrag({ auftrag, jetzt, kontext, oeffne, setze }: Eigenschaften) {
  const datum = ausIso(auftrag.datum)
  const inTagen = tageBis(jetzt, datum)
  const istHeute = inTagen === 0
  const aktiv = istHeute ? laufenderBlock(auftrag.ablauf, jetzt) : -1
  const jetztMinuten = jetzt.getHours() * 60 + jetzt.getMinutes()

  return (
    <Karte
      titel={istHeute ? 'Tagesauftrag' : 'Nächster Tagesauftrag'}
      zusatz={istHeute ? auftrag.woche : `${kurzesDatum.format(datum)}, in ${inTagen} ${inTagen === 1 ? 'Tag' : 'Tagen'}`}
    >
      <p className="auftrag-titel">
        <Quelle name={auftrag.titel} pfad={auftrag.pfad} oeffne={oeffne} />
      </p>
      <ol className={istHeute ? 'ablauf abhakbar' : 'ablauf'}>
        {auftrag.ablauf.map((b, i) => {
          const text = <Inline text={b.pause ? 'Pause' : b.text} kontext={kontext} />
          return (
            <li key={i} className={b.pause ? 'pause' : undefined} aria-current={i === aktiv ? 'time' : undefined}>
              <span className="uhrzeit">{b.von ? `${b.von} bis ${b.bis}` : b.wann}</span>
              {b.haken && istHeute ? (
                <Abhaken erledigt={b.haken.erledigt} setze={(an) => setze(auftrag.pfad, b.haken!, an)}>
                  {text}
                </Abhaken>
              ) : (
                <span className="block-text">{text}</span>
              )}
              {i === aktiv && <span className="rest">noch {minuten(b.bis) - jetztMinuten} min</span>}
            </li>
          )
        })}
      </ol>
    </Karte>
  )
}
