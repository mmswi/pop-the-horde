// Plays the battle behind the title screen, and in the tests that check every level can be won.
// It scores a few places on the road by what the squad would meet there, and walks to the best one.
import { clamp } from '../math/scalar.ts'
import type { Battle, Gate, Pod } from './battle-state.ts'
import { BATTLE_PHASES } from './battle-state.ts'
import type { PlayerOrders } from './battle.ts'
import { BOSS_RADIUS } from './boss.ts'
import { ENEMY_KINDS } from './enemy-kinds.ts'
import { GATE_KINDS } from './level-plan.ts'
import { POD_HALF_SIZE } from './pods.ts'
import { ROAD_HALF_WIDTH } from './road.ts'
import { findDamageBoost, findFireRate, findFormationHalfWidth } from './squad.ts'
import { WEAPONS } from './weapons.ts'

const PLACES = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5] as const
const PLANNING_METRES = 30
// Without this the squad would twitch between two places that are almost equally good
const COST_PER_METRE = 0.012
const ENEMIES_THAT_CALL_FOR_OVERDRIVE = 14
const OVERDRIVE_ALARM_METRES = 9

const isAtGate = (x: number, gate: Gate): boolean => Math.abs(x - gate.x) <= gate.halfWidth

const findGateWorth = ({ squad }: Battle, { kind, value, damagePerPoint, highestValue }: Gate): number => {
  if (kind === GATE_KINDS.multiply) return value - 1
  if (kind !== GATE_KINDS.recruits) return value / 100
  const expectedGrowth = damagePerPoint === null ? 0 : (highestValue - value) * 0.3
  return (value + expectedGrowth) / squad.count
}

const findPodWorth = (battle: Battle, { z, healthLeft }: Pod): number => {
  const { squad } = battle
  const secondsLeft = (z - squad.z - POD_HALF_SIZE) / Math.max(2, squad.marchSpeed)
  const weapon = WEAPONS[squad.weapon]
  const damagePerSecond = squad.count * weapon.damage * weapon.boltsPerVolley * findFireRate(battle) * findDamageBoost(battle)
  const canBreakIt = damagePerSecond * secondsLeft * 0.75 > healthLeft
  if (canBreakIt) return 0.8
  const isClose = z - squad.z < 9
  return isClose ? -1.5 : 0
}

const scorePlace = (battle: Battle, x: number): number => {
  const { squad, gates, pods, enemies, coins, hazards, boss, phase } = battle
  const halfWidth = findFormationHalfWidth(squad.bodies.length)
  const isAhead = (z: number): boolean => z > squad.z && z < squad.z + PLANNING_METRES
  let score = -Math.abs(x - squad.x) * COST_PER_METRE

  for (const gate of gates) {
    if (!gate.isUsed && isAhead(gate.z) && isAtGate(x, gate)) score += findGateWorth(battle, gate) * 1.2
  }
  for (const pod of pods) {
    if (isAhead(pod.z) && Math.abs(x - pod.x) < POD_HALF_SIZE + halfWidth * 0.5) score += findPodWorth(battle, pod)
  }
  for (const { x: enemyX, z, kind } of enemies) {
    if (!isAhead(z) || Math.abs(enemyX - x) > halfWidth) continue
    const closeness = 1 - (z - squad.z) / PLANNING_METRES
    score += (closeness ** 2 * ENEMY_KINDS[kind].bites * 0.5) / squad.count
  }
  for (const coin of coins) {
    if (isAhead(coin.z) && Math.abs(coin.x - x) < halfWidth) score += 0.004
  }
  for (const hazard of hazards) {
    const overlap = clamp((hazard.halfWidth + halfWidth - Math.abs(hazard.x - x)) / (halfWidth * 2), 0, 1)
    score -= overlap * 3
  }
  const isAimingAtBoss = phase === BATTLE_PHASES.boss && Math.abs(boss.x - x) < BOSS_RADIUS
  return isAimingAtBoss ? score + 0.5 : score
}

const isOverdriveNeeded = ({ enemies, squad, phase, hazards }: Battle): boolean => {
  const enemiesClose = enemies.filter(({ z }) => z > squad.z && z < squad.z + OVERDRIVE_ALARM_METRES).length
  return enemiesClose > ENEMIES_THAT_CALL_FOR_OVERDRIVE || (phase === BATTLE_PHASES.boss && hazards.length > 0)
}

export const findAutopilotOrders = (battle: Battle): PlayerOrders => {
  let bestPlace = battle.squad.x
  let bestScore = -Infinity
  for (const place of PLACES) {
    const score = scorePlace(battle, clamp(place, -ROAD_HALF_WIDTH, ROAD_HALF_WIDTH))
    if (score <= bestScore) continue
    bestScore = score
    bestPlace = place
  }
  return { moveTo: bestPlace, isOverdrivePressed: isOverdriveNeeded(battle) }
}
