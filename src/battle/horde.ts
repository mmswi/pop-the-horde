import { clamp } from '../math/scalar.ts'
import type { Battle, Enemy } from './battle-state.ts'
import { BATTLE_EVENTS, isOverdriveOn } from './battle-state.ts'
import type { EnemyKindId } from './enemy-kinds.ts'
import { ENEMY_KINDS } from './enemy-kinds.ts'
import { ROAD_HALF_WIDTH } from './road.ts'
import { findFormationHalfLength, findFormationHalfWidth, loseAstronautAt } from './squad.ts'

export const SIGHT_METRES = 80
const METRES_KEPT_BEHIND = 9
const WIDEST_ENEMY_RADIUS = 1
// Far from the squad the horde keeps the shape it was placed in; near it, everyone runs at the squad
const CHASE_METRES = 20
const CHASE_SPEED = 2.6
const BODY_RADIUS = 0.28

const COMBO_SECONDS = 1.3
export const COMBO_MILESTONES: readonly number[] = [30, 75, 150, 300, 500, 800, 1200, 2000]
// Overdrive is ready after this share of a level's enemies
const KILL_SHARE_FOR_OVERDRIVE = 0.3
const LEAST_KILLS_FOR_OVERDRIVE = 10
export const HORDE_SHARE_OF_BOUNTY = 0.6
const BLAST_DAMAGE_IN_JELLIES = 6

export const addEnemy = (battle: Battle, kind: EnemyKindId, x: number, z: number): void => {
  battle.enemies.push({
    id: battle.nextEnemyId, kind, x, z,
    health: battle.plan.enemyHealth * ENEMY_KINDS[kind].healthShare,
    secondsSinceHit: Infinity,
  })
  battle.nextEnemyId += 1
}

// ---------- Hurting ----------

const chargeOverdrive = (battle: Battle): void => {
  const isAlreadyReady = battle.overdriveCharge >= 1
  if (isAlreadyReady || isOverdriveOn(battle)) return
  const killsNeeded = Math.max(LEAST_KILLS_FOR_OVERDRIVE, battle.plan.enemies.length * KILL_SHARE_FOR_OVERDRIVE)
  battle.overdriveCharge = Math.min(1, battle.overdriveCharge + 1.0001 / killsNeeded)
  if (battle.overdriveCharge >= 1) battle.events.push({ type: BATTLE_EVENTS.overdriveReady })
}

const popEnemy = (battle: Battle, { kind, x, z }: Enemy): void => {
  const { plan, perks, events } = battle
  battle.kills += 1
  battle.combo += 1
  battle.bestCombo = Math.max(battle.bestCombo, battle.combo)
  battle.comboSecondsLeft = COMBO_SECONDS
  const coinsPerEnemy = (plan.bounty * HORDE_SHARE_OF_BOUNTY) / Math.max(1, plan.enemies.length)
  battle.coinsEarned += coinsPerEnemy * perks.coinGain
  events.push({ type: BATTLE_EVENTS.enemyPopped, kind, x, z })
  if (COMBO_MILESTONES.includes(battle.combo)) {
    events.push({ type: BATTLE_EVENTS.comboReached, count: battle.combo })
  }
  chargeOverdrive(battle)
}

export const hurtEnemy = (battle: Battle, enemy: Enemy, damage: number): void => {
  if (enemy.health <= 0) return
  enemy.health -= damage
  enemy.secondsSinceHit = 0
  if (enemy.health > 0) return
  popEnemy(battle, enemy)
  const { blastRadius } = ENEMY_KINDS[enemy.kind]
  if (blastRadius === 0) return
  battle.events.push({ type: BATTLE_EVENTS.boomerBurst, x: enemy.x, z: enemy.z, radius: blastRadius })
  hurtEnemiesAround(battle, { ...enemy, radius: blastRadius, damage: battle.plan.enemyHealth * BLAST_DAMAGE_IN_JELLIES })
}

interface Blast {
  x: number
  z: number
  radius: number
  damage: number
}

export const hurtEnemiesAround = (battle: Battle, { x, z, radius, damage }: Blast): void =>
  battle.crowd.forEachNear(x, z, radius, (enemy) => {
    if (Math.hypot(enemy.x - x, enemy.z - z) <= radius) hurtEnemy(battle, enemy, damage)
  })

