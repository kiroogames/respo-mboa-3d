/*
 * Prototype socle de Mboa Ville : carte 3D, caméra, HUD texte, lieux, trajets et personnages.
 * Aucune finition visuelle : les fenêtres sont des <dialog> HTML simples (voir prototype.css).
 *
 * Deux temps distincts : le rendu utilise des millisecondes réelles pour les animations ;
 * le calendrier du jeu avance uniquement quand un trajet est confirmé.
 */
import './prototype.css'
import { loc } from './i18n.ts'
import { mountGameClock, onGameTimeChange, getGameTime, getGameTimeAt } from './game-clock'
import { mountWallet, addMoney } from './currency'
import { mountPlayerResources } from './player-resources'
import { mountTravel } from './travel-ui'
import { npcTemplates, isNPCAvailable, getNPCZone, getNPCState } from './npcs'
import { getNPCMapPosition } from './npc-navigation'
import { quoteTravel } from './travel'
import type { TravelPoint, TravelMode } from './travel'
import { journeyTiming, journeyFrame, sampleJourneyPath } from './journey-playback'
import { createSurfaceKit } from './surfaces'
import { cityScale, cityPosition } from './city-layout'
import { applyToon, inkEdges, isCartoonMaterial, wantsInk, applyMvpStyle, isBuildingGroup } from './toon-city'

import { Engine } from '@babylonjs/core/Engines/engine'
import { Scene } from '@babylonjs/core/scene'
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color'
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector'
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera'
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight'
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight'
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator'
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent'
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial'
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture'
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { MeshoptCompression } from '@babylonjs/core/Meshes/Compression/meshoptCompression'
import '@babylonjs/loaders/glTF'

const base = import.meta.env.BASE_URL
const app = document.querySelector<HTMLDivElement>('#app')!

// Nouvelle partie : 2 000 Nkap de départ (portefeuille jamais créé).
try { if (localStorage.getItem('mboa-money-v1') === null) addMoney(2000) } catch { /* Sans stockage, la partie commence à 0. */ }

// ---------- Lieux ----------
// Repères des lieux : X/Z sont adaptés à l’échelle de la carte ; Y garde la hauteur du décor.
type View = { target: Vector3; radius: number; alpha: number; beta: number; label: string }
const places: [key: string, label: string, target: [number, number, number], radius: number][] = [
  ['square', loc('Rond-point'), [-15.86, 9, -.7], 65],
  ['market', loc('Marché'), [-53, 1, 27], 85],
  ['ministry', loc('Ministère'), [3.74, 10, -34.39], 78],
  ['restaurant', loc('Restaurant du Mboa'), [5.576, 6, -3.849], 48],
  ['pilton', 'Petit Tripl (Pilton, Farmous, ...)', [38, 16, -75], 90],
  ['hill', loc('Présidence'), [-177.98, 42, -64.55], 155],
  ['stadium', 'Omnisport', [96, 3, 12], 86],
  ['airport', 'Nsimaport', [86, 5, -44], 95],
  ['culture', loc('Avenue Culturel'), [110, 10, 20], 60],
  ['njoka', loc('Rue du Njoka'), [53, 3, 37], 80],
  ['home', loc('Maison'), [-18, 6, 71], 65],
  ['palms', loc('Cité des palmiers'), [-33, 5, 65], 68],
  ['jcd', loc('Rue JCD'), [-76, 5, 41], 75],
  ['baos', loc('Rue des BAOs'), [-79, 6, -16], 80],
  ['education', 'Education', [-47, 6, -65], 80],
  ['supermarket', loc('Supermarché'), [-12, 9, -67], 55],
  ['tekno', 'Tekno shop', [26, 9, -27], 60],
  ['ahann', 'Plateau Ahannn', [26, 10, 0], 55],
  ['club', 'Club matango 2-0', [30, 3, 63], 50],
  ['village', 'Mboa village', [29, 3, 85], 60],
]

