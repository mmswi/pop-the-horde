// What coins buy between battles.
import type { SquadPerks } from '../battle/battle-state.ts'

export const UPGRADES = [
  { id: 'recruits', label: 'Recruits', gain: '+1 at the start', firstPrice: 40, priceGrowth: 1.3 },
  { id: 'power', label: 'Power', gain: '+12% damage', firstPrice: 35, priceGrowth: 1.26 },
  { id: 'fireRate', label: 'Trigger', gain: '+7% fire rate', firstPrice: 45, priceGrowth: 1.29 },
  { id: 'overdrive', label: 'Overdrive', gain: '+0.5 seconds', firstPrice: 60, priceGrowth: 1.4 },
  { id: 'greed', label: 'Greed', gain: '+10% coins', firstPrice: 50, priceGrowth: 1.35 },
] as const

export type UpgradeId = (typeof UPGRADES)[number]['id']
export type UpgradeRanks = Record<UpgradeId, number>

export interface Wallet {
  coins: number
  ranks: UpgradeRanks
}

export const NO_UPGRADES: UpgradeRanks = { recruits: 0, power: 0, fireRate: 0, overdrive: 0, greed: 0 }

const START_COUNT = 5
const OVERDRIVE_SECONDS = 4.5
const REINFORCEMENTS_PER_LOSS = 2
const MOST_REINFORCEMENTS = 10

// Losing the same level again and again sends help, so nobody stays stuck on it
export const findReinforcements = (lossesInARow: number): number =>
  Math.min(MOST_REINFORCEMENTS, lossesInARow * REINFORCEMENTS_PER_LOSS)

export const findPerks = (
  { recruits, power, fireRate, overdrive, greed }: UpgradeRanks, lossesInARow = 0,
): SquadPerks => ({
  startCount: START_COUNT + recruits + findReinforcements(lossesInARow),
  power: 1 + power * 0.12,
  fireRate: 1 + fireRate * 0.07,
  coinGain: 1 + greed * 0.1,
  overdriveSeconds: OVERDRIVE_SECONDS + overdrive * 0.5,
})

export const findUpgradePrice = (upgradeId: UpgradeId, rank: number): number => {
  const { firstPrice, priceGrowth } = UPGRADES.find(({ id }) => id === upgradeId)!
  return Math.round(firstPrice * priceGrowth ** rank)
}

export const buyUpgrade = ({ coins, ranks }: Wallet, upgradeId: UpgradeId): Wallet => {
  const price = findUpgradePrice(upgradeId, ranks[upgradeId])
  if (price > coins) return { coins, ranks }
  return { coins: coins - price, ranks: { ...ranks, [upgradeId]: ranks[upgradeId] + 1 } }
}

export const buyCheapestUpgrades = (wallet: Wallet): Wallet => {
  const [cheapest] = UPGRADES
    .map(({ id }) => ({ id, price: findUpgradePrice(id, wallet.ranks[id]) }))
    .sort((left, right) => left.price - right.price)
  return cheapest.price > wallet.coins ? wallet : buyCheapestUpgrades(buyUpgrade(wallet, cheapest.id))
}
