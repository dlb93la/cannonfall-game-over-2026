import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { BOUNDS, CANNON_RECEIVER, COLONY_GROUND, DEFEAT_TIMING, FLOOR, OPENING_TIMING, RESULT_REVEAL, VICTORY_REVEAL, VICTORY_TIMING, type Vec } from './encounter'
import type { EndingKind } from './presentation'

export type FilmShot = { position: Vec; focus: Vec; fov: number }
export type FilmCameraOptions = { steady: boolean; softFlashes: boolean }

export const HARD_CELEBRATION_START = VICTORY_TIMING.results
export const HARD_CELEBRATION_DURATION = 10
export const HARD_VICTORY_END = HARD_CELEBRATION_START + HARD_CELEBRATION_DURATION

export function endingPlayback(kind: EndingKind | undefined, naturalAge: number, elapsedSinceSkip?: number) {
  const hard = kind === 'hardCelebration'
  const resultAt = hard ? HARD_VICTORY_END : (kind === 'won' ? VICTORY_REVEAL : RESULT_REVEAL) / 1000
  const skipTo = hard ? HARD_CELEBRATION_START : resultAt
  let age = naturalAge
  if (elapsedSinceSkip !== undefined) {
    const skippedAge = skipTo + Math.max(0, elapsedSinceSkip)
    age = hard ? skippedAge : Math.max(naturalAge, skippedAge)
  }
  return {
    age, resultAt,
    canSkip: kind !== undefined && age < skipTo,
    resultReady: kind !== undefined && age >= resultAt,
    celebrationAge: hard && age < resultAt ? age : undefined,
  }
}

const celebrationSlots = [[24, 24.2], [22.45, 24.65], [25.55, 24.65], [20.9, 25.2], [27.1, 25.2]] as const
export function hardCelebrationSlot(index: number): Vec {
  const [x, z] = celebrationSlots[index]
  return Vector3.create(x, COLONY_GROUND + 1.12, z)
}

const celebrationEmotes = ['clap', 'wave', 'dance', 'raiseHand'] as const

export function celebrationBeat(age: number, index: number) {
  const beat = Math.floor((Math.max(0, age) + index * .34) / 2.4)
  return { emote: celebrationEmotes[(beat + index) % celebrationEmotes.length], timestamp: beat + 1 }
}

function celebrationShot(age: number, steady: boolean) {
  const drift = steady ? .5 : filmProgress(age, HARD_CELEBRATION_START + .6, HARD_VICTORY_END - .5)
  return shot(v(23.28 + drift * 1.05, COLONY_GROUND + 3.02 + drift * .30, 18.9 - drift * .50),
    v(24, COLONY_GROUND + 2.02, 25.65), 51 + drift * 2)
}

export function wardrobeShot(compact: boolean): FilmShot {
  return shot(v(23.08, FLOOR + 1.30, compact ? 17.9 : 17.4),
    v(compact ? 24 : 22.48, FLOOR + (compact ? .46 : 1.07), 13.8), compact ? 52 : 46)
}

function shot(position: Vec, focus: Vec, fov: number): FilmShot {
  return { position, focus, fov }
}

