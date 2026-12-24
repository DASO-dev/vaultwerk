import '../../../plugins'
import { setzeAufbau } from '../../../shared/aufbau'
import { alsPlugin } from '../../../shared/fremdplugins'
import { registriere, setzePluginstaende } from '../../../shared/plugins'
import { setzeMehrereVaults } from '../../../shared/seitenleiste'
import { setzeSprache, sprache } from '../../../shared/sprache'

// Wird als Erstes geladen. Viele Texte und Namen stehen schon beim Laden der übrigen Dateien fest,
// und vom Aufbau hängt ab, was ein Projekt oder eine Tagesnotiz ist.
setzeAufbau(window.dashboard.aufbau)
setzePluginstaende(window.dashboard.plugins)
for (const p of window.dashboard.fremdplugins) registriere(alsPlugin(p.manifest))
setzeMehrereVaults(window.dashboard.mehrereVaults)
setzeSprache(window.dashboard.sprache.code, window.dashboard.sprache.land)
document.documentElement.lang = sprache()
