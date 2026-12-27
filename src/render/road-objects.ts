// Everything that stands on the road or flies over it, except the characters: gates, pods, coins,
// bolts, missiles, drones and the marks of the boss's next blow.
import type { BufferGeometry, Object3D } from 'three'
import {
  AdditiveBlending, CapsuleGeometry, Color, CylinderGeometry, DoubleSide, IcosahedronGeometry, MeshBasicMaterial, MeshStandardMaterial,
  NormalBlending, PlaneGeometry, ShaderMaterial, SphereGeometry, TorusGeometry,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { Battle, Gate } from '../battle/battle-state.ts'
import { isOverdriveOn } from '../battle/battle-state.ts'
import { findDronePlace, MISSILE_FLIGHT_SECONDS } from '../battle/drones.ts'
import { isGoodGate } from '../battle/gates.ts'
import type { GateKind, PodReward } from '../battle/level-plan.ts'
import { GATE_KINDS, POD_REWARDS } from '../battle/level-plan.ts'
import type { WeaponId } from '../battle/weapons.ts'
import { WEAPONS } from '../battle/weapons.ts'
import { createAstronautShape } from './astronaut-shape.ts'
import type { FigurePart } from './figure.ts'
import { buildFigure, createFigureMaterial, POSE_ATTRIBUTE } from './figure.ts'
import type { InstancePool } from './instance-pool.ts'
import { createInstancePool } from './instance-pool.ts'
import type { TextRenderer } from './text-renderer.ts'

const SIGHT_METRES = 95
const STILL_POSE = [0, 0, 0, 0] as const

// ---------- Colors that carry meaning ----------

export const GATE_COLORS: Record<GateKind | 'bad', Color> = {
  recruits: new Color('#1fd6ff'), multiply: new Color('#ffc21f'), fireRate: new Color('#a46bff'), power: new Color('#ff8a3d'), bad: new Color('#ff2f5e'),
}
export const WEAPON_COLORS: Record<WeaponId, Color> = {
  blaster: new Color('#ffd23d'), scatter: new Color('#ff8a3d'), gatling: new Color('#fff07a'), rocket: new Color('#ff5a3d'), arc: new Color('#4df3ff'),
}
export const SQUAD_COLOR = '#0fb5ba'

export const findGateColor = (gate: Gate): Color => (isGoodGate(gate) ? GATE_COLORS[gate.kind] : GATE_COLORS.bad)

// ---------- Gates ----------

const PANE_HEIGHT = 2.7
const PANE_VERTEX = /* glsl */ `
attribute vec4 tone;
varying vec2 vUv;
varying vec4 vTone;
varying float vWidth;
void main() {
  vUv = uv;
  vTone = tone;
  vWidth = length(instanceMatrix[0].xyz);
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`
const PANE_FRAGMENT = /* glsl */ `
uniform float time;
varying vec2 vUv;
varying vec4 vTone;
varying float vWidth;
void main() {
  float fromBelow = 1.0 - vUv.y;
  vec2 metres = vec2(vUv.x * vWidth, vUv.y * ${PANE_HEIGHT.toFixed(1)});
  float stripes = smoothstep(0.44, 0.5, abs(fract(metres.x * 0.5 + metres.y * 0.5 - time * 0.45) - 0.5));
  float edge = smoothstep(0.1, 0.0, min(metres.x, vWidth - metres.x)) + smoothstep(0.09, 0.0, ${PANE_HEIGHT.toFixed(1)} - metres.y);
  float strength = 0.3 + 0.5 * fromBelow * fromBelow + stripes * 0.1 + edge * 0.6;
  vec3 color = vTone.rgb * (0.95 + edge * 1.2) + vec3(vTone.a * 0.9);
  gl_FragColor = vec4(color, clamp(strength + vTone.a * 0.35, 0.0, 0.95));
}
`

const GATE_LABELS: Record<GateKind, string | null> = { recruits: null, multiply: null, fireRate: 'FIRE RATE', power: 'POWER' }

const describeGate = ({ kind, value }: Gate): string => {
  if (kind === GATE_KINDS.multiply) return `×${value}`
  const amount = value < 0 ? `-${-value}` : `+${value}`
  return kind === GATE_KINDS.recruits ? amount : `${amount}%`
}

// ---------- What waits inside a pod ----------

const STEEL = '#26305c'
const CREAM = '#fff6e6'

const createGun = (barrels: readonly (readonly [number, number])[], barrelRadius: number, color: string): FigurePart[] => [
  { shape: new RoundedBoxGeometry(0.42, 0.5, 0.9, 2, 0.1), color: STEEL, at: [0, 0, 0.25] },
  { shape: new RoundedBoxGeometry(0.3, 0.24, 0.5, 2, 0.08), color, at: [0, 0.3, 0.25] },
  { shape: new RoundedBoxGeometry(0.2, 0.5, 0.24, 1, 0.05), color, at: [0, -0.42, 0.45], turn: [0.25, 0, 0] },
  ...barrels.flatMap(([x, y]): FigurePart[] => [
    { shape: new CylinderGeometry(barrelRadius, barrelRadius, 1.1, 10), color: CREAM, at: [x, y, -0.62], turn: [Math.PI / 2, 0, 0] },
    { shape: new TorusGeometry(barrelRadius, barrelRadius * 0.35, 6, 12), color, at: [x, y, -1.16], glow: 1.6 },
  ]),
]

const createRing = (count: number, radius: number): (readonly [number, number])[] =>
  Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2
    return [Math.cos(angle) * radius, Math.sin(angle) * radius] as const
  })