const v = Vector3.create
const canal = shot(v(16.75, 45.38, 11.40), v(18.5, 44.21, 23.0), 57)
const canalApproach = shot(v(17.1, 45.65, 12.75), v(18.4, 44.47, 23.15), 58)
const canalThreat = shot(v(17.1, 45.65, 12.75), v(19.1, 48.60, 26.4), 66)
const invasion = shot(v(7.9, 49.7, 6.8), v(23.1, 52.2, 28.8), 67)
const targeting = shot(v(12.6, 50.7, 9.8), v(23.15, 51.95, 26.25), 62)
const receiverWide = shot(v(7.8, 24.15, 35.8), v(22.4, 21.5, 43.7), 44)
const receiverAdvance = shot(v(11.4, 25.35, 37.25), v(23.6, 21.8, 43.7), 41)
const cannonArming = shot(v(10.4, 23.0, 30.2), v(24, 23.3, 43.4), 54)
const citySignal = shot(v(14.8, 49.1, 8.9), v(24.6, 47.9, 31.4), 55)
const smokeOverCanal = shot(v(13.8, 50.5, 8.6), v(24.5, 46.2, 25.4), 58)
const victoryWide = shot(v(10.5, 51.1, 10.4), v(23.8, 50.15, 28.4), 64)
const cannonWide = shot(v(8.7, 51.7, 5.3), v(24.3, 50.9, 28.4), 66)
const cannonAdvance = shot(v(11.8, 55, 7.2), v(24.3, 50.9, 28.4), 63)
const streetImpact = shot(v(12.2, 55.4, 6.1), v(25.2, 44.2, 22.65), 67)
const burningCity = shot(v(13.0, 53.9, 8.3), v(24.5, 46.2, 25.4), 65)

export function filmProgress(age: number, start: number, end: number) {
  const t = Math.max(0, Math.min(1, (age - start) / (end - start)))
  return t * t * (3 - 2 * t)
}

export function victoryFlyby(age: number) {
  const t = VICTORY_TIMING
  const retreat = Math.max(0, Math.min(1, (age - t.surface) / (t.detonation - t.surface + 1.85)))
  const launch = Math.max(0, Math.min(1, (age - t.escape) / (t.detonation - t.escape + 1.65)))
  return {
    retreat,
    warship: v(23.4 + retreat * 12.8, COLONY_GROUND + 14.5 + retreat * 6.7, 32.7 + retreat * 8.5),
    skiff: v(21.2 - launch * 12.6, COLONY_GROUND + 12.65 - launch * 1.65, 29.2 - launch * 13.2),
  }
}

export const WARSHIP_SCALE = .87
const cityCenter = (BOUNDS.min + BOUNDS.max) / 2

export function openingWarship(age: number) {
  const t = OPENING_TIMING
  const approach = filmProgress(age, t.threat - 1.05, t.boarding - .25)
  const advance = filmProgress(age, t.threat - .45, t.targetLock + .35)
  const entrance = 1 - filmProgress(age, t.threat - 2.05, t.threat + .60)
  const position = v(cityCenter - 5.5 + 4.9 * approach - 12.5 * entrance,
    COLONY_GROUND + 16.3 - approach * 1.8 + 7 * entrance, cityCenter + 11 - approach * 2.3 + 2.8 * entrance)
  const rotation = Quaternion.fromEulerDegrees(6.2 - approach * 7.7, -34 + approach * 15, -5.5 + advance * 4.6)
  return { position, rotation, advance }
}

export const BOARDING_HATCH = v(-8.25, -1.60, .45)
const stagingPoint = v(-10.45, -4.75, -4.95)

export function openingBoarding(age: number) {
  const t = OPENING_TIMING
  const { position, rotation } = openingWarship(age)
  const approach = filmProgress(age, t.boarding, t.breach + .05)
  const entry = filmProgress(age, t.breach + .08, t.foundry - .08)
  const hullPoint = (point: Vec) => Vector3.add(position, Vector3.rotate(Vector3.scale(point, WARSHIP_SCALE), rotation))
  const route = Vector3.lerp(v(-15.7, -8.35, -13.3), stagingPoint, approach)
  route.y += Math.sin(approach * Math.PI) * .72
  const skid = Vector3.lerp(route, v(-8.25, -.54, .45), entry)
  const skiff = hullPoint(skid)
  const breach = hullPoint(Vector3.add(BOARDING_HATCH, v(0, -.28, 0)))
  const outbound = hullPoint(v(-8.25, -.2, 1.6))
  const droneBreak = filmProgress(age, t.breach - .72, t.breach - .16) *
    (1 - filmProgress(age, t.breach + .05, t.breach + .92))
  const drone = hullPoint(Vector3.add(skid, v(-1.15 + .48 * droneBreak, .53 + .62 * droneBreak, .28 + 1.45 * droneBreak)))
  return { skiff, breach, route, drone, outbound, hullPoint }
}

