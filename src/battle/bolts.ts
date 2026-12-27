import type { Battle, Bolt, Enemy } from './battle-state.ts'
import { BATTLE_EVENTS, BATTLE_PHASES, isOverdriveOn } from './battle-state.ts'
import { BOSS_RADIUS, hurtBoss } from './boss.ts'
import { ENEMY_KINDS } from './enemy-kinds.ts'
import { chargeGate } from './gates.ts'
import { hurtEnemiesAround, hurtEnemy } from './horde.ts'
import { hurtPod, POD_HALF_SIZE } from './pods.ts'
import { findDamageBoost, findFireRate } from './squad.ts'
import { DAMAGE_GAIN_PER_WEAPON_RANK, WEAPONS } from './weapons.ts'

// Past this many shooters each bolt gets stronger instead, which keeps the number of bolts bounded
const MOST_SHOOTERS = 80
const MUZZLE_OFFSET = 0.45
const BOLT_RADIUS = 0.12
const WIDEST_ENEMY_RADIUS = 1

export const fireBolts = (battle: Battle, seconds: number): void => {
  const { squad, bolts } = battle
  const weapon = WEAPONS[squad.weapon]
  const shooterCount = Math.min(squad.bodies.length, MOST_SHOOTERS)
  const rankBoost = 1 + (squad.weaponRank - 1) * DAMAGE_GAIN_PER_WEAPON_RANK
  const damage = weapon.damage * rankBoost * findDamageBoost(battle) * (squad.count / shooterCount)

  const clockBefore = squad.volleyClock
  squad.volleyClock += findFireRate(battle) * seconds
  let firedCount = 0
  for (let shooter = 0; shooter < shooterCount; shooter++) {
    // Everyone fires at a different moment, so the bolts come as rain and not in rows
    const phase = (shooter * 0.618) % 1
    const isFiring = Math.floor(squad.volleyClock + phase) > Math.floor(clockBefore + phase)
    if (!isFiring) continue
    const body = squad.bodies[Math.floor((shooter * squad.bodies.length) / shooterCount)]
    for (let bolt = 0; bolt < weapon.boltsPerVolley; bolt++) {
      const spreadShare = weapon.boltsPerVolley > 1
        ? (bolt / (weapon.boltsPerVolley - 1)) * 2 - 1
        : battle.random() * 2 - 1
      bolts.push({
        x: squad.x + body.offsetX,
        z: squad.z + body.offsetZ + MUZZLE_OFFSET,
        speedX: spreadShare * weapon.spread,
        speedZ: weapon.speed,
        rangeLeft: weapon.range,
        damage,
        pierceLeft: weapon.pierce + Number(isOverdriveOn(battle)),
        splashRadius: weapon.splashRadius,
        lastHitEnemyId: -1,
      })
    }
    firedCount += 1
  }
  if (firedCount > 0) battle.events.push({ type: BATTLE_EVENTS.boltsFired, count: firedCount })
}

// ---------- What a bolt can hit on its way from bolt.z to nextZ ----------

const hitGate = (battle: Battle, bolt: Bolt, nextZ: number): boolean => {
  const gate = battle.gates.find(
    ({ x, z, halfWidth, damagePerPoint, isUsed }) =>
      !isUsed && damagePerPoint !== null && Math.abs(bolt.x - x) <= halfWidth && bolt.z <= z && nextZ >= z,
  )
  if (gate) chargeGate(battle, gate, bolt.damage)
  return gate !== undefined
}

const hitPod = (battle: Battle, bolt: Bolt, nextZ: number): boolean => {
  const pod = battle.pods.find(
    ({ x, z, healthLeft }) =>
      healthLeft > 0 && Math.abs(bolt.x - x) < POD_HALF_SIZE && nextZ > z - POD_HALF_SIZE && bolt.z < z + POD_HALF_SIZE,
  )
  if (pod) hurtPod(battle, pod, bolt.damage)
  return pod !== undefined
}

const hitBoss = (battle: Battle, bolt: Bolt, nextZ: number): boolean => {
  const { boss, phase } = battle
  const isHit = phase === BATTLE_PHASES.boss && Math.abs(bolt.x - boss.x) < BOSS_RADIUS && nextZ > boss.z - BOSS_RADIUS / 2
  if (isHit) hurtBoss(battle, bolt.damage)
  return isHit
}

const findEnemyOnPath = ({ crowd }: Battle, bolt: Bolt, nextZ: number): Enemy | null => {
  let nearestEnemy: Enemy | null = null
  const middleZ = (bolt.z + nextZ) / 2
  crowd.forEachNear(bolt.x, middleZ, WIDEST_ENEMY_RADIUS + (nextZ - bolt.z) / 2, (enemy) => {
    const { radius } = ENEMY_KINDS[enemy.kind]
    const isOnPath =
      enemy.health > 0 &&
      enemy.id !== bolt.lastHitEnemyId &&
      Math.abs(enemy.x - bolt.x) < radius + BOLT_RADIUS &&
      enemy.z - radius < nextZ &&
      enemy.z + radius > bolt.z
    if (isOnPath && (!nearestEnemy || enemy.z < nearestEnemy.z)) nearestEnemy = enemy
  })
  return nearestEnemy
}

const hitEnemy = (battle: Battle, bolt: Bolt, enemy: Enemy): void => {
  bolt.lastHitEnemyId = enemy.id
  bolt.pierceLeft -= 1
  hurtEnemy(battle, enemy, bolt.damage)
}

export const moveBolts = (battle: Battle, seconds: number): void => {
  const land = (bolt: Bolt, z: number): false => {
    const { x, splashRadius: radius, damage } = bolt
    if (radius > 0) {
      hurtEnemiesAround(battle, { x, z, radius, damage })
      battle.events.push({ type: BATTLE_EVENTS.rocketBurst, x, z, radius })
    } else {
      battle.events.push({ type: BATTLE_EVENTS.boltLanded, x, z })
    }
    return false
  }

  battle.bolts = battle.bolts.filter((bolt) => {
    const nextZ = bolt.z + bolt.speedZ * seconds
    const isStopped = hitGate(battle, bolt, nextZ) || hitPod(battle, bolt, nextZ) || hitBoss(battle, bolt, nextZ)
    if (isStopped) return land(bolt, nextZ)

    const enemy = findEnemyOnPath(battle, bolt, nextZ)
    if (enemy) {
      hitEnemy(battle, bolt, enemy)
      if (bolt.pierceLeft <= 0) return land(bolt, enemy.z)
    }
    bolt.x += bolt.speedX * seconds
    bolt.z = nextZ
    bolt.rangeLeft -= bolt.speedZ * seconds
    return bolt.rangeLeft > 0
  })
}
