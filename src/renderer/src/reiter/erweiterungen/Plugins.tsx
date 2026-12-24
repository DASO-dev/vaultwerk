import { useEffect, useId, useState } from 'react'
import { istNeuer, uebersetzt } from '../../../../shared/fremdplugins'
import type { Pluginangebot } from '../../../../shared/schnittstelle'
import { istAn, istVergeben, plugins, pluginstaende, pluginwert, setzePluginstaende, type Plugin, type Pluginfeld } from '../../../../shared/plugins'
import { pluginreiter, reiterOrdner } from '../../../../shared/seitenleiste'
import { t } from '../../../../shared/sprache'
import { alsSymbol, Symbol } from '../../bausteine/Symbol'
import { neuLaden } from '../../zustand/neuladen'
import type { Vault } from '../../zustand/vault'
import { useBibliothek } from './bibliothek'
import { Pluginfenster } from './Pluginfenster'
import { Loeschknopf } from './Themes'

interface Eigenschaften {
  vault: Vault
  melde: (hinweis: string) => void
}

export function Plugins({ vault, melde }: Eigenschaften) {
  const alle = plugins()
  const bibliothek = useBibliothek()
  const [angebot, setAngebot] = useState<Pluginangebot | null>(null)
  const zeige = (arbeit: Promise<{ angebot: Pluginangebot | null; fehler: string }>): void =>
    void arbeit.then((e) => (e.fehler ? melde(e.fehler) : e.angebot && setAngebot(e.angebot)), () => melde(t('fremd.fehler')))
  const weitere = (bibliothek?.plugins ?? []).filter((p) => !istVergeben(p.manifest.id))
  return (
    <section aria-label={t('erweiterungen.plugins')}>
      <p className="leise">{t('erweiterungen.pluginsText')}</p>
      {alle.length ? (
        <ul className="erweiterungsliste">
          {alle.map((p) => (
            <Pluginkarte key={p.id} plugin={p} vault={vault} melde={melde} neueste={bibliothek?.plugins.find((x) => x.manifest.id === p.id)?.manifest.version} hole={() => zeige(window.dashboard.holePlugin(p.id))} />
          ))}
        </ul>
      ) : (
        <p className="leise">{t('erweiterungen.keinePlugins')}</p>
      )}
      <div className="bibliothek-kopf">
        <h2>{t('bibliothek.titel')}</h2>
        <button className="nebenknopf" onClick={() => zeige(window.dashboard.waehlePluginordner())}>
          {t('fremd.ausOrdner')}
        </button>
      </div>
      {bibliothek?.quelle === 'mitgeliefert' && <p className="leise">{t('bibliothek.mitgeliefert')}</p>}
      {bibliothek && !weitere.length && <p className="leise">{t('bibliothek.alles')}</p>}
      <ul className="erweiterungsliste">
        {weitere.map(({ manifest: m }) => (
          <li key={m.id} className="karte erweiterung">
            <div className="erweiterung-kopf">
              <Symbol name={alsSymbol(m.icon)} groesse={22} />
              <span>
                <strong>{uebersetzt(m.name)}</strong>
                <span className="leise">{uebersetzt(m.description)}</span>
              </span>
              <button className="nebenknopf" onClick={() => zeige(window.dashboard.holePlugin(m.id))}>
                {t('bibliothek.holen')}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {angebot && <Pluginfenster angebot={angebot} schliesse={() => setAngebot(null)} melde={melde} />}
    </section>
  )
}

interface Karteneigenschaften extends Eigenschaften {
  plugin: Plugin
  /** Version in der Bibliothek */
  neueste: string | undefined
  hole: () => void
}

function Pluginkarte({ plugin, vault, melde, neueste, hole }: Karteneigenschaften) {
  const installiert = window.dashboard.fremdplugins.find((p) => p.manifest.id === plugin.id)
  const [gewaehlt, setGewaehlt] = useState(() => pluginstaende()[plugin.id]?.an)
  const ordner = reiterOrdner(pluginreiter(plugin.id))
  const wartet = !vault.laedt && !!ordner && !ordner.some((o) => vault.nachPfad.has(o))
  // Solange niemand gewählt hat und der Ordner fehlt, tut das Plugin nichts. Dann soll es auch nicht an aussehen.
  const an = gewaehlt ?? (istAn(plugin) && !wartet)
  const schalte = (neu: boolean): void => {
    setGewaehlt(neu)
    neuLaden(() => window.dashboard.schaltePlugin(plugin.id, neu)).catch(() => {
      setGewaehlt(gewaehlt)
      melde(t('erweiterungen.schaltFehler'))
    })
  }
  return (
    <li className="karte erweiterung">
      <label className="erweiterung-kopf">
        <Symbol name={alsSymbol(plugin.symbol)} groesse={22} />
        <span>
          <strong>{plugin.name()}</strong>
          <span className="leise">{plugin.beschreibung()}</span>
        </span>
        <input type="checkbox" role="switch" className="schalter" checked={an} onChange={(e) => schalte(e.target.checked)} />
      </label>
      {installiert && (
        <div className="themekachel-knoepfe erweiterung-fuss">
          <span className="leise">
            {[
              t('fremd.version', { version: installiert.manifest.version }),
              installiert.quelle === 'ordner' ? t('fremd.selbst') : installiert.manifest.author && t('themes.von', { name: installiert.manifest.author })
            ]
              .filter(Boolean)
              .join(', ')}
          </span>
          {installiert.quelle === 'bibliothek' && neueste && istNeuer(neueste, installiert.manifest.version) && (
            <button className="mehr" onClick={hole}>
              {t('fremd.aktualisieren')}
            </button>
          )}
          <Loeschknopf loesche={() => void neuLaden(() => window.dashboard.entfernePlugin(plugin.id)).catch(() => melde(t('fremd.fehler')))} />
        </div>
      )}
      {an && wartet && <p className="abweichung">{t('erweiterungen.ordnerFehlt', { ordner: ordner[0]! })}</p>}
      {an && !!plugin.felder?.length && (
        <div className="erweiterung-felder">
          {plugin.felder.map((f) => (
            <Feld key={f.id} plugin={plugin.id} feld={f} melde={melde} />
          ))}
        </div>
      )}
    </li>
  )
}

function Feld({ plugin, feld, melde }: { plugin: string; feld: Pluginfeld; melde: (hinweis: string) => void }) {
  const id = useId()
  const [gespeichert, setGespeichert] = useState(() => pluginwert(plugin, feld.id))
  const [wert, setWert] = useState(gespeichert)
  useEffect(() => setWert(gespeichert), [gespeichert])
  const merke = (neu: string): void => {
    if (neu === gespeichert) return
    void window.dashboard
      .setzePluginwert(plugin, feld.id, neu)
      .catch(() => false)
      .then((ok) => {
        if (ok) {
          const alt = pluginstaende()
          setzePluginstaende({ ...alt, [plugin]: { ...alt[plugin], werte: { ...alt[plugin]?.werte, [feld.id]: neu } } })
          return setGespeichert(neu)
        }
        setWert(gespeichert)
        melde(t('erweiterungen.wertFehler'))
      })
  }
  return (
    <div className="erweiterung-feld">
      <label htmlFor={id}>{feld.name}</label>
      {feld.art === 'schalter' ? (
        <input id={id} type="checkbox" role="switch" className="schalter" checked={wert === 'ja'} onChange={(e) => { setWert(e.target.checked ? 'ja' : ''); merke(e.target.checked ? 'ja' : '') }} />
      ) : (
        <input
          id={id}
          type={feld.art === 'datum' ? 'date' : 'text'}
          value={wert}
          maxLength={500}
          onChange={(e) => setWert(e.target.value)}
          onBlur={() => merke(wert.trim())}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
      )}
      {feld.hinweis && <p className="leise">{feld.hinweis}</p>}
    </div>
  )
}
