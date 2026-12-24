import { CanvasTexture, Color, PerspectiveCamera, Scene, Vector2, Vector3, WebGLRenderer, type Object3D, type Material, type BufferGeometry } from 'three'
import { PAUSE, Takt } from './takt'

/** Wert, der seinem Ziel wie an einer gedämpften Feder folgt. Lässt sich jederzeit umlenken, ohne zu springen. */
class Feder {
  v = 0
  constructor(
    public ist: number,
    public soll = ist
  ) {}
  schritt(dt: number, w: number): void {
    // Kritisch gedämpft und exakt gelöst, damit auch ein langes Bild nichts aufschaukelt
    const d = this.ist - this.soll
    const e = Math.exp(-w * dt)
    const k = (this.v + w * d) * dt
    this.ist = this.soll + (d + k) * e
    this.v = (this.v - w * k) * e
  }
  halte(): void {
    this.soll = this.ist
    this.v = 0
  }
  get bewegt(): boolean {
    return Math.abs(this.v) > 0.001 || Math.abs(this.soll - this.ist) > 0.001
  }
}

export const wenigBewegung = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches

interface Optionen {
  abstand: number
  neigung: number
  /** Drehung pro Sekunde, solange niemand etwas tut */
  drehung: number
  /** Wird vor jedem Bild aufgerufen. zeit steht bei „Bewegung reduzieren“ still. */
  bild: (zeit: number, dt: number) => void
  klick?: (ort: Vector2, doppelt: boolean) => void
  zeige?: (ort: Vector2 | null) => void
}

/** Kamera, Maus und Zeichenschleife für eine 3D-Ansicht */
export class Buehne {
  readonly szene = new Scene()
  readonly kamera = new PerspectiveCamera(38, 1, 0.05, 200)
  readonly zeichner: WebGLRenderer
  readonly winkel: Feder
  readonly neigung: Feder
  readonly abstand: Feder
  readonly ziel = [new Feder(0), new Feder(0), new Feder(0)] as const
  breite = 1
  hoehe = 1
  /** Ohne Auswahl dreht sich das Bild von selbst. */
  frei = true
  private rueckt = new Feder(0)
  /** Rückt das Bild um so viele Punkte nach links, zum Beispiel für eine Karte am rechten Rand. */
  set versatz(punkte: number) {
    this.rueckt.soll = punkte
    this.wecke()
  }

  private rahmen = 0
  private pause = 0
  private steht = false
  private beendet = false
  private readonly takt = new Takt(performance.now())
  private zuletzt = 0
  private zeit = 0
  private beruehrt = -1e9
  private zieht: { x: number; y: number; t: number; weg: number; vx: number; vy: number } | null = null
  private letzterKlick = { t: 0, x: 0, y: 0 }
  private readonly beobachter: ResizeObserver
  private readonly grundabstand: number

  constructor(
    private readonly halter: HTMLElement,
    private readonly o: Optionen
  ) {
    this.zeichner = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    this.zeichner.setPixelRatio(Math.min(2, window.devicePixelRatio))
    this.zeichner.setClearColor(new Color(0), 0)
    halter.prepend(this.zeichner.domElement)
    this.grundabstand = o.abstand
    this.winkel = new Feder(0.6)
    this.neigung = new Feder(o.neigung)
    // Beginnt etwas näher und gleitet zurück
    this.abstand = new Feder(wenigBewegung() ? o.abstand : o.abstand * 0.72, o.abstand)
    this.beobachter = new ResizeObserver(() => this.messe())
    this.beobachter.observe(halter)
    this.messe()
    halter.addEventListener('pointerdown', this.runter)
    halter.addEventListener('pointermove', this.bewegt)
    halter.addEventListener('pointerup', this.hoch)
    halter.addEventListener('pointercancel', this.hoch)
    halter.addEventListener('pointerleave', this.raus)
    halter.addEventListener('wheel', this.rad, { passive: false })
    window.addEventListener('focus', this.wecke)
    document.addEventListener('visibilitychange', this.wecke)
    this.rahmen = requestAnimationFrame(this.schleife)
  }

  /** Es tut sich etwas: ab jetzt wieder flüssig zeichnen. */
  readonly wecke = (): void => {
    this.takt.wecke(performance.now())
    if (!this.steht || this.beendet) return
    this.steht = false
    // Die Zeit im Stillstand zählt nicht mit.
    this.zuletzt = 0
    this.rahmen = requestAnimationFrame(this.schleife)
  }