// ---------- Interface ----------
app.innerHTML = `
<canvas id="city" aria-label="${loc('Mboa Ville en 3D')}"></canvas>
<header class="hud">
  <span>${loc('Le Respo')} · <b id="respo-amount"></b></span>
  <span>${loc('Argent')} : <b id="money-amount" class="game-wallet">0</b> Nkap</span>
  <span>${loc('Énergie')} : <b id="energy-amount"></b></span>
  <span>${loc('Humeur')} : <b id="mood-amount"></b></span>
  <span>${loc('Influence')} : <b id="influence-amount"></b></span>
  <span class="game-clock"><b id="game-time"></b> <span id="game-day"></span> · <span id="game-week"></span></span>
</header>
<footer class="places">
  <button data-view="city">${loc('Vue d’ensemble')}</button>
  ${places.map(([key, label]) => `<button data-view="${key}">${label}</button>`).join('')}
</footer>
<div id="landmarks"></div>
<div class="loading" role="status"><b>${loc('Chargement de la ville…')}</b> <span id="load-status"></span></div>`

const hud = document.querySelector<HTMLElement>('.hud')!
mountGameClock(hud.querySelector<HTMLElement>('.game-clock')!)
mountWallet(hud)
mountPlayerResources(hud)

// ---------- Scène ----------
const canvas = document.querySelector<HTMLCanvasElement>('#city')!
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true })
engine.setHardwareScalingLevel(Math.max(1, window.devicePixelRatio / 1.6))
const scene = new Scene(engine)
scene.useRightHandedSystem = true
scene.clearColor = new Color4(.72, .88, .90, 1)
scene.fogMode = Scene.FOGMODE_LINEAR
scene.fogStart = 410 * cityScale; scene.fogEnd = 790 * cityScale; scene.fogColor = new Color3(.72, .88, .90)
scene.ambientColor = new Color3(.12, .12, .12)
const surfaces = createSurfaceKit(scene)

// ---------- Caméra ----------
// Cadrage le plus large autorisé, adapté au format de l’écran.
function overviewRadius() { return 191 * cityScale * Math.max(1, Math.min(1.7, 1.6 / (innerWidth / innerHeight))) }
const referenceAlpha = Math.PI / 2 - .28
const camera = new ArcRotateCamera('camera', referenceAlpha, 1.12, overviewRadius(), cityPosition(new Vector3(-25, 0, 0)), scene)
camera.fov = .7; camera.maxZ = 4200
camera.attachControl(canvas, true)
camera.lowerBetaLimit = .85; camera.upperBetaLimit = 1.3
camera.lowerRadiusLimit = overviewRadius() * .6; camera.upperRadiusLimit = overviewRadius()
camera.wheelDeltaPercentage = .018; camera.pinchDeltaPercentage = .006
camera.mapPanning = true
// Clic gauche ou doigt : déplacer la carte. Clic molette / droit : tourner (comportement Babylon par défaut).
const pointerMap = camera.movement.input
pointerMap.inputMap = [{ source: 'pointer', button: 0, interaction: 'pan' }, ...pointerMap.inputMap.filter(entry => !(entry.source === 'pointer' && entry.button === 0))]
canvas.addEventListener('contextmenu', event => event.preventDefault())

const views: Record<string, View> = { city: { target: cityPosition(new Vector3(-25, 0, 0)), radius: overviewRadius(), alpha: referenceAlpha, beta: 1.12, label: loc('Vue d’ensemble') } }
for (const [key, label, target, radius] of places)
  views[key] = { target: cityPosition(Vector3.FromArray(target)), radius: radius * Math.sqrt(cityScale), alpha: referenceAlpha + .05, beta: .85, label }

// destination : cadrage visé par la caméra ; pendingPlace : lieu dont la fenêtre s’ouvre une fois cadré.
let destination: View | null = null, pendingPlace: string | null = null
function requestZone(key: string) {
  if (!views[key]) return
  destination = { ...views[key]! }
  pendingPlace = key === 'city' ? null : key
}
document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(button => button.onclick = () => requestZone(button.dataset.view!))
canvas.addEventListener('pointerdown', () => { destination = null; pendingPlace = null })

