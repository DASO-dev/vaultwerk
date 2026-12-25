// Focus timer for Vaultwerk. Keeps its own data and does not see your notes.
const words = {
  en: { title: 'Focus timer', work: 'Work', rest: 'Break', start: 'Start', stop: 'Stop', breakNow: 'Start break', doneWork: 'Done. Time for a break.', doneRest: 'The break is over.', today: (n) => (n === 1 ? '1 round today' : `${n} rounds today`), week: 'Last 7 days', hint: 'The timer goes on when you switch to another tab.', rounds: (d, n) => `${d}: ${n}` },
  de: { title: 'Fokus-Timer', work: 'Arbeit', rest: 'Pause', start: 'Starten', stop: 'Beenden', breakNow: 'Pause starten', doneWork: 'Geschafft. Zeit für eine Pause.', doneRest: 'Die Pause ist vorbei.', today: (n) => (n === 1 ? '1 Runde heute' : `${n} Runden heute`), week: 'Letzte 7 Tage', hint: 'Der Timer läuft weiter, wenn du den Reiter wechselst.', rounds: (d, n) => `${d}: ${n}` }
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
const weekday = new Intl.DateTimeFormat(language, { weekday: 'short' })
const minutes = async (id, normal) => Math.min(180, Math.max(1, Math.round(Number(await vaultwerk.setting(id))) || normal))
const length = { work: await minutes('work', 25), rest: await minutes('rest', 5) }
let running = (await vaultwerk.storage.get('running')) ?? null
let rounds = (await vaultwerk.storage.get('rounds')) ?? {}
let next = 'work'

const start = async (kind) => {
  running = { kind, end: Date.now() + length[kind] * 60_000 }
  draw()
  await vaultwerk.storage.set('running', running)
}
const stop = async () => {
  running = null
  draw()
  await vaultwerk.storage.set('running', null)
}
/** Also counts a round that ended while another tab was open. */
async function finish() {
  const { kind, end } = running
  running = null
  next = kind === 'work' ? 'rest' : 'work'
  if (kind === 'work') {
    const day = iso(new Date(end))
    const old = iso(new Date(Date.now() - 60 * 86_400_000))
    rounds = Object.fromEntries(Object.entries({ ...rounds, [day]: (rounds[day] ?? 0) + 1 }).filter(([d]) => d > old))
  }
  draw()
  await vaultwerk.storage.set('running', null)
  await vaultwerk.storage.set('rounds', rounds)
  await vaultwerk.notify(kind === 'work' ? t.doneWork : t.doneRest)
}
const clock = (ms) => {
  const s = Math.ceil(ms / 1000)
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

let face
let ring
function tick() {
  if (!running) return
  const left = running.end - Date.now()
  if (left <= 0) return void finish()
  face.textContent = clock(left)
  ring.style.setProperty('--part', `${100 - (100 * left) / (length[running.kind] * 60_000)}%`)
}

function draw() {
  const kind = running?.kind ?? next
  face = el('strong', { textContent: clock(length[kind] * 60_000) })
  ring = el('div', { className: 'ring' }, el('div', {}, el('span', { className: 'muted', textContent: t[kind] }), face))
  const days = Array.from({ length: 7 }, (_, i) => new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() - 6 + i, 12))
  const most = Math.max(1, ...days.map((d) => rounds[iso(d)] ?? 0))
  app.replaceChildren(
    el('header', {}, el('h1', { textContent: t.title }), el('p', { className: 'muted', textContent: t.today(rounds[iso(new Date())] ?? 0) })),
    el('div', { className: 'card timer' }, ring, running ? el('button', { textContent: t.stop, onclick: stop }) : el('button', { className: 'primary', textContent: next === 'rest' ? t.breakNow : t.start, onclick: () => start(next) }), el('p', { className: 'muted', textContent: t.hint })),
    el('section', { className: 'card' }, el('h2', { textContent: t.week }), el('div', { className: 'bars' }, ...days.map((d) => {
      const n = rounds[iso(d)] ?? 0
      const bar = el('i')
      bar.style.height = `${(100 * n) / most}%`
      return el('div', { title: t.rounds(weekday.format(d), n) }, el('span', {}, bar), el('small', { className: 'muted', textContent: weekday.format(d) }), el('small', { textContent: n }))
    })))
  )
  tick()
}
draw()
setInterval(tick, 500)
