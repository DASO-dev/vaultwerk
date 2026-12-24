import { useSyncExternalStore } from 'react'
import type { Chat, Chatmeldung } from '../../../shared/chat'

/** Der Hauptprozess führt die Gespräche. Hier steht nur, was er zuletzt gemeldet hat. */
let chats: readonly Chat[] = []
const hoerer = new Set<() => void>()
const weg = new Set<string>()
const setze = (neu: readonly Chat[]): void => {
  chats = neu
  for (const h of hoerer) h()
}
const nimm = (m: Chatmeldung): void => {
  if ('weg' in m) {
    weg.add(m.weg)
    return setze(chats.filter((c) => c.id !== m.weg))
  }
  setze(chats.some((c) => c.id === m.chat.id) ? chats.map((c) => (c.id === m.chat.id ? m.chat : c)) : [m.chat, ...chats])
}
window.dashboard.beiChat(nimm)
// Was inzwischen gemeldet wurde, ist neuer als diese Antwort.
void window.dashboard.liesChats().then(
  (alle) => setze([...chats, ...alle.filter((c) => !weg.has(c.id) && !chats.some((x) => x.id === c.id))]),
  () => undefined
)

export const useChats = (): readonly Chat[] =>
  useSyncExternalStore((h) => {
    hoerer.add(h)
    return () => hoerer.delete(h)
  }, () => chats)