function blend(a: FilmShot, b: FilmShot, progress: number): FilmShot {
  return shot(Vector3.lerp(a.position, b.position, progress), Vector3.lerp(a.focus, b.focus, progress),
    a.fov + (b.fov - a.fov) * progress)
}

function shake(clip: FilmShot, at: number, amount: number, { steady, softFlashes }: FilmCameraOptions): FilmShot {
  if (at < 0 || steady) return clip
  const pulse = amount * (softFlashes ? .30 : 1) * Math.exp(-at * 4.4)
  return { ...clip, position: Vector3.add(clip.position, v(Math.sin(at * 40) * pulse,
    Math.sin(at * 52) * pulse * .48, 0)) }
}

function belowFoundryRails(clip: FilmShot): FilmShot {
  const { position, focus, fov } = clip
  const span = Math.hypot(focus.x - position.x, focus.z - position.z)
  // Keep the upper edge below the open ends of the press rails at the back wall.
  const edgeDistance = (43.7 - position.z) * span / Math.max(.01, focus.z - position.z)
  const pitch = Math.atan2(30.3 - position.y, edgeDistance) - fov * Math.PI / 360
  return { ...clip, focus: { ...focus, y: Math.min(focus.y, position.y + Math.tan(pitch) * span) } }
}

export function openingShot(age: number, defender: Vec, boss: Vec, follow: FilmShot, steady: boolean) {
  const t = OPENING_TIMING
  if (age < t.threat) return steady ? canal : blend(canal, canalApproach, filmProgress(age, 0, t.threat))
  if (age < t.targetLock)
    return steady ? canalThreat : blend(canalApproach, canalThreat, filmProgress(age, t.threat, t.targetLock))
  if (age < t.boarding)
    return steady ? targeting : blend(invasion, targeting, filmProgress(age, t.targetLock, t.boarding))
  if (age < t.foundry) {
    const { skiff, breach, route, hullPoint } = openingBoarding(age)
    const close = filmProgress(age, t.boarding, t.breach)
    const camera = steady ? hullPoint(v(-16.45, -7.75, -6.20)) :
      hullPoint(Vector3.add(route, Vector3.lerp(v(-4.65, -1.10, -2.50), v(-6.15, -3.35, -1.25), close)))
    const aim = Vector3.lerp(skiff, breach, .30 + .34 * close)
    return shot(camera, aim, steady ? 62 : 56 + close * 5)
  }
  if (age < t.deck)
    return belowFoundryRails(steady ? receiverWide : blend(receiverWide, receiverAdvance, filmProgress(age, t.foundry, t.deck)))
  if (age < t.sentinel) {
    const advance = steady ? .32 : filmProgress(age, t.deck, t.sentinel)
    const side = defender.x > 31 ? -1 : 1
    const camera = v(Math.max(2, Math.min(46, defender.x + side * (2.9 - advance * .63))),
      FLOOR + 2.55 + advance * .28, Math.max(1.2, defender.z - 7.05 + advance * .66))
    const near = Vector3.add(defender, v(0, 1.9, 7.6))
    const focus = Vector3.lerp(near, Vector3.add(boss, v(0, -1.8, 0)), .27 + advance * .26)
    return belowFoundryRails(shot(camera, focus, 56))
  }

  const reveal = steady ? 0 : filmProgress(age, t.sentinel, t.chargeOrder)
  const portrait = shot(v(17.8 + reveal * 4.7, 21.15 + reveal * 1.29, 15.9 + reveal * 2.65),
    Vector3.add(boss, v(0, .54, -.40)), 51 + reveal * 3)
  const arming = blend(cannonArming, receiverAdvance, steady ? 0 : filmProgress(age, t.chargeOrder, t.handoff))
  const revealCannon = blend(portrait, arming, steady ? Number(age >= t.chargeOrder) :
    filmProgress(age, t.chargeOrder, t.chargeOrder + 1.25))
  return belowFoundryRails(blend(revealCannon, follow, filmProgress(age, t.handoff, t.results)))
}

