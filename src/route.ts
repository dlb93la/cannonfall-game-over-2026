export const PRESS = { x: 24, z: 18.1, width: 5.9, depth: 5.0, height: 5.16 }
export const PRESS_RAIL_Y = 31.2
export const PRESS_WARNING = 380
export const PRESS_EXTRA_WARNING = 1000
export const MAX_PRESSES = 4
export const PRESS_IMPACT_HOLD = 220
export const PRESS_SEATED = 280
export const PRESS_RETRACT = 480
export const BEAM_CHARGE = 790
export const FIRST_BEAM_CHARGE = 1190
export const BEAM_GRACE = 330
export const BEAM_IGNITION = 110
export const BEAM_RETURN = 165
export const FIRST_BEAM_RETURN = 533
export const REBOUND_CINEMATIC = 880
export const GLASS_FALL = 1050
export const GLASS_HALF_WIDTH = 1.98
export const GLASS_HALF_HEIGHT = 1.47
export const GLASS_HALF_THICKNESS = .47
export const GLASS_SHATTER = 810
export const WALL_WINDUP = 1380
export const WALL_LUNGE_START = .64
export const WALL_RELEASE = 960
export const COLLAPSE_WARNING = 1240

export type Support = { x: number; z: number; width: number; depth: number; height: number }
export type PressPlan = { slot: number; x: number; z: number; warnAt: number; at: number; until: number; glassId?: number }
export type PressView = {
  support: Support; id: number; slot: number; progress: number; glassId?: number
} & ({ stage: 'warning'; descentProgress: number } | { stage: 'impact' | 'seated' | 'retracting' })

export function inside(support: Support, x: number, z: number, margin = 0) {
  return Math.abs(x - support.x) <= support.width / 2 + margin &&
    Math.abs(z - support.z) <= support.depth / 2 + margin
}

export function pressAt(plan: PressPlan | undefined, now: number): PressView | undefined {
  if (!plan || now < plan.warnAt || now >= plan.until) return undefined
  const impactEnd = plan.at + PRESS_IMPACT_HOLD
  const liftAt = impactEnd + PRESS_SEATED
  const base = { id: plan.at, slot: plan.slot, glassId: plan.glassId, support: { ...PRESS, x: plan.x, z: plan.z } }
  if (now < plan.at) {
    const lead = plan.at - plan.warnAt
    const descentAt = plan.warnAt + PRESS_EXTRA_WARNING
    return {
      ...base, stage: 'warning', progress: (now - plan.warnAt) / lead,
      descentProgress: Math.max(0, now - descentAt) / (lead - PRESS_EXTRA_WARNING),
    }
  }
  if (now < impactEnd) return { ...base, stage: 'impact', progress: (now - plan.at) / PRESS_IMPACT_HOLD }
  if (now < liftAt) return { ...base, stage: 'seated', progress: (now - impactEnd) / PRESS_SEATED }
  return { ...base, stage: 'retracting', progress: (now - liftAt) / PRESS_RETRACT }
}

export function pressBottom(press: PressView, floor: number) {
  const progress = press.progress
  const clearance = press.glassId === undefined ? 0 : GLASS_HALF_HEIGHT * 1.96
  const smooth = (value: number) => {
    const t = Math.max(0, Math.min(1, value))
    return t * t * (3 - 2 * t)
  }
  if (press.stage === 'warning') {
    const reach = Math.max(0, (press.descentProgress - .55) / .45) ** 2.35
    return floor + 15.4 - (15.4 - clearance) * reach
  }
  if (press.stage === 'seated') return floor
  if (press.stage === 'impact') return floor + clearance * (1 - smooth(progress / .48))
  return floor + 15.4 * smooth(progress)
}

export function pressHitsAvatar(press: PressView, floor: number, feet: { x: number; y: number; z: number }) {
  if (feet.y < floor - .25 || !inside(press.support, feet.x, feet.z, .16)) return false
  const bottom = pressBottom(press, floor)
  const top = bottom + press.support.height
  const onTop = feet.y >= top - .18 && feet.y <= top + .23
  return onTop || press.stage !== 'retracting' && feet.y + 1.73 >= bottom && feet.y < top - .15
}

export function pressCanSeatCollider(press: PressView, floor: number, feet?: { x: number; y: number; z: number }) {
  return press.stage === 'seated' && (!feet || feet.y + 1.8 < floor ||
    feet.y > floor + press.support.height + .16 || !inside(press.support, feet.x, feet.z, .43))
}

export function planPress(warnAt: number, x: number, z: number, lead: number, slot: number, glassId?: number): PressPlan {
  const at = warnAt + PRESS_EXTRA_WARNING + lead
  return { warnAt, at, x, z, slot, glassId, until: at + PRESS_IMPACT_HOLD + PRESS_SEATED + PRESS_RETRACT }
}
