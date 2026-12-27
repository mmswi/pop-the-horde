// Ties one page together: which battle is on screen, who steers it, and what happens after it ends.
import { findAutopilotOrders } from './battle/autopilot.ts'
import type { Battle } from './battle/battle-state.ts'
import { BATTLE_EVENTS, BATTLE_PHASES, isBattleOver } from './battle/battle-state.ts'
import { createBattle, stepBattle } from './battle/battle.ts'
import { createLevelPlan } from './battle/level-generator.ts'
import { createPracticeProgress } from './camp/practice-progress.ts'
import type { Progress } from './camp/saved-progress.ts'
import { readProgress, saveProgress } from './camp/saved-progress.ts'
import type { UpgradeId } from './camp/workshop.ts'
import { buyUpgrade, findPerks } from './camp/workshop.ts'
import { startFrameLoop } from './frame-loop.ts'
import { approach } from './math/scalar.ts'
import { createPlayerInput } from './player-input.ts'
import { createGameRenderer } from './render/renderer.ts'
import { createSound } from './sound/sound.ts'
import { createCampScreen } from './ui/camp-screen.ts'
import { createHud } from './ui/hud.ts'
import type { PagePhase } from './ui/page.ts'
import { findElement, PAGE_PHASES } from './ui/page.ts'

const CURTAIN_MS = 260
// Time to enjoy the explosion, or to see what went wrong
const SECONDS_FROM_END_TO_CAMP = { won: 3.4, lost: 1.5 } as const
const SLOW_MOTION = { speed: 0.22, seconds: 1.1 } as const
const AUTOPILOT_REACTION_SECONDS = 0.18
const SHOWCASE_ASTRONAUTS = 44

interface GameOptions {
  canvas: HTMLCanvasElement
  sponsorLogo: HTMLImageElement
  displayFont: string
  // For looking at one level without earning it; progress is then neither read nor saved
  onlyLevel: number | null
  // The autopilot plays the battles, for recording videos
  isAutoplay: boolean
}