export const popWholeHorde = (battle: Battle): void => {
  battle.enemies.forEach((enemy) => hurtEnemy(battle, enemy, Infinity))
  battle.enemies = []
}

// ---------- Moving ----------

export const releaseEnemies = (battle: Battle): void => {
  const { enemiesAhead, squad } = battle
  const firstUnseen = enemiesAhead.findIndex(({ z }) => z > squad.z + SIGHT_METRES)
  const seenCount = firstUnseen === -1 ? enemiesAhead.length : firstUnseen
  if (seenCount === 0) return
  for (const { kind, x, z } of enemiesAhead.splice(0, seenCount)) addEnemy(battle, kind, x, z)
}

const pushApart = (battle: Battle, enemy: Enemy, radius: number): void =>
  battle.crowd.forEachNear(enemy.x, enemy.z, radius + WIDEST_ENEMY_RADIUS, (other) => {
    if (other === enemy) return
    const distanceX = enemy.x - other.x
    const distanceZ = enemy.z - other.z
    const roomNeeded = (radius + ENEMY_KINDS[other.kind].radius) * 0.9
    const distance = Math.hypot(distanceX, distanceZ)
    if (distance >= roomNeeded || distance === 0) return
    const push = ((roomNeeded - distance) / distance) * 0.25
    enemy.x += distanceX * push
    enemy.z += distanceZ * push
  })

const biteSquad = (battle: Battle, enemy: Enemy): void => {
  const { squad, plan } = battle
  const { radius, bites, healthShare } = ENEMY_KINDS[enemy.kind]
  const biteDistance = radius + BODY_RADIUS
  const isWithinReach =
    Math.abs(enemy.z - squad.z) < findFormationHalfLength(squad.bodies.length) + biteDistance &&
    Math.abs(enemy.x - squad.x) < findFormationHalfWidth(squad.bodies.length) + biteDistance
  if (!isWithinReach) return

  const bittenBodies = squad.bodies.filter(
    ({ offsetX, offsetZ }) =>
      Math.abs(squad.x + offsetX - enemy.x) < biteDistance && Math.abs(squad.z + offsetZ - enemy.z) < biteDistance,
  )
  const healthPerBite = (plan.enemyHealth * healthShare) / bites
  for (const body of bittenBodies) {
    if (enemy.health <= 0) return
    if (isOverdriveOn(battle)) {
      hurtEnemy(battle, enemy, Infinity)
      return
    }
    loseAstronautAt(battle, body)
    hurtEnemy(battle, enemy, healthPerBite)
  }
}

export const moveHorde = (battle: Battle, seconds: number): void => {
  const { squad, enemies, crowd } = battle
  crowd.fill(enemies, squad.z)
  for (const enemy of enemies) {
    const { speed, radius } = ENEMY_KINDS[enemy.kind]
    enemy.secondsSinceHit += seconds
    enemy.z -= speed * seconds
    const metresAhead = enemy.z - squad.z
    if (metresAhead > CHASE_METRES * 1.5) continue

    const isAhead = metresAhead > -1
    if (isAhead) {
      const closeness = clamp(1 - metresAhead / CHASE_METRES, 0, 1)
      const longestSidestep = CHASE_SPEED * closeness * seconds
      enemy.x += clamp(squad.x - enemy.x, -longestSidestep, longestSidestep)
    }
    pushApart(battle, enemy, radius)
    enemy.x = clamp(enemy.x, -ROAD_HALF_WIDTH + radius, ROAD_HALF_WIDTH - radius)
    if (enemy.health > 0) biteSquad(battle, enemy)
  }
}

export const removePoppedEnemies = (battle: Battle): void => {
  const lastZ = battle.squad.z - METRES_KEPT_BEHIND
  battle.enemies = battle.enemies.filter(({ health, z }) => health > 0 && z > lastZ)
}

export const coolDownCombo = (battle: Battle, seconds: number): void => {
  battle.comboSecondsLeft -= seconds
  if (battle.comboSecondsLeft <= 0) battle.combo = 0
}