// Déplacement au clavier : flèches ou ZQSD (WASD en QWERTY), Maj pour aller plus vite.
camera.inputs.removeByType('ArcRotateCameraKeyboardMoveInput')
const panKeys = new Set<string>()
const panDirections: Record<string, [number, number]> = { ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], KeyW: [1, 0], KeyS: [-1, 0], KeyA: [0, -1], KeyD: [0, 1] }
let panFast = false
window.addEventListener('keydown', event => {
  panFast = event.shiftKey
  if (!(event.code in panDirections) || document.querySelector('dialog[open]') || (event.target as HTMLElement | null)?.closest('input,textarea,select')) return
  event.preventDefault(); panKeys.add(event.code); destination = null
})
window.addEventListener('keyup', event => { panFast = event.shiftKey; panKeys.delete(event.code) })
window.addEventListener('blur', () => panKeys.clear())
function tickKeyboardPan(delta: number) {
  if (!panKeys.size) return
  let forward = 0, side = 0
  for (const key of panKeys) { const [f, s] = panDirections[key]!; forward += f; side += s }
  const fx = camera.target.x - camera.position.x, fz = camera.target.z - camera.position.z, length = Math.hypot(fx, fz), norm = Math.hypot(forward, side)
  if (!length || !norm) return
  const step = camera.radius * .0011 * Math.min(delta, 50) * (panFast ? 2.5 : 1), dx = fx / length, dz = fz / length
  camera.target.x += (dx * forward - dz * side) / norm * step; camera.target.z += (dz * forward + dx * side) / norm * step
}

// ---------- Lumières et ciel ----------
const ambient = new HemisphericLight('ciel', new Vector3(.2, 1, .1), scene)
ambient.intensity = .88; ambient.groundColor = new Color3(.6, .6, .55)
const sun = new DirectionalLight('soleil', new Vector3(-.6, -1, -.4), scene)
sun.position.copyFrom(cityPosition(new Vector3(120, 220, 90))); sun.intensity = .55; sun.diffuse = new Color3(1, .96, .85)
sun.autoCalcShadowZBounds = true; sun.shadowMinZ = 1; sun.shadowMaxZ = 650 * cityScale
const shadows = new ShadowGenerator(2048, sun)
shadows.usePercentageCloserFiltering = true; shadows.bias = .002; shadows.normalBias = .04; shadows.darkness = .25

const skyTexture = new DynamicTexture('ciel', { width: 2048, height: 1024 }, scene, false)
const sky2d = skyTexture.getContext(), gradient = sky2d.createLinearGradient(0, 0, 0, 1024)
gradient.addColorStop(0, '#64cbdc'); gradient.addColorStop(.52, '#edf6e9'); gradient.addColorStop(1, '#8fd8e3')
sky2d.fillStyle = gradient; sky2d.fillRect(0, 0, 2048, 1024); skyTexture.update()
const skyMaterial = new StandardMaterial('ciel', scene)
skyMaterial.diffuseTexture = skyTexture; skyMaterial.emissiveColor = Color3.White(); skyMaterial.disableLighting = true; skyMaterial.fogEnabled = false
const sky = MeshBuilder.CreateSphere('ciel', { diameter: 6000, segments: 32, sideOrientation: Mesh.BACKSIDE }, scene)
sky.material = skyMaterial; sky.infiniteDistance = true; sky.isPickable = false

// ---------- Joueur, trajets, personnages ----------
// Lieu du Respo, sauvegardé au départ de chaque trajet pour reprendre après rechargement.
let playerZone = 'home'
try { const saved = localStorage.getItem('mboa-player-zone-v1'); if (saved && saved !== 'city' && views[saved]) playerZone = saved } catch { /* Maison par défaut. */ }
const placePoint = (key: string): TravelPoint => { const t = views[key]!.target; return [t.x, Math.max(10, t.y + 12), t.z] }
const playerPosition = Vector3.FromArray(placePoint(playerZone))

const travel = mountTravel({
  origin: () => ({ key: playerZone, label: views[playerZone]!.label, position: playerPosition.asArray() as TravelPoint }),
  place: key => ({ key, label: views[key]!.label, position: placePoint(key) }),
  depart: (key, route, mode, minutes) => beginTrip(key, route, mode, minutes),
})

