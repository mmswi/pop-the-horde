import { describe, expect, test } from 'bun:test'
import type { Battle } from '../src/battle/battle-state.ts'
import { BATTLE_EVENTS } from '../src/battle/battle-state.ts'
import { createBattle, stepBattle } from '../src/battle/battle.ts'
import type { GatePlan, LevelPlan } from '../src/battle/level-plan.ts'
import { BOSS_KINDS, GATE_KINDS, POD_REWARDS } from '../src/battle/level-plan.ts'

const STEP_SECONDS = 1 / 60

const createPlan = (parts: Partial<LevelPlan>): LevelPlan => ({
  level: 1,
  worldIndex: 0,
  length: 1000,
  gates: [],
  pods: [],
  enemies: [],
  coins: [],
  enemyHealth: 1,
  boss: { kind: BOSS_KINDS.king, health: 200, minionsPerCall: 0 },
  bounty: 100,
  coinValue: 2,
  ...parts,
})

const createGate = (parts: Partial<GatePlan>): GatePlan => ({
  kind: GATE_KINDS.recruits, x: 3, z: 10, halfWidth: 3, value: 5, damagePerPoint: null, highestValue: 99, ...parts,
})

const TEN_ASTRONAUTS = { startCount: 10, power: 1, fireRate: 1, coinGain: 1, overdriveSeconds: 5 }

const startBattle = (parts: Partial<LevelPlan>, perks = TEN_ASTRONAUTS): Battle =>
  createBattle({ plan: createPlan(parts), perks, seed: 1 })

interface PlayOptions {
  seconds: number
  x?: number
  isOverdrivePressed?: boolean
}

const play = (battle: Battle, { seconds, x = 0, isOverdrivePressed = false }: PlayOptions): Battle => {
  for (let time = 0; time < seconds; time += STEP_SECONDS) {
    stepBattle(battle, { moveTo: x, isOverdrivePressed }, STEP_SECONDS)
  }
  return battle
}

// Plays step by step until something happens, and fails instead of hanging when it never does
const playUntil = (
  battle: Battle, hasHappened: () => boolean, findX: () => number = () => 0, longestSeconds = 60,
): Battle => {
  while (!hasHappened()) {
    if (battle.seconds > longestSeconds) throw new Error(`Nothing happened in ${longestSeconds} seconds`)
    play(battle, { seconds: STEP_SECONDS, x: findX() })
  }
  return battle
}

describe('gates', () => {
  const plusFiveOrMinusFour = [createGate({ x: 3, value: 5 }), createGate({ x: -3, value: -4 })]

  test('the side you walk through decides whether the squad grows or shrinks', () => {
    expect(play(startBattle({ gates: plusFiveOrMinusFour }), { seconds: 3, x: 3 }).squad.count).toBe(15)
    expect(play(startBattle({ gates: plusFiveOrMinusFour }), { seconds: 3, x: -3 }).squad.count).toBe(6)
  })

  test('nobody gets both gates of a pair by walking exactly between them', () => {
    const plusFiveTwice = [createGate({ x: 3, value: 5 }), createGate({ x: -3, value: 5 })]

    expect(play(startBattle({ gates: plusFiveTwice }), { seconds: 4, x: 0 }).squad.count).toBe(15)
  })

  test('a multiply gate doubles the squad', () => {
    const gates = [createGate({ kind: GATE_KINDS.multiply, x: 0, halfWidth: 6, value: 2 })]

    expect(play(startBattle({ gates }), { seconds: 3 }).squad.count).toBe(20)
  })

  test('shooting a red gate turns it into a good one, up to its limit', () => {
    const gates = [createGate({ x: 0, halfWidth: 6, z: 40, value: -10, damagePerPoint: 1, highestValue: 12 })]

    expect(play(startBattle({ gates }), { seconds: 8 }).squad.count).toBe(22)
  })

  test('losing the last astronaut at a gate loses the battle', () => {
    const gates = [createGate({ x: 0, halfWidth: 6, value: -30 })]

    expect(play(startBattle({ gates }), { seconds: 3 }).phase).toBe('lost')
  })
})

describe('horde', () => {
  const UNBREAKABLE = 1e6

  test('jellies in front of the squad are popped before they arrive', () => {
    const enemies = [-0.5, 0, 0.5].map((x) => ({ kind: 'gloop' as const, x, z: 45 }))
    const battle = play(startBattle({ enemies }), { seconds: 8 })

    expect(battle.kills).toBe(3)
    expect(battle.squad.count).toBe(10)
  })

  test('a jelly that reaches the squad takes one astronaut with it, a brute takes seven', () => {
    const countAfterMeeting = (kind: 'gloop' | 'brute') =>
      play(startBattle({ enemies: [{ kind, x: 0, z: 20 }], enemyHealth: UNBREAKABLE }), { seconds: 6 }).squad.count

    expect(countAfterMeeting('gloop')).toBe(9)
    expect(countAfterMeeting('brute')).toBe(3)
  })

  test('a boomer takes its neighbours with it', () => {
    const boomerAhead = { kind: 'boomer' as const, x: 0, z: 30 }
    const neighbours = [-2.4, 2.4].map((x) => ({ kind: 'gloop' as const, x, z: 30 }))
    const oneAstronaut = { ...TEN_ASTRONAUTS, startCount: 1 }
    const battle = startBattle({ enemies: [boomerAhead, ...neighbours] }, oneAstronaut)
    playUntil(battle, () => battle.kills > 0)

    expect(battle.kills).toBe(3)
  })

  test('popping fast builds a combo, a pause ends it', () => {
    const enemies = Array.from({ length: 30 }, (_, index) => ({
      kind: 'gloop' as const, x: (index % 5) * 0.5 - 1, z: 40 + Math.floor(index / 5),
    }))
    const battle = play(startBattle({ enemies }), { seconds: 12 })

    expect(battle.bestCombo).toBeGreaterThan(20)
    expect(battle.combo).toBe(0)
  })
})

