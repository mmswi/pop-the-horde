import type { BufferGeometry } from 'three'
import { CapsuleGeometry, CylinderGeometry, SphereGeometry, TorusGeometry } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { FigurePart } from './figure.ts'
import { buildFigure, LIMBS } from './figure.ts'

const CREAM = '#fff6e6'
const NIGHT = '#141b3c'
const GLASS = '#0d1230'
const AMBER = '#ffb52e'
const MINT = '#7dfff0'
const HIP_Y = 0.3
const SHOULDER_Y = 0.52

// Under a metre tall, looking along the road. The player sees them from behind and above, so the
// backpack, the stripe and the antenna carry the character.
export const createAstronautShape = (): BufferGeometry => {
  const ball = new SphereGeometry(1, 14, 10)
  const limb = new CapsuleGeometry(0.075, 0.12, 3, 8)
  const createLeg = (side: 1 | -1): FigurePart[] => {
    const swing = { limb: side < 0 ? LIMBS.leftLeg : LIMBS.rightLeg, jointY: HIP_Y }
    return [
      { shape: limb, at: [side * 0.1, 0.19, 0], ...swing },
      { shape: ball, color: CREAM, at: [side * 0.1, 0.07, -0.03], size: [0.09, 0.07, 0.13], ...swing },
    ]
  }

  return buildFigure([
    ...createLeg(-1),
    ...createLeg(1),
    { shape: ball, at: [0, 0.42, 0], size: [0.22, 0.23, 0.18] },
    { shape: new TorusGeometry(0.19, 0.03, 6, 16), color: CREAM, at: [0, 0.34, 0], turn: [Math.PI / 2, 0, 0], size: [1.05, 0.88, 1] },
    // Backpack with two burners
    { shape: new RoundedBoxGeometry(0.3, 0.3, 0.15, 2, 0.05), color: CREAM, at: [0, 0.47, 0.2] },
    { shape: new RoundedBoxGeometry(0.12, 0.18, 0.04, 1, 0.02), at: [0, 0.49, 0.28] },
    { shape: new CylinderGeometry(0.045, 0.06, 0.09, 8), color: NIGHT, at: [-0.09, 0.3, 0.21] },
    { shape: new CylinderGeometry(0.045, 0.06, 0.09, 8), color: NIGHT, at: [0.09, 0.3, 0.21] },
    { shape: ball, color: AMBER, at: [-0.09, 0.25, 0.21], size: [0.04, 0.05, 0.04], glow: 4 },
    { shape: ball, color: AMBER, at: [0.09, 0.25, 0.21], size: [0.04, 0.05, 0.04], glow: 4 },
    // Bubble helmet
    { shape: new SphereGeometry(0.245, 18, 13), at: [0, 0.8, 0] },
    { shape: ball, color: GLASS, at: [0, 0.79, -0.075], size: [0.2, 0.17, 0.19] },
    { shape: ball, color: MINT, at: [-0.075, 0.8, -0.25], size: [0.025, 0.045, 0.02], glow: 2 },
    { shape: ball, color: MINT, at: [0.075, 0.8, -0.25], size: [0.025, 0.045, 0.02], glow: 2 },
    { shape: new TorusGeometry(0.235, 0.05, 6, 14, Math.PI), color: CREAM, at: [0, 0.8, 0], turn: [0, Math.PI / 2, 0] },
    { shape: new CylinderGeometry(0.075, 0.075, 0.05, 10), color: CREAM, at: [-0.245, 0.8, 0], turn: [0, 0, Math.PI / 2] },
    { shape: new CylinderGeometry(0.075, 0.075, 0.05, 10), color: CREAM, at: [0.245, 0.8, 0], turn: [0, 0, Math.PI / 2] },
    { shape: new CylinderGeometry(0.012, 0.012, 0.16, 5), color: NIGHT, at: [0.13, 1.06, 0.06], turn: [0.2, 0, -0.2] },
    { shape: ball, color: AMBER, at: [0.146, 1.15, 0.076], size: 0.036, glow: 3 },
    // Both hands on a stubby blaster
    { shape: limb, at: [-0.19, SHOULDER_Y - 0.03, -0.12], turn: [-1.25, 0, -0.5] },
    { shape: limb, at: [0.19, SHOULDER_Y - 0.03, -0.12], turn: [-1.25, 0, 0.5] },
    { shape: new RoundedBoxGeometry(0.11, 0.12, 0.3, 1, 0.03), color: NIGHT, at: [0, 0.48, -0.3] },
    { shape: new CylinderGeometry(0.035, 0.045, 0.2, 8), color: CREAM, at: [0, 0.49, -0.52], turn: [Math.PI / 2, 0, 0] },
    { shape: ball, color: MINT, at: [0, 0.49, -0.62], size: 0.035, glow: 3 },
  ])
}