// Animation du trajet en secondes réelles : coûts et minutes de jeu sont déjà appliqués par travel-ui.
let activeTrip: { key: string; points: TravelPoint[]; elapsed: number; timing: ReturnType<typeof journeyTiming> } | null = null
function beginTrip(key: string, route: TravelPoint[], mode: TravelMode, minutes = quoteTravel(route, mode).minutes) {
  if (!route.length) return
  activeTrip = { key, points: route.map(p => [...p] as TravelPoint), elapsed: 0, timing: journeyTiming(mode, minutes, matchMedia('(prefers-reduced-motion: reduce)').matches) }
  try { localStorage.setItem('mboa-player-zone-v1', key) } catch { /* Position gardée en mémoire. */ }
  pendingPlace = null
}
function tickJourney(delta: number) {
  const trip = activeTrip
  if (!trip) return
  trip.elapsed += Math.min(delta, 100) / 1000
  const frame = journeyFrame(trip.timing, trip.elapsed)
  const point = sampleJourneyPath(trip.points, frame.total).point
  playerPosition.copyFromFloats(point[0], point[1], point[2])
  // La caméra suit le Respo pendant le trajet.
  camera.target = Vector3.Lerp(camera.target, new Vector3(point[0], 8, point[2]), .08)
  if (frame.phase !== 'done') return
  activeTrip = null; playerZone = trip.key
  playerPosition.copyFrom(Vector3.FromArray(placePoint(playerZone)))
  travel.arrive(playerZone)
  requestZone(playerZone)
}

// Ouvre la fenêtre du lieu une fois la caméra arrivée sur son cadrage.
function openFocusedPlace() {
  if (!pendingPlace || !destination || travel.isTravelling() || document.querySelector('dialog[open]')) return
  if (Vector3.Distance(camera.target, destination.target) > .5 || Math.abs(camera.radius - destination.radius) > .5) return
  const key = pendingPlace; pendingPlace = null
  // Le menu de déplacement ne s’ouvre que pour un autre lieu que celui du Respo.
  if (key !== playerZone) travel.open(key)
}

// Repères HTML (lieux, Respo, PNJ) projetés depuis leur position 3D à chaque image.
type Pin = { element: HTMLButtonElement; position: Vector3; zone?: string; npcId?: string; player?: boolean }
const pins: Pin[] = []
function createPins() {
  const root = document.querySelector('#landmarks')!
  for (const [key, label] of places) {
    const element = document.createElement('button'); element.className = 'landmark'; element.textContent = label
    element.onclick = () => requestZone(key)
    root.append(element)
    pins.push({ element, position: Vector3.FromArray(placePoint(key)).addInPlaceFromFloats(0, 6, 0), zone: key })
  }
  const portraitPin = (src: string, label: string) => {
    const element = document.createElement('button'); element.className = 'character'; element.title = label
    element.innerHTML = `<img src="${base}${src}" alt="${label}">`
    root.append(element)
    return element
  }
  const player = portraitPin('portraits/respo.png', loc('Le Respo'))
  player.classList.add('player')
  player.onclick = () => requestZone(playerZone)
  pins.push({ element: player, position: playerPosition, player: true })
  for (const npc of npcTemplates) {
    const element = portraitPin(npc.portrait, npc.name)
    // Clic sur un PNJ : s’il est en route, il dit où il va ; sinon on cadre son lieu.
    element.onclick = () => {
      const state = getNPCState(npc.id)
      if (state?.travelling && state.destination && views[state.destination]) {
        const arrival = getGameTimeAt(Math.floor(getGameTime().totalMinutes / 1440) * 1440 + state.until).time
        element.title = loc('{0} : en route pour {1}, arrivée vers {2}', npc.name, views[state.destination]!.label, arrival)
        return
      }
      const zone = getNPCZone(npc.id)
      if (zone) requestZone(zone)
    }
    pins.push({ element, position: new Vector3(), npcId: npc.id })
  }
}
// Position des PNJ selon leur routine (en trajet, ils suivent les routes).
function updateNPCPins() {
  for (const pin of pins) {
    if (!pin.npcId) continue
    const position = getNPCMapPosition(pin.npcId, placePoint)
    const state = getNPCState(pin.npcId)
    pin.element.hidden = !position || !(state?.available || state?.travelling)
    if (position) pin.position.copyFromFloats(...position)
    pin.zone = state?.zone ?? undefined
    pin.element.title = `${npcTemplates.find(npc => npc.id === pin.npcId)!.name} — ${state?.zone ? views[state.zone]!.label : loc('en route')}${state ? ` · ${state.activity}` : ''}`
  }
}
onGameTimeChange(updateNPCPins)

