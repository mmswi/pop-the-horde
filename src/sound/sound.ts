import type { Battle, BattleEvent } from '../battle/battle-state.ts'
import { BATTLE_EVENTS, BATTLE_PHASES, isOverdriveOn } from '../battle/battle-state.ts'
import type { WeaponId } from '../battle/weapons.ts'
import { clamp } from '../math/scalar.ts'
import type { Music } from './music.ts'
import { createMusic } from './music.ts'
import type { SoundOutput } from './synth.ts'
import { createNoiseBuffer, createReverb, midiToFrequency, playNoiseBurst, playTone } from './synth.ts'

const STORAGE_KEY = 'last-surviver.is-muted'
const MASTER_VOLUME = 1.25
// A minor pentatonic, the scale of the music: pops climb it during a combo
const POP_NOTES = [57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84, 86, 88, 91, 93] as const
const POPS_PER_NOTE = 9
// Hundreds of things happen at once. More copies of one sound than this only make noise.
const SHORTEST_GAPS = { shot: 0.055, pop: 0.035, loss: 0.05, coin: 0.04, burst: 0.06, rail: 0.05 } as const

const SHOT_PITCH: Record<WeaponId, number> = { blaster: 880, scatter: 620, gatling: 1150, rocket: 260, arc: 1500 }

export interface Sound {
  // Must be called from a key press or a click: browsers keep audio silent until then
  unlock: () => void
  setAsleep: (isAsleep: boolean) => void
  toggle: () => boolean
  isOn: () => boolean
  playEvents: (battle: Battle) => void
  followMusic: (battle: Battle, isBattle: boolean) => void
  playPurchase: () => void
  playRefusal: () => void
}

interface Engine {
  output: SoundOutput
  master: GainNode
  noise: AudioBuffer
  music: Music
}

const createEngine = (): Engine => {
  const context = new AudioContext()
  const master = context.createGain()
  const limiter = context.createDynamicsCompressor()
  const reverb = createReverb(context)
  const reverbVolume = context.createGain()
  reverbVolume.gain.value = 0.22
  master.connect(limiter).connect(context.destination)
  reverb.connect(reverbVolume).connect(master)
  const noise = createNoiseBuffer(context)
  const output: SoundOutput = { context, dry: master, wet: reverb }
  return { output, master, noise, music: createMusic(output, noise) }
}