export function victoryShot(age: number, defender: Vec, boss: Vec, options: FilmCameraOptions, celebration = false) {
  if (celebration && age >= HARD_CELEBRATION_START) return celebrationShot(age, options.steady)
  const t = VICTORY_TIMING
  if (age >= t.surface) {
    if (age < t.relief + .6) {
      const { skiff, warship } = victoryFlyby(age)
      const focus = Vector3.lerp(skiff, warship, .59 + .13 * filmProgress(age, t.escape, t.detonation))
      const camera = options.steady ? v(11.8, 52.6, 7.5) :
        Vector3.lerp(v(12.65, 53.25, 8.6), v(9.65, 51.9, 8.2), filmProgress(age, t.surface, t.relief))
      return shake(shot(camera, focus, 62), age - t.detonation, .16, options)
    }
    if (options.steady) return age < t.traffic ? canal : age < t.signal ? citySignal : victoryWide
    const recovery = blend(canal, citySignal, filmProgress(age, t.relief + 2, t.signal))
    return blend(recovery, victoryWide, filmProgress(age, t.signal + 1.25, t.results - 1.1))
  }

  const { steady } = options
  const side = defender.x > 24 ? -1 : 1
  const push = steady ? .35 : filmProgress(age, 0, t.drop)
  const close = shot(v(Math.max(4, Math.min(44, boss.x + side * (5.8 - push * 1.3))),
    Math.max(29.4, boss.y + 10.15), Math.max(3.1, boss.z - 13.1 + push)),
    Vector3.add(boss, v(0, .16, .4)), 50)
  const chamber = shot(v(15.7, 28.15, 28.0), v(24, 21.7, 43.2), 43)
  const pullback = shot(v(13.9, 26.9, 21.6), v(24, 19.9, 42.9), 48)
  const impact = blend(close, chamber, filmProgress(age, t.drop + .25, t.rupture - .12))
  const closing = blend(impact, pullback, steady ? 0 : filmProgress(age, t.rupture + .66, t.surface - .35))
  return belowFoundryRails(shake(closing, age - t.rupture, .38, options))
}

export function defeatShot(age: number, boss: Vec, follow: FilmShot, timeout: boolean, options: FilmCameraOptions) {
  const t = DEFEAT_TIMING
  const { steady } = options
  if (age >= t.wreck) {
    if (steady) return age < t.signalLost ? canal : smokeOverCanal
    const street = blend(canalApproach, canal, filmProgress(age, t.wreck, t.signalLost))
    return blend(street, smokeOverCanal, filmProgress(age, t.signalLost + .8, t.results - 1.1))
  }
  if (age >= t.city) {
    if (steady) return age < t.impact + .44 ? cannonWide : streetImpact
    const ramp = filmProgress(age, t.city, t.impact)
    const followWave = filmProgress(age, t.impact + .13, t.impact + 1.04)
    const survey = filmProgress(age, t.impact + 3.05, t.wreck - .45)
    const clip = blend(blend(blend(cannonWide, cannonAdvance, ramp), streetImpact, followWave), burningCity, survey)
    return shake(clip, age - t.impact, .34, options)
  }

  const eye = shot(v(15.15, 25.8, 24), Vector3.lerp(boss, CANNON_RECEIVER, timeout ? .46 : .15), 49)
  const aim = steady ? .64 : filmProgress(age, t.aim, t.feed)
  const relay = shot(v(6.55 + 1.25 * aim, 23.8 + aim * 1.75, 33.8 + aim * 2.05),
    Vector3.lerp(boss, CANNON_RECEIVER, .32 + aim * .18), 51)
  const setup = blend(eye, relay, steady ? Number(age >= t.aim) : filmProgress(age, t.aim - .35, t.feed - .45))
  const clip = blend(follow, setup, steady ? 1 : filmProgress(age, 0, timeout ? 1.12 : 1.75))
  return belowFoundryRails(shake(clip, age - t.feed, .24, options))
}
