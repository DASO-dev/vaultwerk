import { useMemo } from 'react'
import { Inline } from '../../renderer/src/bausteine/Inline'
import { Karte } from '../../renderer/src/bausteine/Karte'
import type { Heutekarteneigenschaften } from '../../renderer/src/reiter/verzeichnis'
import { ausIso, isoTag, liesNotiz } from '../../shared/heute'
import { laufenderBlock, minuten, tageBis } from '../../shared/zeit'
import { naechsterAuftrag, pruefung } from './auftrag'

const langerTag = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit' })

/** Kurzfassung für die Startseite. Der ganze Tagesauftrag steht im Reiter. */
export function Heutekarte({ texte, jetzt, kontext, zumReiter }: Heutekarteneigenschaften) {
  const heute = isoTag(jetzt)
  const auftrag = useMemo(() => naechsterAuftrag([...texte].map(([pfad, text]) => liesNotiz(pfad, text)), heute), [texte, heute])
  const tag = pruefung()
  const bisPruefung = tag ? tageBis(jetzt, tag) : -1
  if (!auftrag && bisPruefung < 0) return null
  const inTagen = auftrag ? tageBis(jetzt, ausIso(auftrag.datum)) : 0
  const m = jetzt.getHours() * 60 + jetzt.getMinutes()
  const bloecke = auftrag && inTagen === 0 ? auftrag.ablauf : []
  const aktiv = laufenderBlock(bloecke, jetzt)
  const block = bloecke[aktiv] ?? bloecke.find((b) => b.von && minuten(b.von) > m)
  const mitUhrzeit = bloecke.some((b) => b.von)
  return (
    <Karte
      titel="Ausbildung"
      zusatz={bisPruefung > 0 ? `noch ${bisPruefung} ${bisPruefung === 1 ? 'Tag' : 'Tage'} bis zur Prüfung` : bisPruefung === 0 && 'heute ist Prüfung'}
    >
      {auftrag ? (
        <p className="weiter-text">
          <Inline text={auftrag.titel} kontext={kontext} />
        </p>
      ) : (
        <p className="leise">Es ist kein weiterer Tagesauftrag geplant.</p>
      )}
      {auftrag && inTagen > 0 && (
        <p className="leise">
          {langerTag.format(ausIso(auftrag.datum))}, in {inTagen} {inTagen === 1 ? 'Tag' : 'Tagen'}
        </p>
      )}
      {block ? (
        <p className="ausbildung-block">
          <span className="leise">{aktiv >= 0 ? `Jetzt, noch ${minuten(block.bis) - m} min: ` : `Ab ${block.von}: `}</span>
          <Inline text={block.pause ? 'Pause' : block.text} kontext={kontext} />
        </p>
      ) : (
        mitUhrzeit && <p className="leise">Für heute ist alles durch.</p>
      )}
      <button className="nebenknopf" onClick={zumReiter}>
        {inTagen === 0 && auftrag ? 'Tagesauftrag öffnen' : 'Zur Ausbildung'}
      </button>
    </Karte>
  )
}
