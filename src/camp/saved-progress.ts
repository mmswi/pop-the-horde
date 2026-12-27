import type { UpgradeRanks, Wallet } from './workshop.ts'
import { UPGRADES } from './workshop.ts'

const STORAGE_KEY = 'pop-the-horde.progress'

export interface Progress extends Wallet {
  level: number
  lossesInARow: number
}

const readCount = (saved: object, key: string): number => {
  const value: unknown = Reflect.get(saved, key)
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0
}

// Whatever is missing or broken in the text starts from the beginning instead of breaking the game
export const parseProgress = (savedText: string | null): Progress => {
  let saved: object = {}
  try {
    const parsed: unknown = JSON.parse(savedText ?? '{}')
    if (typeof parsed === 'object' && parsed !== null) saved = parsed
  } catch {
    // Not our text: treated like a first visit
  }
  const savedRanks: unknown = Reflect.get(saved, 'ranks')
  const ranks = typeof savedRanks === 'object' && savedRanks !== null ? savedRanks : {}
  return {
    level: Math.max(1, readCount(saved, 'level')),
    coins: readCount(saved, 'coins'),
    lossesInARow: readCount(saved, 'lossesInARow'),
    ranks: Object.fromEntries(UPGRADES.map(({ id }) => [id, readCount(ranks, id)])) as UpgradeRanks,
  }
}

// Private windows and embedded pages may refuse storage. The game then forgets when it is closed.
export const readProgress = (): Progress => {
  try {
    return parseProgress(localStorage.getItem(STORAGE_KEY))
  } catch {
    return parseProgress(null)
  }
}

export const saveProgress = (progress: Progress): void => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress))
  } catch {
    // Nothing to do: see readProgress
  }
}
