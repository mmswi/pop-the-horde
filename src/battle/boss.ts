import { clamp } from '../math/scalar.ts'
import type { Battle, BossAttack, Hazard } from './battle-state.ts'
import { BATTLE_EVENTS, BATTLE_PHASES, BOSS_ATTACKS, isOverdriveOn } from './battle-state.ts'
import { addEnemy, HORDE_SHARE_OF_BOUNTY, popWholeHorde } from './horde.ts'
import type { BossKindId } from './level-plan.ts'
import { ROAD_HALF_WIDTH } from './road.ts'
import { findBodiesWhere, removeBodies } from './squad.ts'

export const BOSS_RADIUS = 2
const FIGHT_DISTANCE = 26
const WALK_SPEED = 0.85
const SIDESTEP_SPEED = 0.9
const CRUSH_DISTANCE = 2.6
const CLOSEST_TO_SQUAD = 1.5
const ATTACK_SECONDS = 1.6
// One blow never ends a healthy squad: standing in it by mistake must hurt, not finish the level
const LARGEST_SHARE_LOST_PER_BLOW = 0.45

const SLAM = { warningSeconds: 1.25, halfWidth: 1.9, halfLength: 13 } as const
const SPIT = { warningSeconds: 1.1, secondsBetween: 0.28, radius: 1.75, scatter: 3.2 } as const

const ATTACK_ORDER: Record<BossKindId, readonly BossAttack[]> = {
  king: [BOSS_ATTACKS.slam, BOSS_ATTACKS.summon],
  cactus: [BOSS_ATTACKS.spit, BOSS_ATTACKS.slam],
  frost: [BOSS_ATTACKS.spit, BOSS_ATTACKS.summon, BOSS_ATTACKS.slam],
  disco: [BOSS_ATTACKS.slam, BOSS_ATTACKS.slam, BOSS_ATTACKS.summon],
  magma: [BOSS_ATTACKS.spit, BOSS_ATTACKS.slam, BOSS_ATTACKS.spit, BOSS_ATTACKS.summon],
}

const findSecondsBetweenAttacks = (level: number): number => Math.max(2.1, 3.4 - level * 0.07)

// ---------- Its blows ----------

const slam = ({ hazards, squad }: Battle): void => {
  const farthestX = ROAD_HALF_WIDTH - SLAM.halfWidth
  hazards.push({
    x: clamp(squad.x, -farthestX, farthestX), z: squad.z + 6, halfWidth: SLAM.halfWidth, halfLength: SLAM.halfLength,
    isRound: false, secondsLeft: SLAM.warningSeconds, warningSeconds: SLAM.warningSeconds,
  })
}

const spit = ({ hazards, squad, random }: Battle): void => {
  for (let blob = 0; blob < 3; blob++) {
    const warningSeconds = SPIT.warningSeconds + blob * SPIT.secondsBetween
    const offsetX = blob === 0 ? 0 : (random() * 2 - 1) * SPIT.scatter
    hazards.push({
      x: clamp(squad.x + offsetX, -ROAD_HALF_WIDTH, ROAD_HALF_WIDTH), z: squad.z + (random() - 0.5) * 3,
      halfWidth: SPIT.radius, halfLength: SPIT.radius, isRound: true, secondsLeft: warningSeconds, warningSeconds,
    })
  }
}

const summon = (battle: Battle): void => {
  const { boss, plan, random } = battle
  for (let minion = 0; minion < plan.boss.minionsPerCall; minion++) {
    addEnemy(battle, 'runner', (random() * 2 - 1) * (ROAD_HALF_WIDTH - 1), boss.z - 1.5 - random() * 4)
  }
}

const ATTACKS: Record<BossAttack, (battle: Battle) => void> = { slam, spit, summon }

export const landHazards = (battle: Battle, seconds: number): void => {
  const isInside = ({ x, z, halfWidth, halfLength, isRound }: Hazard, bodyX: number, bodyZ: number): boolean =>
    isRound
      ? Math.hypot(bodyX - x, bodyZ - z) < halfWidth
      : Math.abs(bodyX - x) < halfWidth && Math.abs(bodyZ - z) < halfLength

  battle.hazards = battle.hazards.filter((hazard) => {
    hazard.secondsLeft -= seconds
    if (hazard.secondsLeft > 0) return true
    battle.events.push({ type: BATTLE_EVENTS.hazardLanded, hazard })
    if (isOverdriveOn(battle)) return false
    const bodiesInside = [...findBodiesWhere(battle.squad, (bodyX, bodyZ) => isInside(hazard, bodyX, bodyZ))]
    const mostBodiesLost = Math.max(1, Math.floor(battle.squad.bodies.length * LARGEST_SHARE_LOST_PER_BLOW))
    removeBodies(battle, new Set(bodiesInside.slice(0, mostBodiesLost)))
    return false
  })
}

// ---------- The fight ----------

export const hurtBoss = (battle: Battle, damage: number): void => {
  const { boss, plan, perks, events } = battle
  if (battle.phase !== BATTLE_PHASES.boss) return
  boss.health -= damage
  boss.secondsSinceHit = 0
  if (boss.health > 0) return
  battle.phase = BATTLE_PHASES.won
  battle.hazards = []
  const hordeShareLeft = 1 - Math.min(1, battle.kills / Math.max(1, plan.enemies.length))
  battle.coinsEarned += plan.bounty * (1 - HORDE_SHARE_OF_BOUNTY + hordeShareLeft * HORDE_SHARE_OF_BOUNTY) * perks.coinGain
  events.push({ type: BATTLE_EVENTS.bossDefeated, x: boss.x, z: boss.z })
  popWholeHorde(battle)
}

const chooseAttack = (battle: Battle): void => {
  const { boss, plan, events } = battle
  const attackOrder = ATTACK_ORDER[plan.boss.kind]
  const attack = attackOrder[boss.attackCount % attackOrder.length]
  boss.attack = attack
  boss.attackCount += 1
  boss.secondsInAttack = 0
  boss.secondsToNextAttack = findSecondsBetweenAttacks(plan.level)
  ATTACKS[attack](battle)
  events.push({ type: BATTLE_EVENTS.bossAttacked, attack })
}

export const moveBoss = (battle: Battle, seconds: number): void => {
  const { boss, squad, phase, events } = battle
  boss.secondsSinceHit += seconds
  if (phase === BATTLE_PHASES.marching && boss.z - squad.z < FIGHT_DISTANCE) {
    battle.phase = BATTLE_PHASES.boss
    events.push({ type: BATTLE_EVENTS.bossArrived })
  }
  if (battle.phase !== BATTLE_PHASES.boss) return

  boss.secondsInAttack += seconds
  if (boss.secondsInAttack > ATTACK_SECONDS) boss.attack = null
  boss.secondsToNextAttack -= seconds
  if (boss.secondsToNextAttack <= 0) chooseAttack(battle)

  const isWalking = boss.attack === null
  if (isWalking) {
    boss.z = Math.max(squad.z + CLOSEST_TO_SQUAD, boss.z - WALK_SPEED * seconds)
    boss.x += clamp(squad.x - boss.x, -SIDESTEP_SPEED * seconds, SIDESTEP_SPEED * seconds)
  }
  if (isOverdriveOn(battle)) return
  removeBodies(battle, findBodiesWhere(squad, (x, z) => Math.hypot(x - boss.x, z - boss.z) < CRUSH_DISTANCE))
}