const createDroneShape = (): BufferGeometry => {
  const rotor = new CylinderGeometry(0.36, 0.36, 0.03, 14)
  const ball = new SphereGeometry(1, 14, 10)
  return buildFigure([
    { shape: ball, color: CREAM, size: [0.42, 0.32, 0.5] },
    { shape: ball, color: '#0d1230', at: [0, 0.02, -0.32], size: [0.28, 0.2, 0.24] },
    { shape: ball, color: '#7dfff0', at: [0, 0.03, -0.53], size: 0.07, glow: 3 },
    ...([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).flatMap(([x, z]): FigurePart[] => [
      { shape: new CylinderGeometry(0.05, 0.05, 0.62, 6), color: STEEL, at: [x * 0.4, 0.1, z * 0.34], turn: [Math.PI / 2, 0, x * z * 0.86] },
      { shape: rotor, color: '#7dfff0', at: [x * 0.62, 0.2, z * 0.52], glow: 0.7 },
    ]),
    { shape: new CylinderGeometry(0.1, 0.1, 0.5, 8), at: [-0.24, -0.26, -0.1], turn: [Math.PI / 2, 0, 0] },
    { shape: new CylinderGeometry(0.1, 0.1, 0.5, 8), at: [0.24, -0.26, -0.1], turn: [Math.PI / 2, 0, 0] },
  ])
}

const POD_ITEMS = {
  scatter: () => buildFigure(createGun([[-0.16, 0], [0, 0.05], [0.16, 0]], 0.1, '#ff8a3d')),
  gatling: () => buildFigure(createGun(createRing(6, 0.17), 0.06, '#ffd23d')),
  rocket: () => buildFigure(createGun([[0, 0.05]], 0.26, '#ff4a3d')),
  arc: () => buildFigure(createGun([[0, 0.14], [0, -0.1]], 0.08, '#4df3ff')),
  blaster: () => buildFigure(createGun([[0, 0]], 0.1, '#ffd23d')),
  drone: createDroneShape,
  recruits: createAstronautShape,
} as const satisfies Record<WeaponId | 'drone' | 'recruits', () => BufferGeometry>
type PodItem = keyof typeof POD_ITEMS

const findPodItem = (reward: PodReward): PodItem => (reward.type === POD_REWARDS.weapon ? reward.weapon : reward.type)

export const describeReward = (reward: PodReward): string => {
  if (reward.type === POD_REWARDS.weapon) return WEAPONS[reward.weapon].label.toUpperCase()
  return reward.type === POD_REWARDS.drone ? 'DRONE' : `+${reward.count}`
}

// ---------- The marks of the next blow ----------

const HAZARD_VERTEX = /* glsl */ `
attribute vec4 mark;
varying vec2 vUv;
varying vec4 vMark;
varying vec2 vSize;
void main() {
  vUv = uv;
  vMark = mark;
  vSize = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[2].xyz));
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`
const HAZARD_FRAGMENT = /* glsl */ `
uniform float time;
varying vec2 vUv;
varying vec4 vMark;
varying vec2 vSize;
void main() {
  float progress = vMark.x;
  float isRound = vMark.y;
  vec2 metres = (vUv - 0.5) * vSize;
  float toEdge = isRound > 0.5
    ? vSize.x * 0.5 - length(metres)
    : min(vSize.x * 0.5 - abs(metres.x), vSize.y * 0.5 - abs(metres.y));
  if (toEdge < 0.0) discard;
  float filled = isRound > 0.5
    ? step(length(metres), vSize.x * 0.5 * progress)
    : step(abs(metres.x), vSize.x * 0.5 * progress);
  float stripes = step(0.5, fract((metres.x + metres.y) * 0.7 - time * 1.6));
  float border = smoothstep(0.16, 0.1, toEdge);
  float blink = 0.75 + 0.25 * sin(progress * progress * 60.0);
  float strength = 0.24 + filled * 0.3 + stripes * 0.1 + border;
  gl_FragColor = vec4(vec3(1.7, 0.1, 0.22) * blink + border * 0.6, min(strength, 0.95));
}
`

// ---------- The entry point ----------

export interface RoadObjects {
  draw: (battle: Battle, text: TextRenderer, seconds: number) => void
}

export const createRoadObjects = (scene: Object3D): RoadObjects => {
  const time = { value: 0 }
  const pools: InstancePool[] = []
  const addPool = (options: Parameters<typeof createInstancePool>[0], renderOrder = 0): InstancePool => {
    const pool = createInstancePool(options)
    pool.mesh.renderOrder = renderOrder
    pools.push(pool)
    scene.add(pool.mesh)
    return pool
  }

  const panes = addPool({
    geometry: new PlaneGeometry(1, PANE_HEIGHT).translate(0, PANE_HEIGHT / 2, 0),
    material: new ShaderMaterial({
      uniforms: { time }, vertexShader: PANE_VERTEX, fragmentShader: PANE_FRAGMENT, transparent: true, depthWrite: false, side: DoubleSide,
    }),
    capacity: 80, attributes: { tone: 4 },
  }, 8)
  const posts = addPool({
    geometry: new RoundedBoxGeometry(0.3, PANE_HEIGHT + 0.4, 0.3, 2, 0.1).translate(0, PANE_HEIGHT / 2 + 0.1, 0),
    material: new MeshStandardMaterial({ roughness: 0.3 }), capacity: 160, castShadow: true,
  })

  const podGlass = addPool({
    geometry: new RoundedBoxGeometry(2.7, 2.7, 2.7, 4, 0.3),
    material: new MeshStandardMaterial({ color: '#7fdcff', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.36, emissive: '#2b9fff', emissiveIntensity: 0.3 }),
    capacity: 8,
  }, 9)
  const podFrame = addPool({
    geometry: buildFigure([
      ...[-1, 1].flatMap((side): FigurePart[] => [
        { shape: new RoundedBoxGeometry(2.95, 0.34, 2.95, 2, 0.12), color: side < 0 ? '#2563eb' : '#fff6e6', at: [0, side * 1.32, 0] },
      ]),
      ...([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).map(([x, z]): FigurePart => ({
        shape: new CylinderGeometry(0.13, 0.13, 2.6, 8), color: '#fff6e6', at: [x * 1.28, 0, z * 1.28],
      })),
    ]),
    material: new MeshStandardMaterial({ vertexColors: true, roughness: 0.35 }), capacity: 8, castShadow: true,
  })
  const itemLook = createFigureMaterial({ skin: SQUAD_COLOR, rim: '#9ff6ff', roughness: 0.3, jelly: 0 })
  const podItems = Object.fromEntries(
    Object.entries(POD_ITEMS).map(([item, createShape]) => [
      item, addPool({ geometry: createShape(), material: itemLook.material, capacity: 4, attributes: POSE_ATTRIBUTE }),
    ]),
  ) as Record<PodItem, InstancePool>
  const drones = addPool({ geometry: createDroneShape(), material: itemLook.material, capacity: 8, attributes: POSE_ATTRIBUTE, castShadow: true })

  const coins = addPool({
    geometry: new CylinderGeometry(0.36, 0.36, 0.1, 18).rotateX(Math.PI / 2),
    material: new MeshStandardMaterial({ color: '#ffd23a', roughness: 0.25, metalness: 0.25, emissive: '#ffae00', emissiveIntensity: 0.5 }),
    capacity: 120, castShadow: true,
  })

  const boltMaterial = new MeshBasicMaterial({ color: '#ffffff', blending: AdditiveBlending, transparent: true, depthWrite: false })
  const bolts = addPool({ geometry: new IcosahedronGeometry(0.5, 1), material: boltMaterial, capacity: 2600 }, 10)
  const missiles = addPool({
    geometry: new CapsuleGeometry(0.1, 0.34, 3, 8).rotateX(Math.PI / 2),
    material: new MeshStandardMaterial({ color: '#fff6e6', emissive: '#ff7a3d', emissiveIntensity: 1.2 }), capacity: 40,
  })
  const hazards = addPool({
    geometry: new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    material: new ShaderMaterial({
      uniforms: { time }, vertexShader: HAZARD_VERTEX, fragmentShader: HAZARD_FRAGMENT, transparent: true, depthWrite: false, blending: NormalBlending,
    }),
    capacity: 16, attributes: { mark: 4 },
  }, 3)

  const postPaint = new Color()
  const placePost = (x: number, z: number, color: Color, height: number): void => {
    const copy = posts.place({ x, y: 0, z, scaleX: 1, scaleY: height, scaleZ: 1 })
    if (copy !== null) posts.mesh.setColorAt(copy, postPaint.copy(color))
  }

  const drawGates = ({ gates, squad }: Battle, text: TextRenderer): void => {
    for (const gate of gates) {
      if (gate.isUsed || gate.z > squad.z + SIGHT_METRES) continue
      const { x, z, halfWidth, secondsSinceHit, kind } = gate
      const isNarrow = halfWidth < 2
      const color = findGateColor(gate)
      const hitPulse = Math.max(0, 1 - secondsSinceHit * 7)
      const height = isNarrow ? 0.62 : 1
      const pane = panes.place({ x, y: 0, z: -z, scaleX: halfWidth * 2 - 0.3, scaleY: height, scaleZ: 1 })
      if (pane !== null) panes.write('tone', pane, [color.r, color.g, color.b, hitPulse * 0.55])
      placePost(x - halfWidth + 0.12, -z, color, height)
      placePost(x + halfWidth - 0.12, -z, color, height)

      const label = GATE_LABELS[kind]
      const size = (isNarrow ? 1.5 : 2.3) * (1 + hitPulse * 0.12)
      text.write({ text: describeGate(gate), x, y: isNarrow ? 0.95 : label ? 1.75 : 1.4, z: -z, size })
      if (label) text.write({ text: label, x, y: 0.55, z: -z, size: 0.85 })
    }
  }

  const drawPods = ({ pods, squad }: Battle, text: TextRenderer, seconds: number): void => {
    for (const { x, z, healthLeft, reward, secondsSinceHit } of pods) {
      if (z > squad.z + SIGHT_METRES) continue
      const hitPulse = Math.max(0, 1 - secondsSinceHit * 9)
      const scale = 1 + hitPulse * 0.035
      const y = 1.55
      podGlass.place({ x, y, z: -z, scaleX: scale })
      podFrame.place({ x, y, z: -z, scaleX: scale })
      const item = podItems[findPodItem(reward)]
      const isAstronaut = reward.type === POD_REWARDS.recruits
      const copy = item.place({ x, y: isAstronaut ? y - 0.95 : y + Math.sin(seconds * 2) * 0.12, z: -z, scaleX: isAstronaut ? 1.6 : 1.15, yaw: seconds * 1.6 })
      if (copy !== null) item.write('pose', copy, STILL_POSE)
      text.write({ text: String(Math.ceil(healthLeft)), x, y: 1.25, z: -z + 1.5, size: 1.9 * (1 + hitPulse * 0.1) })
      text.write({ text: describeReward(reward), x, y: 3.6, z: -z, size: 0.95, color: GATE_COLORS.multiply })
    }
  }

  const drawShots = (battle: Battle): void => {
    const { squad } = battle
    const isGolden = isOverdriveOn(battle)
    boltMaterial.color.copy(isGolden ? GATE_COLORS.multiply : WEAPON_COLORS[squad.weapon]).multiplyScalar(isGolden ? 3.4 : 2.6)
    const isRocket = squad.weapon === 'rocket'
    const width = isRocket ? 0.3 : 0.15
    const length = squad.weapon === 'arc' ? 2.6 : isRocket ? 0.75 : 1.25
    for (const { x, z, speedX, speedZ } of battle.bolts) {
      bolts.place({ x, y: 0.55, z: -z, scaleX: width, scaleY: width, scaleZ: length, yaw: -Math.atan2(speedX, speedZ) })
    }
    for (const { x, z, ageSeconds, targetX, startX } of battle.missiles) {
      const progress = ageSeconds / MISSILE_FLIGHT_SECONDS
      missiles.place({ x, y: findMissileHeight(progress), z: -z, scaleX: 1, yaw: -(targetX - startX) * 0.06, pitch: 0.7 - progress * 1.6 })
    }
  }

  return {
    draw: (battle, text, seconds) => {
      time.value = seconds
      pools.forEach((pool) => pool.clear())
      const { squad } = battle
      drawGates(battle, text)
      drawPods(battle, text, seconds)
      drawShots(battle)
      for (const { x, z } of battle.coins) {
        if (z < squad.z + SIGHT_METRES) coins.place({ x, y: 0.62 + Math.sin(seconds * 3 + z) * 0.08, z: -z, yaw: Math.sin(seconds * 3 + z * 0.5) * 0.95, pitch: -0.5 })
      }
      for (const { x, z, halfWidth, halfLength, isRound, secondsLeft, warningSeconds } of battle.hazards) {
        const copy = hazards.place({ x, y: 0.05, z: -z, scaleX: halfWidth * 2, scaleY: 1, scaleZ: halfLength * 2 })
        if (copy !== null) hazards.write('mark', copy, [1 - secondsLeft / warningSeconds, Number(isRound), 0, 0])
      }
      for (let drone = 0; drone < squad.drones; drone++) {
        const { x, y, z } = findDronePlace(battle, drone)
        const copy = drones.place({ x, y, z: -z, scaleX: 0.95, yaw: Math.sin(seconds * 2 + drone) * 0.2, pitch: -0.12 })
        if (copy !== null) drones.write('pose', copy, STILL_POSE)
      }
      pools.forEach((pool) => pool.upload())
      if (posts.mesh.instanceColor) posts.mesh.instanceColor.needsUpdate = true
    },
  }
}

export const findMissileHeight = (progress: number): number => 2.6 * (1 - progress) + Math.sin(progress * Math.PI) * 2.4 + 0.3
