const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const savedOptions = ['suit', 'performance', 'steadyCamera', 'softFlashes', 'largeText', 'muted', 'skipBriefing',
  'autoAim', 'doubleTapDash', 'autoCharge', 'directionalWarnings'] as const
export type SavedOption = typeof savedOptions[number]
export const keyboardLayouts = ['wasd', 'arrows', 'oneHand'] as const
export type KeyboardLayout = typeof keyboardLayouts[number]
export const rewardOutfits = ['default', 'elite', 'party'] as const
export type RewardOutfit = typeof rewardOutfits[number]

export function isOutfitUnlocked(outfit: RewardOutfit, normalCleared: boolean, hardCleared: boolean) {
  return outfit === 'default' || hardCleared || (outfit === 'elite' && normalCleared)
}
export type EndingProgress = {
  opening?: boolean; won: boolean; lost: boolean; hardCelebration: boolean; hardReward: boolean; outfit: RewardOutfit
}
export const initialEndingProgress: Readonly<EndingProgress> = {
  won: false, lost: false, hardCelebration: false, hardReward: false, outfit: 'default',
}
type Profile = {
  options: Record<SavedOption, boolean>; hardUnlocked: boolean; completedRound: boolean
  keyboardLayout: KeyboardLayout; progress?: EndingProgress
}
const layoutOffset = savedOptions.length + 2
const progressOffset = layoutOffset + 2

export function chargesAutomatically(layout: KeyboardLayout, enabled: boolean, oneHandKey = true) {
  return enabled || (layout === 'oneHand' && oneHandKey)
}

function check(bits: number) {
  return (Math.imul(bits, 431) ^ (bits >>> 3) ^ 0x2a79) & 1023
}

export function encodeProfile(profile: Profile) {
  let bits = Number(profile.hardUnlocked) | Number(profile.completedRound) << 1
  savedOptions.forEach((id, index) => {
    if (profile.options[id]) bits |= 1 << (index + 2)
  })
  bits |= (keyboardLayouts.indexOf(profile.keyboardLayout) + 1) << layoutOffset
  const progress = profile.progress ?? initialEndingProgress
  const hardReward = progress.hardReward || progress.hardCelebration
  const outfit = isOutfitUnlocked(progress.outfit, profile.hardUnlocked, hardReward) ? progress.outfit : 'default'
  const flags = Number(progress.won || progress.hardCelebration) | Number(progress.lost) << 1 |
    Number(progress.hardCelebration) << 2 | Number(hardReward) << 3 |
    rewardOutfits.indexOf(outfit) << 4 | Number(!!progress.opening) << 6
  bits |= flags << progressOffset
  const value = bits * 1024 + check(bits)
  const shifts = flags ? [30, 25, 20, 15, 10, 5, 0] : [20, 15, 10, 5, 0]
  return (flags ? 'OF3-' : 'OF2-') + shifts.map(shift => alphabet[Math.floor(value / 2 ** shift) % 32]).join('')
}

export function decodeProfile(code: string): Profile | undefined {
  const input = code.trim().toUpperCase()
  const legacy = input.startsWith('OF1-')
  const extended = input.startsWith('OF3-')
  if (input.length !== (extended ? 11 : 9) || (!extended && !legacy && !input.startsWith('OF2-'))) return undefined
  let value = 0
  for (const char of input.slice(4)) {
    const digit = alphabet.indexOf(char)
    if (digit < 0) return undefined
    value = value * 32 + digit
  }
  const bits = Math.floor(value / 1024)
  if (bits >= 2 ** (progressOffset + 7) || check(bits) !== value % 1024) return undefined
  const options = Object.fromEntries(savedOptions.map((id, index) => [id, !!(bits & (1 << (index + 2)))])) as Profile['options']
  // Earlier OF1 codes left these two bits at zero.
  const keyboardLayout = keyboardLayouts[((bits >>> layoutOffset) & 3) - 1] ??
    (options.doubleTapDash && options.autoCharge ? 'oneHand' : 'arrows')
  if (legacy && keyboardLayout !== 'arrows') options.doubleTapDash = true
  const flags = bits >>> progressOffset
  const hardReward = !!(flags & 8)
  const hardUnlocked = !!(bits & 1)
  const outfit = rewardOutfits[(flags >>> 4) & 3]
  if (!outfit || !isOutfitUnlocked(outfit, hardUnlocked, hardReward) ||
      ((flags & 4) !== 0 && (!hardReward || !(flags & 1)))) return undefined
  return {
    ...(extended ? { progress: {
      ...(flags & 64 ? { opening: true } : {}),
      won: !!(flags & 1), lost: !!(flags & 2), hardCelebration: !!(flags & 4), hardReward, outfit,
    } } : {}),
    hardUnlocked,
    completedRound: !!(bits & 2),
    options, keyboardLayout,
  }
}
