import type { Difficulty } from './difficulty'
import type { EndingProgress } from './profile'

export type EndingKind = 'won' | 'lost' | 'hardCelebration'
export type PlayMode = 'solo' | 'team'
export type ReviewPhase = 1 | 2 | 3 | 4 | 5
export type BattleStart =
  | { route: 'play'; mode: PlayMode; confirmed?: true; replay?: true }
  | { route: 'review'; difficulty: 'normal' | 'hard'; phase: ReviewPhase }

type BattleSelection = { mode: PlayMode; difficulty: Difficulty }

export function battleEntry(start: BattleStart, options: {
  difficulty: Difficulty; skipBriefing: boolean
  previous?: BattleSelection & { review: boolean }
}) {
  if (start.route === 'review') {
    return { entry: 'start' as const, mode: 'solo' as const, difficulty: start.difficulty, reviewPhase: start.phase }
  }
  const { previous } = options
  const difficulty = start.replay && previous && !previous.review ? previous.difficulty : options.difficulty
  const retry = !!previous && !previous.review && previous.mode === start.mode && previous.difficulty === difficulty
  const entry = retry ? 'retry' : start.confirmed ? 'start' : options.skipBriefing ? 'confirm' : 'story'
  return { entry, mode: start.mode, difficulty, reviewPhase: undefined }
}

export function canReplayDuringEnding(outcome: 'won' | 'lost' | undefined, resultReady: boolean, inMenu: boolean, review: boolean) {
  return outcome === 'lost' && !resultReady && !inMenu && !review
}

export function finishCinematic(progress: EndingProgress, film: 'opening' | EndingKind) {
  if (progress[film]) return false
  progress[film] = true
  if (film === 'hardCelebration') progress.won = true
  return true
}

export function cannonStage(timeLeft: number) {
  return timeLeft > 30_000 ? 0 : Math.min(6, 1 + Math.floor((30_000 - timeLeft) / 5000))
}

const hitAdvice = {
  laser: { cause: 'Floor sweep', tip: 'Jump over the floor sweep as it reaches you.' },
  press: { cause: 'Foundry press', tip: 'Dash clear of the marked floor when the press sounds.' },
  orb: { cause: 'Tracking beam', tip: 'Put a fallen pane between you and the Sentinel.' },
  blast: { cause: 'Falling charge', tip: 'Move beyond the blast ring while the charge is in the air.' },
  drone: { cause: 'Alien guard', tip: 'Move outside the guard’s pulse ring.' },
  debris: { cause: 'Structural impact', tip: 'Leave the marked platform before the debris lands.' },
  fall: { cause: 'Fall into the foundry', tip: 'Jump or dash to solid floor as a platform starts to fall.' },
} as const

export type DefeatAdvice = { source: 'clock' | 'hit'; cause: string; tip: string }

export function defeatAdvice(timedOut: boolean, lastHit?: string): DefeatAdvice | undefined {
  if (timedOut) return { source: 'clock', cause: 'Cannon fired', tip: 'Charge behind glass. Release when the core opens.' }
  const kind = lastHit?.split('-', 1)[0]
  if (!kind || !Object.prototype.hasOwnProperty.call(hitAdvice, kind)) return undefined
  return { source: 'hit', ...hitAdvice[kind as keyof typeof hitAdvice] }
}