const readIsMuted = (): boolean => {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

export const createSound = (): Sound => {
  let engine: Engine | null = null
  let isMuted = readIsMuted()
  const lastPlayed = new Map<keyof typeof SHORTEST_GAPS, number>()

  const isTooSoon = (soundName: keyof typeof SHORTEST_GAPS, now: number): boolean => {
    if (now - (lastPlayed.get(soundName) ?? -1) < SHORTEST_GAPS[soundName]) return true
    lastPlayed.set(soundName, now)
    return false
  }

  const playNotes = (notes: readonly number[], volume: number, gapSeconds: number, type: OscillatorType = 'triangle'): void => {
    if (!engine) return
    const { output } = engine
    notes.forEach((note, index) =>
      playTone(output, {
        frequency: midiToFrequency(note), type, startTime: output.context.currentTime + index * gapSeconds, duration: 0.4, volume, wetShare: 0.6,
      }),
    )
  }

  const playBoom = (volume: number, startTime: number): void => {
    if (!engine) return
    const { output, noise } = engine
    playTone(output, { frequency: 120, endFrequency: 30, startTime, duration: 0.5, volume, wetShare: 0.3 })
    playNoiseBurst(output, { noise, filterType: 'lowpass', frequency: 2400, endFrequency: 90, startTime, attack: 0.004, duration: 0.55, volume: volume * 0.9 })
  }

  const playEvent = (event: BattleEvent, { squad, combo }: Battle): void => {
    if (!engine) return
    const { output, noise } = engine
    const now = output.context.currentTime
    switch (event.type) {
      case BATTLE_EVENTS.boltsFired: {
        if (isTooSoon('shot', now)) return
        const pitch = SHOT_PITCH[squad.weapon] * (0.92 + Math.random() * 0.16)
        const volume = clamp(0.018 + Math.log2(squad.count + 1) * 0.004, 0, 0.05)
        playTone(output, { frequency: pitch, endFrequency: pitch * 0.3, type: 'square', startTime: now, attack: 0.001, duration: 0.07, volume, wetShare: 0.05 })
        return
      }
      case BATTLE_EVENTS.enemyPopped: {
        if (isTooSoon('pop', now)) return
        const note = POP_NOTES[Math.min(Math.floor(combo / POPS_PER_NOTE), POP_NOTES.length - 1)]
        const frequency = midiToFrequency(note) * (event.kind === 'brute' ? 0.5 : 1)
        playTone(output, { frequency: frequency * 0.6, endFrequency: frequency * 1.5, startTime: now, attack: 0.002, duration: 0.09, volume: 0.1, wetShare: 0.15 })
        return
      }
      case BATTLE_EVENTS.gatePassed: {
        const isRail = event.gate.halfWidth < 2
        if (isRail) {
          if (!isTooSoon('rail', now)) playNotes([76 + Math.min(12, Math.floor(squad.count / 12))], 0.12, 0)
          return
        }
        if (event.countChange < 0) playNotes([52, 48, 45], 0.16, 0.08, 'sawtooth')
        else playNotes([64, 69, 72, 76], 0.14, 0.05)
        return
      }
      case BATTLE_EVENTS.gateTurnedGood: return playNotes([72, 79], 0.12, 0.06)
      case BATTLE_EVENTS.bodyLost: {
        if (isTooSoon('loss', now)) return
        playTone(output, { frequency: 520, endFrequency: 160, type: 'triangle', startTime: now, duration: 0.16, volume: 0.13, wetShare: 0.2 })
        return
      }
      case BATTLE_EVENTS.rocketBurst:
      case BATTLE_EVENTS.boomerBurst: {
        if (!isTooSoon('burst', now)) playBoom(event.type === BATTLE_EVENTS.boomerBurst ? 0.36 : 0.16, now)
        return
      }
      case BATTLE_EVENTS.podBroken: {
        playNoiseBurst(output, { noise, filterType: 'highpass', frequency: 3000, endFrequency: 7000, startTime: now, attack: 0.002, duration: 0.5, volume: 0.22 })
        return playNotes([69, 72, 76, 81, 84], 0.15, 0.06)
      }
      case BATTLE_EVENTS.podCrashed: return playBoom(0.6, now)
      case BATTLE_EVENTS.coinCollected: {
        if (isTooSoon('coin', now)) return
        return playNotes([88, 93], 0.06, 0.045, 'square')
      }
      case BATTLE_EVENTS.overdriveReady: return playNotes([76, 81, 88], 0.12, 0.08)
      case BATTLE_EVENTS.overdriveStarted: {
        playTone(output, { frequency: 110, endFrequency: 880, type: 'sawtooth', startTime: now, duration: 0.5, volume: 0.16, wetShare: 0.6 })
        return playBoom(0.45, now)
      }
      case BATTLE_EVENTS.overdriveEnded: {
        playTone(output, { frequency: 700, endFrequency: 110, type: 'triangle', startTime: now, duration: 0.45, volume: 0.12, wetShare: 0.4 })
        return
      }
      case BATTLE_EVENTS.comboReached: return playNotes([81, 84, 88], 0.08, 0.04, 'square')
      case BATTLE_EVENTS.bossArrived: {
        playTone(output, { frequency: 70, endFrequency: 46, type: 'sawtooth', startTime: now, attack: 0.1, duration: 1.4, volume: 0.35, wetShare: 0.7 })
        return playBoom(0.5, now + 0.1)
      }
      case BATTLE_EVENTS.bossAttacked: {
        playTone(output, { frequency: 95, endFrequency: 190, type: 'sawtooth', startTime: now, attack: 0.05, duration: 0.5, volume: 0.18, wetShare: 0.4 })
        return
      }
      case BATTLE_EVENTS.hazardLanded: return playBoom(event.hazard.isRound ? 0.35 : 0.65, now)
      case BATTLE_EVENTS.bossDefeated: {
        playBoom(0.8, now)
        return playNotes([57, 64, 69, 72, 76, 81, 84, 88, 93], 0.16, 0.09)
      }
      case BATTLE_EVENTS.squadLost: return playNotes([64, 60, 57, 52, 45], 0.18, 0.16, 'sawtooth')
      case BATTLE_EVENTS.boltLanded: return
    }
  }

  const findIntensity = ({ enemies, squad, phase }: Battle): number => {
    if (phase === BATTLE_PHASES.boss) return 1
    const enemiesNear = enemies.filter(({ z }) => z > squad.z && z < squad.z + 24).length
    return clamp(enemiesNear / 40, 0, 1)
  }

  return {
    unlock: () => {
      engine ??= createEngine()
      engine.master.gain.value = isMuted ? 0 : MASTER_VOLUME
      void engine.output.context.resume()
    },
    setAsleep: (isAsleep) => {
      if (!engine) return
      const { context } = engine.output
      void (isAsleep ? context.suspend() : context.resume())
    },
    isOn: () => !isMuted,
    toggle: () => {
      isMuted = !isMuted
      try {
        localStorage.setItem(STORAGE_KEY, String(isMuted))
      } catch {
        // Without storage the choice lasts until the page closes
      }
      engine?.master.gain.setTargetAtTime(isMuted ? 0 : MASTER_VOLUME, engine.output.context.currentTime, 0.05)
      return !isMuted
    },
    playEvents: (battle) => battle.events.forEach((event) => playEvent(event, battle)),
    followMusic: (battle, isBattle) =>
      engine?.music.schedule({ intensity: findIntensity(battle), isBattle, isOverdrive: isBattle && isOverdriveOn(battle) }),
    playPurchase: () => playNotes([69, 76, 81, 88], 0.14, 0.05),
    playRefusal: () => playNotes([50, 47], 0.12, 0.09, 'sawtooth'),
  }
}
