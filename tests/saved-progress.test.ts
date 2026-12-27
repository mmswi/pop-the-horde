import { describe, expect, test } from 'bun:test'
import { parseProgress } from '../src/camp/saved-progress.ts'

const FIRST_VISIT = {
  level: 1, coins: 0, lossesInARow: 0, ranks: { recruits: 0, power: 0, fireRate: 0, overdrive: 0, greed: 0 },
}

describe('saved progress', () => {
  test('comes back as it was saved', () => {
    const progress = { level: 7, coins: 340, lossesInARow: 2, ranks: { recruits: 3, power: 4, fireRate: 1, overdrive: 0, greed: 2 } }

    expect(parseProgress(JSON.stringify(progress))).toEqual(progress)
  })

  test('starts over when nothing was saved or the text is broken', () => {
    expect(parseProgress(null)).toEqual(FIRST_VISIT)
    expect(parseProgress('{oops')).toEqual(FIRST_VISIT)
    expect(parseProgress('null')).toEqual(FIRST_VISIT)
  })

  test('replaces only the values that make no sense', () => {
    expect(parseProgress('{"level":4,"coins":-20,"ranks":{"power":"many","greed":2}}')).toEqual({
      ...FIRST_VISIT, level: 4, ranks: { ...FIRST_VISIT.ranks, greed: 2 },
    })
  })
})
