// The screen between battles: how the last one went, what coins buy, and one big button.
import type { Battle } from '../battle/battle-state.ts'
import { BATTLE_PHASES } from '../battle/battle-state.ts'
import { createLevelPlan } from '../battle/level-generator.ts'
import type { Progress } from '../camp/saved-progress.ts'
import type { UpgradeId } from '../camp/workshop.ts'
import { findReinforcements, findUpgradePrice, UPGRADES } from '../camp/workshop.ts'
import { WORLDS } from '../render/worlds.ts'
import { findElement, replayAnimation } from './page.ts'

interface CampView {
  progress: Progress
  // Null before the first battle of a visit
  lastBattle: Battle | null
}

export interface CampScreen {
  show: (view: CampView) => void
  // After a purchase or a refused one
  updateWorkshop: (progress: Progress, pressedUpgrade: UpgradeId, isBought: boolean) => void
}

interface CampActions {
  onPlay: () => void
  onBuy: (upgradeId: UpgradeId) => void
}

const describeNumbers = ({ squad, bestCombo, kills, phase, coinsEarned }: Battle): readonly (readonly [string, string])[] => [
  ['coins', `+${Math.floor(coinsEarned)}`],
  ['popped', String(kills)],
  phase === BATTLE_PHASES.won ? ['astronauts home', String(squad.count)] : ['best combo', String(bestCombo)],
]

export const createCampScreen = ({ onPlay, onBuy }: CampActions): CampScreen => {
  const elements = {
    place: findElement('camp-place'), title: findElement('camp-title'), story: findElement('camp-story'), numbers: findElement('camp-numbers'),
    playButton: findElement('play-button'), shareButton: findElement('share-button'), help: findElement('camp-help'),
    workshop: findElement('workshop'), coins: findElement('workshop-coins'), upgrades: findElement('upgrades'),
  }
  let shareText = ''

  const upgradeButtons = new Map(
    UPGRADES.map(({ id, label, gain }) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'upgrade'
      const name = document.createElement('strong')
      name.textContent = label
      const effect = document.createElement('small')
      effect.textContent = gain
      const price = document.createElement('span')
      price.className = 'upgrade-price'
      const coin = document.createElement('i')
      coin.className = 'coin'
      const amount = document.createElement('span')
      price.append(coin, ' ', amount)
      button.append(name, effect, price)
      button.addEventListener('click', () => onBuy(id))
      return [id, { button, amount }]
    }),
  )
  elements.upgrades.append(...[...upgradeButtons.values()].map(({ button }) => button))
  elements.playButton.addEventListener('click', onPlay)

  elements.shareButton.addEventListener('click', async () => {
    const message = { title: 'Pop the Horde', text: shareText, url: location.origin + location.pathname }
    try {
      if (navigator.share) {
        await navigator.share(message)
        return
      }
      await navigator.clipboard.writeText(`${message.text} ${message.url}`)
      elements.shareButton.textContent = 'Copied, now paste it to a friend'
    } catch {
      // The player closed the share sheet, or the browser refused: nothing was sent
    }
  })

  const showPrices = ({ coins, ranks }: Progress): void => {
    elements.coins.textContent = String(coins)
    for (const [id, { button, amount }] of upgradeButtons) {
      const price = findUpgradePrice(id, ranks[id])
      amount.textContent = String(price)
      button.classList.toggle('is-affordable', price <= coins)
    }
  }

  const showFirstVisit = ({ level }: Progress): void => {
    delete document.body.dataset.result
    elements.title.textContent = 'Pop the Horde'
    elements.story.textContent = 'Steer the squad. Pick your gates. Pop the horde.'
    elements.playButton.textContent = level === 1 ? 'Play' : `Play level ${level}`
  }

  const showResult = (battle: Battle, { level, lossesInARow }: Progress): void => {
    const { squad, plan, phase, bestCombo } = battle
    const { boss } = WORLDS[plan.worldIndex]
    const hasWon = phase === BATTLE_PHASES.won
    document.body.dataset.result = hasWon ? 'won' : 'lost'
    if (hasWon) {
      elements.title.textContent = `${boss.name} is goo!`
      const nextWorld = WORLDS[createLevelPlan(level).worldIndex]
      const isNewWorld = nextWorld !== WORLDS[plan.worldIndex]
      elements.story.textContent = isNewWorld ? `The road goes on to ${nextWorld.name}.` : 'They are sending more. Bigger ones.'
      elements.playButton.textContent = `Next: level ${level}`
      shareText = `I popped ${battle.kills} jellies and beat ${boss.name} on level ${plan.level} of Pop the Horde. Your turn:`
      return
    }
    const share = Math.min(99, Math.floor((squad.z / (plan.length - 26)) * 100))
    const reachedBoss = share >= 99
    elements.title.textContent = 'Overrun!'
    elements.story.textContent = [
      reachedBoss
        ? `${boss.name} had ${Math.ceil((battle.boss.health / plan.boss.health) * 100)}% health left. So close.`
        : `You made it ${share}% of the way to ${boss.name}.`,
      `Reinforcements: +${findReinforcements(lossesInARow)} astronauts next time.`,
    ].join(' ')
    elements.playButton.textContent = `Retry level ${level}`
    shareText = `I made a ${bestCombo} combo on level ${plan.level} of Pop the Horde, then got buried in jelly. Can you do better?`
  }

  return {
    show: ({ progress, lastBattle }) => {
      const world = WORLDS[(lastBattle?.plan ?? createLevelPlan(progress.level)).worldIndex]
      elements.place.textContent = lastBattle ? `Level ${lastBattle.plan.level}, ${world.name}` : world.name
      if (lastBattle) showResult(lastBattle, progress)
      else showFirstVisit(progress)

      elements.numbers.replaceChildren(
        ...(lastBattle ? describeNumbers(lastBattle) : []).map(([name, value]) => {
          const pair = document.createElement('div')
          const term = document.createElement('dt')
          term.textContent = name
          const number = document.createElement('dd')
          number.textContent = value
          pair.append(term, number)
          return pair
        }),
      )
      const isTouch = matchMedia('(pointer: coarse)').matches
      elements.help.textContent = isTouch ? 'Drag to steer. Tap the bolt for overdrive.' : 'Mouse or ← → to steer. Space for overdrive.'
      elements.shareButton.textContent = 'Challenge a friend'
      const isFirstTime = progress.level === 1 && progress.coins === 0 && !lastBattle
      elements.workshop.classList.toggle('is-hidden', isFirstTime)
      showPrices(progress)
    },

    updateWorkshop: (progress, pressedUpgrade, isBought) => {
      showPrices(progress)
      replayAnimation(upgradeButtons.get(pressedUpgrade)!.button, isBought ? 'is-bought' : 'is-refused')
    },
  }
}
