// Builds the road of a level: rounds of "choose a gate, then fight", and a boss at the end.
//
// The generator walks along with an imagined player. It knows how many astronauts a decent player
// has at each point (expectedCount) and how hard they shoot, and sizes everything from that: what a
// gate offers, how many jellies a squad like that can hold off, how long a pod or a boss lasts.
// tests/campaign.test.ts plays the levels with a bot to check that the imagination holds.
import { createRandom, randomBetween } from '../math/random.ts'
import { clamp, lerp } from '../math/scalar.ts'
import type { EnemyKindId } from './enemy-kinds.ts'
import { ENEMY_KINDS } from './enemy-kinds.ts'
import type { CoinPlan, EnemyPlan, GatePlan, LevelPlan, PodPlan, PodReward } from './level-plan.ts'
import { BOSS_KINDS, GATE_KINDS, POD_REWARDS } from './level-plan.ts'
import { ROAD_HALF_WIDTH } from './road.ts'
import { findFormationHalfWidth } from './squad.ts'
import type { WeaponId } from './weapons.ts'
import { WEAPONS } from './weapons.ts'

const LEVELS_PER_WORLD = 2
const FIRST_GATE_Z = 30
const GATE_TO_FIGHT_METRES = 20
const FIGHT_TO_GATE_METRES = 17
const LAST_FIGHT_TO_BOSS_METRES = 34
const ENEMY_SPACING = 0.98
const MOST_ENEMIES_PER_FIGHT = 330
const FEWEST_ENEMIES_PER_FIGHT = 14
const RAIL = { gateCount: 18, spacing: 1.55, x: 4.9, halfWidth: 1.05 } as const
const POD_LANE_X = 3.7

// ---------- The imagined player ----------

const START_COUNT = 5
const RANKS_PER_LEVEL = 0.62
const SHARE_LOST_PER_FIGHT = 0.12
const WEAPON_GAIN = 1.4

const findExpectedRank = (level: number): number => (level - 1) * RANKS_PER_LEVEL

const findExpectedBoost = (level: number): number => {
  const rank = findExpectedRank(level)
  return (1 + rank * 0.12) * (1 + rank * 0.07)
}

interface ImaginedSquad {
  count: number
  damagePerSecond: number
}

// Bolts fly straight, so a small squad hits only the jellies in front of it. The rest walk up to it.
const findShareOfRoadUnderFire = ({ count }: ImaginedSquad): number =>
  clamp((findFormationHalfWidth(count) + 1.5) / ROAD_HALF_WIDTH, 0, 1)

// ---------- The kinds of fights ----------

const FIGHTS = {
  horde: 'horde', rail: 'rail', podGuard: 'podGuard', runners: 'runners', boomers: 'boomers', brutes: 'brutes', columns: 'columns',
} as const
type FightId = (typeof FIGHTS)[keyof typeof FIGHTS]

// Every level brings one new thing, and opens with it once the player has warmed up
const FIRST_LEVEL_OF_FIGHT: Record<FightId, number> = {
  horde: 1, rail: 1, podGuard: 2, boomers: 3, brutes: 4, columns: 5, runners: 6,
}
const FIRST_LEVELS: Record<number, readonly FightId[]> = {
  1: ['horde', 'horde', 'rail'],
  2: ['horde', 'podGuard', 'horde', 'rail'],
  3: ['horde', 'podGuard', 'boomers', 'rail'],
  4: ['horde', 'podGuard', 'brutes', 'rail', 'boomers'],
}
const WEAPON_OF_LEVEL: Record<number, WeaponId> = { 2: 'gatling', 3: 'scatter', 4: 'rocket', 5: 'arc' }

