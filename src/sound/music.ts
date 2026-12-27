// An endless marching tune. Each sixteenth note is decided just before it plays, so the music
// follows the battle: bass and claps on the march, melody when the horde is close, everything an
// octave up in overdrive.
import type { SoundOutput } from './synth.ts'
import { midiToFrequency, playNoiseBurst, playTone } from './synth.ts'

const SECONDS_PER_STEP = 60 / 128 / 4
const STEPS_PER_CHORD = 16
const SCHEDULE_AHEAD_SECONDS = 0.18

// Midi notes. A minor, bright enough to grin at
const CHORDS = [
  { bass: 33, notes: [57, 60, 64, 69, 72, 76] },
  { bass: 29, notes: [57, 60, 65, 69, 72, 77] },
  { bass: 36, notes: [55, 60, 64, 67, 72, 76] },
  { bass: 31, notes: [55, 59, 62, 67, 71, 74] },
] as const

const BASS_STEPS: readonly number[] = [0, 3, 6, 8, 11, 14]
const MELODIES = [
  [5, null, 4, null, 3, null, 4, 5, null, 3, null, 2, 3, null, null, null],
  [3, null, null, 3, 4, null, 5, null, 4, null, 3, null, 2, null, 3, null],
] as const
const STAB_STEPS: readonly number[] = [4, 7, 12]

export interface MusicMood {
  // From 0, nobody near, to 1, the horde is at the squad
  intensity: number
  isBattle: boolean
  isOverdrive: boolean
}

export interface Music {
  schedule: (mood: MusicMood) => void
}

export const createMusic = (output: SoundOutput, noise: AudioBuffer): Music => {
  const { context } = output
  let nextStep = 0
  let nextStepTime = 0

  const playStep = (step: number, startTime: number, { intensity, isBattle, isOverdrive }: MusicMood): void => {
    const bar = Math.floor(step / STEPS_PER_CHORD)
    const chord = CHORDS[bar % CHORDS.length]
    const stepInBar = step % STEPS_PER_CHORD
    const octave = isOverdrive ? 12 : 0

    if (BASS_STEPS.includes(stepInBar)) {
      playTone(output, {
        frequency: midiToFrequency(chord.bass + (stepInBar === 14 ? 12 : 0)), type: 'triangle', startTime, duration: 0.2, volume: isBattle ? 0.2 : 0.11, wetShare: 0.02,
      })
    }
    const melodyNote = MELODIES[Math.floor(bar / 4) % MELODIES.length][stepInBar]
    const hasMelody = melodyNote !== null && (!isBattle || intensity > 0.3 || isOverdrive)
    if (hasMelody) {
      playTone(output, {
        frequency: midiToFrequency(chord.notes[melodyNote] + octave), type: 'square', startTime, duration: 0.16, volume: 0.022 + intensity * 0.012, wetShare: 0.5,
      })
    }
    if (STAB_STEPS.includes(stepInBar)) {
      for (const note of chord.notes.slice(1, 4)) {
        playTone(output, { frequency: midiToFrequency(note + octave), type: 'sawtooth', startTime, duration: 0.09, volume: 0.016, wetShare: 0.35 })
      }
    }
    if (!isBattle) return

    if (step % 4 === 0) playTone(output, { frequency: 135, endFrequency: 44, startTime, duration: 0.16, volume: 0.32, wetShare: 0 })
    if (step % 8 === 4) {
      playNoiseBurst(output, { noise, filterType: 'bandpass', frequency: 1900, endFrequency: 1200, startTime, attack: 0.002, duration: 0.11, volume: 0.1 })
    }
    const isHatStep = step % 2 === 0 || intensity > 0.6 || isOverdrive
    if (isHatStep) {
      playNoiseBurst(output, {
        noise, filterType: 'highpass', frequency: 8000, endFrequency: 9500, startTime, attack: 0.002, duration: 0.035, volume: step % 4 === 2 ? 0.05 : 0.025,
      })
    }
  }

  return {
    schedule: (mood) => {
      // After a pause the clock has moved on; start again from now instead of rushing to catch up
      if (nextStepTime < context.currentTime) nextStepTime = context.currentTime + 0.05
      while (nextStepTime < context.currentTime + SCHEDULE_AHEAD_SECONDS) {
        playStep(nextStep, nextStepTime, mood)
        nextStep += 1
        nextStepTime += SECONDS_PER_STEP
      }
    },
  }
}