export const startGame = ({ canvas, sponsorLogo, displayFont, onlyLevel, isAutoplay }: GameOptions): void => {
  const renderer = createGameRenderer({ canvas, sponsorLogo, displayFont })
  const sound = createSound()
  const input = createPlayerInput({ surfaceElement: canvas, findMetresAcrossScreen: renderer.findMetresAcrossScreen })
  const hud = createHud(input.pressOverdrive)
  const curtain = findElement('curtain')
  const soundButton = findElement('sound-button')

  let progress: Progress = onlyLevel === null ? readProgress() : createPracticeProgress(onlyLevel)
  let phase: PagePhase = PAGE_PHASES.camp
  let battle: Battle
  let autopilotOrders = { moveTo: 0, isOverdrivePressed: false }
  let secondsToNextDecision = 0
  let secondsSinceEnd = 0
  let slowMotionSecondsLeft = 0
  let battleSpeed = 1
  let battleSecondsInFrame = 0
  let isCurtainMoving = false

  const setPhase = (nextPhase: PagePhase): void => {
    phase = nextPhase
    document.body.dataset.phase = nextPhase
  }

  const keep = (nextProgress: Progress): void => {
    progress = nextProgress
    if (onlyLevel === null) saveProgress(progress)
  }

  // ---------- Battles ----------

  const putOnScreen = (nextBattle: Battle): void => {
    battle = nextBattle
    secondsSinceEnd = 0
    slowMotionSecondsLeft = 0
    battleSpeed = 1
    renderer.startBattle(battle)
  }

  // Behind the title screen the autopilot shows what the game looks like when it goes well
  const startShowcase = (): void => {
    const perks = { ...findPerks(progress.ranks), startCount: SHOWCASE_ASTRONAUTS }
    putOnScreen(createBattle({ plan: createLevelPlan(progress.level), perks, seed: 1 }))
  }

  const startLevel = (): void => {
    const seed = Math.floor(Math.random() * 1e9)
    putOnScreen(createBattle({
      plan: createLevelPlan(progress.level), perks: findPerks(progress.ranks, progress.lossesInARow), seed,
    }))
    input.reset()
    hud.startBattle(battle)
    setPhase(PAGE_PHASES.playing)
  }

  const behindCurtain = (change: () => void): void => {
    if (isCurtainMoving) return
    isCurtainMoving = true
    curtain.classList.add('is-closed')
    setTimeout(() => {
      change()
      curtain.classList.remove('is-closed')
      isCurtainMoving = false
    }, CURTAIN_MS)
  }

  const finishLevel = (): void => {
    const hasWon = battle.phase === BATTLE_PHASES.won
    keep({
      ...progress,
      coins: progress.coins + Math.floor(battle.coinsEarned),
      level: hasWon ? progress.level + 1 : progress.level,
      lossesInARow: hasWon ? 0 : progress.lossesInARow + 1,
    })
    camp.show({ progress, lastBattle: battle })
    setPhase(PAGE_PHASES.camp)
    if (isAutoplay) setTimeout(() => behindCurtain(startLevel), 2500)
  }

  // ---------- Camp ----------

  const camp = createCampScreen({
    onPlay: () => {
      sound.unlock()
      behindCurtain(startLevel)
    },
    onBuy: (upgradeId: UpgradeId) => {
      sound.unlock()
      const { coins, ranks } = buyUpgrade(progress, upgradeId)
      const isBought = coins !== progress.coins
      keep({ ...progress, coins, ranks })
      camp.updateWorkshop(progress, upgradeId, isBought)
      if (isBought) sound.playPurchase()
      else sound.playRefusal()
    },
  })

  // ---------- Page ----------

  const pause = (): void => {
    if (phase === PAGE_PHASES.playing && !isAutoplay) setPhase(PAGE_PHASES.paused)
  }
  const resume = (): void => {
    if (phase === PAGE_PHASES.paused) setPhase(PAGE_PHASES.playing)
  }
  const showSoundState = (): void => {
    soundButton.textContent = sound.isOn() ? 'Sound on' : 'Sound off'
    soundButton.setAttribute('aria-pressed', String(sound.isOn()))
  }
  const toggleSound = (): void => {
    sound.unlock()
    sound.toggle()
    showSoundState()
  }

  findElement('pause-button').addEventListener('click', pause)
  findElement('resume-button').addEventListener('click', resume)
  soundButton.addEventListener('click', () => {
    toggleSound()
    // Or Space would press the button again instead of starting overdrive
    soundButton.blur()
  })
  window.addEventListener('keydown', ({ code, repeat }) => {
    if (repeat) return
    if (code === 'KeyM') toggleSound()
    if (code === 'Escape' || code === 'KeyP') {
      if (phase === PAGE_PHASES.paused) resume()
      else pause()
    }
  })
  document.addEventListener('visibilitychange', () => {
    sound.setAsleep(document.hidden)
    if (document.hidden) pause()
  })

  // ---------- Every frame ----------

  const readOrders = (stepSeconds: number) => {
    const isSteeredByPlayer = phase === PAGE_PHASES.playing && !isAutoplay
    if (isSteeredByPlayer) return input.read(stepSeconds)
    secondsToNextDecision -= stepSeconds
    if (secondsToNextDecision <= 0) {
      autopilotOrders = findAutopilotOrders(battle)
      secondsToNextDecision = AUTOPILOT_REACTION_SECONDS
    }
    return autopilotOrders
  }

  const reactToEvents = (): void => {
    if (phase === PAGE_PHASES.playing) {
      sound.playEvents(battle)
      hud.playEvents(battle)
    }
    renderer.playEvents(battle)
    const isBigMoment = battle.events.some(
      ({ type }) => type === BATTLE_EVENTS.bossDefeated || type === BATTLE_EVENTS.squadLost,
    )
    if (isBigMoment) {
      slowMotionSecondsLeft = SLOW_MOTION.seconds
      battleSpeed = SLOW_MOTION.speed
    }
    battle.events = []
  }

  const waitForTheEnd = (frameSeconds: number): void => {
    if (!isBattleOver(battle)) return
    secondsSinceEnd += frameSeconds
    const secondsToCamp = battle.phase === BATTLE_PHASES.won ? SECONDS_FROM_END_TO_CAMP.won : SECONDS_FROM_END_TO_CAMP.lost
    if (secondsSinceEnd < secondsToCamp) return
    if (phase === PAGE_PHASES.playing) finishLevel()
    else if (!document.body.dataset.result) behindCurtain(startShowcase)
  }

  camp.show({ progress, lastBattle: null })
  showSoundState()
  startShowcase()
  setPhase(PAGE_PHASES.camp)
  if (isAutoplay) startLevel()

  startFrameLoop({
    onStep: (stepSeconds) => {
      if (phase === PAGE_PHASES.paused) return
      const battleStepSeconds = stepSeconds * battleSpeed
      battleSecondsInFrame += battleStepSeconds
      stepBattle(battle, readOrders(stepSeconds), battleStepSeconds)
    },
    onRender: (frameSeconds) => {
      if (phase === PAGE_PHASES.paused) return
      slowMotionSecondsLeft -= frameSeconds
      if (slowMotionSecondsLeft <= 0) battleSpeed = approach(battleSpeed, 1, 5, frameSeconds)
      reactToEvents()
      if (phase === PAGE_PHASES.playing) hud.show(battle, frameSeconds)
      sound.followMusic(battle, phase === PAGE_PHASES.playing && !isBattleOver(battle))
      const isShowcase = phase === PAGE_PHASES.camp && !isBattleOver(battle)
      renderer.draw({ battle, frameSeconds, battleSeconds: battleSecondsInFrame, isShowcase })
      battleSecondsInFrame = 0
      waitForTheEnd(frameSeconds)
    },
  })
}