const chooseFights = (level: number, random: () => number): readonly FightId[] => {
  if (FIRST_LEVELS[level]) return FIRST_LEVELS[level]
  const knownFights = Object.values(FIGHTS).filter((fight) => FIRST_LEVEL_OF_FIGHT[fight] <= level)
  const fightCount = Math.min(5, 4 + Math.floor(level / 7))
  const fights: FightId[] = [FIGHTS.horde, FIGHTS.podGuard]
  while (fights.length < fightCount) {
    const otherFights = knownFights.filter((fight) => !fights.slice(-2).includes(fight))
    fights.push(otherFights[Math.floor(random() * otherFights.length)])
  }
  return fights
}

// ---------- Placing things on the road ----------

interface Block {
  z: number
  fromX: number
  toX: number
  count: number
  // Which jelly stands at this place in the block
  chooseKind: () => EnemyKindId
}

// Fills a block of the road row by row and returns how deep it became
const placeBlock = (enemies: EnemyPlan[], random: () => number, { z, fromX, toX, count, chooseKind }: Block): number => {
  const columns = Math.max(1, Math.floor((toX - fromX) / ENEMY_SPACING))
  for (let place = 0; place < count; place++) {
    const row = Math.floor(place / columns)
    const isOddRow = row % 2 === 1
    const x = fromX + (place % columns + (isOddRow ? 0.75 : 0.25)) * ((toX - fromX) / columns)
    enemies.push({
      kind: chooseKind(),
      x: x + randomBetween(random, -0.16, 0.16),
      z: z + row * ENEMY_SPACING * 0.92 + randomBetween(random, -0.16, 0.16),
    })
  }
  return Math.ceil(count / columns) * ENEMY_SPACING * 0.92
}

interface GateRow {
  random: () => number
  level: number
  z: number
  rowIndex: number
  squad: ImaginedSquad
}

const createGateRow = ({ random, level, z, rowIndex, squad }: GateRow): GatePlan[] => {
  const secondsUnderFire = 2.4
  const createHalf = (parts: Pick<GatePlan, 'kind' | 'value'> & { growth: number }): Omit<GatePlan, 'x'> => ({
    kind: parts.kind,
    value: parts.value,
    z,
    halfWidth: ROAD_HALF_WIDTH / 2,
    damagePerPoint: parts.growth > 0 ? (squad.damagePerSecond * secondsUnderFire) / parts.growth : null,
    highestValue: parts.value + parts.growth * 2,
  })

  const offer = Math.max(3, Math.round(squad.count * randomBetween(random, 0.3, 0.46)))
  const recruits = createHalf({ kind: GATE_KINDS.recruits, value: offer, growth: Math.max(3, Math.round(squad.count * 0.28)) })
  const trap = createHalf({
    kind: GATE_KINDS.recruits, value: -Math.max(3, Math.round(offer * 1.4)), growth: Math.max(4, Math.round(offer * 1.7)),
  })
  const double = createHalf({ kind: GATE_KINDS.multiply, value: 2, growth: 0 })
  const fireRate = createHalf({ kind: GATE_KINDS.fireRate, value: 12, growth: 10 })
  const power = createHalf({ kind: GATE_KINDS.power, value: 15, growth: 12 })

  const isMiddleRow = rowIndex === 2
  const alternatives = level === 1 ? [trap] : [trap, trap, fireRate, power]
  const alternative = isMiddleRow ? trap : alternatives[Math.floor(random() * alternatives.length)]
  const main = isMiddleRow ? double : recruits
  const mainSide = random() < 0.5 ? -1 : 1
  const sideX = ROAD_HALF_WIDTH / 2
  return [{ ...main, x: sideX * mainSide }, { ...alternative, x: -sideX * mainSide }]
}

const createRail = (z: number, side: number, valuePerGate: number): GatePlan[] =>
  Array.from({ length: RAIL.gateCount }, (_, index) => ({
    kind: GATE_KINDS.recruits, x: RAIL.x * side, z: z + index * RAIL.spacing, halfWidth: RAIL.halfWidth,
    value: valuePerGate, damagePerPoint: null, highestValue: valuePerGate,
  }))

