import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  Points,
  ShaderMaterial,
  Vector2,
  Vector3
} from 'three'
import { baueGehirn, streue, type Netzform, type Vektor } from '../../../shared/gehirn'
import { breiteAus, type Hirn, type Zellart } from '../../../shared/hirn'
import { Buehne } from './buehne'

/** Feste Farben: Die Bühne ist immer dunkel, auch im hellen Erscheinungsbild. */
export const TOENE: Record<Zellart, string> = { projekt: '#4aa8ff', bereich: '#ff5fb0', wissen: '#ffc247', alltag: '#5fe3cb' }
/** Signal auf dem Weg hinaus und herein */
const HINAUS = new Color('#a9e4ff')
const HEREIN = new Color('#ffcf7d')

/** So lange braucht ein Signal von Zelle zu Zelle, und so oft kommt es wieder. */
const WEG = 0.9
const WIEDER = 3.4
/** Dauer des ganzen Verlaufs in Sekunden */
export const VERLAUF = 16
const NIE = -1

/** Die Form ist für alle gleich und wird nur einmal gerechnet. */
let form: Netzform | null = null

const rindenstoff = {
  vertexShader: `
    attribute float furche; varying float vF; varying vec3 vN; varying vec3 vS; varying vec3 vP;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vF = furche; vN = normalize(normalMatrix * normal); vS = normalize(-mv.xyz); vP = position;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    uniform float zeit; uniform float ruhe; uniform vec3 projekt; uniform vec3 bereich; uniform vec3 wissen; uniform vec3 alltag;
    varying float vF; varying vec3 vN; varying vec3 vS; varying vec3 vP;
    float fleck(vec3 m) { vec3 d = vP - m; return exp(-dot(d, d) * 9.0); }
    void main() {
      vec3 n = normalize(vN);
      float rand = pow(1.0 - max(0.0, dot(n, vS)), 2.1);
      float licht = 0.5 + 0.5 * dot(n, normalize(vec3(-0.4, 0.8, 0.45)));
      float glanz = pow(max(0.0, dot(reflect(-normalize(vec3(-0.4, 0.8, 0.5)), n), vS)), 24.0);

      // Die Farbe verrät die Gegend: vorn Projekte, in der Mitte Bereiche, hinten Wissen, unten der Alltag
      vec3 ton = mix(projekt, bereich, smoothstep(-0.8, -0.28, -vP.z));
      ton = mix(ton, wissen, 0.9 * smoothstep(0.36, 0.74, -vP.z) * smoothstep(-0.24, -0.02, vP.y));
      ton = mix(ton, alltag, 0.8 * smoothstep(-0.1, -0.24, vP.y) * smoothstep(0.2, 0.34, -vP.z));

      float a1 = fleck(vec3(0.55 * sin(zeit * 0.31), 0.4 * cos(zeit * 0.23), 0.75 * sin(zeit * 0.19)));
      float a2 = fleck(vec3(0.6 * cos(zeit * 0.27 + 2.0), 0.35 * sin(zeit * 0.21), 0.7 * cos(zeit * 0.17 + 1.0)));
      float aktiv = (a1 + a2) * (1.0 - ruhe);

      // Windungen fangen das Licht, die Furchen bleiben dunkel und glimmen, wo gerade gedacht wird.
      float grat = 1.0 - smoothstep(0.04, 0.55, vF);
      vec3 c = ton * (0.025 + 0.32 * licht * licht * grat);
      c += ton * rand * (0.35 + 0.65 * grat);
      c += mix(ton, vec3(1.0), 0.25) * smoothstep(0.35, 0.95, vF) * 0.95 * aktiv;
      c += mix(ton, vec3(1.0), 0.35) * aktiv * grat * 0.14;
      c += vec3(0.8, 0.9, 1.0) * glanz * grat * 0.3;
      c *= mix(1.0, 0.5, ruhe);
      // Der Hirnstamm löst sich nach unten auf.
      float unten = smoothstep(-0.92, -0.5, vP.y);
      gl_FragColor = vec4(c, (0.62 + 0.38 * rand) * unten);
      #include <colorspace_fragment>
    }`
}

