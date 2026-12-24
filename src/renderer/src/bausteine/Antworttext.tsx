import { useMemo, useState } from 'react'
import { zerlegeAntwort, type Textteil } from '../../../shared/antworttext'
import { t } from '../../../shared/sprache'
import type { NotizKontext } from '../notiz/kontext'
import { Inline } from './Inline'
import { Symbol } from './Symbol'

/** Text von Claude mit Listen, Tabellen und Code */
export function Antworttext({ text, kontext }: { text: string; kontext: NotizKontext }) {
  const teile = useMemo(() => zerlegeAntwort(text), [text])
  return (
    <div className="lauf-text">
      {teile.map((teil, i) => (
        <Teil key={i} teil={teil} kontext={kontext} />
      ))}
    </div>
  )
}

function Teil({ teil, kontext }: { teil: Textteil; kontext: NotizKontext }) {
  if (teil.art === 'code') return <Codeblock text={teil.text} />
  if (teil.art === 'tabelle') {
    return (
      <div className="lauf-tabelle">
        <table>
          <thead>
            <tr>
              {teil.kopf.map((z, i) => (
                <th key={i}>
                  <Inline text={z} kontext={kontext} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {teil.zeilen.map((zeile, i) => (
              <tr key={i}>
                {zeile.map((z, j) => (
                  <td key={j}>
                    <Inline text={z} kontext={kontext} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }
  if (teil.art === 'punkt') {
    return (
      <p className="lauf-punkt" style={{ marginLeft: teil.tiefe * 16 }} data-kasten={teil.kasten || undefined} data-nummer={teil.nummer ? `${teil.nummer}.` : undefined}>
        <Inline text={teil.text} kontext={kontext} />
      </p>
    )
  }
  return (
    <p className={teil.art === 'titel' ? 'lauf-titel' : teil.art === 'zitat' ? 'lauf-zitat' : undefined}>
      <Inline text={teil.text} kontext={kontext} />
    </p>
  )
}

function Codeblock({ text }: { text: string }) {
  const [kopiert, setKopiert] = useState(false)
  return (
    <div className="lauf-code">
      <pre>{text}</pre>
      <button
        className="symbolknopf"
        aria-label={kopiert ? t('chat.kopiert') : t('chat.kopieren')}
        title={kopiert ? t('chat.kopiert') : t('chat.kopieren')}
        onClick={() =>
          void navigator.clipboard.writeText(text).then(() => {
            setKopiert(true)
            setTimeout(() => setKopiert(false), 1500)
          })
        }
      >
        <Symbol name={kopiert ? 'haken' : 'kopie'} groesse={15} />
      </button>
    </div>
  )
}