scene.onAfterRenderObservable.add(() => {
  if (!pins.length) return
  const viewport = camera.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight())
  const sx = innerWidth / engine.getRenderWidth(), sy = innerHeight / engine.getRenderHeight()
  // Les portraits d’un même lieu se placent côte à côte.
  const slots = new Map<string, number>()
  for (const pin of pins) {
    const point = Vector3.Project(pin.position, Matrix.Identity(), scene.getTransformMatrix(), viewport)
    const isCharacter = !!pin.npcId || !!pin.player
    if (isCharacter && pin.npcId && pin.element.hidden) continue
    const visible = point.z >= 0 && point.z <= 1
    pin.element.style.visibility = visible ? '' : 'hidden'
    let x = point.x * sx, y = point.y * sy
    if (isCharacter) {
      const group = pin.player ? (activeTrip ? '__trip' : playerZone) : pin.zone ?? `__${pin.npcId}`
      const index = slots.get(group) ?? 0; slots.set(group, index + 1)
      x += (index - .5) * 46; y -= 26
    }
    pin.element.style.left = `${x}px`; pin.element.style.top = `${y}px`
  }
})

// ---------- Boucle de rendu ----------
scene.onBeforeRenderObservable.add(() => {
  const delta = engine.getDeltaTime()
  surfaces.tick(delta); tickJourney(delta); tickKeyboardPan(delta)
  const blend = 1 - Math.exp(-delta * .005)
  if (destination) {
    camera.target = Vector3.Lerp(camera.target, destination.target, blend)
    camera.radius += (destination.radius - camera.radius) * blend
    camera.beta += (destination.beta - camera.beta) * blend
    openFocusedPlace()
    if (!pendingPlace && Math.abs(camera.radius - destination.radius) < .02 && Vector3.Distance(camera.target, destination.target) < .02) destination = null
  }
  // Bornes de zoom relâchées pendant un cadrage de lieu ou un trajet.
  const relaxed = !!destination || !!activeTrip || !!document.querySelector('dialog[open]')
  camera.lowerRadiusLimit = relaxed ? 20 : overviewRadius() * .6; camera.lowerBetaLimit = relaxed ? .45 : .85
  camera.minZ = Math.max(.5, camera.radius * .02)
  camera.panningSensibility = 11800 / camera.radius
})
engine.runRenderLoop(() => scene.render())
window.addEventListener('resize', () => { engine.resize(); views.city!.radius = overviewRadius(); camera.upperRadiusLimit = overviewRadius() })

