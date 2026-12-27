import { describe, expect, test } from 'bun:test'
import { createLevelPlan } from '../src/battle/level-generator.ts'
import { GATE_KINDS, POD_REWARDS } from '../src/battle/level-plan.ts'
import { ROAD_HALF_WIDTH } from '../src/battle/road.ts'

const LEVELS = Array.from({ length: 40 }, (_, index) => index + 1)

describe('level generator', () => {
  test('builds the same level every time, so a lost level can be learned', () => {
    expect(createLevelPlan(7)).toEqual(createLevelPlan(7))
    expect(createLevelPlan(7)).not.toEqual(createLevelPlan(8))
  })

  test('starts gently: a good first gate and no enemy for the first twenty metres', () => {
    for (const level of LEVELS) {
      const { gates, enemies } = createLevelPlan(level)
      const firstRow = gates.filter(({ z }) => z === Math.min(...gates.map((gate) => gate.z)))

      expect(firstRow.some(({ kind, value }) => kind === GATE_KINDS.recruits && value > 0)).toBe(true)
      expect(Math.min(...enemies.map(({ z }) => z))).toBeGreaterThan(20)
    }
  })

  test('never offers a row of gates where every choice is bad', () => {
    for (const level of LEVELS) {
      const { gates } = createLevelPlan(level)
      for (const { z } of gates) {
        expect(gates.filter((gate) => gate.z === z).some(({ value }) => value > 0)).toBe(true)
      }
    }
  })

  test('keeps everything on the road and in front of the boss', () => {
    for (const level of LEVELS) {
      const { gates, pods, enemies, coins, length } = createLevelPlan(level)
      for (const { x, z } of [...gates, ...pods, ...enemies, ...coins]) {
        expect(Math.abs(x)).toBeLessThan(ROAD_HALF_WIDTH)
        expect(z).toBeLessThan(length)
      }
    }
  })

  test('teaches one thing at a time', () => {
    const [first, second] = [createLevelPlan(1), createLevelPlan(2)]

    expect(first.pods).toHaveLength(0)
    expect(new Set(first.enemies.map(({ kind }) => kind))).toEqual(new Set(['gloop']))
    expect(second.pods.some(({ reward }) => reward.type === POD_REWARDS.weapon)).toBe(true)
  })

  test('sends more jellies later, but never more than a phone can draw', () => {
    const countEnemies = (level: number) => createLevelPlan(level).enemies.length

    expect(countEnemies(10)).toBeGreaterThan(countEnemies(1) * 2)
    for (const level of LEVELS) {
      const { enemies } = createLevelPlan(level)
      const mostInSight = Math.max(
        ...enemies.map(({ z }) => enemies.filter((other) => other.z >= z && other.z < z + 80).length),
      )
      expect(mostInSight).toBeLessThan(900)
    }
  })
})
