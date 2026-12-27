import { describe, expect, test } from 'bun:test'
import { buyUpgrade, findPerks, findUpgradePrice, UPGRADES } from '../src/camp/workshop.ts'

const NOTHING_BOUGHT = { recruits: 0, power: 0, fireRate: 0, overdrive: 0, greed: 0 }

describe('workshop', () => {
  test('an upgrade costs coins and makes the squad stronger', () => {
    const price = findUpgradePrice('recruits', 0)
    const wallet = buyUpgrade({ coins: price + 3, ranks: NOTHING_BOUGHT }, 'recruits')

    expect(wallet.coins).toBe(3)
    expect(findPerks(wallet.ranks).startCount).toBeGreaterThan(findPerks(NOTHING_BOUGHT).startCount)
  })

  test('refuses what the player cannot pay for', () => {
    const wallet = { coins: findUpgradePrice('power', 0) - 1, ranks: NOTHING_BOUGHT }

    expect(buyUpgrade(wallet, 'power')).toEqual(wallet)
  })

  test('every rank costs more than the one before', () => {
    for (const { id } of UPGRADES) {
      expect(findUpgradePrice(id, 5)).toBeGreaterThan(findUpgradePrice(id, 4))
    }
  })

  test('every upgrade changes something in battle', () => {
    for (const { id } of UPGRADES) {
      expect(findPerks({ ...NOTHING_BOUGHT, [id]: 1 })).not.toEqual(findPerks(NOTHING_BOUGHT))
    }
  })
})