// ---------- Chargement de la ville ----------
// Charge le GLB, convertit les matériaux et regroupe la géométrie statique par matériau pour le rendu.
async function loadCity() {
  try {
    const routeResponse = fetch(`${base}data/wsp-traffic.json?v=palace-20261023-2`)
    // Ville compressée (Meshopt + WebP) : le décodeur est servi depuis public/vendor.
    MeshoptCompression.Configuration = { decoder: { url: `${base}vendor/meshopt_decoder.js` } }
    const container = await LoadAssetContainerAsync(`${base}models/mboa-wsp.glb?v=ville-20261116-meshopt`, scene, {
      pluginOptions: { gltf: { createInstances: false, useSRGBBuffers: false } },
      onProgress: event => { if (event.lengthComputable) document.querySelector('#load-status')!.textContent = `${Math.round(event.loaded / event.total * 100)} %` },
    })
    container.addAllToScene()
    // Position exacte de la maison, calculée à l’export Blender.
    const traffic = await (await routeResponse).json() as { layout?: { home: number[] } }
    if (traffic.layout) { views.home!.target.x = traffic.layout.home[0]!; views.home!.target.z = traffic.layout.home[1]! }
    if (playerZone === 'home') playerPosition.copyFrom(Vector3.FromArray(placePoint('home')))

    const mapped = new Map<number, StandardMaterial>()
    for (const source of [...container.materials]) {
      if (!(source instanceof PBRMaterial)) continue
      const material = new StandardMaterial(source.name, scene)
      material.diffuseTexture = source.albedoTexture; material.diffuseColor = source.albedoColor.toGammaSpace()
      material.specularColor = Color3.Black(); material.emissiveColor = new Color3(.025, .025, .025); material.backFaceCulling = source.backFaceCulling
      if (source.emissiveTexture) { material.emissiveTexture = source.emissiveTexture; surfaces.addNightGlow(material) }
      surfaces.styleMaterial(source.name, material)
      if (isCartoonMaterial(source.name)) applyToon(material)
      mapped.set(source.uniqueId, material)
    }
    for (const multi of container.multiMaterials) multi.subMaterials = multi.subMaterials.map(m => m && mapped.has(m.uniqueId) ? mapped.get(m.uniqueId)! : m)

    // La texture exportée de la statue est une carte d’occlusion grise : on lui donne un bronze.
    const statue = new StandardMaterial('bronze', scene)
    applyToon(statue); statue.diffuseColor = new Color3(.34, .25, .15); statue.specularColor = new Color3(.22, .18, .12); statue.specularPower = 42

    const ground = /Relief|Sol peint|Roche|Montagnes|Océan|Rivière|Ligne|Boulevard|Route|Trottoir|Marquage|^bg\.|WSP Terre|WSP Eau|WSP Mer vivante/
    const groups = new Map<string, Mesh[]>()
    for (const mesh of [...container.meshes]) {
      if (!(mesh instanceof Mesh) || !mesh.getTotalVertices()) continue
      // Prototypes de véhicules (animation de la ville, retirée du prototype) : masqués.
      if (mesh.name.startsWith('WSP Traffic prototype') || mesh.name === 'WSP Avion prototype') { mesh.setEnabled(false); continue }
      mesh.computeWorldMatrix(true)
      const colors = mesh.getVerticesData('color')
      if (colors) { const stride = mesh.getVertexBuffer('color')!.getSize(), fixed = Array.from(colors); for (let i = 0; i < fixed.length; i++) if (i % stride < 3) fixed[i] = Math.pow(Math.max(0, fixed[i]!), 1 / 2.2); mesh.setVerticesData('color', fixed, false, stride) }
      if (mesh.material && mapped.has(mesh.material.uniqueId)) mesh.material = mapped.get(mesh.material.uniqueId)!
      if (mesh.name === 'Mougabiang statue') mesh.material = statue
      surfaces.prepareMesh(mesh)
      mesh.receiveShadows = true
      if (mesh.material) { const key = `${mesh.material.uniqueId}:${mesh.getVerticesDataKinds().sort().join(',')}`; groups.set(key, [...groups.get(key) ?? [], mesh]) }
    }
    for (const group of groups.values()) {
      const merged = group.length > 1 ? Mesh.MergeMeshes(group, true, true, undefined, false, true) : group[0]
      if (!merged) continue
      merged.name = merged.material?.name ?? 'Mboa'; merged.receiveShadows = true; merged.freezeWorldMatrix(); merged.isPickable = false
      if (wantsInk(merged.name)) inkEdges(merged)
      if (wantsInk(merged.name) && isBuildingGroup(merged.name) && !ground.test(merged.name)) applyMvpStyle(merged)
      if (!ground.test(merged.name)) shadows.addShadowCaster(merged)
    }

    createPins(); updateNPCPins()
    await scene.whenReadyAsync()
    document.querySelector('.loading')!.remove()
    document.documentElement.dataset.ready = 'true'
  } catch (error) {
    console.error('Chargement de Mboa impossible', error)
    document.querySelector('.loading')!.innerHTML = `<b>${loc('La ville n’a pas pu être chargée.')}</b> <button onclick="location.reload()">${loc('Réessayer')}</button>`
  }
}

// Outils de contrôle en développement uniquement.
if (import.meta.env.DEV) Object.defineProperty(window, '__MBOA_QA__', { configurable: true, value: {
  scene, camera,
  openPlace(key: string) { travel.open(key) },
  state: () => ({ zone: playerZone, travelling: travel.isTravelling(), time: getGameTime(), npcs: npcTemplates.map(npc => ({ id: npc.id, zone: getNPCZone(npc.id), available: isNPCAvailable(npc.id) })) }),
} })

void loadCity()
