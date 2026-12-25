import { useEffect, useId, useState } from 'react'
import { istNeuer, uebersetzt } from '../../../../shared/fremdplugins'
import type { Pluginangebot } from '../../../../shared/schnittstelle'
import { bibliotheksplugins, istAn, istVergeben, passendePlugins, pluginstaende, pluginwert, setzePluginstaende, type Plugin, type Pluginfeld } from '../../../../shared/plugins'
import { t } from '../../../../shared/sprache'
import { alsSymbol, Symbol } from '../../bausteine/Symbol'
import { neuLaden } from '../../zustand/neuladen'
import type { Vault } from '../../zustand/vault'
import { useBibliothek } from './bibliothek'
import { Bibliotheksliste } from './Bibliotheksliste'
import { Eigene } from './Eigene'
import { Pluginfenster } from './Pluginfenster'
import { Loeschknopf } from './Themes'

interface Eigenschaften {
  vault: Vault
  melde: (hinweis: string) => void
}

export function Plugins({ vault, melde }: Eigenschaften) {
  const alle = passendePlugins((o) => vault.nachPfad.has(o))
  const bibliothek = useBibliothek()
  const mitgeliefert = new Map(bibliotheksplugins().map((p) => [p.id, p]))
  const [angebot, setAngebot] = useState<Pluginangebot | null>(null)
  const zeige = (arbeit: Promise<{ angebot: Pluginangebot | null; fehler: string }>): void =>
    void arbeit.then((e) => (e.fehler ? melde(e.fehler) : e.angebot && setAngebot(e.angebot)), () => melde(t('fremd.fehler')))
  const [eigenes, setEigenes] = useState(false)
  return (
    <section aria-label={t('erweiterungen.plugins')}>
      <div className="bibliothek-kopf">
        <p className="leise">{t('erweiterungen.pluginsText')}</p>
        <button className="nebenknopf" onClick={() => setEigenes(true)}>
          {t('eigene.hinzufuegen')}
        </button>
      </div>
      {alle.length ? (
        <ul className="erweiterungsliste">
          {alle.map((p) => (
            <Pluginkarte key={p.id} plugin={p} melde={melde} neueste={bibliothek?.plugins.find((x) => x.manifest.id === p.id)?.manifest.version} hole={() => zeige(window.dashboard.holePlugin(p.id))} />
          ))}
        </ul>
      ) : (
        <p className="leise">{t('erweiterungen.keinePlugins')}</p>
      )}
      <h2 className="bibliothek-titel">{t('bibliothek.titel')}</h2>
      {bibliothek?.quelle === 'mitgeliefert' && <p className="leise">{t('bibliothek.mitgeliefert')}</p>}
      <Bibliotheksliste
        alle={[...bibliotheksplugins().map((p) => ({ id: p.id, name: p.name(), text: p.beschreibung(), gruppe: p.bibliothek!, da: alle.includes(p), symbol: <Symbol name={alsSymbol(p.symbol)} /> })), ...(bibliothek?.plugins ?? []).filter(({ manifest: m }) => !mitgeliefert.has(m.id)).map(({ manifest: m }) => ({ id: m.id, name: uebersetzt(m.name), text: uebersetzt(m.description), gruppe: m.category, da: istVergeben(m.id), symbol: <Symbol name={alsSymbol(m.icon)} /> }))]}
        hole={(id) => {
          const p = mitgeliefert.get(id)
          if (!p) return zeige(window.dashboard.holePlugin(id))
          // Liegt schon in der App und ist Teil von ihr, es gibt nichts zu laden und nichts zu erlauben.
          neuLaden(() => window.dashboard.schaltePlugin(id, true), t('erweiterungen.istGeholt', { name: p.name() })).catch(() => melde(t('erweiterungen.schaltFehler')))
        }}
      />
      {eigenes && (
        <Eigene
          titel={t('eigene.pluginTitel')}
          selbst={{ titel: t('eigene.pluginSelbst'), text: t('eigene.pluginSelbstText'), inhalt: <Pluginbauen /> }}
          linkText={t('eigene.pluginLinkText')}
          linkBeispiel="https://github.com/name/my-plugin"
          ausLink={async (link, pfad) => {
            const e = await window.dashboard.ladePluginVonLink(link, pfad)
            if (e.angebot) {
              setEigenes(false)
              setAngebot(e.angebot)
            }
            return { gefunden: !!e.angebot, funde: e.funde, fehler: e.fehler }
          }}
          ordnerText={t('eigene.pluginOrdnerText')}
          ausOrdner={() => {
            setEigenes(false)
            zeige(window.dashboard.waehlePluginordner())
          }}
          schliesse={() => setEigenes(false)}
        />
      )}
      {angebot && <Pluginfenster angebot={angebot} schliesse={() => setAngebot(null)} melde={melde} />}
    </section>
  )
}