  private messe(): void {
    this.wecke()
    this.breite = Math.max(1, this.halter.clientWidth)
    this.hoehe = Math.max(1, this.halter.clientHeight)
    this.zeichner.setSize(this.breite, this.hoehe, false)
    this.kamera.aspect = this.breite / this.hoehe
    this.kamera.updateProjectionMatrix()
  }

  private ort(e: PointerEvent): Vector2 {
    const r = this.halter.getBoundingClientRect()
    return new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2)
  }

  private readonly runter = (e: PointerEvent): void => {
    this.wecke()
    if (e.button !== 0 || istBedienung(e)) return
    this.halter.setPointerCapture(e.pointerId)
    this.zieht = { x: e.clientX, y: e.clientY, t: e.timeStamp, weg: 0, vx: 0, vy: 0 }
    this.winkel.halte()
    this.neigung.halte()
  }

  private readonly bewegt = (e: PointerEvent): void => {
    this.wecke()
    const z = this.zieht
    if (!z) return this.o.zeige?.(istBedienung(e) ? null : this.ort(e))
    const [dx, dy] = [e.clientX - z.x, e.clientY - z.y]
    z.weg += Math.hypot(dx, dy)
    const dt = Math.max(1, e.timeStamp - z.t) / 1000
    Object.assign(z, { x: e.clientX, y: e.clientY, t: e.timeStamp })
    // Erst ab ein paar Punkten ist es ein Ziehen und kein Klick.
    if (z.weg < 4) return
    this.beruehrt = performance.now()
    // Eins zu eins: einmal quer über das Bild ist gut eine halbe Drehung.
    const [w, n] = [-dx * 0.006, dy * 0.005]
    this.winkel.ist += w
    this.winkel.soll = this.winkel.ist
    this.neigung.ist = this.neigung.soll = begrenze(this.neigung.ist + n)
    z.vx = 0.7 * (w / dt) + 0.3 * z.vx
    z.vy = 0.7 * (n / dt) + 0.3 * z.vy
  }

  private readonly hoch = (e: PointerEvent): void => {
    const z = this.zieht
    this.zieht = null
    if (!z) return
    if (z.weg < 4) {
      const l = this.letzterKlick
      const doppelt = e.timeStamp - l.t < 380 && Math.hypot(e.clientX - l.x, e.clientY - l.y) < 8
      this.letzterKlick = doppelt ? { t: 0, x: 0, y: 0 } : { t: e.timeStamp, x: e.clientX, y: e.clientY }
      return this.o.klick?.(this.ort(e), doppelt)
    }
    // Der Schwung läuft aus, aber nur, wenn die Hand beim Loslassen noch in Bewegung war.
    if (e.timeStamp - z.t > 60) return
    this.winkel.v = z.vx
    this.winkel.soll = this.winkel.ist + z.vx * 0.32
    this.neigung.v = z.vy
    this.neigung.soll = begrenze(this.neigung.ist + z.vy * 0.2)
  }

  private readonly raus = (): void => this.o.zeige?.(null)

  private readonly rad = (e: WheelEvent): void => {
    if (istBedienung(e)) return
    e.preventDefault()
    this.wecke()
    this.beruehrt = performance.now()
    const faktor = Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0016))
    this.abstand.soll = Math.min(this.grundabstand * 1.6, Math.max(this.grundabstand * 0.28, this.abstand.soll * faktor))
  }

  /** Lässt die Kamera zu einer Stelle gleiten. Ohne Ziel zurück zur Übersicht. */
  fliege(ziel: { x: number; y: number; z: number } | null, naehe = 1): void {
    this.ziel[0].soll = ziel?.x ?? 0
    this.ziel[1].soll = ziel?.y ?? 0
    this.ziel[2].soll = ziel?.z ?? 0
    this.abstand.soll = this.grundabstand * naehe
    this.wecke()
  }

  private readonly schleife = (jetzt: number): void => {
    const dt = Math.min(0.05, (jetzt - (this.zuletzt || jetzt)) / 1000)
    this.zuletzt = jetzt
    const ruhig = wenigBewegung()
    const gleitet = [this.neigung, this.abstand, this.rueckt, ...this.ziel].some((f) => f.bewegt)
    const art = document.hidden ? 'steht' : this.takt.schritt(jetzt, dt, { vorn: document.hasFocus(), vollbild: !!document.fullscreenElement, gleitet })
    const { tempo } = this.takt
    if (!ruhig) this.zeit += dt * tempo
    if (!this.zieht) {
      if (!ruhig && this.frei && jetzt - this.beruehrt > 3500) this.winkel.soll += this.o.drehung * dt * tempo
      this.winkel.schritt(dt, 5)
      this.neigung.schritt(dt, 5)
    }
    this.abstand.schritt(dt, ruhig ? 60 : 5)
    for (const z of this.ziel) z.schritt(dt, ruhig ? 60 : 4)
    this.rueckt.schritt(dt, ruhig ? 60 : 6)
    if (Math.abs(this.rueckt.ist) > 0.1) this.kamera.setViewOffset(this.breite, this.hoehe, this.rueckt.ist, 0, this.breite, this.hoehe)
    else if (this.kamera.view?.enabled) this.kamera.clearViewOffset()
    const [x, y, z] = this.ziel.map((f) => f.ist) as [number, number, number]
    const flach = Math.cos(this.neigung.ist) * this.abstand.ist
    this.kamera.position.set(x + Math.sin(this.winkel.ist) * flach, y + Math.sin(this.neigung.ist) * this.abstand.ist, z + Math.cos(this.winkel.ist) * flach)
    this.kamera.lookAt(x, y, z)
    this.kamera.updateMatrixWorld()
    this.o.bild(this.zeit, dt)
    this.zeichner.render(this.szene, this.kamera)
    this.steht = art === 'steht'
    if (art === 'fluessig') this.rahmen = requestAnimationFrame(this.schleife)
    else if (art === 'sparsam') this.pause = window.setTimeout(() => (this.rahmen = requestAnimationFrame(this.schleife)), PAUSE)
  }

  private readonly hilfe = new Vector3()
  /** Ort auf dem Bildschirm. tiefe ist die Entfernung zur Kamera. */
  projiziere(x: number, y: number, z: number): { x: number; y: number; tiefe: number } {
    const p = this.hilfe.set(x, y, z)
    const tiefe = p.distanceTo(this.kamera.position)
    p.project(this.kamera)
    return { x: ((p.x + 1) / 2) * this.breite, y: ((1 - p.y) / 2) * this.hoehe, tiefe }
  }

  /** So viele Bildpunkte ist etwas der Größe r in dieser Entfernung hoch. */
  massstab(tiefe: number): number {
    return this.hoehe / (2 * Math.tan((this.kamera.fov * Math.PI) / 360) * tiefe)
  }

  beende(): void {
    this.beendet = true
    cancelAnimationFrame(this.rahmen)
    clearTimeout(this.pause)
    window.removeEventListener('focus', this.wecke)
    document.removeEventListener('visibilitychange', this.wecke)
    this.beobachter.disconnect()
    for (const [art, f] of [
      ['pointerdown', this.runter],
      ['pointermove', this.bewegt],
      ['pointerup', this.hoch],
      ['pointercancel', this.hoch],
      ['pointerleave', this.raus],
      ['wheel', this.rad]
    ] as [string, EventListener][])
      this.halter.removeEventListener(art, f)
    raeumeAuf(this.szene)
    this.zeichner.dispose()
    // Browser erlauben nur wenige 3D-Flächen gleichzeitig.
    this.zeichner.forceContextLoss()
    this.zeichner.domElement.remove()
  }
}

