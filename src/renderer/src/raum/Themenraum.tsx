import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  Points,
  QuadraticBezierCurve3,
  Raycaster,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TubeGeometry,
  Vector3
} from 'three'
import type { Ebene, Knoten, Themenart, Vorschlag } from '../../../shared/graph'
import { ordneImRaum } from '../../../shared/raum'
import { Buehne, cssFarbe, scheinbild } from './buehne'

interface Eigenschaften {
  ebene: Ebene
  offen: Vorschlag[]
  jetzt: Date
  aktiv: string
  gewaehlt: string
  waehle: (id: string) => void
  zeige: (id: string) => void
  betrete: (k: Knoten) => void
}

const paar = (k: { von: string; nach: string }): string => `${k.von}\n${k.nach}`

/** Kugeln wie Glasperlen: Licht von oben, heller Rand, Glanzpunkt */
const perle = {
  vertexShader: `
    varying vec3 vN; varying vec3 vS;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vN = normalize(normalMatrix * normal); vS = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    uniform vec3 farbe; uniform vec3 grund; uniform float deckung; uniform float an; uniform float hell;
    varying vec3 vN; varying vec3 vS;
    void main() {
      vec3 n = normalize(vN);
      float licht = 0.5 + 0.5 * dot(n, normalize(vec3(-0.35, 0.85, 0.4)));
      float rand = pow(1.0 - max(0.0, dot(n, vS)), 2.4);
      float glanz = pow(max(0.0, dot(reflect(-normalize(vec3(-0.35, 0.75, 0.55)), n), vS)), 42.0);
      vec3 koerper = mix(grund, farbe, 0.18 + 0.82 * deckung);
      vec3 c = koerper * (0.42 + 0.72 * licht) + farbe * rand * mix(0.95, 0.35, hell) + vec3(0.75) * glanz * (0.4 + 0.6 * deckung);
      gl_FragColor = vec4(mix(mix(grund, c, 0.22), c, an), 1.0);
      #include <colorspace_fragment>
    }`
}

/** Lichtpunkte, die auf ihrer Verbindung entlangwandern */
const funke = {
  vertexShader: `
    attribute vec3 a; attribute vec3 m; attribute vec3 b; attribute vec3 ton;
    attribute float phase; attribute float tempo; attribute float gross; attribute float kraft;
    uniform float zeit; uniform float punkt;
    varying vec3 vT; varying float vK;
    void main() {
      float t = fract(phase + zeit * tempo);
      vec3 p = mix(mix(a, m, t), mix(m, b, t), t);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = gross * punkt / -mv.z;
      vT = ton;
      vK = kraft * (tempo > 0.0 ? smoothstep(0.0, 0.12, t) * smoothstep(1.0, 0.88, t) : 1.0);
    }`,
  fragmentShader: `
    varying vec3 vT; varying float vK; uniform float hell;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      float s = mix(exp(-d * d * 5.0), smoothstep(0.75, 0.35, d), hell);
      if (s * vK < 0.01) discard;
      gl_FragColor = vec4(vT, s * vK);
      #include <colorspace_fragment>
    }`
}

const scheibe = {
  vertexShader: `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform vec3 farbe; uniform float radius; uniform float staerke; varying vec2 vP;
    void main() {
      float r = length(vP) / radius;
      float kante = smoothstep(0.018, 0.0, abs(r - 0.985));
      float ringe = smoothstep(0.012, 0.0, abs(r - 0.5)) * 0.35 + smoothstep(0.012, 0.0, abs(r - 0.75)) * 0.35;
      float a = 0.10 * smoothstep(0.1, 1.0, r) + 0.55 * kante + 0.18 * ringe;
      if (r > 1.0) discard;
      gl_FragColor = vec4(farbe, a * staerke);
      #include <colorspace_fragment>
    }`
}

