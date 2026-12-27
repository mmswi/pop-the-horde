import type { PlayerOrders } from './battle/battle.ts'
import { ROAD_HALF_WIDTH } from './battle/road.ts'
import { clamp } from './math/scalar.ts'

const KEYS = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  overdrive: ['Space', 'ArrowUp', 'KeyW'],
} as const
const GAME_KEYS: readonly string[] = Object.values(KEYS).flat()

const KEYBOARD_SPEED = 13
// A thumb should not have to cross the whole screen
const TOUCH_GAIN = 1.3

export interface PlayerInput {
  read: (seconds: number) => PlayerOrders
  pressOverdrive: () => void
  // The squad starts every battle in the middle of the road
  reset: () => void
}

interface InputOptions {
  surfaceElement: HTMLElement
  findMetresAcrossScreen: () => number
}

// A mouse points at the place where the squad should be. A finger drags the squad from where it is,
// so it never jumps under the thumb. Keys push it to one side.
export const createPlayerInput = ({ surfaceElement, findMetresAcrossScreen }: InputOptions): PlayerInput => {
  const heldKeys = new Set<string>()
  let moveTo = 0
  let isOverdrivePressed = false
  let steeringFinger: { pointerId: number; lastX: number } | null = null

  const isHeld = (codes: readonly string[]): boolean => codes.some((code) => heldKeys.has(code))
  const setMoveTo = (x: number): void => {
    moveTo = clamp(x, -ROAD_HALF_WIDTH, ROAD_HALF_WIDTH)
  }

  window.addEventListener('keydown', (event) => {
    if (!GAME_KEYS.includes(event.code) || event.metaKey || event.ctrlKey) return
    // A focused menu button or link keeps its keys for itself
    if (event.target instanceof HTMLButtonElement || event.target instanceof HTMLAnchorElement) return
    event.preventDefault()
    heldKeys.add(event.code)
    const isOverdriveKey = (KEYS.overdrive as readonly string[]).includes(event.code)
    if (isOverdriveKey && !event.repeat) isOverdrivePressed = true
  })
  window.addEventListener('keyup', (event) => heldKeys.delete(event.code))
  window.addEventListener('blur', () => {
    heldKeys.clear()
    steeringFinger = null
  })

  surfaceElement.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' || steeringFinger) return
    steeringFinger = { pointerId: event.pointerId, lastX: event.clientX }
  })
  window.addEventListener('pointermove', (event) => {
    const metresPerPixel = findMetresAcrossScreen() / window.innerWidth
    if (event.pointerType === 'mouse') {
      setMoveTo((event.clientX - window.innerWidth / 2) * metresPerPixel)
      return
    }
    if (steeringFinger?.pointerId !== event.pointerId) return
    setMoveTo(moveTo + (event.clientX - steeringFinger.lastX) * metresPerPixel * TOUCH_GAIN)
    steeringFinger.lastX = event.clientX
  })
  const liftFinger = (event: PointerEvent): void => {
    if (steeringFinger?.pointerId === event.pointerId) steeringFinger = null
  }
  window.addEventListener('pointerup', liftFinger)
  window.addEventListener('pointercancel', liftFinger)

  return {
    read: (seconds) => {
      const steer = Number(isHeld(KEYS.right)) - Number(isHeld(KEYS.left))
      if (steer !== 0) setMoveTo(moveTo + steer * KEYBOARD_SPEED * seconds)
      const orders = { moveTo, isOverdrivePressed }
      isOverdrivePressed = false
      return orders
    },
    pressOverdrive: () => {
      isOverdrivePressed = true
    },
    reset: () => {
      moveTo = 0
      isOverdrivePressed = false
    },
  }
}
