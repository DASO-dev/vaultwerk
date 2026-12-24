import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from 'node:crypto'

/** Web Push ohne Zusatzpaket: Inhalt nach RFC 8291 verschlüsselt, Absender nach RFC 8292 (VAPID) ausgewiesen. */

export interface Schluessel {
  oeffentlich: string
  /** Bleibt auf dem Mac. */
  privat: string
}

/** Was das iPhone beim Einschalten nennt */
export interface Abo {
  endpoint: string
  p256dh: string
  auth: string
}

const KURVE = 'prime256v1'
const b64 = (b: Uint8Array | string): string => Buffer.from(b).toString('base64url')
const roh = (t: string): Buffer => Buffer.from(t, 'base64url')

export function erzeugeSchluessel(): Schluessel {
  const paar = createECDH(KURVE)
  paar.generateKeys()
  // Vorn fehlende Nullen auffüllen, der Schlüssel hat immer 32 Byte.
  const privat = Buffer.concat([Buffer.alloc(32), paar.getPrivateKey()]).subarray(-32)
  return { oeffentlich: b64(paar.getPublicKey()), privat: b64(privat) }
}

/** Der Code vom iPhone. null, wenn er unvollständig ist oder nicht zu Apple zeigt. */
export function liesAbo(code: string): Abo | null {
  try {
    const wert = JSON.parse(roh(code.trim().replace(/^push1\./, '')).toString('utf8')) as Partial<Record<keyof Abo, unknown>>
    const { endpoint, p256dh, auth } = wert
    if (typeof endpoint !== 'string' || typeof p256dh !== 'string' || typeof auth !== 'string') return null
    const ziel = new URL(endpoint)
    if (ziel.protocol !== 'https:' || ziel.port || ziel.username || !ziel.hostname.endsWith('.push.apple.com')) return null
    if (roh(auth).length !== 16) return null
    // Wirft, wenn der Punkt nicht auf der Kurve liegt.
    const probe = createECDH(KURVE)
    probe.generateKeys()
    probe.computeSecret(roh(p256dh))
    return { endpoint: ziel.href, p256dh, auth }
  } catch {
    return null
  }
}

/** zufall nur für das Prüfbeispiel aus dem RFC */
export function verschluessele(text: string, abo: Abo, zufall?: { salz: Buffer; privat: Buffer }): Buffer {
  const absender = createECDH(KURVE)
  if (zufall) absender.setPrivateKey(zufall.privat)
  else absender.generateKeys()
  const salz = zufall?.salz ?? randomBytes(16)
  const empfaenger = roh(abo.p256dh)
  const eigener = absender.getPublicKey()
  const leite = (ikm: Uint8Array, salt: Uint8Array, info: Uint8Array | string, laenge: number): Buffer =>
    Buffer.from(hkdfSync('sha256', ikm, salt, info, laenge))

  const ikm = leite(absender.computeSecret(empfaenger), roh(abo.auth), Buffer.concat([Buffer.from('WebPush: info\0'), empfaenger, eigener]), 32)
  const chiffre = createCipheriv(
    'aes-128-gcm',
    leite(ikm, salz, 'Content-Encoding: aes128gcm\0', 16),
    leite(ikm, salz, 'Content-Encoding: nonce\0', 12)
  )
  const kopf = Buffer.alloc(5)
  kopf.writeUInt32BE(4096, 0)
  kopf.writeUInt8(eigener.length, 4)
  // Die 2 markiert das Ende des einzigen Blocks.
  return Buffer.concat([salz, kopf, eigener, chiffre.update(text, 'utf8'), chiffre.update(Buffer.from([2])), chiffre.final(), chiffre.getAuthTag()])
}

/** Ausweis des Absenders für einen Push-Dienst. absender ist eine Adresse, unter der man ihn findet. */
export function ausweis(dienst: string, absender: string, schluessel: Schluessel, bis: number): string {
  const punkt = roh(schluessel.oeffentlich)
  const key = createPrivateKey({
    format: 'jwk',
    key: { kty: 'EC', crv: 'P-256', d: schluessel.privat, x: b64(punkt.subarray(1, 33)), y: b64(punkt.subarray(33)) }
  })
  const inhalt = `${b64('{"typ":"JWT","alg":"ES256"}')}.${b64(JSON.stringify({ aud: dienst, exp: Math.floor(bis / 1000), sub: absender }))}`
  return `${inhalt}.${b64(sign('sha256', Buffer.from(inhalt), { key, dsaEncoding: 'ieee-p1363' }))}`
}