/** Knöpfe und Karten über dem Bild sollen nicht auch noch den Raum drehen. */
const istBedienung = (e: Event): boolean => !!(e.target as Element).closest('button, [data-fest]')

const begrenze = (n: number): number => Math.min(1.35, Math.max(-0.5, n))

export function raeumeAuf(wurzel: Object3D): void {
  wurzel.traverse((o) => {
    const { geometry, material } = o as { geometry?: BufferGeometry; material?: Material | Material[] }
    geometry?.dispose()
    for (const m of material ? [material].flat() : []) m.dispose()
  })
}

/** Farbe aus dem CSS, so wie sie im aktuellen Erscheinungsbild gilt */
export function cssFarbe(element: HTMLElement, name: string): Color {
  const probe = document.createElement('span')
  probe.style.color = `var(${name})`
  element.append(probe)
  const farbe = new Color().setStyle(getComputedStyle(probe).color.replace(/\s*\/\s*[\d.]+\)/, ')'))
  probe.remove()
  return farbe
}

/** Weicher Lichtfleck für Schein und Funken */
export function scheinbild(): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const v = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  v.addColorStop(0, 'rgba(255,255,255,1)')
  v.addColorStop(0.25, 'rgba(255,255,255,0.42)')
  v.addColorStop(0.55, 'rgba(255,255,255,0.1)')
  v.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = v
  g.fillRect(0, 0, 128, 128)
  return new CanvasTexture(c)
}
