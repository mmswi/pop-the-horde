// The enemies: jelly creatures looking back at the player.
import type { BufferGeometry } from 'three'
import { BoxGeometry, CapsuleGeometry, ConeGeometry, LatheGeometry, SphereGeometry, Vector2 } from 'three'
import type { EnemyKindId } from '../battle/enemy-kinds.ts'
import type { FigurePart } from './figure.ts'
import { buildFigure, LIMBS } from './figure.ts'

export const EYE_WHITE = '#fffdf5'
export const INK = '#1a0b2e'
export const IVORY = '#fff1c9'

// From near they are round; far away only the silhouette counts, and there are hundreds of them
interface Detail {
  around: number
  along: number
  hasFace: boolean
}
const NEAR: Detail = { around: 14, along: 10, hasFace: true }
const FAR: Detail = { around: 7, along: 5, hasFace: false }

// A drop that sits on the ground: wide and flat below, closing to a tip
const createDrop = ({ around, along }: Detail, tipHeight: number): BufferGeometry => {
  const outline = Array.from({ length: along + 1 }, (_, index) => {
    const share = index / along
    const angle = share * Math.PI
    const y = (1 - Math.cos(angle)) * 0.5
    return new Vector2(Math.sin(angle) ** 0.8 * (1.02 - share * 0.24), y + Math.max(0, share - 0.7) * tipHeight)
  })
  return new LatheGeometry(outline, around)
}

interface FaceOptions {
  y: number
  // How far forward the face sits
  z: number
  eyeSize: number
  eyeGap: number
  mouthWidth: number
}

export const createFace = ({ y, z, eyeSize, eyeGap, mouthWidth }: FaceOptions): FigurePart[] => {
  const ball = new SphereGeometry(1, 8, 6)
  const fang = new ConeGeometry(0.22, 0.6, 4)
  const createEye = (side: 1 | -1): FigurePart[] => [
    { shape: ball, color: EYE_WHITE, at: [side * eyeGap, y, z], size: [eyeSize, eyeSize * 1.15, eyeSize * 0.6], glow: 0.25 },
    { shape: ball, color: INK, at: [side * eyeGap * 0.86, y - eyeSize * 0.1, z + eyeSize * 0.45], size: [eyeSize * 0.48, eyeSize * 0.62, eyeSize * 0.3] },
    {
      shape: new BoxGeometry(1, 1, 1), color: INK, at: [side * eyeGap, y + eyeSize * 1.2, z + eyeSize * 0.3],
      size: [eyeSize * 2.1, eyeSize * 0.42, eyeSize * 0.5], turn: [0, 0, side * 0.42],
    },
    {
      shape: fang, color: IVORY, at: [side * mouthWidth * 0.5, y - eyeSize * 1.95, z + eyeSize * 0.42],
      size: mouthWidth * 0.75, turn: [Math.PI, 0, 0],
    },
  ]
  return [
    ...createEye(-1),
    ...createEye(1),
    { shape: ball, color: INK, at: [0, y - eyeSize * 2.05, z + eyeSize * 0.1], size: [mouthWidth, mouthWidth * 0.55, eyeSize * 0.35] },
  ]
}

const createFeet = (gap: number, size: number): FigurePart[] => {
  const foot = new SphereGeometry(1, 7, 5)
  return [
    { shape: foot, at: [-gap, size * 0.6, 0.05], size: [size, size * 0.75, size * 1.35], limb: LIMBS.leftLeg, jointY: 0.25 },
    { shape: foot, at: [gap, size * 0.6, 0.05], size: [size, size * 0.75, size * 1.35], limb: LIMBS.rightLeg, jointY: 0.25 },
  ]
}

const createGloop = (detail: Detail): FigurePart[] => [
  { shape: createDrop(detail, 0.7), at: [0, 0.07, 0], size: [0.41, 0.8, 0.39] },
  ...(detail.hasFace
    ? [...createFace({ y: 0.55, z: 0.29, eyeSize: 0.105, eyeGap: 0.135, mouthWidth: 0.11 }), ...createFeet(0.17, 0.12)]
    : []),
]

const createRunner = (detail: Detail): FigurePart[] => {
  const horn = new ConeGeometry(0.09, 0.42, detail.hasFace ? 7 : 4)
  return [
    { shape: createDrop(detail, 0.1), at: [0, 0.16, 0], size: [0.32, 0.74, 0.32], turn: [0.28, 0, 0] },
    { shape: horn, at: [-0.17, 0.95, 0.1], turn: [-0.5, 0, 0.35] },
    { shape: horn, at: [0.17, 0.95, 0.1], turn: [-0.5, 0, -0.35] },
    ...(detail.hasFace
      ? [...createFace({ y: 0.66, z: 0.38, eyeSize: 0.09, eyeGap: 0.11, mouthWidth: 0.09 }), ...createFeet(0.13, 0.11)]
      : []),
  ]
}

const createBrute = (detail: Detail): FigurePart[] => {
  const horn = new ConeGeometry(0.16, 0.62, 8)
  const arm = new CapsuleGeometry(0.21, 0.5, 4, 8)
  const fist = new SphereGeometry(0.32, 9, 7)
  const createArm = (side: 1 | -1): FigurePart[] => {
    const swing = { limb: side < 0 ? LIMBS.leftArm : LIMBS.rightArm, jointY: 1.35 }
    return [
      { shape: arm, at: [side * 0.98, 1.02, 0.12], turn: [0, 0, side * 0.35], ...swing },
      { shape: fist, at: [side * 1.12, 0.58, 0.2], ...swing },
    ]
  }
  return [
    { shape: createDrop(detail, 0), at: [0, 0.18, 0], size: [0.95, 1.85, 0.82] },
    { shape: horn, color: IVORY, at: [-0.5, 1.92, 0.1], turn: [0, 0, 0.55] },
    { shape: horn, color: IVORY, at: [0.5, 1.92, 0.1], turn: [0, 0, -0.55] },
    ...createArm(-1),
    ...createArm(1),
    ...(detail.hasFace ? createFace({ y: 1.38, z: 0.62, eyeSize: 0.17, eyeGap: 0.24, mouthWidth: 0.3 }) : []),
    ...createFeet(0.42, 0.27),
  ]
}

const createBoomer = (detail: Detail): FigurePart[] => {
  const spot = new SphereGeometry(1, 7, 5)
  const createSpot = (angle: number, y: number): FigurePart => ({
    shape: spot, color: '#ff5a1f', at: [Math.cos(angle) * 0.47, y, Math.sin(angle) * 0.47], size: 0.13, glow: 3.2,
  })
  return [
    { shape: createDrop(detail, 0), at: [0, 0.1, 0], size: [0.62, 1.12, 0.6] },
    ...[0.5, 1.55, 2.6, 3.7, 4.7, 5.7].map((angle, index) => createSpot(angle, index % 2 === 0 ? 0.42 : 0.88)),
    { shape: spot, color: '#ff5a1f', at: [0, 1.27, 0], size: 0.15, glow: 4 },
    ...(detail.hasFace
      ? [...createFace({ y: 0.76, z: 0.5, eyeSize: 0.12, eyeGap: 0.17, mouthWidth: 0.12 }), ...createFeet(0.26, 0.17)]
      : []),
  ]
}

const FIGURE_PARTS: Record<EnemyKindId, (detail: Detail) => FigurePart[]> = {
  gloop: createGloop, runner: createRunner, brute: createBrute, boomer: createBoomer,
}

export const createJellyShape = (kind: EnemyKindId, isNear: boolean): BufferGeometry =>
  buildFigure(FIGURE_PARTS[kind](isNear ? NEAR : FAR))
