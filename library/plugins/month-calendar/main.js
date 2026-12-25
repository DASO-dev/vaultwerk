// Month calendar for Vaultwerk. Reads notes, never changes one.
const words = {
  en: { title: 'Month calendar', back: 'Previous month', next: 'Next month', today: 'Today', nothing: 'Nothing on this day.', notes: 'Notes', due: 'Due' },
  de: { title: 'Monatskalender', back: 'Voriger Monat', next: 'Nächster Monat', today: 'Heute', nothing: 'An diesem Tag ist nichts.', notes: 'Notizen', due: 'Fällig' }
}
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
const monthName = new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric' })
const dayName = new Intl.DateTimeFormat(language, { weekday: 'long', day: 'numeric', month: 'long' })
const weekday = new Intl.DateTimeFormat(language, { weekday: 'short' })
const DATE = /(?<!\d)(\d{4}-\d{2}-\d{2})(?!\d)/
let days = new Map()
let chosen = iso(new Date())
let month = new Date(new Date().getFullYear(), new Date().getMonth(), 1)

async function load() {
  days = new Map()
  const add = (date, kind, item) => {
    const d = days.get(date) ?? { notes: [], due: [] }
    d[kind].push(item)
    days.set(date, d)
  }
  const list = await vaultwerk.notes.list()
  await Promise.all(list.map(async ({ path }) => {
    const named = DATE.exec(nameOf(path))?.[1]
    if (named) add(named, 'notes', { path, text: nameOf(path) })
    let code = false
    for (const line of ((await vaultwerk.notes.read(path).catch(() => null))?.text ?? '').split('\n')) {
      if (/^\s*(```|~~~)/.test(line)) code = !code
      const task = !code && /^\s*[-*+]\s+\[ \]\s+(.+)$/.exec(line)
      const due = task && DATE.exec(task[1])?.[1]
      if (due) add(due, 'due', { path, text: task[1].replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/[*_`]/g, '').trim() })
    }
  }))
}

function draw() {
  const today = iso(new Date())
  const go = (n) => () => ((month = new Date(month.getFullYear(), month.getMonth() + n, 1)), draw())
  const start = new Date(month.getFullYear(), month.getMonth(), 1 - ((month.getDay() + 6) % 7))
  const cells = Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i))
  const weeks = cells[35].getMonth() === month.getMonth() ? cells : cells.slice(0, 35)
  const grid = el('div', { className: 'grid' },
    ...cells.slice(0, 7).map((d) => el('span', { className: 'muted weekday', textContent: weekday.format(d) })),
    ...weeks.map((d) => {
      const key = iso(d)
      const entry = days.get(key)
      const cell = el('button', { className: 'day', ariaPressed: String(key === chosen), ariaLabel: `${dayName.format(d)}, ${t.notes}: ${entry?.notes.length ?? 0}, ${t.due}: ${entry?.due.length ?? 0}`, onclick: () => ((chosen = key), draw()) }, el('span', { textContent: d.getDate() }), el('span', { className: 'dots' }, entry?.notes.length ? el('i') : null, entry?.due.length ? el('i', { className: 'due' }) : null))
      if (d.getMonth() !== month.getMonth()) cell.classList.add('other')
      if (key === today) cell.classList.add('today')
      return cell
    })
  )
  const entry = days.get(chosen)
  const list = (title, items) => (items?.length ? [el('h3', { textContent: title }), el('ul', {}, ...items.map((x) => el('li', {}, el('button', { className: 'link', textContent: x.text, title: x.path, onclick: () => vaultwerk.notes.open(x.path) }))))] : [])
  app.replaceChildren(
    el('header', {}, el('h1', { textContent: monthName.format(month) }), el('div', { className: 'tools' }, el('button', { textContent: '\u2190', ariaLabel: t.back, onclick: go(-1) }), el('button', { textContent: t.today, onclick: () => ((chosen = today), (month = new Date(new Date().getFullYear(), new Date().getMonth(), 1)), draw()) }), el('button', { textContent: '\u2192', ariaLabel: t.next, onclick: go(1) }))),
    el('div', { className: 'card' }, grid),
    el('section', { className: 'card' }, el('h2', { textContent: dayName.format(new Date(`${chosen}T12:00`)) }), ...list(t.notes, entry?.notes), ...list(t.due, entry?.due), entry ? null : el('p', { className: 'muted', textContent: t.nothing }))
  )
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
