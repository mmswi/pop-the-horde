import { lerp } from '../math/scalar.ts'
import type { Battle } from './battle-state.ts'
import { BATTLE_EVENTS, BATTLE_PHASES } from './battle-state.ts'
import { hurtBoss } from './boss.ts'
import { hurtEnemiesAround } from './horde.ts'
import { findDamageBoost } from './squad.ts'

const SECONDS_BETWEEN_MISSILES = 0.8
export const MISSILE_FLIGHT_SECONDS = 0.6
const MISSILE_RANGE = 32
const MISSILE_SPLASH_RADIUS = 1.6
const BASE_DAMAGE = 3
// A drone stays useful in a big squad: each missile hits as hard as this share of its astronauts
const SQUAD_SHARE_OF_DAMAGE = 0.15
const HOVER_HEIGHT = 2.6

export interface DronePlace {
  x: number
  y: number
  z: number
}

export const findDronePlace = ({ squad, seconds }: Battle, index: number): DronePlace => {
  const angle = seconds * 1.4 + (index * Math.PI * 2) / Math.max(1, squad.drones)
  return {
    x: squad.x + Math.cos(angle) * 3.1,
    y: HOVER_HEIGHT + Math.sin(seconds * 3 + index * 2) * 0.18,
    z: squad.z + Math.sin(angle) * 1.6 + 0.6,
  }
}

const findTarget = (battle: Battle): { x: number; z: number } | null => {
  const { enemies, squad, boss, phase, random } = battle
  const enemiesInRange = enemies.filter(({ z, health }) => health > 0 && z > squad.z && z < squad.z + MISSILE_RANGE)
  const isAimingAtBoss = phase === BATTLE_PHASES.boss && random() < 0.6
  if (isAimingAtBoss) return boss
  return enemiesInRange[Math.floor(random() * enemiesInRange.length)] ?? (phase === BATTLE_PHASES.boss ? boss : null)
}

export const flyDrones = (battle: Battle, seconds: number): void => {
  const { squad, missiles } = battle
  squad.droneClock += seconds
  if (squad.droneClock > SECONDS_BETWEEN_MISSILES) {
    squad.droneClock = 0
    for (let drone = 0; drone < squad.drones; drone++) {
      const target = findTarget(battle)
      if (!target) break
      const { x: startX, z: startZ } = findDronePlace(battle, drone)
      missiles.push({
        x: startX, z: startZ, startX, startZ, targetX: target.x, targetZ: target.z, ageSeconds: 0,
        damage: (BASE_DAMAGE + squad.count * SQUAD_SHARE_OF_DAMAGE) * findDamageBoost(battle),
      })
    }
  }

  battle.missiles = missiles.filter((missile) => {
    missile.ageSeconds += seconds
    const progress = Math.min(1, missile.ageSeconds / MISSILE_FLIGHT_SECONDS)
    missile.x = lerp(missile.startX, missile.targetX, progress)
    missile.z = lerp(missile.startZ, missile.targetZ, progress)
    if (progress < 1) return true
    const { x, z, damage } = missile
    hurtEnemiesAround(battle, { x, z, radius: MISSILE_SPLASH_RADIUS, damage })
    const isBossHit = Math.hypot(battle.boss.x - x, battle.boss.z - z) < MISSILE_SPLASH_RADIUS
    if (isBossHit) hurtBoss(battle, damage)
    battle.events.push({ type: BATTLE_EVENTS.rocketBurst, x, z, radius: MISSILE_SPLASH_RADIUS })
    return false
  })
}
