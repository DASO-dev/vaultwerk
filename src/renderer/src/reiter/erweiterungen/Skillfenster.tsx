import { useEffect, useRef, type ReactNode } from 'react'
import type { Skillinhalt } from '../../../../shared/skills'
import { t } from '../../../../shared/sprache'

/** Zeigt alles, was in einem Skill steht. children sind die Knöpfe darunter. */
export function Skillfenster({ inhalt, hinweis, schliesse, children }: { inhalt: Skillinhalt; hinweis?: string; schliesse: () => void; children?: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => dialog.current?.showModal(), [])
  return (
    <dialog ref={dialog} className="auswahl skillfenster" onClose={schliesse} aria-labelledby="skill-titel">
      <h2 id="skill-titel">{inhalt.name}</h2>
      {hinweis && <p className="leise">{hinweis}</p>}
      <div className="skillfenster-dateien">
        {inhalt.dateien.map((d) => (
          <details key={d.pfad} className="plandatei" open={d.pfad === 'SKILL.md'}>
            <summary>{d.pfad}</summary>
            <pre>{d.text}</pre>
          </details>
        ))}
      </div>
      <div className="designer-ende">
        <button className="nebenknopf" onClick={() => dialog.current?.close()}>
          {children ? t('allgemein.abbrechen') : t('allgemein.fertig')}
        </button>
        {children}
      </div>
    </dialog>
  )
}
