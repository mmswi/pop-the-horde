import type { Battle, Gate } from './battle-state.ts'
import { BATTLE_EVENTS } from './battle-state.ts'
import type { GatePlan } from './level-plan.ts'
import { GATE_KINDS } from './level-plan.ts'
import { addAstronauts, removeAstronauts } from './squad.ts'

// Narrow gates on the edge of the road count even when the middle of a big squad cannot reach them
const NARROW_GATE_TOLERANCE = 0.6
const NARROW_GATE_HALF_WIDTH = 2

export const createGate = (plan: GatePlan): Gate => ({
  ...plan, damageTowardNextPoint: 0, secondsSinceHit: Infinity, isUsed: false,
})

export const isGoodGate = ({ value }: GatePlan): boolean => value >= 0

export const chargeGate = (battle: Battle, gate: Gate, damage: number): void => {
  if (gate.damagePerPoint === null) return
  const wasGood = isGoodGate(gate)
  gate.secondsSinceHit = 0
  gate.damageTowardNextPoint += damage
  const points = Math.floor(gate.damageTowardNextPoint / gate.damagePerPoint)
  gate.damageTowardNextPoint -= points * gate.damagePerPoint
  gate.value = Math.min(gate.highestValue, gate.value + points)
  if (!wasGood && isGoodGate(gate)) battle.events.push({ type: BATTLE_EVENTS.gateTurnedGood, gate })
}

const applyGate = (battle: Battle, { kind, value }: Gate): void => {
  const { squad } = battle
  if (kind === GATE_KINDS.fireRate) squad.fireRatePercent = Math.max(-50, squad.fireRatePercent + value)
  if (kind === GATE_KINDS.power) squad.powerPercent = Math.max(-50, squad.powerPercent + value)
  if (kind === GATE_KINDS.multiply) addAstronauts(squad, Math.round(squad.count * (value - 1)))
  if (kind === GATE_KINDS.recruits && value > 0) addAstronauts(squad, value)
  if (kind === GATE_KINDS.recruits && value < 0) removeAstronauts(battle, -value)
}

export const passGates = (battle: Battle, seconds: number): void => {
  const { squad } = battle
  for (const gate of battle.gates) {
    gate.secondsSinceHit += seconds
    if (gate.isUsed || squad.z < gate.z) continue
    gate.isUsed = true
    const tolerance = gate.halfWidth < NARROW_GATE_HALF_WIDTH ? NARROW_GATE_TOLERANCE : 0
    const isInside = Math.abs(squad.x - gate.x) <= gate.halfWidth + tolerance
    if (!isInside) continue
    const countBefore = squad.count
    applyGate(battle, gate)
    battle.events.push({ type: BATTLE_EVENTS.gatePassed, gate, countChange: squad.count - countBefore })
  }
  battle.gates = battle.gates.filter((gate) => gate.z > squad.z - 12)
}
