// Vault in numbers. Reads notes, never changes one.
const words = {
  en: { title: 'Vault in numbers', notes: 'Notes', words: 'Words', links: 'Links', average: 'Words per note', days: 'Changed in the last 12 weeks', day: (d, n) => `${d}: ${n} ${n === 1 ? 'note' : 'notes'}`, folders: 'Words per folder', lonely: 'Nothing links here', lonelyNone: 'Every note is linked.', more: (n) => `${n} more`, root: 'Top level' },
  de: { title: 'Vault in Zahlen', notes: 'Notizen', words: 'Wörter', links: 'Links', average: 'Wörter pro Notiz', days: 'Geändert in den letzten 12 Wochen', day: (d, n) => `${d}: ${n} ${n === 1 ? 'Notiz' : 'Notizen'}`, folders: 'Wörter pro Ordner', lonely: 'Hierhin verlinkt nichts', lonelyNone: 'Jede Notiz ist verlinkt.', more: (n) => `${n} weitere`, root: 'Ganz oben' }
}
const SHOWN = 12
const app = document.getElementById('app')
const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...children)
  return e
}
const { language } = await vaultwerk.info()
const t = words[language] ?? words.en
const number = new Intl.NumberFormat(language)
const date = new Intl.DateTimeFormat(language, { day: 'numeric', month: 'long' })
const nameOf = (path) => path.split('/').at(-1).replace(/\.md$/i, '')
const same = (text) => text.normalize('NFC').toLowerCase()
let all = false

async function load() {
  const list = await vaultwerk.notes.list()
  return Promise.all(
    list.map(async (n) => {
      const text = ((await vaultwerk.notes.read(n.path).catch(() => null))?.text ?? '').replace(/^---\n[^]*?\n---\n/, '')
      return { ...n, words: text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0, links: [...text.matchAll(/\[\[([^\]|#\\]+)/g)].map((m) => same(m[1].trim().replace(/\.md$/i, ''))) }
    })
  )
}

function draw(notes) {
  const sum = (f) => notes.reduce((n, x) => n + f(x), 0)
  const total = sum((n) => n.words)
  const tile = (label, value) => el('div', { className: 'card' }, el('p', { className: 'muted', textContent: label }), el('strong', { textContent: number.format(value) }))

  const today = new Date().setHours(12, 0, 0, 0)
  const perDay = new Map()
  for (const n of notes) {
    const day = Math.round((today - new Date(n.modified).setHours(12, 0, 0, 0)) / 86_400_000)
    perDay.set(day, (perDay.get(day) ?? 0) + 1)
  }
  const first = 83 + ((new Date(today).getDay() + 6) % 7) - 6
  const days = Array.from({ length: first + 1 }, (_, i) => first - i)
  const most = Math.max(1, ...days.map((d) => perDay.get(d) ?? 0))
  const grid = el('div', { className: 'days' }, ...days.map((d) => {
    const n = perDay.get(d) ?? 0
    const cell = el('span', { title: t.day(date.format(today - d * 86_400_000), n) })
    if (n) cell.style.setProperty('--level', `${Math.round(25 + 75 * Math.sqrt(n / most))}%`)
    return cell
  }))

  const folders = new Map()
  for (const n of notes) {
    const folder = n.path.includes('/') ? n.path.split('/')[0] : t.root
    folders.set(folder, (folders.get(folder) ?? 0) + n.words)
  }
  const sorted = [...folders].sort((a, b) => b[1] - a[1])
  const bars = el('ul', { className: 'bars' }, ...sorted.map(([name, n]) => {
    const bar = el('span', { className: 'bar' })
    bar.style.width = `${(100 * n) / (sorted[0][1] || 1)}%`
    return el('li', {}, el('span', { textContent: name }), el('span', { className: 'muted', textContent: number.format(n) }), bar)
  }))

  const linked = new Set(notes.flatMap((n) => n.links).flatMap((l) => [l, l.split('/').at(-1)]))
  // Daily notes and journals are rarely linked, that is fine.
  const lonely = notes.filter((n) => !/^\d{4}-\d{2}-\d{2}/.test(nameOf(n.path)) && !linked.has(same(nameOf(n.path)))).sort((a, b) => b.modified - a.modified)
  const items = (all ? lonely : lonely.slice(0, SHOWN)).map((n) => el('li', {}, el('button', { className: 'link', textContent: nameOf(n.path), title: n.path, onclick: () => vaultwerk.notes.open(n.path) })))
  if (!all && lonely.length > SHOWN) items.push(el('li', {}, el('button', { className: 'link muted', textContent: t.more(lonely.length - SHOWN), onclick: () => ((all = true), draw(notes)) })))

  app.replaceChildren(
    el('h1', { textContent: t.title }),
    el('div', { className: 'tiles' }, tile(t.notes, notes.length), tile(t.words, total), tile(t.links, sum((n) => n.links.length)), tile(t.average, notes.length ? Math.round(total / notes.length) : 0)),
    el('section', { className: 'card' }, el('h2', { textContent: t.days }), grid),
    el('div', { className: 'two' }, el('section', { className: 'card' }, el('h2', { textContent: t.folders }), bars), el('section', { className: 'card' }, el('h2', { textContent: t.lonely }), lonely.length ? el('ul', { className: 'lonely' }, ...items) : el('p', { className: 'muted', textContent: t.lonelyNone })))
  )
}

draw(await load())
let timer
vaultwerk.notes.onChange(() => {
  clearTimeout(timer)
  timer = setTimeout(async () => draw(await load()), 500)
})
