import type { Battle, BattleEvent } from '../battle/battle-state.ts'
import { BATTLE_EVENTS, BATTLE_PHASES, isOverdriveOn } from '../battle/battle-state.ts'
import { COMBO_MILESTONES } from '../battle/horde.ts'
import { describeReward } from '../render/road-objects.ts'
import { WORLDS } from '../render/worlds.ts'
import { findElement } from './page.ts'

const COMBO_PRAISE = ['Juicy!', 'Splat fest!', 'Jelly storm!', 'Unstoppable!', 'Goopocalypse!', 'Legendary!', 'Is this legal?', 'Last surviver!'] as const
const SMALLEST_COMBO_SHOWN = 10
const HINT_SECONDS = 4.5

export interface Hud {
  startBattle: (battle: Battle) => void
  playEvents: (battle: Battle) => void
  show: (battle: Battle, frameSeconds: number) => void
}

export const createHud = (onOverdrive: () => void): Hud => {
  const elements = {
    level: findElement('march-level'), marchFill: findElement('march-fill'), marchBoss: findElement('march-boss'),
    bossBar: findElement('boss-bar'), bossName: findElement('boss-name'), bossFill: findElement('boss-fill'), bossLost: findElement('boss-lost'),
    purse: findElement('purse-value'), combo: findElement('combo'), comboValue: findElement('combo-value'), callOuts: findElement('call-outs'),
    hint: findElement('hint'), overdriveButton: findElement('overdrive-button'), hurtLight: findElement('hurt-light'),
  }
  const isTouch = matchMedia('(pointer: coarse)').matches
  const shownHints = new Set<string>()
  let hintSecondsLeft = 0
  let hurt = 0
  const lastTexts = new Map<HTMLElement, string>()
  const lastScales = new Map<HTMLElement, number>()

  // The page is only touched when a value really changed: this runs every frame
  const setText = (element: HTMLElement, text: string): void => {
    if (lastTexts.get(element) === text) return
    lastTexts.set(element, text)
    element.textContent = text
  }
  const setFill = (element: HTMLElement, share: number): void => {
    const rounded = Math.round(Math.min(1, Math.max(0, share)) * 300) / 300
    if (lastScales.get(element) === rounded) return
    lastScales.set(element, rounded)
    element.style.transform = `scaleX(${rounded})`
  }

  const callOut = (words: string): void => {
    const element = document.createElement('div')
    element.className = 'call-out'
    element.textContent = words
    element.addEventListener('animationend', () => element.remove())
    elements.callOuts.replaceChildren(element)
  }

  const showHint = (words: string): void => {
    if (shownHints.has(words)) return
    shownHints.add(words)
    elements.hint.textContent = words
    elements.hint.classList.add('is-shown')
    hintSecondsLeft = HINT_SECONDS
  }

  // Each thing is explained the first time it is about to matter
  const showNextHint = ({ plan, squad, gates, pods, overdriveCharge }: Battle): void => {
    const isNear = (z: number, metres: number): boolean => z > squad.z && z < squad.z + metres
    if (plan.level > 3 || hintSecondsLeft > 0) return
    if (squad.z < 12 && plan.level === 1) showHint(isTouch ? 'Drag to move your squad' : 'Move the mouse to steer your squad')
    else if (gates.some(({ value, z }) => value < 0 && isNear(z, 28))) showHint('Red gates shrink your squad. Shoot them until they turn blue')
    else if (gates.some(({ halfWidth, z }) => halfWidth < 2 && isNear(z, 30))) showHint('Walk through the small gates to grow, but watch the horde')
    else if (pods.some(({ z }) => isNear(z, 34))) showHint('Break the pod before it reaches you')
    else if (overdriveCharge >= 1) showHint(isTouch ? 'Tap the bolt for overdrive' : 'Press Space for overdrive')
  }

  const playEvent = (event: BattleEvent, { plan }: Battle): void => {
    if (event.type === BATTLE_EVENTS.comboReached) callOut(COMBO_PRAISE[COMBO_MILESTONES.indexOf(event.count)] ?? COMBO_PRAISE[0])
    if (event.type === BATTLE_EVENTS.overdriveStarted) callOut('Overdrive!')
    if (event.type === BATTLE_EVENTS.podBroken) callOut(`${describeReward(event.reward)}!`)
    if (event.type === BATTLE_EVENTS.bodyLost) hurt = Math.min(1, hurt + 0.12)
    if (event.type === BATTLE_EVENTS.bossArrived) {
      callOut(WORLDS[plan.worldIndex].boss.name)
      if (plan.level === 1) showHint('Get off the red ground before it lands')
    }
  }

  elements.overdriveButton.addEventListener('click', onOverdrive)

  return {
    startBattle: ({ plan }) => {
      const { boss } = WORLDS[plan.worldIndex]
      setText(elements.level, `Level ${plan.level}`)
      setText(elements.marchBoss, boss.name)
      setText(elements.bossName, boss.name)
      elements.callOuts.replaceChildren()
      elements.hint.classList.remove('is-shown')
      hintSecondsLeft = 0
      hurt = 0
    },

    playEvents: (battle) => battle.events.forEach((event) => playEvent(event, battle)),

    show: (battle, frameSeconds) => {
      const { squad, plan, boss, phase, combo, overdriveCharge, overdriveSecondsLeft, perks } = battle
      setText(elements.purse, String(Math.floor(battle.coinsEarned)))
      setFill(elements.marchFill, squad.z / (plan.length - 26))
      elements.bossBar.classList.toggle('is-shown', phase === BATTLE_PHASES.boss)
      setFill(elements.bossFill, boss.health / plan.boss.health)
      setFill(elements.bossLost, boss.health / plan.boss.health)
      if (combo >= SMALLEST_COMBO_SHOWN) setText(elements.comboValue, String(combo))
      elements.combo.classList.toggle('is-shown', combo >= SMALLEST_COMBO_SHOWN)

      const isOn = isOverdriveOn(battle)
      const charge = isOn ? overdriveSecondsLeft / perks.overdriveSeconds : overdriveCharge
      const roundedCharge = charge.toFixed(2)
      if (elements.overdriveButton.style.getPropertyValue('--charge') !== roundedCharge) {
        elements.overdriveButton.style.setProperty('--charge', roundedCharge)
      }
      elements.overdriveButton.classList.toggle('is-ready', overdriveCharge >= 1)
      document.body.dataset.overdrive = isOn ? 'on' : 'off'

      hurt = Math.max(0, hurt - frameSeconds * 1.8)
      elements.hurtLight.style.opacity = hurt.toFixed(2)
      hintSecondsLeft -= frameSeconds
      if (hintSecondsLeft <= 0) elements.hint.classList.remove('is-shown')
      showNextHint(battle)
    },
  }
}