const zellstoff = {
  vertexShader: `
    attribute vec3 ton; attribute float phase; attribute float gross; attribute float an;
    uniform float zeit; uniform float punkt; uniform float uhr; uniform float ruhe; uniform float haupt; uniform float zeigt;
    varying vec3 vT; varying float vK;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      // Ohne Auswahl feuert jede Zelle ab und zu von selbst.
      float feuer = exp(-fract(zeit * 0.11 + phase) * 16.0);
      float freiK = 0.32 + 0.68 * feuer;
      float freiG = 1.0 + 1.2 * feuer;
      // Mit Auswahl leuchtet nur, wen das Signal schon erreicht hat.
      float da = step(0.0, an) * step(an, uhr);
      float blitz = da * exp(-max(0.0, uhr - an) * 2.4);
      float wahlK = mix(0.1, 0.62 + 0.38 * blitz, da);
      float wahlG = mix(0.8, 1.15 + 1.5 * blitz, da);
      vK = mix(freiK, wahlK, ruhe);
      float g = mix(freiG, wahlG, ruhe);
      float nr = float(gl_VertexID);
      if (abs(nr - haupt) < 0.5) { g *= 1.7 + 0.25 * sin(zeit * 4.0); vK = 1.0; }
      if (abs(nr - zeigt) < 0.5) { g *= 1.6; vK = 1.0; }
      gl_PointSize = gross * g * punkt / -mv.z;
      vT = mix(ton, vec3(1.0), 0.6 * mix(feuer, blitz, ruhe));
    }`,
  fragmentShader: `
    varying vec3 vT; varying float vK;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      float kern = smoothstep(0.3, 0.14, d);
      float s = kern + 0.42 * exp(-d * d * 6.0) * smoothstep(1.0, 0.6, d);
      if (s < 0.01) discard;
      gl_FragColor = vec4(mix(vT, vec3(1.0), 0.38 * kern), s * vK);
      #include <colorspace_fragment>
    }`
}

const linienstoff = {
  vertexShader: `
    attribute vec3 ton; attribute float an; attribute float stelle; varying vec3 vT; varying float vAn; varying float vS;
    void main() { vT = ton; vAn = an; vS = stelle; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform float uhr; uniform float ruhe; varying vec3 vT; varying float vAn; varying float vS;
    void main() {
      // Die Linie wächst mit dem Signal mit.
      float da = step(0.0, vAn) * smoothstep(0.0, 0.08, uhr - vAn - vS * ${WEG.toFixed(2)});
      gl_FragColor = vec4(vT, mix(0.17, mix(0.018, 0.62, da), ruhe));
      #include <colorspace_fragment>
    }`
}

const impulsstoff = {
  vertexShader: `
    attribute vec3 m; attribute vec3 b; attribute vec3 ton; attribute float phase; attribute float tempo; attribute float gross;
    uniform float zeit; uniform float punkt; uniform float ruhe; varying vec3 vT; varying float vK;
    void main() {
      float t = fract(phase + zeit * tempo);
      vec3 p = mix(mix(position, m, t), mix(m, b, t), t);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = gross * punkt / -mv.z;
      vT = ton; vK = smoothstep(0.0, 0.15, t) * smoothstep(1.0, 0.85, t) * (1.0 - ruhe);
    }`,
  fragmentShader: `
    varying vec3 vT; varying float vK;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      float s = exp(-d * d * 5.0) * vK;
      if (s < 0.01) discard;
      gl_FragColor = vec4(vT, s);
      #include <colorspace_fragment>
    }`
}

/** Das Signal der Auswahl: kleine Kometen, die ihre Bahn wirklich entlanglaufen */
const flutstoff = {
  vertexShader: `
    attribute vec3 m; attribute vec3 b; attribute vec3 ton; attribute float start; attribute float dauer; attribute float wieder; attribute float gross;
    uniform float uhr; uniform float punkt; varying vec3 vT; varying float vK;
    void main() {
      float u = uhr - start;
      if (wieder > 0.0 && u > 0.0) u = mod(u, wieder);
      float t = u / dauer;
      float l = clamp(t, 0.0, 1.0);
      vec3 p = mix(mix(position, m, l), mix(m, b, l), l);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      vK = step(0.0, t) * step(t, 1.0);
      gl_PointSize = gross * punkt / -mv.z * vK;
      vT = ton;
    }`,
  fragmentShader: impulsstoff.fragmentShader
}