describe('pods', () => {
  const pod = { x: 0, z: 40, health: 20, reward: { type: POD_REWARDS.weapon, weapon: 'gatling' as const } }

  test('breaking a pod arms the squad with what is inside', () => {
    expect(play(startBattle({ pods: [pod] }), { seconds: 7 }).squad.weapon).toBe('gatling')
  })

  test('the weapon you already hold gets stronger', () => {
    const pods = [pod, { ...pod, z: 80 }]
    const { squad } = play(startBattle({ pods }), { seconds: 14 })

    expect(squad.weaponRank).toBe(2)
  })

  test('a pod that is still whole crashes into the squad, unless you step aside', () => {
    const pods = [{ ...pod, health: 1e6 }]

    expect(play(startBattle({ pods }), { seconds: 8 }).squad.count).toBeLessThan(6)
    expect(play(startBattle({ pods }), { seconds: 8, x: 5 }).squad.count).toBe(10)
  })

  test('a drone hunts enemies the squad cannot reach', () => {
    const drone = { ...pod, x: -4, z: 20, health: 1, reward: { type: POD_REWARDS.drone } }
    const battle = startBattle({ pods: [drone], enemies: [{ kind: 'gloop', x: 5, z: 48 }] })
    play(battle, { seconds: 2.6, x: -4 })

    expect(battle.squad.drones).toBe(1)
    expect(play(battle, { seconds: 3, x: -4 }).kills).toBe(1)
  })
})

describe('coins', () => {
  test('are picked up only by a squad that walks over them', () => {
    const coins = [{ x: 4, z: 12 }, { x: 4, z: 14 }]

    expect(play(startBattle({ coins }), { seconds: 4, x: 4 }).coinsEarned).toBe(4)
    expect(play(startBattle({ coins }), { seconds: 4, x: -4 }).coinsEarned).toBe(0)
  })
})

describe('overdrive', () => {
  const enemies = Array.from({ length: 10 }, (_, index) => ({ kind: 'gloop' as const, x: 0, z: 40 + index }))

  test('is charged by popping enemies and starts only when the player asks', () => {
    const battle = play(startBattle({ enemies }), { seconds: 9 })
    expect(battle.overdriveCharge).toBe(1)
    expect(battle.overdriveSecondsLeft).toBe(0)

    play(battle, { seconds: STEP_SECONDS, isOverdrivePressed: true })
    expect(battle.overdriveSecondsLeft).toBeCloseTo(5, 1)
    expect(play(battle, { seconds: 5.1 }).overdriveSecondsLeft).toBe(0)
  })

  test('shields the squad while it lasts', () => {
    const wall = { kind: 'gloop' as const, x: 0, z: 75 }
    const battle = play(startBattle({ enemies: [...enemies, wall], enemyHealth: 1 }), { seconds: 7 })
    battle.enemies.push({ id: 999, kind: 'brute', x: 0, z: battle.squad.z + 6, health: 1e6, secondsSinceHit: 9 })
    play(battle, { seconds: 2, isOverdrivePressed: true })

    expect(battle.enemies).toHaveLength(0)
    expect(battle.squad.count).toBe(10)
  })
})

describe('boss', () => {
  test('stops the march, and beating it wins the level', () => {
    const battle = play(startBattle({ length: 60 }), { seconds: 6 })
    expect(battle.phase).toBe('boss')

    play(battle, { seconds: 20 })
    expect(battle.phase).toBe('won')
    expect(Math.round(battle.coinsEarned)).toBe(100)
  })

  test('beating it leaves no shots hanging in the air', () => {
    const battle = startBattle({ length: 40 })
    playUntil(battle, () => battle.phase === 'won')

    expect(battle.bolts).toEqual([])
    expect(battle.missiles).toEqual([])
  })

  test('warns before every blow, and stepping out of the marked ground saves the squad', () => {
    const boss = { kind: BOSS_KINDS.king, health: 1e6, minionsPerCall: 0 }
    const playUntilBlow = (isDodging: boolean): Battle => {
      const battle = startBattle({ length: 40, boss }, { ...TEN_ASTRONAUTS, startCount: 30 })
      const hasLanded = () => battle.events.some(({ type }) => type === BATTLE_EVENTS.hazardLanded)
      const findX = () => {
        const [hazard] = battle.hazards
        if (!isDodging || !hazard) return 0
        return hazard.x > 0 ? -5 : 5
      }
      return playUntil(battle, hasLanded, findX)
    }

    expect(playUntilBlow(true).squad.count).toBe(30)
    expect(playUntilBlow(false).squad.count).toBeLessThan(25)
  })

  test('walks over a squad that cannot beat it in time', () => {
    const boss = { kind: BOSS_KINDS.king, health: 1e6, minionsPerCall: 0 }

    expect(play(startBattle({ length: 30, boss }), { seconds: 60 }).phase).toBe('lost')
  })
})
