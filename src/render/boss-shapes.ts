// One boss per world. They share a body with a face, arms and feet, and wear what their world gives
// them. About four metres tall, looking back at the player.
import type { BufferGeometry } from 'three'
import {
  BoxGeometry, CapsuleGeometry, ConeGeometry, CylinderGeometry, IcosahedronGeometry, OctahedronGeometry, SphereGeometry, TorusGeometry,
} from 'three'
import type { BossKindId } from '../battle/level-plan.ts'
import type { FigurePart } from './figure.ts'
import { buildFigure, LIMBS } from './figure.ts'
import { createFace, INK, IVORY } from './jelly-shapes.ts'

const GOLD = '#ffc02e'
const RUBY = '#ff2f5e'
const ICE = '#bff3ff'
const LAVA = '#ff6a1a'
const NEON_CYAN = '#29f0ff'
const NEON_PINK = '#ff3dbb'
const SHOULDER_Y = 2.5
const TOP_Y = 3.75

const createBody = (): FigurePart[] => {
  const arm = new CapsuleGeometry(0.42, 1, 5, 12)
  const fist = new SphereGeometry(0.72, 16, 12)
  const foot = new SphereGeometry(1, 14, 10)
  const tooth = new ConeGeometry(0.13, 0.36, 5)
  const createSide = (side: 1 | -1): FigurePart[] => {
    const swing = { limb: side < 0 ? LIMBS.leftArm : LIMBS.rightArm, jointY: SHOULDER_Y }
    return [
      { shape: arm, at: [side * 1.95, 2, 0.15], turn: [0, 0, side * 0.4], ...swing },
      { shape: fist, at: [side * 2.3, 1.15, 0.3], ...swing },
      { shape: foot, at: [side * 0.8, 0.32, 0.25], size: [0.6, 0.4, 0.8], limb: side < 0 ? LIMBS.leftLeg : LIMBS.rightLeg, jointY: 0.8 },
    ]
  }
  return [
    { shape: new SphereGeometry(1, 28, 20), at: [0, 1.75, 0], size: [1.85, 1.6, 1.55] },
    { shape: new SphereGeometry(1, 24, 16), at: [0, 2.85, 0], size: [1.4, 1.1, 1.2] },
    ...createSide(-1),
    ...createSide(1),
    ...createFace({ y: 3.0, z: 1.02, eyeSize: 0.33, eyeGap: 0.5, mouthWidth: 0.62 }),
    ...[-0.3, 0, 0.3].map((x): FigurePart => ({ shape: tooth, color: IVORY, at: [x, 2.16, 1.32] })),
  ]
}

const createCrown = (): FigurePart[] => {
  const spike = new ConeGeometry(0.2, 0.62, 5)
  const pearl = new SphereGeometry(0.13, 8, 6)
  return [
    { shape: new CylinderGeometry(0.95, 0.85, 0.42, 20), color: GOLD, at: [0, TOP_Y + 0.12, 0], glow: 0.25 },
    ...Array.from({ length: 7 }, (_, index) => {
      const angle = (index / 7) * Math.PI * 2 + Math.PI / 2
      const x = Math.cos(angle) * 0.82
      const z = Math.sin(angle) * 0.82
      return [
        { shape: spike, color: GOLD, at: [x, TOP_Y + 0.58, z], glow: 0.25 },
        { shape: pearl, color: RUBY, at: [x, TOP_Y + 0.93, z], glow: 1.2 },
      ] satisfies FigurePart[]
    }).flat(),
  ]
}

const createCactusDress = (): FigurePart[] => {
  const needle = new ConeGeometry(0.05, 0.42, 4)
  const petal = new SphereGeometry(1, 8, 6)
  const needles = Array.from({ length: 54 }, (_, index): FigurePart => {
    const height = 0.7 + ((index * 0.618) % 1) * 2.7
    const angle = index * 2.4
    const width = height < 2.4 ? 1.78 * Math.sqrt(Math.max(0.1, 1 - ((height - 1.75) / 1.75) ** 2)) : 1.25
    return {
      shape: needle, color: IVORY, at: [Math.cos(angle) * width, height, Math.sin(angle) * width * 0.84],
      turn: [Math.sin(angle) * 1.4, 0, -Math.cos(angle) * 1.4],
    }
  })
  const petals = Array.from({ length: 6 }, (_, index): FigurePart => {
    const angle = (index / 6) * Math.PI * 2
    return { shape: petal, color: '#ff5fa8', at: [Math.cos(angle) * 0.38, TOP_Y + 0.35, Math.sin(angle) * 0.38], size: [0.34, 0.14, 0.34], glow: 0.35 }
  })
  return [...needles, ...petals, { shape: petal, color: GOLD, at: [0, TOP_Y + 0.42, 0], size: 0.26, glow: 0.8 }]
}