// How strong the horde is on the first levels, as a share of full strength
const BEGINNER_EASE: readonly number[] = [0.54, 0.76, 0.72, 0.9]
const LEVELS_WITH_GUIDING_COINS = 2

// The trail starts and ends at endX, with a bend between
const createCoinTrail = (random: () => number, z: number, endX = randomBetween(random, -3.6, 3.6)): CoinPlan[] => {
  const swing = randomBetween(random, -2.4, 2.4)
  return Array.from({ length: 7 }, (_, index) => ({
    x: clamp(endX + Math.sin((index / 6) * Math.PI) * swing, -4.6, 4.6),
    z: z + index * 1.7,
  }))
}

const choosePodReward = (random: () => number, level: number, podIndex: number, squad: ImaginedSquad): PodReward => {
  const weaponIds = (Object.keys(WEAPONS) as WeaponId[]).filter((weapon) => weapon !== 'blaster')
  const weapon = WEAPON_OF_LEVEL[level] ?? weaponIds[Math.floor(random() * weaponIds.length)]
  if (podIndex === 0) return { type: POD_REWARDS.weapon, weapon }
  return random() < 0.6
    ? { type: POD_REWARDS.drone }
    : { type: POD_REWARDS.recruits, count: Math.max(5, Math.round(squad.count * 0.4)) }
}

// ---------- The entry point ----------