/** Die Themen als Raum: Jede Gruppe schwebt auf ihrer Ebene, Licht fließt entlang der Verbindungen. */
export function Themenraum({ ebene, offen, jetzt, aktiv, gewaehlt, waehle, zeige, betrete }: Eigenschaften) {
  const halter = useRef<HTMLDivElement>(null)
  const schilder = useRef<HTMLDivElement>(null)
  const raum = useMemo(() => ordneImRaum(ebene), [ebene])
  const [dunkel, setDunkel] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
  // Die Szene entsteht einmal, die aktuellen Funktionen holt sie sich hier.
  const jetztGilt = useRef({ waehle, zeige, betrete, aktiv, gewaehlt })
  jetztGilt.current = { waehle, zeige, betrete, aktiv, gewaehlt }
  const tag = jetzt.toDateString()
  const buehne = useRef<Buehne | null>(null)

  useEffect(() => {
    const m = window.matchMedia('(prefers-color-scheme: dark)')
    const neu = (): void => setDunkel(m.matches)
    m.addEventListener('change', neu)
    return () => m.removeEventListener('change', neu)
  }, [])

  useEffect(() => {
    const flaeche = halter.current!
    const { orte, schichten, umfang } = raum
    const toene: Record<Themenart, Color> = {
      projekt: cssFarbe(flaeche, '--thema-projekt'),
      bereich: cssFarbe(flaeche, '--thema-bereich'),
      wissen: cssFarbe(flaeche, '--thema-wissen')
    }
    // In der Übersicht zeigt die Farbe die Art. Innen gehören alle zum selben Thema, dort trennt sie die Ebenen.
    const reihe = [toene.projekt, toene.bereich, toene.wissen]
    const ton = (k: Knoten): Color =>
      ebene.pfad ? reihe[schichten.findIndex((s) => s.gruppe === k.gruppe) % 3]! : toene[k.art]
    const grund = cssFarbe(flaeche, '--grund')
    const text = cssFarbe(flaeche, '--text')
    const akzent = cssFarbe(flaeche, '--akzent')
    const mischung = dunkel ? AdditiveBlending : NormalBlending
    const knoten = new Map(ebene.knoten.map((k) => [k.id, k]))
    const schein = scheinbild()
    const strahl = new Raycaster()
    const sammlung = new Group()

    // Ebenen
    for (const s of schichten) {
      if (s.radius < 1.3 && ebene.knoten.length > 1 && schichten.length === 1) continue
      const m = new Mesh(
        new CircleGeometry(s.radius, 96),
        new ShaderMaterial({
          ...scheibe,
          uniforms: { farbe: { value: text }, radius: { value: s.radius }, staerke: { value: dunkel ? 0.42 : 0.5 } },
          transparent: true,
          depthWrite: false,
          side: DoubleSide
        })
      )
      m.rotation.x = -Math.PI / 2
      m.position.y = s.y - 0.02
      m.renderOrder = -2
      sammlung.add(m)
    }

    // Themen
    const kugel = new SphereGeometry(1, 48, 32)
    const kugeln = ebene.knoten.map((k) => {
      const p = orte.get(k.id)!
      const tage = (jetzt.getTime() - k.geaendert) / 86_400_000
      const deckung = tage <= 3 ? 1 : tage <= 14 ? 0.5 : 0.12
      const stoff = new ShaderMaterial({
        ...perle,
        uniforms: {
          farbe: { value: ton(k) },
          grund: { value: grund },
          deckung: { value: deckung },
          an: { value: 1 },
          hell: { value: dunkel ? 0 : 1 }
        }
      })
      const m = new Mesh(kugel, stoff)
      m.position.set(p.x, p.y, p.z)
      m.scale.setScalar(p.r)
      m.userData['id'] = k.id
      const licht = new Sprite(
        new SpriteMaterial({ map: schein, color: ton(k), blending: mischung, depthWrite: false, transparent: true, opacity: 0 })
      )
      licht.position.copy(m.position)
      licht.scale.setScalar(p.r * 5.2)
      licht.renderOrder = -1
      sammlung.add(m, licht)
      return { k, p, m, stoff, licht, glut: (dunkel ? 0.2 : 0.1) + (dunkel ? 0.4 : 0.22) * deckung, an: 1 }
    })

    // Verbindungen
    const staerkste = Math.max(1, ...ebene.kanten.map((k) => k.staerke))
    const linien = [
      ...ebene.kanten.map((k) => ({
        id: paar(k),
        von: k.von,
        nach: k.nach,
        kraft: k.staerke / staerkste,
        art: k.gruende.every((g) => g.art === 'erwaehnt') ? ('erwaehnt' as const) : ('fest' as const)
      })),
      ...offen.map((v) => ({ id: paar(v), von: v.von, nach: v.nach, kraft: 0.4, art: 'vorschlag' as const }))
    ]
    const werte = { a: [], m: [], b: [], ton: [], phase: [], tempo: [], gross: [], kraft: [] } as Record<string, number[]>
    const bereiche: { von: number; bis: number; grundkraft: number }[] = []
    const roehren = linien.map((l, nr) => {
      const [p, q] = [orte.get(l.von)!, orte.get(l.nach)!]
      const a = new Vector3(p.x, p.y, p.z)
      const b = new Vector3(q.x, q.y, q.z)
      const gleich = Math.abs(p.y - q.y) < 0.1
      // Zur Mitte hin gebogen. In derselben Ebene als Bogen darüber.
      const m = a.clone().add(b).multiplyScalar(0.5)
      m.x *= gleich ? 0.55 : 0.5
      m.z *= gleich ? 0.55 : 0.5
      if (gleich) m.y += 0.55 + a.distanceTo(b) * 0.12
      const kurve = new QuadraticBezierCurve3(a, m, b)
      const [ta, tb] = [ton(knoten.get(l.von)!), ton(knoten.get(l.nach)!)]
      const vorschlag = l.art === 'vorschlag'

      const g = new TubeGeometry(kurve, 40, l.art === 'fest' ? 0.012 + 0.045 * l.kraft : 0.006, 6)
      const zahl = g.attributes['position']!.count
      const farben = new Float32Array(zahl * 3)
      const c = new Color()
      for (let i = 0; i < zahl; i++) {
        c.copy(vorschlag ? akzent : ta).lerp(vorschlag ? akzent : tb, Math.floor(i / 7) / 40)
        c.toArray(farben, i * 3)
      }
      g.setAttribute('color', new BufferAttribute(farben, 3))
      const stoff = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: mischung })
      const rohr = new Mesh(g, stoff)
      // Dickes, unsichtbares Rohr zum Treffen mit der Maus
      const griff = new Mesh(new TubeGeometry(kurve, 20, 0.14, 5), new MeshBasicMaterial({ visible: false }))
      griff.userData['id'] = l.id
      sammlung.add(rohr, griff)

      const start = werte['phase']!.length
      const punkte = l.art === 'fest' ? 2 + Math.round(5 * l.kraft) : 26
      for (let i = 0; i < punkte; i++) {
        const t = i / punkte
        const ton = vorschlag ? akzent : l.art === 'fest' ? (dunkel ? c.copy(ta).lerp(new Color(1, 1, 1), 0.45) : ta) : text
        werte['a']!.push(a.x, a.y, a.z)
        werte['m']!.push(m.x, m.y, m.z)
        werte['b']!.push(b.x, b.y, b.z)
        werte['ton']!.push(ton.r, ton.g, ton.b)
        // Jede Verbindung beginnt woanders, sonst blinkt alles im Takt.
        werte['phase']!.push((t + nr * 0.37) % 1)
        werte['tempo']!.push(l.art === 'fest' ? 0.09 + 0.05 * l.kraft : vorschlag ? 0.03 : 0)
        werte['gross']!.push(l.art === 'fest' ? 0.17 + 0.1 * l.kraft : 0.075)
        werte['kraft']!.push(1)
      }
      bereiche.push({ von: start, bis: start + punkte, grundkraft: l.art === 'erwaehnt' ? 0.55 : 0.95 })
      return { ...l, stoff, griff, sicht: l.art === 'fest' ? (dunkel ? 0.34 : 0.5) : 0.12, an: 1 }
    })
    const funken = new BufferGeometry()
    for (const [name, w] of Object.entries(werte)) funken.setAttribute(name, new BufferAttribute(Float32Array.from(w), ['a', 'm', 'b', 'ton'].includes(name) ? 3 : 1))
    // Ohne position-Attribut weiß three.js nicht, wie viele Punkte es gibt.
    funken.setAttribute('position', funken.attributes['a']!.clone())
    const funkenstoff = new ShaderMaterial({
      ...funke,
      uniforms: { zeit: { value: 0 }, punkt: { value: 1 }, hell: { value: dunkel ? 0 : 1 } },
      transparent: true,
      depthWrite: false,
      blending: mischung
    })
    const punktwolke = new Points(funken, funkenstoff)
    punktwolke.frustumCulled = false
    sammlung.add(punktwolke)

    // Namen liegen als normale Schrift über dem Bild und bleiben dadurch scharf.
    const tafel = schilder.current!
    const namen = [...tafel.querySelectorAll<HTMLElement>('.raum-name')].map((e) => ({ e, breite: e.offsetWidth, hoehe: e.offsetHeight, sicht: 0 }))
    const titel = [...tafel.querySelectorAll<HTMLElement>('.raum-titel')].map((e) => ({ e, breite: e.offsetWidth, sicht: 1 }))
    const trefferliste = [...kugeln.map((x) => x.m)]
    const griffe = roehren.map((r) => r.griff)
    const triff = (ort: Parameters<Raycaster['setFromCamera']>[0]): string => {
      strahl.setFromCamera(ort, b.kamera)
      const vorn = strahl.intersectObjects([...trefferliste, ...griffe], false)
      // Kugeln gehen vor, auch wenn eine Linie knapp davor liegt.
      const kugelTreffer = vorn.find((x) => knoten.has(x.object.userData['id'] as string))
      return ((kugelTreffer ?? vorn[0])?.object.userData['id'] as string | undefined) ?? ''
    }

    let gezeigt = ''
    // Breite Flächen fassen den Ring, schmale brauchen mehr Abstand.
    const seitenverhaeltnis = Math.min(1, flaeche.clientWidth / Math.max(1, flaeche.clientHeight))
    const b = new Buehne(flaeche, {
      abstand: (umfang * 1.04) / Math.sin((19 * Math.PI) / 180) / Math.max(0.6, seitenverhaeltnis),
      neigung: 0.36,
      drehung: 0.07,
      klick: (ort, doppelt) => {
        const id = triff(ort)
        const k = knoten.get(id)
        if (doppelt && k) jetztGilt.current.betrete(k)
        else if (id) jetztGilt.current.waehle(id)
        else if (jetztGilt.current.gewaehlt) jetztGilt.current.waehle(jetztGilt.current.gewaehlt)
      },
      zeige: (ort) => {
        const id = ort ? triff(ort) : ''
        if (id === gezeigt) return
        gezeigt = id
        flaeche.style.cursor = id ? 'pointer' : ''
        jetztGilt.current.zeige(knoten.has(id) ? id : '')
      },
      bild: (zeit, dt) => {
        const { aktiv: a } = jetztGilt.current
        const nah = new Set<string>()
        if (a) for (const l of linien) if (l.von === a || l.nach === a || l.id === a) nah.add(l.von).add(l.nach)
        if (a) nah.add(a)
        const zug = 1 - Math.exp(-dt * 9)
        funkenstoff.uniforms['zeit']!.value = zeit
        funkenstoff.uniforms['punkt']!.value = b.massstab(1) * b.zeichner.getPixelRatio()

        for (const x of kugeln) {
          x.an += ((!a || nah.has(x.k.id) ? 1 : 0) - x.an) * zug
          x.stoff.uniforms['an']!.value = x.an
          const wach = x.k.id === a ? 1.5 : 1
          x.licht.material.opacity = x.glut * (0.25 + 0.75 * x.an) * wach * (1 + 0.12 * Math.sin(zeit * 1.3 + x.p.x * 2))
          const soll = x.p.r * (x.k.id === a ? 1.12 : 1)
          x.m.scale.setScalar(x.m.scale.x + (soll - x.m.scale.x) * zug)
        }
        const kraft = funken.attributes['kraft'] as BufferAttribute
        let geaendert = false
        roehren.forEach((r, i) => {
          const dabei = r.von === a || r.nach === a || r.id === a
          const soll = !a ? 1 : dabei ? 2 : 0.12
          if (Math.abs(soll - r.an) > 0.002) {
            r.an += (soll - r.an) * zug
            const { von, bis, grundkraft } = bereiche[i]!
            for (let j = von; j < bis; j++) kraft.setX(j, Math.min(1.3, grundkraft * r.an))
            geaendert = true
          }
          r.stoff.opacity = Math.min(1, r.sicht * r.an)
        })
        if (geaendert) kraft.needsUpdate = true

        beschrifte(a, nah, zug)
      }
    })
    buehne.current = b
    b.szene.add(sammlung)

    function beschrifte(a: string, nah: Set<string>, zug: number): void {
      const belegt: { l: number; r: number; o: number; u: number }[] = []
      const lage = kugeln
        .map((x, i) => ({ x, i, s: b.projiziere(x.p.x, x.p.y, x.p.z) }))
        // Wichtiges zuerst, dann was vorn steht. Was keinen Platz mehr hat, bleibt unbeschriftet.
        .sort((p, q) => Number(q.x.k.id === a) - Number(p.x.k.id === a) || Number(nah.has(q.x.k.id)) - Number(nah.has(p.x.k.id)) || p.s.tiefe - q.s.tiefe)
      for (const { x, i, s } of lage) {
        const n = namen[i]!
        const oben = s.y + x.p.r * b.massstab(s.tiefe) + 5
        const links = Math.min(b.breite - n.breite - 4, Math.max(4, s.x - n.breite / 2))
        const r = { l: links - 3, r: links + n.breite + 3, o: oben - 1, u: oben + n.hoehe + 1 }
        const frei = !belegt.some((v) => r.l < v.r && r.r > v.l && r.o < v.u && r.u > v.o)
        if (frei) belegt.push(r)
        const fern = Math.min(1, Math.max(0, (s.tiefe - b.abstand.ist) / umfang))
        const soll = !frei ? 0 : a && !nah.has(x.k.id) ? 0.22 : 1 - 0.5 * fern
        n.sicht += (soll - n.sicht) * zug
        n.e.style.transform = `translate(${links.toFixed(1)}px, ${oben.toFixed(1)}px)`
        n.e.style.opacity = n.sicht.toFixed(3)
        n.e.style.pointerEvents = n.sicht < 0.15 ? 'none' : ''
      }
      schichten.forEach((s, i) => {
        // Immer am linken Rand der Scheibe, egal wie sie gedreht ist
        const w = b.winkel.ist
        const p = b.projiziere(-Math.cos(w) * s.radius, s.y, Math.sin(w) * s.radius)
        const t = titel[i]!
        const [links, oben] = [Math.max(12, p.x - 8), p.y - 26]
        // Namen der Themen gehen vor.
        const frei = !belegt.some((v) => links < v.r && links + t.breite > v.l && oben < v.u && oben + 16 > v.o)
        t.sicht += ((frei ? 1 : 0) - t.sicht) * zug
        t.e.style.transform = `translate(${links.toFixed(1)}px, ${oben.toFixed(1)}px)`
        t.e.style.opacity = t.sicht.toFixed(3)
      })
    }

    return () => {
      buehne.current = null
      schein.dispose()
      b.beende()
    }
    // Der Tag entscheidet, wie kräftig ein Thema leuchtet.
  }, [raum, ebene, offen, dunkel, tag])

  // Auch wer rechts in der Liste auf etwas zeigt, soll es im Bild sofort sehen.
  useEffect(() => buehne.current?.wecke(), [aktiv])

  // Bei einer Auswahl rückt die Kamera näher heran.
  useEffect(() => {
    const b = buehne.current
    if (!b) return
    b.frei = !gewaehlt
    const p = raum.orte.get(gewaehlt)
    const [von, nach] = gewaehlt.split('\n').map((id) => raum.orte.get(id))
    // Nur ein Stück weit, damit die verbundenen Themen im Bild bleiben
    if (p) b.fliege({ x: p.x * 0.25, y: p.y * 0.35, z: p.z * 0.25 }, 0.9)
    else if (von && nach) b.fliege({ x: (von.x + nach.x) * 0.15, y: (von.y + nach.y) * 0.25, z: (von.z + nach.z) * 0.15 }, 0.88)
    else b.fliege(null)
  }, [gewaehlt, raum, dunkel])

  return (
    <div className="raum" ref={halter}>
      <div className="raum-schilder" ref={schilder}>
        {raum.schichten.map((s) => (
          <span key={s.gruppe} className="raum-titel">
            {s.gruppe}
          </span>
        ))}
        {ebene.knoten.map((k) => (
          <button
            key={k.id}
            className="raum-name"
            aria-pressed={gewaehlt === k.id}
            onClick={() => waehle(k.id)}
            onDoubleClick={() => betrete(k)}
            onPointerEnter={() => zeige(k.id)}
            onPointerLeave={() => zeige('')}
          >
            {k.name}
            {k.notizen.length > 1 && <span>{k.notizen.length}</span>}
          </button>
        ))}
      </div>
    </div>
  )
}
