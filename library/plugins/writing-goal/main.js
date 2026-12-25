// Writing goal for Vaultwerk. Counts words and never changes a note.
const words = {
  en: { title: 'Writing goal', of: (a, b) => `${a} of ${b} words today`, done: 'Goal reached', left: (n) => `${n} to go`, first: 'Counting starts now. What you write from here on is added up.', days: 'Last 30 days', best: 'Best day', average: 'Average', streak: 'Days in a row', day: (d, n) => `${d}: ${n}` },
  de: { title: 'Schreibziel', of: (a, b) => `${a} von ${b} Wörtern heute`, done: 'Ziel erreicht', left: (n) => `Noch ${n}`, first: 'Ab jetzt wird gezählt. Was du von nun an schreibst, kommt dazu.', days: 'Letzte 30 Tage', best: 'Bester Tag', average: 'Durchschnitt', streak: 'Tage in Folge', day: (d, n) => `${d}: ${n}` }
}
const app = document.getElementById('app')
const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...children.filter((c) => c !== null))
  return e
}
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const { language } = await vaultwerk.info()
const t = words[language] ?? words.en
const number = new Intl.NumberFormat(language)
const date = new Intl.DateTimeFormat(language, { day: 'numeric', month: 'long' })
const goal = Math.max(1, Math.round(Number(await vaultwerk.setting('goal'))) || 300)
/** Words in the whole vault at the end of each day */
let totals = (await vaultwerk.storage.get('totals')) ?? {}
/** Unchanged notes do not have to be counted again. */
const counted = new Map()
let first = false

const day = (n) => iso(new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() - n, 12))
/** Difference to the last day before it that has a number. Deleting text does not count against you. */
function written(key) {
  if (totals[key] === undefined) return 0
  const before = Object.keys(totals).filter((k) => k < key).sort().at(-1)
  return before === undefined ? 0 : Math.max(0, totals[key] - totals[before])
}

async function load() {
  const list = await vaultwerk.notes.list()
  const sizes = await Promise.all(list.map(async (n) => {
    const known = counted.get(n.path)
    if (known?.modified === n.modified) return known.words
    const text = ((await vaultwerk.notes.read(n.path).catch(() => null))?.text ?? '').replace(/^---\r?\n[^]*?\r?\n---\r?\n/, '')
    const count = text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0
    counted.set(n.path, { modified: n.modified, words: count })
    return count
  }))
  const now = sizes.reduce((a, b) => a + b, 0)
  // Without an earlier day, today is compared with the moment the plugin was opened first.
  if (!Object.keys(totals).length) totals = { [day(1)]: now }
  first = Object.keys(totals).filter((k) => k < day(0)).length === 1 && totals[day(1)] === now
  const oldest = day(400)
  totals = Object.fromEntries(Object.entries({ ...totals, [day(0)]: now }).filter(([k]) => k >= oldest))
  await vaultwerk.storage.set('totals', totals)
}

function draw() {
  const today = written(day(0))
  const days = Array.from({ length: 30 }, (_, i) => day(29 - i))
  const values = days.map(written)
  const most = Math.max(goal, ...values)
  const active = values.filter(Boolean)
  let run = today >= goal ? 0 : 1
  const start = run
  while (written(day(run)) >= goal) run++
  const bar = el('span')
  bar.style.width = `${Math.min(100, (100 * today) / goal)}%`
  const tile = (label, value) => el('div', { className: 'card' }, el('p', { className: 'muted', textContent: label }), el('strong', { textContent: number.format(value) }))
  app.replaceChildren(
    el('h1', { textContent: t.title }),
    el('section', { className: 'card today' }, el('h2', { textContent: t.of(number.format(today), number.format(goal)) }), el('div', { className: 'progress', role: 'progressbar', ariaValueNow: String(Math.min(today, goal)), ariaValueMax: String(goal), ariaLabel: t.title }, bar), el('p', { className: today >= goal ? 'good' : 'muted', textContent: first ? t.first : today >= goal ? t.done : t.left(number.format(goal - today)) })),
    el('div', { className: 'tiles' }, tile(t.streak, run - start), tile(t.best, Math.max(0, ...values)), tile(t.average, active.length ? Math.round(active.reduce((a, b) => a + b, 0) / active.length) : 0)),
    el('section', { className: 'card' }, el('h2', { textContent: t.days }), el('div', { className: 'days' }, ...days.map((d, i) => {
      const column = el('i', { title: t.day(date.format(new Date(`${d}T12:00`)), number.format(values[i])) })
      column.style.height = `${Math.max(values[i] ? 4 : 1, (100 * values[i]) / most)}%`
      if (values[i] >= goal) column.className = 'good'
      return column
    })))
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
