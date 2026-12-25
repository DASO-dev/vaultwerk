// On this day for Vaultwerk. Finds notes with a date in their name. Reads notes, never changes one.
const words = {
  en: { title: 'On this day', week: 'A week ago', month: 'A month ago', quarter: 'Three months ago', half: 'Half a year ago', year: (n) => (n === 1 ? 'A year ago' : `${n} years ago`), none: 'Nothing from earlier yet', noneText: 'As soon as you have daily notes from last week, last month or last year, they show up here on the right day.', open: 'Open note' },
  de: { title: 'An diesem Tag', week: 'Vor einer Woche', month: 'Vor einem Monat', quarter: 'Vor drei Monaten', half: 'Vor einem halben Jahr', year: (n) => (n === 1 ? 'Vor einem Jahr' : `Vor ${n} Jahren`), none: 'Noch nichts von früher', noneText: 'Sobald du Tagesnotizen von letzter Woche, letztem Monat oder letztem Jahr hast, erscheinen sie hier am passenden Tag.', open: 'Notiz öffnen' }
}
const LINES = 8
const app = document.getElementById('app')
const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...children.filter((c) => c !== null))
  return e
}
const nameOf = (path) => path.split('/').at(-1).replace(/\.md$/i, '')
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const { language } = await vaultwerk.info()
const t = words[language] ?? words.en
const full = new Intl.DateTimeFormat(language, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
let memories = []

/** The same day some months earlier. The 31st becomes the last day of a shorter month. */
function earlier(months) {
  const now = new Date()
  const last = new Date(now.getFullYear(), now.getMonth() - months + 1, 0).getDate()
  return iso(new Date(now.getFullYear(), now.getMonth() - months, Math.min(now.getDate(), last)))
}
const excerpt = (text) =>
  text
    .replace(/^---\r?\n[^]*?\r?\n---\r?\n/, '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^#+\s+/, '').replace(/^\s*[-*+]\s+(?:\[.\]\s*)?/, '\u2022 ').replace(/!?\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/[*_`]/g, '').trim())
    .filter((l) => l && l !== '\u2022')

async function load() {
  const byDate = new Map()
  for (const { path } of await vaultwerk.notes.list()) {
    const date = /^\d{4}-\d{2}-\d{2}/.exec(nameOf(path))?.[0]
    if (date) byDate.set(date, [...(byDate.get(date) ?? []), path])
  }
  const now = new Date()
  const week = iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7))
  const oldest = Math.min(now.getFullYear(), ...[...byDate.keys()].map((d) => Number(d.slice(0, 4))))
  const times = [[t.week, week], [t.month, earlier(1)], [t.quarter, earlier(3)], [t.half, earlier(6)], ...Array.from({ length: Math.min(50, now.getFullYear() - oldest) }, (_, i) => [t.year(i + 1), earlier(12 * (i + 1))])]
  memories = await Promise.all(times.flatMap(([label, date]) => (byDate.get(date) ?? []).map(async (path) => ({ label, date, path, lines: excerpt((await vaultwerk.notes.read(path).catch(() => null))?.text ?? '') }))))
}

function draw() {
  const cards = memories.map((m) => el('section', { className: 'card' }, el('p', { className: 'muted', textContent: full.format(new Date(`${m.date}T12:00`)) }), el('h2', { textContent: m.label }), ...m.lines.slice(0, LINES).map((l) => el('p', { textContent: l })), el('button', { textContent: t.open, title: m.path, onclick: () => vaultwerk.notes.open(m.path) })))
  app.replaceChildren(el('h1', { textContent: t.title }), ...(cards.length ? cards : [el('div', { className: 'card empty' }, el('h2', { textContent: t.none }), el('p', { className: 'muted', textContent: t.noneText }))]))
}

let timer
vaultwerk.notes.onChange(() => {
  clearTimeout(timer)
  timer = setTimeout(async () => {
    await load()
    draw()
  }, 500)
})
await load()
draw()