export interface Schild {
  text: string
  ort: Vektor
  art: Zellart
  /** Vorrang bei Platzmangel */
  wichtig: boolean
}

interface Optionen {
  zeige: (zelle: number | null) => void
  klick: (zelle: number | null) => void
  /** Wird aufgerufen, wenn ein Gedanke vom Hirnstamm in seiner Zelle ankommt */
  angekommen: (zelle: number) => void
}

const biegung = (a: Vector3, b: Vector3): Vector3 => a.clone().add(b).multiplyScalar(0.5 - 0.16 * Math.min(1, a.distanceTo(b)))
const alsPuffer = (w: Record<string, number[]>, dreier: string[]): BufferGeometry => {
  const g = new BufferGeometry()
  for (const [name, werte] of Object.entries(w)) g.setAttribute(name, new BufferAttribute(Float32Array.from(werte), dreier.includes(name) ? 3 : 1))
  return g
}

/** Zeichnet das Gehirn und lässt Signale laufen. Die Bedienung drumherum steckt in Gehirn.tsx. */
export class Hirnszene {
  private readonly buehne: Buehne
  private readonly gruppe = new Group()
  private readonly werte = {
    zeit: { value: 0 },
    punkt: { value: 1 },
    uhr: { value: 0 },
    ruhe: { value: 0 },
    haupt: { value: -9 },
    zeigt: { value: -9 }
  }
  private readonly orte: Vector3[]
  private readonly zellen: Points<BufferGeometry, ShaderMaterial>
  private readonly linien: LineSegments<BufferGeometry, ShaderMaterial>
  private flut: Points | null = null
  /** Soll nur das Ausgewählte leuchten? */
  private still = false
  private laeuft = true
  private ankunft: { zelle: number; um: number } | null = null
  private schilder: (Schild & { e: HTMLElement; breite: number; sicht: number })[] = []
  private readonly tafel = document.createElement('div')

  constructor(
    halter: HTMLElement,
    private readonly hirn: Hirn,
    private readonly o: Optionen
  ) {
    form ??= baueGehirn()
    this.orte = hirn.zellen.map((z) => new Vector3(...z.ort))
    const { zeit, punkt, uhr, ruhe } = this.werte
    // Was im Inneren liegt, scheint durch die Rinde hindurch.
    const leuchtend = { transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending }
    const farben = Object.fromEntries(Object.entries(TOENE).map(([art, f]) => [art, new Color(f)])) as Record<Zellart, Color>
    const ton = (i: number): Color => farben[hirn.zellen[i]!.art]

    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(form.orte, 3))
    g.setAttribute('furche', new BufferAttribute(form.furchen, 1))
    g.setIndex(new BufferAttribute(form.dreiecke, 1))
    g.computeVertexNormals()
    // Erst nur die Tiefe, damit danach allein die vorderste Fläche zu sehen ist und nichts durcheinanderscheint.
    const tiefe = new Mesh(g, new MeshBasicMaterial({ colorWrite: false }))
    tiefe.renderOrder = 0
    const rinde = new Mesh(
      g,
      new ShaderMaterial({
        ...rindenstoff,
        uniforms: { zeit, ruhe, projekt: { value: farben.projekt }, bereich: { value: farben.bereich }, wissen: { value: farben.wissen }, alltag: { value: farben.alltag } },
        transparent: true,
        depthWrite: false
      })
    )
    rinde.renderOrder = 1
    this.gruppe.add(tiefe, rinde)

