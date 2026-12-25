// Habits for Vaultwerk. Keeps its own data and does not see your notes.
const words = {
  en: { title: 'Habits', add: 'Add', placeholder: 'For example: read for 10 minutes', label: 'New habit', none: 'Start with one small thing you want to do every day.', streak: (n) => (n === 1 ? '1 day in a row' : `${n} days in a row`), start: 'Not started yet', remove: 'Remove', sure: 'Really remove?', on: (h, d) => `${h}, ${d}`, full: 'More than 20 habits are hard to keep.' },
  de: { title: 'Gewohnheiten', add: 'Hinzufügen', placeholder: 'Zum Beispiel: 10 Minuten lesen', label: 'Neue Gewohnheit', none: 'Fang mit einer kleinen Sache an, die du jeden Tag tun willst.', streak: (n) => (n === 1 ? '1 Tag in Folge' : `${n} Tage in Folge`), start: 'Noch nicht begonnen', remove: 'Entfernen', sure: 'Wirklich entfernen?', on: (h, d) => `${h}, ${d}`, full: 'Mehr als 20 Gewohnheiten hält kaum jemand durch.' }
}
const DAYS = 14
const app = document.getElementById('app')
const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...children.filter((c) => c !== null))
  return e
}
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const { language } = await vaultwerk.info()
const t = words[language] ?? words.en
const long = new Intl.DateTimeFormat(language, { weekday: 'long', day: 'numeric', month: 'long' })
const short = new Intl.DateTimeFormat(language, { weekday: 'narrow' })
let habits = (await vaultwerk.storage.get('habits')) ?? []
let asking = ''
const back = (n) => {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - n, 12)
}
const save = async (next) => {
  habits = next
  draw()
  await vaultwerk.storage.set('habits', habits)
}

/** Today may still be open, that does not break the row. */
function streak(done) {
  const days = new Set(done)
  let n = days.has(iso(back(0))) ? 0 : 1
  const first = n
  while (days.has(iso(back(n)))) n++
  return n - first
}

function row(h) {
  const run = streak(h.done)
  const boxes = Array.from({ length: DAYS }, (_, i) => back(DAYS - 1 - i)).map((d) => {
    const key = iso(d)
    const on = h.done.includes(key)
    return el('button', { className: 'box', ariaPressed: String(on), ariaLabel: t.on(h.name, long.format(d)), title: long.format(d), textContent: short.format(d), onclick: () => save(habits.map((x) => (x.id === h.id ? { ...x, done: on ? x.done.filter((k) => k !== key) : [...x.done, key] } : x))) })
  })
  const remove = el('button', { className: 'link muted', textContent: asking === h.id ? t.sure : t.remove, onclick: () => (asking === h.id ? save(habits.filter((x) => x.id !== h.id)) : ((asking = h.id), draw())) })
  return el('section', { className: 'card' }, el('div', { className: 'top' }, el('h2', { textContent: h.name }), el('span', { className: run ? 'run' : 'muted', textContent: run ? t.streak(run) : t.start })), el('div', { className: 'boxes' }, ...boxes), remove)
}

function draw() {
  const input = el('input', { placeholder: t.placeholder, ariaLabel: t.label, maxLength: 60 })
  const form = el('form', { className: 'tools', onsubmit: (e) => {
    e.preventDefault()
    const name = input.value.trim()
    if (!name) return
    if (habits.length >= 20) return void vaultwerk.notify(t.full)
    asking = ''
    void save([...habits, { id: crypto.randomUUID(), name, done: [] }]).then(() => document.querySelector('form input').focus())
  } }, input, el('button', { className: 'primary', textContent: t.add }))
  app.replaceChildren(el('h1', { textContent: t.title }), ...habits.map(row), habits.length ? null : el('p', { className: 'muted', textContent: t.none }), form)
}
// replaceChildren would print null as text.
const put = app.replaceChildren.bind(app)
app.replaceChildren = (...x) => put(...x.filter((c) => c !== null))
draw()
