export const scoreClips = ['pulse-level-1.ogg', 'pulse-level-2.ogg', 'pulse-level-3.ogg'] as const
export const climaxClip = 'pulse-climax-loop.ogg'
export const climaxLevel = 3
export const CLIMAX_TIME_LEFT_MS = 15_000
export const SCORE_FADE_MS = 2500
// The Pulse main mixes span 32 bars and the climax loop spans 8 at 132 BPM.
export const scoreLoopSeconds = [128, 128, 128, 32].map(beats => beats * 60 / 132)

type Level = 0 | 1 | 2
type ScoreLayer = Level | typeof climaxLevel
type Mix = [number, number, number, number]
const levelMix: readonly Mix[] = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]

export function scoreLevel(phase: number): Level {
  return phase >= 5 ? 2 : phase >= 3 ? 1 : 0
}

export function endingScoreGain(age: number, resultsAt: number) {
  const incoming = Math.max(0, Math.min(1, age / 1.18))
  const returning = Math.max(0, Math.min(1, (age - resultsAt + 1.15) / 1.15))
  return 1 - .77 * incoming * (1 - returning)
}

export function createScoreMix() {
  let target: ScoreLayer = 0
  let from = levelMix[0]
  let changedAt = -Infinity
  let fadeMs = SCORE_FADE_MS

  function gains(at: number): Mix {
    const t = Math.max(0, Math.min(1, (at - changedAt) / fadeMs))
    const next = levelMix[target]
    return [
      (1 - t) * from[0] + t * next[0],
      (1 - t) * from[1] + t * next[1],
      (1 - t) * from[2] + t * next[2],
      (1 - t) * from[3] + t * next[3],
    ]
  }

  return (level: ScoreLayer, at: number) => {
    if (level !== target) {
      from = gains(at)
      fadeMs = level === climaxLevel ? 180 : target === climaxLevel ? 850 : SCORE_FADE_MS
      target = level
      changedAt = at
    }
    return gains(at)
  }
}
