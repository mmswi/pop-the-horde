import { createLevelPlan } from '../battle/level-generator.ts'
import type { Progress } from './saved-progress.ts'
import type { Wallet } from './workshop.ts'
import { buyCheapestUpgrades, NO_UPGRADES } from './workshop.ts'

// For opening one level directly: as strong as a player who won every level before it once and
// spent the coins, because the level is sized for that squad
export const createPracticeProgress = (level: number): Progress => {
  const bountiesOfLevelsBefore = Array.from({ length: level - 1 }, (_, index) => createLevelPlan(index + 1).bounty)
  const wallet = bountiesOfLevelsBefore.reduce<Wallet>(
    ({ coins, ranks }, bounty) => buyCheapestUpgrades({ coins: coins + bounty, ranks }),
    { coins: 0, ranks: NO_UPGRADES },
  )
  return { ...wallet, level, lossesInARow: 0 }
}