/** Wer nicht programmiert, lässt Claude bauen. Der Skill dafür liegt in der Bibliothek. */
function Pluginbauen() {
  return (
    <div className="eigene-anleitung">
      <ol>
        <li>{t('eigene.bauenSkill')}</li>
        <li>{t('eigene.bauenSagen')}</li>
        <li>{t('eigene.bauenLaden')}</li>
      </ol>
      <button className="mehr" onClick={() => void window.dashboard.oeffneWebseite('https://github.com/DASO-dev/vaultwerk/blob/main/docs/plugins.md')}>
        {t('eigene.bauenAnleitung')}
      </button>
    </div>
  )
}

interface Karteneigenschaften {
  melde: (hinweis: string) => void
  plugin: Plugin
  /** Version in der Bibliothek */
  neueste: string | undefined
  hole: () => void
}

function Pluginkarte({ plugin, melde, neueste, hole }: Karteneigenschaften) {
  const installiert = window.dashboard.fremdplugins.find((p) => p.manifest.id === plugin.id)
  const [gewaehlt, setGewaehlt] = useState(() => pluginstaende()[plugin.id]?.an)
  const an = gewaehlt ?? istAn(plugin)
  const schalte = (neu: boolean): void => {
    setGewaehlt(neu)
    neuLaden(() => window.dashboard.schaltePlugin(plugin.id, neu), t(neu ? 'erweiterungen.istAn' : 'erweiterungen.istAus', { name: plugin.name() })).catch(() => {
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
      {plugin.bibliothek && (
        <div className="themekachel-knoepfe erweiterung-fuss">
          <span className="leise">{t('fremd.teilDerApp')}</span>
          <Loeschknopf loesche={() => void neuLaden(() => window.dashboard.entfernePlugin(plugin.id), t('erweiterungen.istWeg', { name: plugin.name() })).catch(() => melde(t('erweiterungen.schaltFehler')))} />
        </div>
      )}
      {installiert && (
        <div className="themekachel-knoepfe erweiterung-fuss">
          <span className="leise">
            {[
              t('fremd.version', { version: installiert.manifest.version }),
              installiert.quelle !== 'bibliothek' ? t(installiert.quelle === 'link' ? 'fremd.ueberLink' : 'fremd.selbst') : installiert.manifest.author && t('themes.von', { name: installiert.manifest.author })
            ]
              .filter(Boolean)
              .join(', ')}
          </span>
          {installiert.quelle === 'bibliothek' && neueste && istNeuer(neueste, installiert.manifest.version) && (
            <button className="mehr" onClick={hole}>
              {t('fremd.aktualisieren')}
            </button>
          )}
          <Loeschknopf loesche={() => void neuLaden(() => window.dashboard.entfernePlugin(plugin.id), t('erweiterungen.istWeg', { name: plugin.name() })).catch(() => melde(t('fremd.fehler')))} />
        </div>
      )}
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
