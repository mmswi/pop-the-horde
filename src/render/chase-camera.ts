import { PerspectiveCamera, Vector3 } from 'three'
import type { Battle } from '../battle/battle-state.ts'
import { BATTLE_PHASES } from '../battle/battle-state.ts'
import { ROAD_HALF_WIDTH } from '../battle/road.ts'
import { approach, lerp } from '../math/scalar.ts'

const NEAREST_DISTANCE = 15.5
const ROAD_MARGIN = 0.35
// Radians above the road
const PITCH = 0.72
const LONGEST_SHAKE = 0.85
// The camera moves sideways this much of the way with the squad
const SIDE_FOLLOW = 0.3

export interface ChaseCamera {
  camera: PerspectiveCamera
  shake: (strength: number) => void
  resize: (aspect: number) => void
  follow: (battle: Battle, frameSeconds: number, isShowcase: boolean) => void
  // How far the squad must walk for its picture to move from one side of the screen to the other
  findMetresAcrossScreen: () => number
  // Skips the glide, for the first frame of a level
  jumpTo: (battle: Battle) => void
}

export const createChaseCamera = (): ChaseCamera => {
  const camera = new PerspectiveCamera(50, 1, 0.5, 900)
  const target = new Vector3()
  let distance = NEAREST_DISTANCE
  let shakeStrength = 0
  let x = 0
  let z = 0
  let zoom = 1
  let pitch = PITCH
  let turn = 0
  let seconds = 0

  const place = (): void => {
    const reach = distance * zoom
    const shakeX = Math.sin(seconds * 71) * shakeStrength * 0.5
    const shakeY = Math.sin(seconds * 83 + 1) * shakeStrength * 0.5
    const lookAhead = reach * 0.44
    target.set(x * SIDE_FOLLOW + shakeX * 0.4, 0.4, -(z + lookAhead))
    camera.position.set(
      x * SIDE_FOLLOW + Math.sin(turn) * reach * Math.cos(pitch) + shakeX,
      Math.sin(pitch) * reach + shakeY,
      -z + Math.cos(turn) * Math.cos(pitch) * reach,
    )
    camera.lookAt(target)
  }

  return {
    camera,
    shake: (strength) => {
      shakeStrength = Math.min(LONGEST_SHAKE, Math.max(shakeStrength, strength))
    },
    resize: (aspect) => {
      camera.aspect = aspect
      // An upright phone is narrow, so the camera steps back until the whole road fits
      camera.fov = lerp(62, 50, Math.min(1, Math.max(0, (aspect - 0.5) / 0.9)))
      const halfWidthPerMetre = Math.tan((camera.fov * Math.PI) / 360) * aspect
      distance = Math.max(NEAREST_DISTANCE, (ROAD_HALF_WIDTH + ROAD_MARGIN) / halfWidthPerMetre)
      camera.updateProjectionMatrix()
    },
    follow: ({ squad, phase }, frameSeconds, isShowcase) => {
      seconds += frameSeconds
      const isBossFight = phase === BATTLE_PHASES.boss
      const hasWon = phase === BATTLE_PHASES.won
      x = approach(x, squad.x, 5, frameSeconds)
      z = approach(z, squad.z, 14, frameSeconds)
      zoom = approach(zoom, hasWon ? 0.62 : isBossFight ? 1.12 : 1, 2.2, frameSeconds)
      pitch = approach(pitch, isShowcase ? 0.5 : hasWon ? 0.36 : isBossFight ? 0.66 : PITCH, 2, frameSeconds)
      const showcaseTurn = Math.sin(seconds * 0.22) * 0.32
      turn = approach(turn, isShowcase ? showcaseTurn : hasWon ? turn + 0.6 : 0, hasWon ? 1 : 2.4, frameSeconds)
      shakeStrength = approach(shakeStrength, 0, 6.5, frameSeconds)
      place()
    },
    findMetresAcrossScreen: () =>
      (2 * distance * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect) / (1 - SIDE_FOLLOW),
    jumpTo: ({ squad }) => {
      x = squad.x
      z = squad.z
      zoom = 1.5
      pitch = 0.34
      turn = 0
      shakeStrength = 0
      place()
    },
  }
}
