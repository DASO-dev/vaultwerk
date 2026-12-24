// Flashcards for Vaultwerk. Reads "Question :: Answer" lines and never changes a note.
const DAY = 86_400_000
/** Days until a card comes back, by how often it was known in a row */
const STEPS = [0, 1, 3, 7, 16, 35, 80]
const words = {
  en: { title: 'Flashcards', due: (n) => `${n} due today`, done: 'Done for today', doneText: 'Come back tomorrow, or practice everything again.', again: 'Practice all', none: 'No cards yet', noneText: 'Write a line like this in any note:', example: 'What is Ohm\u2019s law? :: U = R \u00b7 I', show: 'Show answer', hard: 'Not yet', good: 'Knew it', source: 'Open note', of: (a, b) => `${a} of ${b}` },
  de: { title: 'Karteikarten', due: (n) => `${n} für heute`, done: 'Für heute geschafft', doneText: 'Morgen geht es weiter, oder du übst alles noch einmal.', again: 'Alles üben', none: 'Noch keine Karten', noneText: 'Schreib in irgendeine Notiz eine Zeile wie diese:', example: 'Wie lautet das ohmsche Gesetz? :: U = R \u00b7 I', show: 'Antwort zeigen', hard: 'Noch nicht', good: 'Gewusst', source: 'Notiz öffnen', of: (a, b) => `${a} von ${b}` }
}

const app = document.getElementById('app')
const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...children.filter((c) => c !== null))
  return e
}
/** Markdown marks would only get in the way on a card. */
const plain = (text) => text.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/[*_`]/g, '').trim()

function cardsIn(path, text) {
  let code = false
  return text.split('\n').flatMap((line) => {
    if (/^\s*(```|~~~)/.test(line)) code = !code
    const hit = !code && /^\s*(?:[-*+]\s+)?(.+?)\s+::\s+(.+)$/.exec(line)
    return hit ? [{ id: `${path}\n${plain(hit[1])}`, path, question: plain(hit[1]), answer: plain(hit[2]) }] : []
  })
}

const info = await vaultwerk.info()
const t = words[info.language] ?? words.en
let cards = []
let progress = (await vaultwerk.storage.get('progress')) ?? {}
let queue = []
let total = 0
let open = false

const isDue = (card) => (progress[card.id]?.due ?? 0) <= Date.now()
const shuffle = (list) => list.map((c) => [Math.random(), c]).sort((a, b) => a[0] - b[0]).map((x) => x[1])

async function load() {
  const folder = ((await vaultwerk.setting('folder')) ?? '').replace(/^\/+|\/+$/g, '')
  const notes = (await vaultwerk.notes.list()).filter((n) => !folder || n.path.startsWith(`${folder}/`))
  const texts = await Promise.all(notes.map(async (n) => [n.path, (await vaultwerk.notes.read(n.path).catch(() => null))?.text ?? '']))
  const seen = new Set()
  cards = texts.flatMap(([path, text]) => cardsIn(path, text)).filter((c) => !seen.has(c.id) && seen.add(c.id))
}
function start(all) {
  queue = shuffle(all ? cards : cards.filter(isDue))
  total = queue.length
  open = false
  draw()
}

async function answer(known) {
  const card = queue.shift()
  const step = known ? Math.min((progress[card.id]?.step ?? 0) + 1, STEPS.length - 1) : 0
  progress = { ...progress, [card.id]: { step, due: Date.now() + STEPS[step] * DAY - (step ? DAY / 4 : 0) } }
  // A card you did not know comes back in the same round.
  if (!known) queue.splice(Math.min(3, queue.length), 0, card)
  open = false
  draw()
  await vaultwerk.storage.set('progress', progress)
}

function draw() {
  const card = queue[0]
  const head = el('header', {}, el('h1', { textContent: t.title }), el('p', { className: 'muted', textContent: card ? t.of(total - new Set(queue).size + 1, total) : t.due(0) }))
  if (!cards.length) return app.replaceChildren(head, el('div', { className: 'card empty' }, el('h2', { textContent: t.none }), el('p', { className: 'muted', textContent: t.noneText }), el('code', { textContent: t.example })))
  if (!card) return app.replaceChildren(head, el('div', { className: 'card empty' }, el('h2', { textContent: t.done }), el('p', { className: 'muted', textContent: t.doneText }), el('button', { textContent: t.again, onclick: () => start(true) })))
  const buttons = open
    ? [el('button', { textContent: t.hard, onclick: () => answer(false) }), el('button', { className: 'primary', textContent: t.good, onclick: () => answer(true) })]
    : [el('button', { className: 'primary', textContent: t.show, onclick: () => ((open = true), draw()) })]
  app.replaceChildren(
    head,
    el('div', { className: 'card flash' }, el('p', { className: 'question', textContent: card.question }), open ? el('p', { className: 'answer', textContent: card.answer }) : null),
    el('div', { className: 'actions' }, ...buttons),
    el('button', { className: 'link', textContent: `${t.source}: ${card.path.split('/').at(-1).replace(/\.md$/, '')}`, onclick: () => vaultwerk.notes.open(card.path) })
  )
}

addEventListener('keydown', (e) => {
  if (!queue.length || e.target instanceof HTMLButtonElement) return
  if (!open && (e.key === ' ' || e.key === 'Enter')) (open = true), draw()
  else if (open && (e.key === '1' || e.key === 'ArrowLeft')) answer(false)
  else if (open && (e.key === '2' || e.key === 'ArrowRight')) answer(true)
})
vaultwerk.notes.onChange(async () => {
  const before = cards.length
  await load()
  if (cards.length !== before) start(false)
})
await load()
start(false)