    // Viele Zellen auf engem Raum addieren sich sonst zu einer weißen Fläche.
    const gedraenge = new Map<string, number>()
    const fach = (z: Hirn['zellen'][number]): string => z.ort.map((x) => Math.round(x / 0.16)).join(' ')
    for (const z of hirn.zellen) gedraenge.set(fach(z), (gedraenge.get(fach(z)) ?? 0) + 1)
    const platz = hirn.zellen.map((z) => Math.min(1, Math.sqrt(3 / gedraenge.get(fach(z))!)))
    const leise = Math.min(1, Math.sqrt(400 / Math.max(1, hirn.bahnen.length)))
    // Zellen: Wer viele Bahnen hat, ist größer.
    const zufall = streue(11)
    this.zellen = new Points(
      alsPuffer(
        {
          position: hirn.zellen.flatMap((z) => z.ort),
          ton: hirn.zellen.flatMap((_, i) => ton(i).clone().multiplyScalar(0.3 + 0.7 * platz[i]!).toArray()),
          phase: hirn.zellen.map(() => zufall()),
          gross: hirn.anschluss.map((a, i) => Math.min(0.14, 0.055 + 0.012 * Math.sqrt(a.length)) * (0.25 + 0.75 * platz[i]!)),
          an: hirn.zellen.map(() => NIE)
        },
        ['position', 'ton']
      ),
      new ShaderMaterial({ ...zellstoff, ...leuchtend, uniforms: this.werte })
    )
    this.zellen.renderOrder = 4

    // Bahnen
    const l = { position: [] as number[], ton: [] as number[], an: [] as number[], stelle: [] as number[] }
    const w = { position: [] as number[], m: [] as number[], b: [] as number[], ton: [] as number[], phase: [] as number[], tempo: [] as number[], gross: [] as number[] }
    const farbe = new Color()
    for (const { von, nach } of hirn.bahnen) {
      const [a, b] = [this.orte[von]!, this.orte[nach]!]
      const m = biegung(a, b)
      for (let s = 0; s < STUECKE; s++) {
        for (const t of [s / STUECKE, (s + 1) / STUECKE]) {
          l.position.push(...auf(a, m, b, t).toArray())
          l.ton.push(...farbe.copy(ton(von)).lerp(ton(nach), t).multiplyScalar(leise * Math.min(platz[von]!, platz[nach]!)).toArray())
          l.an.push(NIE)
          l.stelle.push(t)
        }
      }
      // Auch ohne Auswahl laufen die Impulse in die Richtung, in die der Link zeigt.
      w.position.push(...a.toArray())
      w.m.push(...m.toArray())
      w.b.push(...b.toArray())
      w.ton.push(...farbe.copy(ton(von)).lerp(new Color(1, 1, 1), 0.35).multiplyScalar(Math.min(platz[von]!, platz[nach]!)).toArray())
      w.phase.push(zufall())
      w.tempo.push(0.07 + 0.12 * zufall())
      w.gross.push((0.028 + 0.022 * zufall()) * leise)
    }
    this.linien = new LineSegments(alsPuffer(l, ['position', 'ton']), new ShaderMaterial({ ...linienstoff, ...leuchtend, uniforms: { uhr, ruhe } }))
    this.linien.renderOrder = 2
    const impulse = new Points(alsPuffer(w, ['position', 'm', 'b', 'ton']), new ShaderMaterial({ ...impulsstoff, ...leuchtend, uniforms: { zeit, punkt, ruhe } }))
    impulse.renderOrder = 5
    impulse.frustumCulled = false
    this.gruppe.add(this.zellen, this.linien, impulse)
    this.staub(zufall, leuchtend)