const createIceDress = (): FigurePart[] => {
  const shard = new OctahedronGeometry(1)
  return Array.from({ length: 15 }, (_, index): FigurePart => {
    const angle = (index / 15) * Math.PI * 2
    const isOnHead = index % 3 === 0
    const reach = isOnHead ? 0.6 : 1.55
    const height = isOnHead ? TOP_Y + 0.3 : 2.75
    const length = 0.65 + (index % 4) * 0.16
    return {
      shape: shard, color: ICE, at: [Math.cos(angle) * reach, height, Math.sin(angle) * reach * 0.8 - 0.1],
      size: [0.2, length, 0.2], turn: [Math.sin(angle) * 0.55, 0, -Math.cos(angle) * 0.55], glow: 0.55,
    }
  })
}

const createDiscoDress = (): FigurePart[] => {
  const earCup = new CylinderGeometry(0.62, 0.62, 0.42, 20)
  const ring = new TorusGeometry(0.44, 0.08, 8, 22)
  return [
    { shape: new TorusGeometry(1.5, 0.15, 10, 30, Math.PI), color: INK, at: [0, 2.95, 0] },
    ...([-1, 1] as const).flatMap((side): FigurePart[] => [
      { shape: earCup, color: INK, at: [side * 1.48, 2.9, 0], turn: [0, 0, Math.PI / 2] },
      { shape: ring, color: side < 0 ? NEON_CYAN : NEON_PINK, at: [side * 1.72, 2.9, 0], turn: [0, Math.PI / 2, 0], glow: 3 },
    ]),
    { shape: new BoxGeometry(2, 0.4, 0.22), color: NEON_CYAN, at: [0, 3.06, 1.24], glow: 1.7 },
    { shape: new IcosahedronGeometry(0.55, 1), color: '#e8f4ff', at: [0, TOP_Y + 0.62, 0], glow: 0.7 },
  ]
}

const createMagmaDress = (): FigurePart[] => {
  const rock = new IcosahedronGeometry(1, 0)
  const horn = new ConeGeometry(0.3, 1.25, 7)
  const crack = new CapsuleGeometry(0.06, 0.6, 3, 6)
  return [
    { shape: new CylinderGeometry(0.5, 1.05, 0.75, 9), color: '#2b1720', at: [0, TOP_Y + 0.3, 0] },
    { shape: new SphereGeometry(0.5, 12, 8), color: LAVA, at: [0, TOP_Y + 0.62, 0], size: [1, 0.5, 1], glow: 5 },
    { shape: horn, color: '#2b1720', at: [-1.35, 3.6, 0], turn: [0, 0, 0.75] },
    { shape: horn, color: '#2b1720', at: [1.35, 3.6, 0], turn: [0, 0, -0.75] },
    ...[-1, 1].map((side): FigurePart => ({ shape: rock, color: '#2b1720', at: [side * 1.62, 2.75, 0], size: 0.68 })),
    ...Array.from({ length: 9 }, (_, index): FigurePart => {
      const angle = 0.35 + (index / 8) * 2.45
      return {
        shape: crack, color: LAVA, at: [Math.cos(angle) * 1.72, 1.45 + (index % 3) * 0.32, Math.sin(angle) * 1.45],
        turn: [0, 0, 0.7 - (index % 4) * 0.5], glow: 4,
      }
    }),
  ]
}

const DRESSES: Record<BossKindId, () => FigurePart[]> = {
  king: createCrown, cactus: createCactusDress, frost: createIceDress, disco: createDiscoDress, magma: createMagmaDress,
}

export const createBossShape = (kind: BossKindId): BufferGeometry => buildFigure([...createBody(), ...DRESSES[kind]()])
