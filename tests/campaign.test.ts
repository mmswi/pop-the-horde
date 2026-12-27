import { describe, expect, test } from 'bun:test'
import { findAutopilotOrders } from '../src/battle/autopilot.ts'
import type { Battle, SquadPerks } from '../src/battle/battle-state.ts'
import { isBattleOver } from '../src/battle/battle-state.ts'
import type { PlayerOrders } from '../src/battle/battle.ts'
import { createBattle, stepBattle } from '../src/battle/battle.ts'
import { createLevelPlan } from '../src/battle/level-generator.ts'
import type { Wallet } from '../src/camp/workshop.ts'
import { buyCheapestUpgrades, findPerks, NO_UPGRADES } from '../src/camp/workshop.ts'

const STEP_SECONDS = 1 / 60
// Slower than a careful player, faster than a distracted one
const REACTION_SECONDS = 0.4
const LONGEST_BATTLE_SECONDS = 240

const findIdleOrders = (): PlayerOrders => ({ moveTo: 0, isOverdrivePressed: false })

const fight = (
  level: number, perks: SquadPerks, seed: number, findOrders: (battle: Battle) => PlayerOrders = findAutopilotOrders,
): Battle => {
  const battle = createBattle({ plan: createLevelPlan(level), perks, seed })
  let orders = findIdleOrders()
  let nextDecision = 0
  while (!isBattleOver(battle) && battle.seconds < LONGEST_BATTLE_SECONDS) {
    if (battle.seconds >= nextDecision) {
      orders = findOrders(battle)
      nextDecision = battle.seconds + REACTION_SECONDS
    }
    stepBattle(battle, orders, STEP_SECONDS)
    battle.events.length = 0
  }
  return battle
}

interface LevelRecord {
  attempts: number
  secondsToWin: number
}

const playCampaign = (levelCount: number): LevelRecord[] => {
  let wallet: Wallet = { coins: 0, ranks: NO_UPGRADES }
  return Array.from({ length: levelCount }, (_, index) => {
    for (let attempts = 1; attempts <= 15; attempts++) {
      const battle = fight(index + 1, findPerks(wallet.ranks, attempts - 1), attempts)
      wallet = buyCheapestUpgrades({ ...wallet, coins: wallet.coins + Math.floor(battle.coinsEarned) })
      if (battle.phase === 'won') return { attempts, secondsToWin: battle.seconds }
    }
    return { attempts: Infinity, secondsToWin: Infinity }
  })
}

describe('campaign', () => {
  const records = playCampaign(25)

  test('the first levels are won at the first try', () => {
    expect(records.slice(0, 3).map(({ attempts }) => attempts)).toEqual([1, 1, 1])
  })

  test('no level is a wall', () => {
    expect(Math.max(...records.map(({ attempts }) => attempts))).toBeLessThanOrEqual(6)
  })

  test('a level lasts between half a minute and two and a half', () => {
    for (const { secondsToWin } of records) {
      expect(secondsToWin).toBeGreaterThan(30)
      expect(secondsToWin).toBeLessThan(150)
    }
  })

  test('standing still does not win', () => {
    expect(fight(3, findPerks(NO_UPGRADES), 1, findIdleOrders).phase).toBe('lost')
  })
})