    this.tafel.className = 'hirn-schilder'
    halter.append(this.tafel)
    const schmal = Math.min(1, halter.clientWidth / Math.max(1, halter.clientHeight))
    const b = new Buehne(halter, {
      abstand: 3.75 / Math.max(0.55, schmal),
      neigung: 0.26,
      drehung: 0.13,
      bild: (t, dt) => this.bild(t, dt),
      zeige: (ort) => {
        const z = ort && this.triff(ort)
        this.werte.zeigt.value = z ?? -9
        halter.style.cursor = z === null || z === undefined ? '' : 'pointer'
        o.zeige(z ?? null)
      },
      klick: (ort) => o.klick(this.triff(ort))
    })
    b.winkel.ist = b.winkel.soll = 1.05
    b.ziel[1].ist = b.ziel[1].soll = -0.1
    b.szene.add(this.gruppe)
    this.buehne = b
  }

  private staub(zufall: () => number, leuchtend: object): void {
    const orte: number[] = []
    const rest = { ton: [] as number[], phase: [] as number[], gross: [] as number[], an: [] as number[] }
    for (let i = 0; i < 420; i++) {
      orte.push(...new Vector3(zufall() - 0.5, zufall() - 0.5, zufall() - 0.5).normalize().multiplyScalar(1.7 + 3.4 * zufall()).toArray())
      rest.ton.push(0.32, 0.5, 0.8)
      rest.phase.push(zufall())
      rest.gross.push(0.012 + 0.022 * zufall())
      rest.an.push(NIE)
    }
    const { zeit, punkt, uhr } = this.werte
    const uniforms = { zeit, punkt, uhr, ruhe: { value: 0 }, haupt: { value: -9 }, zeigt: { value: -9 } }
    this.gruppe.add(new Points(alsPuffer({ position: orte, ...rest }, ['position', 'ton']), new ShaderMaterial({ ...zellstoff, ...leuchtend, depthTest: true, uniforms })))
  }

  private bild(t: number, dt: number): void {
    const { zeit, punkt, uhr, ruhe } = this.werte
    // Beginnt nicht bei null, damit gleich Leben im Bild ist
    zeit.value = t + 7
    punkt.value = this.buehne.massstab(1) * this.buehne.zeichner.getPixelRatio()
    if (this.laeuft) uhr.value += dt
    ruhe.value += ((this.still ? 1 : 0) - ruhe.value) * (1 - Math.exp(-dt * 7))
    if (this.ankunft && uhr.value >= this.ankunft.um) {
      const { zelle } = this.ankunft
      this.ankunft = null
      this.o.angekommen(zelle)
    }
    this.beschrifte(dt)
  }

  /** Nächste Zelle unter der Maus. Bei gleicher Nähe gewinnt die vordere. */
  private triff(ort: Vector2): number | null {
    const b = this.buehne
    const [x, y] = [((ort.x + 1) / 2) * b.breite, ((1 - ort.y) / 2) * b.hoehe]
    let bester: number | null = null
    let wert = Infinity
    this.orte.forEach((p, i) => {
      const s = b.projiziere(p.x, p.y, p.z)
      const d = Math.hypot(s.x - x, s.y - y)
      if (d > 15) return
      const w = d + s.tiefe * 6
      if (w < wert) [wert, bester] = [w, i]
    })
    return bester
  }

  private setzeAnkunft(zellen: (i: number) => number, bahnen: (i: number) => { um: number; rueckwaerts: boolean }): void {
    const z = this.zellen.geometry.attributes['an'] as BufferAttribute
    for (let i = 0; i < z.count; i++) z.setX(i, zellen(i))
    z.needsUpdate = true
    const l = this.linien.geometry.attributes['an'] as BufferAttribute
    const s = this.linien.geometry.attributes['stelle'] as BufferAttribute
    this.hirn.bahnen.forEach((_, i) => {
      const { um, rueckwaerts } = bahnen(i)
      for (let k = 0; k < STUECKE * 2; k++) {
        const t = (Math.floor(k / 2) + (k % 2)) / STUECKE
        l.setX(i * STUECKE * 2 + k, um)
        s.setX(i * STUECKE * 2 + k, rueckwaerts ? 1 - t : t)
      }
    })
    l.needsUpdate = true
    s.needsUpdate = true
  }

  private raeumeFlut(): void {
    if (!this.flut) return
    this.gruppe.remove(this.flut)
    this.flut.geometry.dispose()
    ;(this.flut.material as ShaderMaterial).dispose()
    this.flut = null
  }

  private baueFlut(wege: { a: Vector3; m: Vector3; b: Vector3; ton: Color; start: number; dauer: number; wieder: number; gross: number }[]): void {
    this.raeumeFlut()
    const w = { position: [] as number[], m: [] as number[], b: [] as number[], ton: [] as number[], start: [] as number[], dauer: [] as number[], wieder: [] as number[], gross: [] as number[] }
    for (const x of wege) {
      // Kopf und Schweif
      for (let k = 0; k < 18; k++) {
        w.position.push(...x.a.toArray())
        w.m.push(...x.m.toArray())
        w.b.push(...x.b.toArray())
        w.ton.push(...x.ton.toArray())
        w.start.push(x.start + k * 0.011 * x.dauer)
        w.dauer.push(x.dauer)
        w.wieder.push(x.wieder)
        w.gross.push(x.gross * (1 - k * 0.05))
      }
    }
    const { uhr, punkt } = this.werte
    this.flut = new Points(
      alsPuffer(w, ['position', 'm', 'b', 'ton']),
      new ShaderMaterial({ ...flutstoff, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending, uniforms: { uhr, punkt } })
    )
    this.flut.frustumCulled = false
    this.flut.renderOrder = 6
    this.gruppe.add(this.flut)
  }

  /** Ohne Auswahl lebt das Gehirn vor sich hin. */
  lasseFrei(): void {
    this.still = false
    this.laeuft = true
    this.ankunft = null
    this.werte.haupt.value = -9
    this.raeumeFlut()
    this.buehne.frei = true
    this.buehne.fliege({ x: 0, y: -0.1, z: 0 })
  }

  /** Lässt von einer Notiz aus das Signal über ihre Links laufen. */
  waehle(zelle: number): void {
    const { stufen, wege } = breiteAus(this.hirn, zelle)
    const { bahnen } = this.hirn
    this.still = true
    this.laeuft = true
    this.ankunft = null
    this.werte.uhr.value = 0
    this.werte.haupt.value = zelle
    // Was auf die Notiz verweist, leuchtet sofort und schickt sein Signal zu ihr.
    const herein = new Set(wege.filter((w) => w.stufe === 0 && w.gegen).map((w) => bahnen[w.bahn]!.von))
    const start = new Map(wege.map((w) => [w.bahn, { um: w.stufe * WEG, rueckwaerts: w.stufe > 0 && w.gegen }]))
    this.setzeAnkunft(
      (i) => (stufen[i]! < 0 ? NIE : herein.has(i) ? 0.05 : stufen[i]! * WEG),
      (i) => start.get(i) ?? { um: NIE, rueckwaerts: false }
    )
    this.baueFlut(
      wege.map(({ bahn, stufe, gegen }) => {
        const { von, nach } = bahnen[bahn]!
        const [p, q] = [this.orte[von]!, this.orte[nach]!]
        // Direkt verbunden zählt die Richtung des Links. Weiter draußen breitet sich das Signal nur noch aus.
        const umgekehrt = stufe > 0 && gegen
        const [a, b] = umgekehrt ? [q, p] : [p, q]
        return {
          a,
          b,
          m: biegung(p, q),
          ton: stufe === 0 && gegen ? HEREIN : HINAUS,
          start: stufe * WEG,
          dauer: WEG,
          wieder: stufe === 0 ? WIEDER : 0,
          gross: stufe === 0 ? 0.06 : 0.042
        }
      })
    )
    const o = this.orte[zelle]!
    this.buehne.frei = false
    this.buehne.fliege({ x: o.x * 0.35, y: -0.06 + o.y * 0.35, z: o.z * 0.2 }, 0.9)
  }

  /** Ein Gedanke steigt vom Hirnstamm in seine Notiz. */
  schicke(zelle: number): void {
    const dauer = 1.5
    this.still = true
    this.laeuft = true
    this.werte.uhr.value = 0
    this.werte.haupt.value = -9
    this.setzeAnkunft((i) => (i === zelle ? dauer : NIE), () => ({ um: NIE, rueckwaerts: false }))
    const b = this.orte[zelle]!
    this.baueFlut([{ a: new Vector3(0, -0.95, -0.37), m: new Vector3(0, -0.05, -0.18), b, ton: HINAUS, start: 0, dauer, wieder: 0, gross: 0.105 }])
    this.ankunft = { zelle, um: dauer }
    this.buehne.frei = false
    this.buehne.fliege({ x: 0, y: -0.14, z: 0 })
  }

  /** Hebt nur diese Zellen hervor. */
  hebeHervor(zellen: ReadonlySet<number>): void {
    this.still = true
    this.laeuft = false
    this.ankunft = null
    this.werte.uhr.value = 30
    this.werte.haupt.value = -9
    this.raeumeFlut()
    const { bahnen } = this.hirn
    this.setzeAnkunft(
      (i) => (zellen.has(i) ? 0 : NIE),
      (i) => ({ um: zellen.has(bahnen[i]!.von) && zellen.has(bahnen[i]!.nach) ? 0 : NIE, rueckwaerts: false })
    )
    this.buehne.frei = true
    this.buehne.fliege({ x: 0, y: -0.1, z: 0 })
  }

  /** Bereitet den Verlauf vor. Danach bestimmt stelleUhr, wie weit er ist. */
  zeigeVerlauf(rang: readonly number[]): void {
    this.hebeHervor(new Set())
    const { bahnen } = this.hirn
    this.setzeAnkunft(
      (i) => rang[i]! * VERLAUF,
      (i) => ({ um: Math.max(rang[bahnen[i]!.von]!, rang[bahnen[i]!.nach]!) * VERLAUF, rueckwaerts: false })
    )
  }

  stelleUhr(anteil: number): void {
    // Ein Hauch mehr, damit am Ende auch die letzte Zelle da ist
    this.werte.uhr.value = anteil * (VERLAUF + 0.01)
    this.buehne.wecke()
  }

  /** Platz für die Karte rechts: Das Gehirn rückt nach links. */
  set versatz(punkte: number) {
    this.buehne.versatz = punkte
    this.verdeckt = 2 * punkte
  }
  private verdeckt = 0

  setzeSchilder(schilder: readonly Schild[]): void {
    this.buehne.wecke()
    this.tafel.replaceChildren()
    this.schilder = schilder.map((s) => {
      const e = document.createElement('span')
      e.textContent = s.text
      e.style.setProperty('--farbe', TOENE[s.art])
      if (s.wichtig) e.className = 'vorrang'
      this.tafel.append(e)
      return { ...s, e, breite: e.offsetWidth, sicht: 0 }
    })
  }

  private beschrifte(dt: number): void {
    const b = this.buehne
    const zug = 1 - Math.exp(-dt * 8)
    const belegt: { l: number; r: number; o: number; u: number }[] = []
    const lage = this.schilder
      .map((x) => ({ x, s: b.projiziere(...x.ort) }))
      .sort((p, q) => Number(q.x.wichtig) - Number(p.x.wichtig) || p.s.tiefe - q.s.tiefe)
    for (const { x, s } of lage) {
      const links = Math.min(b.breite - this.verdeckt - x.breite - 8, Math.max(8, s.x - x.breite / 2))
      const r = { l: links - 2, r: links + x.breite + 2, o: s.y + 9, u: s.y + 28 }
      const frei = !belegt.some((v) => r.l < v.r && r.r > v.l && r.o < v.u && r.u > v.o)
      if (frei) belegt.push(r)
      const hinten = s.tiefe > b.abstand.ist + 0.15
      x.sicht += ((!frei ? 0 : x.wichtig ? 1 : hinten ? 0.35 : 0.9) - x.sicht) * zug
      x.e.style.transform = `translate(${links.toFixed(1)}px, ${(s.y + 9).toFixed(1)}px)`
      x.e.style.opacity = x.sicht.toFixed(3)
    }
  }

  beende(): void {
    this.tafel.remove()
    this.buehne.beende()
  }
}

/** Stücke, aus denen jede Bahn gezeichnet wird */
const STUECKE = 16
const auf = (a: Vector3, m: Vector3, b: Vector3, t: number): Vector3 =>
  new Vector3().addScaledVector(a, (1 - t) ** 2).addScaledVector(m, 2 * t * (1 - t)).addScaledVector(b, t * t)