export const createLevelPlan = (level: number): LevelPlan => {
  const random = createRandom(level * 7919)
  const expectedBoost = findExpectedBoost(level)
  const enemyHealth = expectedBoost * (1 + (level - 1) * 0.045)
  const beginnerEase = BEGINNER_EASE[level - 1] ?? 1
  const pressure = Math.min(1.4, 0.5 + level * 0.033) * beginnerEase
  const worldIndex = Math.floor((level - 1) / LEVELS_PER_WORLD) % Object.keys(BOSS_KINDS).length

  const gates: GatePlan[] = []
  const pods: PodPlan[] = []
  const enemies: EnemyPlan[] = []
  const coins: CoinPlan[] = []

  let expectedCount = START_COUNT + findExpectedRank(level)
  let weaponGain = 1
  let z = FIRST_GATE_Z

  const imagineSquad = (): ImaginedSquad => ({
    count: expectedCount,
    damagePerSecond: expectedCount * WEAPONS.blaster.fireRate * expectedBoost * weaponGain,
  })

  const placeFight = (fight: FightId, squad: ImaginedSquad, levelProgress: number): number => {
    const secondsUnderFire = 6.5
    // Losing in the first seconds teaches nothing, so every level starts easy and ends hard
    const fightPressure = pressure * lerp(0.5, 1.15, levelProgress)
    const healthBudget = squad.damagePerSecond * findShareOfRoadUnderFire(squad) * secondsUnderFire * fightPressure
    const countJellies = (budgetShare: number): number =>
      Math.round(clamp((healthBudget * budgetShare) / enemyHealth, FEWEST_ENEMIES_PER_FIGHT, MOST_ENEMIES_PER_FIGHT))
    const runnerShare = level < 2 ? 0 : 0.12
    const chooseJelly = (): EnemyKindId => (random() < runnerShare ? 'runner' : 'gloop')
    const wholeRoad = { fromX: -ROAD_HALF_WIDTH + 0.5, toX: ROAD_HALF_WIDTH - 0.5 }
    const side = random() < 0.5 ? -1 : 1
    const lanesBesideSide = side > 0
      ? { fromX: wholeRoad.fromX, toX: 2.6 }
      : { fromX: -2.6, toX: wholeRoad.toX }

    if (fight === FIGHTS.rail) {
      gates.push(...createRail(z, side, Math.max(1, Math.round((expectedCount * 0.6) / RAIL.gateCount))))
      const depth = placeBlock(enemies, random, { z: z + 10, ...lanesBesideSide, count: countJellies(0.85), chooseKind: chooseJelly })
      expectedCount *= 1.35
      return Math.max(depth + 10, RAIL.gateCount * RAIL.spacing)
    }

    if (fight === FIGHTS.podGuard) {
      const podZ = z + 7
      pods.push({
        x: POD_LANE_X * side, z: podZ, health: Math.round(squad.damagePerSecond * 2.1),
        reward: choosePodReward(random, level, pods.length, squad),
      })
      if (pods.length === 1) weaponGain = WEAPON_GAIN
      return 14 + placeBlock(enemies, random, { z: z + 14, ...wholeRoad, count: countJellies(0.6), chooseKind: chooseJelly })
    }

    if (fight === FIGHTS.boomers) {
      const chooseKind = (): EnemyKindId => (random() < 0.045 ? 'boomer' : chooseJelly())
      return placeBlock(enemies, random, { z, ...wholeRoad, count: countJellies(1.45), chooseKind })
    }

    if (fight === FIGHTS.brutes) {
      const healthOfBrute = enemyHealth * ENEMY_KINDS.brute.healthShare
      const bruteCount = Math.round(clamp((healthBudget * 0.5) / healthOfBrute, 1, 8))
      for (let brute = 0; brute < bruteCount; brute++) {
        const lane = (brute + 0.5) / bruteCount
        enemies.push({ kind: 'brute', x: (lane * 2 - 1) * 4.4, z: z + 3 + (brute % 2) * 3.5 })
      }
      return 9 + placeBlock(enemies, random, { z: z + 9, ...wholeRoad, count: countJellies(0.5), chooseKind: chooseJelly })
    }

    if (fight === FIGHTS.columns) {
      const count = countJellies(0.5)
      placeBlock(enemies, random, { z, fromX: wholeRoad.fromX, toX: -2, count, chooseKind: chooseJelly })
      return placeBlock(enemies, random, { z: z + 9, fromX: 2, toX: wholeRoad.toX, count, chooseKind: chooseJelly }) + 9
    }

    if (fight === FIGHTS.runners) {
      return placeBlock(enemies, random, { z: z + 12, ...wholeRoad, count: countJellies(0.75), chooseKind: () => 'runner' }) + 12
    }

    return placeBlock(enemies, random, { z, ...wholeRoad, count: countJellies(1), chooseKind: chooseJelly })
  }

  const fights = chooseFights(level, random)
  fights.forEach((fight, rowIndex) => {
    const gateRow = createGateRow({ random, level, z, rowIndex, squad: imagineSquad() })
    gates.push(...gateRow)
    // Newcomers follow the coins to a good gate. Later the coins tempt them to the wrong side.
    const goodGate = gateRow.find(({ value }) => value > 0)
    coins.push(...createCoinTrail(random, z - 12, level <= LEVELS_WITH_GUIDING_COINS ? goodGate?.x : undefined))
    expectedCount *= rowIndex === 2 ? 2 : 1.5
    z += GATE_TO_FIGHT_METRES
    z += placeFight(fight, imagineSquad(), rowIndex / (fights.length - 1))
    expectedCount *= 1 - SHARE_LOST_PER_FIGHT
    z += FIGHT_TO_GATE_METRES
  })
  coins.push(...createCoinTrail(random, z))

  const bounty = Math.round(75 * 1.15 ** (level - 1))
  return {
    level,
    worldIndex,
    length: z + LAST_FIGHT_TO_BOSS_METRES,
    gates,
    pods,
    enemies,
    coins,
    enemyHealth,
    boss: {
      kind: Object.values(BOSS_KINDS)[worldIndex],
      health: Math.round(imagineSquad().damagePerSecond * Math.min(13, 9 + level * 0.3) * beginnerEase),
      minionsPerCall: Math.min(40, 8 + level * 2),
    },
    bounty,
    coinValue: Math.max(1, Math.round((bounty * 0.4) / coins.length)),
  }
}
