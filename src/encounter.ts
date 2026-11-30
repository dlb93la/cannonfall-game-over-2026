import cinematicTiming from './cinematic-timing.json'
import { DIFFICULTIES, type Difficulty } from './difficulty'
import {
  BEAM_CHARGE, BEAM_GRACE, BEAM_IGNITION, BEAM_RETURN, COLLAPSE_WARNING, FIRST_BEAM_CHARGE, FIRST_BEAM_RETURN, GLASS_FALL, REBOUND_CINEMATIC,
  GLASS_HALF_HEIGHT, GLASS_HALF_THICKNESS, GLASS_HALF_WIDTH, GLASS_SHATTER, MAX_PRESSES, PRESS, PRESS_EXTRA_WARNING, PRESS_WARNING,
  WALL_LUNGE_START, WALL_RELEASE, WALL_WINDUP, inside, planPress, pressAt, pressBottom, pressHitsAvatar, type PressPlan, type PressView,
} from './route'

export type Vec = { x: number; y: number; z: number }
export type Actor = { id: string; position: Vec; lives: number }
type Phase = 1 | 2 | 3 | 4 | 5
export type JudgeDestination = Phase | 'opening' | 'victory' | 'defeat'

export type Tile = { id: number; x: number; z: number; width: number; depth: number }
export type Collapse = { tile: number; warnAt: number; at: number; drift: number }
export type Drone = Vec & {
  id: number; at: number; health: number; maxHealth: number; deadAt?: number; retreatAt?: number; strikeAt?: number
}
export type Damage = 1 | 2 | 3
export type ShotIntent = { aim: Vec; target?: 'boss' | number; damage: Damage } | { aim: Vec; target: 'boss'; damage: 6 }
export type Shot = {
  id: number; at: number; from: Vec; to: Vec; kind: 'miss' | 'shield' | 'boss' | 'drone'
  damage: ShotIntent['damage']; targetId?: number; exposure?: number; settled?: boolean
}
type LaserPlan = {
  kind: 'laser'; id: string; at: number; until: number
  azimuth: number; offset: number; speed: number; width: number; lesson?: boolean
}
type BlastPlan = {
  kind: 'blast'; id: string; launchedAt: number; at: number; until: number
  origin: Vec; point: Vec; radius: number
}
type Attack = LaserPlan | BlastPlan
type TargetSample = { at: number; position: Vec }
type BossPose = Vec & { yaw: number; roll: number }
type FlightAvoidance = { at: number; x: number; z: number; vx: number; vz: number }
type CounterPlan = {
  id: number; target: string; at: number; chargeAt: number; fireAt: number; until: number
  aim: Vec; samples: TargetSample[]; reflectedAt?: number; reflectorId?: number
  reboundPose?: BossPose
}
type Glass = { id: number; tile: number; origin: Vec; position: Vec; dropAt: number; landedAt: number; yaw: number; crackedAt?: number; breakAt?: number }
type Roof = { id: number; at: number; strikeAt: number; contact: Vec; approach: Vec }
export type GlassView = {
  id: number; origin: Vec; position: Vec; stage: 'overhead' | 'falling' | 'ready' | 'cracked' | 'broken' | 'fallingOut'
  progress: number; age: number; yaw: number
}
export type GlassCover = { paneId: number; corners: readonly Vec[]; protected: boolean }
type CounterView = {
  stage: 'charging' | 'tracking' | 'rebound' | 'venting'; from: Vec; to: Vec; reflector?: Vec
  progress: number; age: number; id: number; target: string; travel?: number
}
type BeamSpan = { from: Vec; to: Vec }

type Sweep = BeamSpan & {
  kind: 'laser'; id: string; warning: boolean; at: number; until: number; width: number; velocity: Vec
  impact?: 'press' | 'glass'
}

export type Hazard =
  | Sweep
  | { kind: 'blast'; id: string; warning: boolean; at: number; until: number
      point: Vec; projectile: Vec; heading: Vec; radius: number }

export type Frame = {
  phase: Phase
  stage: 'idle' | 'opening' | 'flight' | 'exposed' | 'won' | 'lost'
  openingAge?: number
  boss: BossPose
  tracking?: { x: number; z: number }
  plate: { id: number; progress: number; open: boolean; rearm?: number; remaining?: number; closing?: boolean }
  counter?: CounterView
  reboundCinematic?: number
  teachingGlass?: number
  glass: readonly GlassView[]
  roof?: Roof & { progress: number; age: number }
  presses: readonly PressView[]
  difficulty: Difficulty
  finale: boolean
  transition?: { progress: number }
  hazards: readonly Hazard[]
  laserSweep: boolean
  jumpLesson: boolean
  resultAge?: number
  drones: readonly Drone[]
  shots: readonly Shot[]
  collapse: readonly Collapse[]
  timeLeft: number
  at: number
}

export type Match = {
  id: string; seed: number; startedAt: number; tick: number; health: number; maxHealth: number
  partySize: PartySize
  bossDamageRemainder?: number
  teachJump: boolean; difficulty: Difficulty
  openingCut?: { at: number; originalStart: number }
  result?: 'won' | 'lost'; endedAt?: number
  plate: { id: number; rearmAt: number; readyAt: number }
  counter?: CounterPlan
  glass: Glass[]
  roof?: Roof
  presses: PressPlan[]
  nextPressAt: number
  pressCount: number
  counterCount: number
  firstReboundAt?: number
  flightAvoidance?: FlightAvoidance
  pursuit?: { target: string; x: number; z: number; lift: number }
  stagger?: { pose: BossPose; hitAt: number; resumeAt: number; away: Vec }
  exposure?: { openedAt: number; until: number; healthFloor?: number }
  phaseChange?: { at: number; from: Phase; pose: BossPose; velocity: Vec }
  attacks: Attack[]; nextAttackAt: number; attackCount: number; phaseAttackCount: number
  drones: Drone[]; nextDroneAt: number; droneCount: number; phaseDroneCount: number
  shots: Shot[]; shotCount: number; weaponTimes: { actor: string; at: number }[]
  barrageTimes: { actor: string; at: number }[]
  collapse: Collapse[]
}

export const FLOOR = 10
export const BOUNDS = { min: 5, max: 43 }
// The deck ends at BOUNDS; the hull sits beyond the lava gutters.
export const HULL = { sideMin: 3.25, sideMax: 44.75, entry: 3.05, far: 43.65 }
export const SPAWN: Vec = { x: 24, y: FLOOR + .15, z: 9 }
export const PHASES = [
  { name: 'BOARDING DETECTED', health: 9, plate: 0, interval: 7300, rearm: 1200, tracking: 7600, window: 5450, fragments: 1, brokenSectors: 0 },
  { name: 'SHIELD PROTOCOL', health: 12, plate: 0, interval: 6700, rearm: 1420, tracking: 6400, window: 5900, fragments: 2, brokenSectors: 0 },
  { name: 'SWEEP GRID', health: 15, plate: 2, interval: 6150, rearm: 2250, tracking: 6100, window: 5820, fragments: 1, brokenSectors: 1 },
  { name: 'DECK FAILURE', health: 18, plate: 0, interval: 6020, rearm: 2600, tracking: 5750, window: 5750, fragments: 2, brokenSectors: 3 },
  { name: 'LAST STAND', health: DIFFICULTIES.normal.finaleHealth, plate: 2, interval: 5400, rearm: 1900, tracking: 6800, window: 5600, fragments: 2, brokenSectors: 0 },
] as const
export const MAX_HEALTH = PHASES.reduce((health, phase) => health + phase.health, 0)
export const MAX_LASERS = 7
export const MAX_BLASTS = 5
export const MATCH_DURATION = 180_000
export const OPENING_TIMING = cinematicTiming.opening
export const VICTORY_TIMING = cinematicTiming.victory
export const DEFEAT_TIMING = cinematicTiming.defeat
export const CANNON_RECEIVER: Vec = { x: 24, y: 23.3, z: 42.94 }
export const CANNON_IMPACT: Vec = { ...CANNON_RECEIVER, z: 43.25 }
export const CINEMATIC_SET_LEAD = .10
export const ROUND_INTRO = OPENING_TIMING.results * 1000
export const COLONY_GROUND = 43
export const RESULT_REVEAL = DEFEAT_TIMING.results * 1000
export const VICTORY_REVEAL = VICTORY_TIMING.results * 1000
export const KNOCKOUT_CINEMATIC = 1.58
export const DISSOLVE_START = .28
export const SHOT_TRAVEL = 250
export const BARRAGE_TRAVEL = 760
export const BARRAGE_COOLDOWN = 10_000
export const CHARGED_SHOT = 1100
export const PARTIAL_SHOT = 450
export const IDLE_PARTIAL_SHOT = 650
export const BOSS_TARGET_RADIUS = 4.36
export const BOSS_SHIELD_RADIUS = 5.35
export const DRONE_TARGET_RADIUS = 1.38
export const GUARD_AIM_HEIGHT = 1.48
export const DRONE_ENTRY = 780
export const DRONE_WINDUP = 900
export const DRONE_STRIKE_RADIUS = 2.20
export const MAX_GUARD_MODELS = 4
const DRONE_STRIKE_HOLD = 210
const DRONE_RECOVERY = 1250
export const DASH_COOLDOWN = 1850
export const PHASE_TRANSITION = 1820

const CENTER = (BOUNDS.min + BOUNDS.max) / 2
const LASER_EDGE = (BOUNDS.max - BOUNDS.min) / 2 + 2.3
// The fight camera looks toward +Z. Sweeps enter from the far wall, the sides, or the far corners.
const SWEEP_ANGLES = [-Math.PI / 2, 0, -Math.PI, -Math.PI / 6, -5 * Math.PI / 6]
const TILE_SPAN = (BOUNDS.max - BOUNDS.min) / 3
const SHOT_RANGE = 60
const LASER_CAMERA_LEAD = 560
const HARD_MISSILE_LEAD = 1800
const HARD_MISSILE_GAP = 720
const HARD_PRESS_CLEARANCE = 900
const LESSON_LEAD = 920
const LESSON_SLOW_INTERVAL = 2200
const LESSON_SPEED_LOSS = .56
const ORB_VENT = 360
const GLASS_COVER_DISTANCE = 2.85
const REBOUND_REALTIME = 1353
const REBOUND_DELAY = REBOUND_REALTIME - REBOUND_CINEMATIC
const STAGGER_RELEASE = 2450
const FLIGHT_HALF_WIDTH = 5.35
const FLIGHT_HALF_DEPTH = 3.85
const FLIGHT_HALF_HEIGHT = 4.12
const FLIGHT_FEATHER = 2.45

const TILE_PARTS = 4
const TILE_SIZE = TILE_SPAN / 2
export const TILES: readonly Tile[] = Array.from({ length: 9 * TILE_PARTS }, (_, id) => {
  const sector = Math.floor(id / TILE_PARTS)
  const part = id % TILE_PARTS
  return {
    id,
    x: BOUNDS.min + (sector % 3) * TILE_SPAN + (part % 2 + .5) * TILE_SIZE,
    z: BOUNDS.min + Math.floor(sector / 3) * TILE_SPAN + (Math.floor(part / 2) + .5) * TILE_SIZE,
    width: TILE_SIZE, depth: TILE_SIZE,
  }
})

const centerPoint: Vec = { x: CENTER, y: FLOOR, z: CENTER }

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function unit(value: number) {
  return clamp(value, 0, 1)
}

function smooth(value: number) {
  const t = unit(value)
  return t * t * (3 - 2 * t)
}

function lerp(a: number, b: number, amount: number) {
  return a + (b - a) * amount
}

function finite(value: Vec) {
  return Number.isFinite(value.x) && Number.isFinite(value.y) && Number.isFinite(value.z)
}

export const MAX_PLAYERS = 4
// Twelve units per HP keep every share for one to four defenders exact.
export const BOSS_DAMAGE_UNITS = 12
export type PartySize = 1 | 2 | 3 | 4
const healthScale = { 1: 1, 2: 1.45, 3: 1.8, 4: 2.2 }

export function isPartySize(size: number): size is PartySize {
  return Number.isInteger(size) && size >= 1 && size <= MAX_PLAYERS
}

function phaseHealth(difficulty: Difficulty, partySize: PartySize, index: number) {
  const rules = DIFFICULTIES[difficulty]
  const soloHealth = index === PHASES.length - 1 ? rules.finaleHealth : Math.round(PHASES[index].health * rules.health)
  return Math.round(soloHealth * healthScale[partySize])
}

export function maxHealthFor(difficulty: Difficulty, partySize: PartySize = 1) {
  return PHASES.reduce((health, _, index) => health + phaseHealth(difficulty, partySize, index), 0)
}

function phaseFor(match: Match) {
  let health = match.health
  for (let i = PHASES.length - 1; i >= 0; i--) {
    health -= phaseHealth(match.difficulty, match.partySize, i)
    if (health <= 0) return (i + 1) as Phase
  }
  return 1
}

export function createJudgeMatch(now: number, seed: number, difficulty: Difficulty, phase: number): Match {
  const match = createMatch(now, seed, false, difficulty, 1, 0)
  match.health = PHASES.reduce((health, _, index) =>
    health + (index >= phase - 1 ? phaseHealth(difficulty, 1, index) : 0), 0)
  match.plate = plateWithDelay(PHASES[phase - 1].plate, now, phase === 1 ? 0 : 1500)
  if (phase > 1) {
    match.presses = []
    match.pressCount = 0
    match.nextAttackAt = now + 1250
    match.nextDroneAt = now + 2520
    for (let previous = 2; previous < phase; previous++) collapseCorners(match, now - 30_000, previous as Phase)
    if (phase === 5) collapseFinale(match, now)
    else collapseCorners(match, now, phase as Phase)
  }
  return match
}

export function createJudgePreview(now: number, seed: number, difficulty: Difficulty, destination: JudgeDestination): Match {
  if (destination === 'opening') return createMatch(now, seed, false, difficulty)
  if (typeof destination === 'number') return createJudgeMatch(now, seed, difficulty, destination)
  const match = createJudgeMatch(now, seed, difficulty, destination === 'victory' ? 5 : 4)
  if (destination === 'victory') {
    match.health = 0
    match.result = 'won'
    match.endedAt = now
  } else endMatch(match, now)
  return match
}

export function leftPlayableDeck(position: Vec) {
  return position.y < FLOOR - 1.7 || position.x < HULL.sideMin - .35 || position.x > HULL.sideMax + .35 ||
    position.z < HULL.entry - .35 || position.z > HULL.far + .35
}

function random(seed: number, index: number) {
  let hash = Math.imul(index + 1, 0x9e3779b1) ^ seed
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b)
  return ((hash ^ (hash >>> 13)) >>> 0) / 0x100000000
}

export function floorAt(match: Match | undefined, x: number, z: number, now = match?.tick ?? 0) {
  const epsilon = 1e-5
  const firstColumn = Math.max(0, Math.floor((x - BOUNDS.min - epsilon) / TILE_SIZE))
  const lastColumn = Math.min(5, Math.floor((x - BOUNDS.min + epsilon) / TILE_SIZE))
  const firstRow = Math.max(0, Math.floor((z - BOUNDS.min - epsilon) / TILE_SIZE))
  const lastRow = Math.min(5, Math.floor((z - BOUNDS.min + epsilon) / TILE_SIZE))
  for (let row = firstRow; row <= lastRow; row++) {
    for (let column = firstColumn; column <= lastColumn; column++) {
      const sector = Math.floor(row / 2) * 3 + Math.floor(column / 2)
      const tile = sector * TILE_PARTS + (row % 2) * 2 + column % 2
      if (match?.collapse.some(item => item.tile === tile && now >= item.at)) continue
      const support = TILES[tile]
      if (Math.abs(x - support.x) <= support.width * .5 + epsilon &&
        Math.abs(z - support.z) <= support.depth * .5 + epsilon) return true
    }
  }
  return false
}

export function supportHeight(match: Match | undefined, x: number, z: number, now: number): number | undefined {
  if (!floorAt(match, x, z, now)) return undefined
  if (match?.presses.some(plan => {
    const press = pressAt(plan, now)
    return press && pressBottom(press, FLOOR) < FLOOR + 1.85 && inside(press.support, x, z, .21)
  })) return undefined
  if (match?.glass.some(glass => {
    if (!glassInPlace(match, glass, now)) return false
    const dx = x - glass.position.x
    const dz = z - glass.position.z
    const nx = Math.sin(glass.yaw)
    const nz = Math.cos(glass.yaw)
    return Math.abs(dx * nz - dz * nx) < GLASS_HALF_WIDTH + .25 &&
      Math.abs(dx * nx + dz * nz) < GLASS_HALF_THICKNESS + .25
  })) return undefined
  return FLOOR
}

export function respawnPoint(match: Match, now: number, finale: boolean): Vec | undefined {
  const preferred = finale ? { ...SPAWN, z: 15 } : SPAWN
  const landingAt = now + 1400
  const presses = match.presses.filter(press => press.warnAt <= landingAt && press.until > now)
  const clear = (p: Vec) => supportHeight(match, p.x, p.z, now) !== undefined &&
    supportHeight(match, p.x, p.z, landingAt) !== undefined &&
    !presses.some(press => inside({ ...PRESS, x: press.x, z: press.z }, p.x, p.z, .65))
  if (clear(preferred)) return preferred
  let closest: Vec | undefined
  let distance = Infinity
  for (const tile of TILES) {
    const point = { x: tile.x, y: SPAWN.y, z: tile.z }
    const nextDistance = Math.hypot(point.x - preferred.x, point.z - preferred.z)
    if (nextDistance >= distance || !clear(point)) continue
    closest = point
    distance = nextDistance
  }
  return closest
}

function orbit(match: Match, at: number, phase: Phase): BossPose {
  const time = (at - match.startedAt) / 1000
  const drive = DIFFICULTIES[match.difficulty].flight
  const roll = Math.sin(time * 2.08 * drive) * (8 + phase * 2)
  if (phase === 1) {
    const unveil = smooth((at - match.startedAt + ROUND_INTRO) / ROUND_INTRO)
    const move = smooth(time / .95)
    const course = time * 1.08 * drive
    return {
      x: CENTER + move * 8.05 * Math.sin(course),
      y: FLOOR + lerp(10.9 - unveil * 1.4, 6.05 + Math.sin(course * 1.52) * 1.25, move),
      z: lerp(36.8 - unveil * 2.9, 28.2 + Math.cos(course * .83) * 4.7, move),
      yaw: move * Math.sin(course) * 24, roll,
    }
  }
  const sway = time * (phase === 5 ? .53 : .67) * drive + random(match.seed, 2) * 2
  if (phase === 5) {
    const pursuit = match.pursuit
    const x = clamp((pursuit?.x ?? CENTER) + 1.45 * Math.cos(sway), 10.5, 37.5)
    const z = clamp((pursuit?.z ?? CENTER) + 11.5, 19, 38.5)
    return { x, y: FLOOR + 7.15 + .30 * Math.sin(sway * 1.4) + 4.25 * (pursuit?.lift ?? 0), z,
      yaw: Math.atan2(x - (pursuit?.x ?? CENTER), Math.max(2, z - (pursuit?.z ?? CENTER))) * 180 / Math.PI,
      roll: 3.4 * Math.sin(sway * 1.8) }
  }
  return {
    x: CENTER + (8.7 + phase * 1.03) * Math.cos(sway),
    y: FLOOR + 7.1 + phase * .31 + Math.sin(sway * 1.77) * (1.25 + phase * .27),
    z: CENTER + 3.1 + Math.sin(sway + Math.sin(sway * 1.71) * .38) * (6 + phase * .57),
    yaw: -32 * Math.sin(sway), roll,
  }
}

function pursueDefender(match: Match, delta: number, survivors: readonly Actor[]) {
  const previous = match.pursuit
  const center = { x: CENTER, z: CENTER }
  const target = survivors.find(actor => actor.id === match.counter?.target) ??
    survivors.find(actor => actor.id === previous?.target) ??
    survivors.reduce<Actor | undefined>((closest, actor) => {
      const distance = (point: Vec) => Math.hypot(point.x - (previous?.x ?? CENTER), point.z - (previous?.z ?? CENTER))
      return !closest || distance(actor.position) < distance(closest.position) ? actor : closest
    }, undefined)
  const anchor = previous ?? center
  const position = target?.position ?? anchor
  const advance = 1 - Math.exp(-delta * 2.8)
  const critical = phaseHealth(match.difficulty, match.partySize, 4) * .36
  const wantsLift = unit(1 - (match.health - 1) / critical)
  match.pursuit = {
    target: target?.id ?? previous?.target ?? '',
    x: lerp(anchor.x, clamp(position.x, BOUNDS.min, BOUNDS.max), advance),
    z: lerp(anchor.z, clamp(position.z, BOUNDS.min, BOUNDS.max), advance),
    lift: lerp(previous?.lift ?? 0, wantsLift, 1 - Math.exp(-delta * 2.2)),
  }
}

function mixPoint(from: Vec, to: Vec, t: number): Vec {
  return { x: lerp(from.x, to.x, t), y: lerp(from.y, to.y, t), z: lerp(from.z, to.z, t) }
}

function flightPath(match: Match, now: number, phase: Phase): BossPose {
  const path = orbit(match, now, phase)
  const change = match.phaseChange
  if (change && now < change.at + PHASE_TRANSITION) {
    const elapsed = clamp(now - change.at, 0, PHASE_TRANSITION)
    const blend = smooth(elapsed / PHASE_TRANSITION)
    const extrapolate = 650 * (1 - Math.exp(-elapsed / 650))
    const from = {
      x: change.pose.x + change.velocity.x * extrapolate,
      y: change.pose.y + change.velocity.y * extrapolate,
      z: change.pose.z + change.velocity.z * extrapolate,
    }
    Object.assign(path, mixPoint(from, path, blend), {
      yaw: lerp(change.pose.yaw, path.yaw, blend), roll: lerp(change.pose.roll, path.roll, blend),
    })
  }
  const roof = match.roof
  if (roof && now >= roof.at && now < roof.strikeAt + WALL_RELEASE) {
    const progress = unit((now - roof.at) / (roof.strikeAt - roof.at))
    const rush = unit((progress - WALL_LUNGE_START) / (1 - WALL_LUNGE_START))
    const recoilAge = now - roof.strikeAt
    const blend = recoilAge < 0 ? -.10 * smooth(progress / WALL_LUNGE_START) + 1.10 * rush ** 2 :
      (1 - .28 * smooth(recoilAge / 180)) * (1 - smooth(recoilAge / WALL_RELEASE))
    const lean = Math.sign(roof.contact.x - CENTER) * 34
    Object.assign(path, mixPoint(path, roof.approach, blend), { roll: lerp(path.roll, lean, blend) })
  }
  const stagger = match.stagger
  if (stagger && now < stagger.resumeAt + STAGGER_RELEASE) {
    const age = Math.max(0, now - stagger.hitAt)
    const impact = smooth(age / 125)
    const recoil = impact * (.24 + .76 * Math.exp(-Math.max(0, age - 85) / 310))
    const { pose, away } = stagger
    const recovering = smooth((now - stagger.resumeAt) / STAGGER_RELEASE)
    const hurt = { x: pose.x + away.x * recoil * .70, y: pose.y - .50 * recoil - .26 * impact,
      z: pose.z + away.z * recoil * .70 }
    Object.assign(path, mixPoint(hurt, path, recovering), {
      yaw: lerp(pose.yaw, path.yaw, recovering),
      roll: lerp(pose.roll + recoil * 13 * (away.x < 0 ? -1 : 1), path.roll, recovering),
    })
  }
  return path
}

type FlightBlock = { x: number; z: number; halfX: number; halfZ: number; urgency: number }

function flightBlocks(match: Match, now: number, altitude: number): FlightBlock[] {
  const blocked: FlightBlock[] = []
  for (const plan of match.presses) {
    const press = pressAt(plan, now)
    if (!press) continue
    const future = pressAt(plan, now + 360)
    const bottom = pressBottom(press, FLOOR)
    const clearance = altitude + FLIGHT_HALF_HEIGHT
    // Follow the head during its fall. The piston columns remain above it after impact.
    const headSoon = Math.min(bottom, future ? pressBottom(future, FLOOR) : bottom)
    const speedIn = 1 - smooth((headSoon - clearance) / 2.4)
    const urgency = Math.max(speedIn, 1 - smooth((bottom - clearance) / .72)) *
      smooth((now - plan.warnAt) / 410)
    if (urgency <= 0) continue
    blocked.push({ x: plan.x, z: plan.z, halfX: press.support.width / 2 + FLIGHT_HALF_WIDTH,
      halfZ: press.support.depth / 2 + FLIGHT_HALF_DEPTH, urgency })
  }
  for (const glass of match.glass) {
    if (now < glass.dropAt - 480 || now > Math.min(glass.breakAt ?? Infinity, glassFallOut(match, glass) ?? Infinity)) continue
    const progress = unit((now - glass.dropAt) / (glass.landedAt - glass.dropAt))
    const center = mixPoint(glass.origin, glass.position, progress)
    center.y = lerp(glass.origin.y, glass.position.y, progress ** 1.68)
    const verticalGap = Math.abs(center.y - altitude) - (GLASS_HALF_WIDTH + FLIGHT_HALF_HEIGHT)
    const urgency = smooth((now - glass.dropAt + 480) / 430) * (1 - smooth(verticalGap / 2.8))
    if (urgency <= 0) continue
    const landing = smooth((progress - .80) / .20)
    const halfX = lerp(GLASS_HALF_WIDTH, Math.abs(Math.cos(glass.yaw)) * GLASS_HALF_WIDTH +
      Math.abs(Math.sin(glass.yaw)) * GLASS_HALF_THICKNESS, landing)
    const halfZ = lerp(GLASS_HALF_WIDTH, Math.abs(Math.sin(glass.yaw)) * GLASS_HALF_WIDTH +
      Math.abs(Math.cos(glass.yaw)) * GLASS_HALF_THICKNESS, landing)
    blocked.push({ x: center.x, z: center.z, halfX: halfX + FLIGHT_HALF_WIDTH,
      halfZ: halfZ + FLIGHT_HALF_DEPTH, urgency })
  }
  for (const drop of match.collapse) {
    if (now < drop.warnAt - 400 || now >= drop.at + 360) continue
    const tile = TILES[drop.tile]
    const progress = unit((now - drop.warnAt) / (drop.at - drop.warnAt))
    const direction = drop.drift * Math.PI * 2
    const drift = (1 - progress) * 3.8
    const y = FLOOR + 1.3 + 12.7 * (1 - progress ** 1.85)
    const verticalGap = Math.abs(y - altitude) - (1.55 + FLIGHT_HALF_HEIGHT)
    const urgency = smooth((now - drop.warnAt + 400) / 380) * (1 - smooth(verticalGap / 2.5))
    if (urgency <= 0) continue
    blocked.push({ x: tile.x + Math.cos(direction) * drift, z: tile.z + Math.sin(direction) * drift,
      halfX: FLIGHT_HALF_WIDTH + 1.10, halfZ: FLIGHT_HALF_DEPTH + 1.10, urgency })
  }
  return blocked
}

function flightClearance(x: number, z: number, block: FlightBlock) {
  return Math.max(Math.abs(x - block.x) - block.halfX, Math.abs(z - block.z) - block.halfZ)
}

function cutsFlightBlock(from: Vec, x: number, z: number, block: FlightBlock) {
  // If a new blocker descended onto the path, allow a step toward its exit.
  if (flightClearance(from.x, from.z, block) <= 0) return false
  let enter = 0, exit = 1
  for (const [a, b, center, half] of [[from.x, x, block.x, block.halfX], [from.z, z, block.z, block.halfZ]]) {
    const span = b - a
    if (Math.abs(span) < .0001) {
      if (Math.abs(a - center) >= half) return false
      continue
    }
    const low = (center - half - a) / span, high = (center + half - a) / span
    enter = Math.max(enter, Math.min(low, high))
    exit = Math.min(exit, Math.max(low, high))
    if (enter >= exit) return false
  }
  return true
}

function steerFlight(path: BossPose, current: Vec, blocks: readonly FlightBlock[], phase: Phase, motion?: FlightAvoidance): Vec {
  const none = { x: 0, y: 0, z: 0 }
  if (!blocks.length) return none
  // Search for the nearest open bypass aligned with the rails. The clearance
  // starts before a collider overlaps the hull and falls away at the edges.
  const influence = blocks.reduce((amount, block) => {
    const clearance = flightClearance(path.x, path.z, block)
    const crosses = cutsFlightBlock(current, path.x, path.z, block)
    return Math.max(amount, block.urgency * (crosses ? 1 : 1 - smooth(clearance / FLIGHT_FEATHER)))
  }, 0)
  if (influence <= 0) return none

  let best: Vec | undefined
  let least = Infinity
  const evaluate = (x: number, z: number) => {
    if (x < BOUNDS.min + .7 || x > BOUNDS.max - .7 || z < BOUNDS.min + .7 || z > BOUNDS.max - 1.4) return
    if (blocks.some(block => block.urgency >= .68 &&
      (flightClearance(x, z, block) < .015 || cutsFlightBlock(current, x, z, block)))) return
    const continuity = motion ? Math.hypot(x - path.x - motion.x, z - path.z - motion.z) * .62 : 0
    const cost = Math.hypot(x - path.x, z - path.z) + Math.abs(z - path.z) * (phase === 5 ? .16 : .10) +
      Math.abs(x - CENTER) * .07 + continuity
    if (cost < least) { best = { x, y: path.y, z }; least = cost }
  }
  const edgeX = [path.x, current.x]
  const edgeZ = [path.z, current.z]
  for (const block of blocks) {
    const padding = FLIGHT_FEATHER * .42
    edgeX.push(block.x - block.halfX - padding, block.x + block.halfX + padding)
    edgeZ.push(block.z - block.halfZ - padding, block.z + block.halfZ + padding)
  }
  for (const x of edgeX) for (const z of edgeZ) {
    if (x !== path.x || z !== path.z) evaluate(x, z)
  }
  const clear = best ?? current
  return { x: (clear.x - path.x) * influence, y: 0, z: (clear.z - path.z) * influence }
}

function bodyPose(match: Match, now: number, phase: Phase): BossPose {
  const path = flightPath(match, now, phase)
  const motion = match.flightAvoidance
  if (!motion) return path
  const time = clamp((now - motion.at) / 1000, -.18, .28)
  const roof = match.roof
  const steering = roof && now >= roof.at ? now < roof.strikeAt ?
    1 - smooth((now - roof.at) / (roof.strikeAt - roof.at)) : smooth((now - roof.strikeAt) / WALL_RELEASE) : 1
  const x = (motion.x + time * motion.vx) * steering, z = (motion.z + time * motion.vz) * steering
  return { ...path, x: clamp(path.x + x, BOUNDS.min + .7, BOUNDS.max - .7),
    z: clamp(path.z + z, BOUNDS.min + .7, BOUNDS.max - 1.4), roll: path.roll + clamp(motion.vx * -1.15, -12, 12) * steering }
}

function advanceFlightAvoidance(match: Match, now: number, phase: Phase) {
  const motion = match.flightAvoidance
  const delta = motion ? clamp((now - motion.at) / 1000, 0, .125) : .016
  if (!delta) return
  const look = flightPath(match, now + 520, phase)
  const roof = match.roof
  const strike = roof && now >= roof.strikeAt - 650 && now < roof.strikeAt + 260
  const stagger = match.stagger
  if (stagger && now < stagger.hitAt) return
  const danger = strike ? [] : flightBlocks(match, now + 520, look.y)
  const x = motion?.x ?? 0, z = motion?.z ?? 0
  const path = flightPath(match, now, phase)
  const current = { ...path, x: path.x + x, z: path.z + z }
  const next = steerFlight(look, current, danger, phase, motion)
  const aimX = clamp((next.x - x) * 5.6, -13.5, 13.5)
  const aimZ = clamp((next.z - z) * 5.6, -13.5, 13.5)
  const catchUp = 1 - Math.exp(-delta * 11)
  const vx = lerp(motion?.vx ?? 0, aimX, catchUp)
  const vz = lerp(motion?.vz ?? 0, aimZ, catchUp)
  if (Math.abs(x) + Math.abs(z) + Math.abs(vx) + Math.abs(vz) < .015) {
    delete match.flightAvoidance
    return
  }
  match.flightAvoidance = { at: now, x: x + vx * delta, z: z + vz * delta, vx, vz }
}

function bossPose(match: Match, now: number, phase: Phase): BossPose {
  const pose = bodyPose(match, Math.min(now, match.endedAt ?? now), phase)
  if (match.result === 'lost' && match.endedAt !== undefined) {
    const age = (now - match.endedAt) / 1000
    const approach = smooth((age - DEFEAT_TIMING.aim + .35) / (DEFEAT_TIMING.feed - DEFEAT_TIMING.aim))
    const hover = .12 * Math.sin(age * 3.6) * (1 - approach)
    const firedAt = age - DEFEAT_TIMING.feed
    const recoil = firedAt < 0 ? 0 : (1 - Math.exp(-firedAt * 26)) * Math.exp(-firedAt * 3.8)
    const firing = { x: CENTER - 1.8, y: CANNON_RECEIVER.y - 1.15 + .12 * recoil, z: 31.5 - .42 * recoil }
    return { ...mixPoint({ ...pose, y: pose.y + hover }, firing, approach), yaw: pose.yaw * (1 - approach),
      roll: pose.roll * (1 - approach) + 5 * recoil }
  }
  if (match.result !== 'won' || match.endedAt === undefined) return pose
  const age = (now - match.endedAt) / 1000
  const { drop, rupture } = VICTORY_TIMING
  const peak = { x: lerp(pose.x, CANNON_IMPACT.x, .48), y: Math.max(CANNON_IMPACT.y + 3.6, pose.y + .4),
    z: lerp(pose.z, CANNON_IMPACT.z, .53) }
  const rise = smooth(age / drop)
  const fall = unit((age - drop) / (rupture - drop))
  const flight = age < drop ? mixPoint(pose, peak, rise) : mixPoint(peak, CANNON_IMPACT, fall)
  flight.y = age < drop ? flight.y : lerp(peak.y, CANNON_IMPACT.y, fall ** 2)
  return { ...flight, yaw: lerp(pose.yaw, -21, rise) + fall * 64,
    roll: lerp(pose.roll, 12, rise) + fall ** 2 * 89 }
}

export function reboundProgress(match: Match, at: number) {
  if (match.result || match.firstReboundAt === undefined) return undefined
  const elapsed = at - match.firstReboundAt
  return elapsed >= 0 && elapsed < REBOUND_CINEMATIC ? elapsed / REBOUND_CINEMATIC : undefined
}

export function arenaClock(firstReboundAt: number | undefined, time: number) {
  if (firstReboundAt === undefined || time <= firstReboundAt) return time
  const progress = unit((time - firstReboundAt) / REBOUND_REALTIME)
  const delay = REBOUND_DELAY * (progress - Math.sin(progress * Math.PI * 2) / (Math.PI * 2))
  return time - delay
}

function arenaDeadline(match: Match) {
  return Math.round(arenaClock(match.firstReboundAt, match.startedAt + MATCH_DURATION))
}

function combatTime(match: Match, sceneTime: number) {
  const rebound = match.firstReboundAt
  if (rebound === undefined || sceneTime <= rebound) return sceneTime
  if (sceneTime >= rebound + REBOUND_CINEMATIC) return sceneTime + REBOUND_DELAY
  let low = rebound
  let high = rebound + REBOUND_REALTIME
  for (let i = 0; i < 11; i++) {
    const middle = (low + high) * .5
    if (arenaClock(rebound, middle) < sceneTime) low = middle
    else high = middle
  }
  return (low + high) * .5
}

export function arenaRate(firstReboundAt: number | undefined, time: number) {
  if (firstReboundAt === undefined) return 1
  const progress = unit((time - firstReboundAt) / REBOUND_REALTIME)
  return 1 - REBOUND_DELAY / REBOUND_REALTIME * (1 - Math.cos(progress * Math.PI * 2))
}

function damageKey(match: Match, at: number) {
  if (phaseFor(match) === 1 && at >= match.startedAt) return match.startedAt
  const window = match.exposure
  return window && at >= window.openedAt && at < window.until ? window.openedAt : undefined
}

function readPlate(match: Match, now: number): Frame['plate'] {
  if (match.result) return { id: match.plate.id, progress: 0, open: false }
  if (phaseFor(match) === 1 && now >= match.startedAt) return { id: 0, progress: 1, open: true }
  const { id, rearmAt, readyAt } = match.plate
  const window = match.exposure
  if (window && now < window.until) {
    const duration = window.until - window.openedAt
    return { id, progress: 1, open: now >= window.openedAt, remaining: unit((window.until - now) / duration),
      closing: now >= window.until - 825 }
  }
  if (match.counter) return { id, progress: 1, open: false }
  if (now < readyAt) return { id, progress: 0, open: false, rearm: unit((now - rearmAt) / (readyAt - rearmAt)) }
  return { id, progress: 0, open: false }
}

function plateWithDelay(id: number, now: number, delay: number): Match['plate'] {
  return { id, rearmAt: now, readyAt: now + delay }
}

export function createMatch(now: number, seed: number, teachJump = false, difficulty: Difficulty = 'normal', partySize: PartySize = 1, intro = ROUND_INTRO): Match {
  const startedAt = now + intro
  const maxHealth = maxHealthFor(difficulty, partySize)
  return {
    id: `${now.toString(36)}-${(seed >>> 0).toString(36)}`,
    seed: seed >>> 0, startedAt, tick: now, teachJump, difficulty,
    health: maxHealth, maxHealth, partySize, counterCount: 0, glass: [],
    presses: [planPress(startedAt + (difficulty === 'easy' ? 2320 : PRESS_WARNING), PRESS.x, PRESS.z, DIFFICULTIES[difficulty].pressLead, 0)],
    nextPressAt: startedAt + DIFFICULTIES[difficulty].pressEvery, pressCount: 1,
    plate: plateWithDelay(PHASES[0].plate, startedAt, 0),
    attacks: [], nextAttackAt: startedAt + 220, attackCount: 0, phaseAttackCount: 0,
    drones: [], nextDroneAt: startedAt + 2520, droneCount: 0, phaseDroneCount: 0,
    shots: [], shotCount: 0, weaponTimes: [], barrageTimes: [], collapse: [],
  }
}

function choosePoint(match: Match, target: Vec, at: number, offset: number): Vec {
  const id = match.attackCount * 11 + offset * 7
  const point = {
    x: clamp(target.x + (random(match.seed, id) * 2 - 1) * (offset ? 8.7 : 2.6), 7, 41),
    y: FLOOR,
    z: clamp(target.z + (random(match.seed, id + 1) * 2 - 1) * (offset ? 8.7 : 2.6), 7, 41),
  }
  if (floorAt(match, point.x, point.z, at)) return point
  const valid = TILES.filter(tile => floorAt(match, tile.x, tile.z, at))
  const nearest = valid.reduce((best, tile) => Math.hypot(tile.x - point.x, tile.z - point.z) <
    Math.hypot(best.x - point.x, best.z - point.z) ? tile : best)
  return { x: nearest.x, y: FLOOR, z: nearest.z }
}

function laserRows(match: Match, id: string, at: number, azimuth: number, count: number, speed: number, gap: number, lesson = false) {
  const edge = LASER_EDGE * (Math.abs(Math.cos(azimuth)) + Math.abs(Math.sin(azimuth)))
  const offset = -edge + .2
  const duration = (edge - offset) / speed * 1000
  const slowdown = lesson ? LESSON_SLOW_INTERVAL * LESSON_SPEED_LOSS : 0
  for (let i = 0; i < count; i++) {
    const teaches = lesson && i === 0
    const enter = at + i * gap / speed * 1000 + (i > 0 ? slowdown : 0)
    match.attacks.push({
      kind: 'laser', id: `${id}-${i}`, at: enter, offset,
      azimuth, speed, width: 1.38, until: enter + duration + (teaches ? slowdown : 0),
      ...(teaches ? { lesson } : {}),
    })
  }
}

function isLaserWave(attackCount: number) {
  return attackCount % 2 === 0
}

function launch(match: Match, launchedAt: number, actors: readonly Actor[]) {
  const phase = phaseFor(match)
  const rules = PHASES[phase - 1]
  const pattern = match.attackCount++
  const sequence = match.phaseAttackCount++
  const laser = phase >= 3 && isLaserWave(sequence)
  if (laser) {
    const wave = sequence / 2
    const lesson = phase === 3 && sequence === 0 && match.teachJump
    const entry = wave + phase - 3
    const angle = SWEEP_ANGLES[entry % SWEEP_ANGLES.length]
    const speed = (phase === 3 ? 9.3 : phase === 5 ? 12.3 : 10.2) * DIFFICULTIES[match.difficulty].laserSpeed
    const firstCascade = phase === 4 && wave === 0
    const crossfire = phase === 4 && wave > 0 && (wave % 2 === 0 || match.difficulty === 'hard')
    const baseRows = match.difficulty === 'easy' || phase === 3 || firstCascade || crossfire ? 1 : 2
    const extraRow = actors.length >= 3 && !lesson && !firstCascade && !crossfire && (wave % 2 === 1 || actors.length === 4) ? 1 : 0
    laserRows(match, `laser-${pattern}-piso`, launchedAt, angle, baseRows + extraRow, speed, 14.5, lesson)
    if (match.difficulty !== 'easy' && (crossfire || phase === 5 && (wave % 2 !== 0 || match.difficulty === 'hard'))) {
      laserRows(match, `laser-${pattern}-diagonal`, launchedAt + (phase === 5 && match.difficulty === 'hard' ? 2700 : 4100),
        SWEEP_ANGLES[(entry + 2) % SWEEP_ANGLES.length], 1, speed, 12)
    }
    if (phase === 5 && match.difficulty === 'hard') {
      laserRows(match, `laser-${pattern}-flanco`, launchedAt + 4700,
        SWEEP_ANGLES[(entry + 4) % SWEEP_ANGLES.length], 1, speed, 12)
    }
  }
  if (!laser) {
    const baseCount = phase === 1 || match.difficulty === 'easy' ? 1 : rules.fragments + (match.difficulty === 'hard' ? 1 : 0)
    const extra = actors.length >= 4 ? 2 : actors.length >= 3 ? 1 : actors.length === 2 && phase >= 3 ? 1 : 0
    const active = match.attacks.filter(attack => attack.kind === 'blast' && attack.until > launchedAt).length
    const hardLate = match.difficulty === 'hard' && phase >= 4
    const limit = hardLate ? phase === 5 ? (actors.length >= 2 ? 2 : 1) : (actors.length >= 3 ? 3 : 2) : MAX_BLASTS
    const count = Math.min(baseCount + extra, limit - active)
    const origin = bodyPose(match, launchedAt, phase)
    for (let i = 0; i < count; i++) {
      const at = launchedAt + (hardLate ? HARD_MISSILE_LEAD + i * HARD_MISSILE_GAP : 1450 + i * 305)
      const target = actors[(pattern + i) % actors.length]?.position ?? centerPoint
      match.attacks.push({
        kind: 'blast', id: `blast-${pattern}-${i}`, launchedAt: launchedAt + i * (hardLate ? HARD_MISSILE_GAP : 150),
        at, until: at + 630, origin, point: choosePoint(match, target, at, i),
        radius: (phase === 1 ? 1.9 : 2.45) + phase * .17,
      })
    }
  }
}

function drawLaser(plan: LaserPlan, now: number): Sweep | undefined {
  const age = now - plan.at
  const slowdown = plan.lesson ? Math.min(age, LESSON_SLOW_INTERVAL) * LESSON_SPEED_LOSS : 0
  const offset = plan.offset + (age - slowdown) * plan.speed / 1000
  const normalX = Math.cos(plan.azimuth)
  const normalZ = Math.sin(plan.azimuth)
  const baseX = normalX * offset
  const baseZ = normalZ * offset
  const dirX = -normalZ
  const dirZ = normalX
  let from = -Infinity
  let to = Infinity
  // Clip the moving line to the wall just beyond the playable floor.
  for (const [base, direction] of [[baseX, dirX], [baseZ, dirZ]]) {
    if (Math.abs(direction) < 1e-6) {
      if (Math.abs(base) > LASER_EDGE) return undefined
      continue
    }
    const a = (-LASER_EDGE - base) / direction
    const b = (LASER_EDGE - base) / direction
    from = Math.max(from, Math.min(a, b))
    to = Math.min(to, Math.max(a, b))
  }
  if (to - from < .02) return undefined
  const point = (distance: number) => ({
    x: CENTER + baseX + dirX * distance, y: FLOOR + .48, z: CENTER + baseZ + dirZ * distance,
  })
  const speed = plan.speed * (plan.lesson && age < LESSON_SLOW_INTERVAL ? 1 - LESSON_SPEED_LOSS : 1)
  return { kind: 'laser', id: plan.id, warning: false, at: plan.at, until: plan.until, from: point(from), to: point(to),
    width: plan.width, velocity: { x: normalX * speed, y: 0, z: normalZ * speed } }
}

type ArenaObstacle = {
  kind: 'press' | 'glass'; position: Vec; yaw: number
  halfWidth: number; halfDepth: number; bottom: number; top: number
}

function pressObstacle(press: PressView): ArenaObstacle {
  const { x, z, width, depth, height } = press.support
  const bottom = pressBottom(press, FLOOR)
  return { kind: 'press', position: { x, y: bottom, z }, yaw: 0,
    halfWidth: width / 2, halfDepth: depth / 2, bottom, top: bottom + height }
}

function arenaObstacles(match: Match, now: number): ArenaObstacle[] {
  const obstacles: ArenaObstacle[] = []
  for (const plan of match.presses) {
    const press = pressAt(plan, now)
    if (press) obstacles.push(pressObstacle(press))
  }
  for (const glass of match.glass) {
    if (!glassInPlace(match, glass, now)) continue
    obstacles.push({ kind: 'glass', position: glass.position, yaw: glass.yaw,
      halfWidth: GLASS_HALF_WIDTH, halfDepth: GLASS_HALF_THICKNESS,
      bottom: glass.position.y - GLASS_HALF_HEIGHT, top: glass.position.y + GLASS_HALF_HEIGHT })
  }
  return obstacles
}

function firstObstacle(from: Vec, to: Vec, obstacles: readonly ArenaObstacle[], padding = 0) {
  let best: { obstacle: ArenaObstacle; fraction: number } | undefined
  for (const obstacle of obstacles) {
    if (from.y < obstacle.bottom - padding || from.y > obstacle.top + padding) continue
    const { position, yaw, halfWidth, halfDepth } = obstacle
    const nx = Math.sin(yaw), nz = Math.cos(yaw)
    const x = from.x - position.x, z = from.z - position.z
    const dx = to.x - from.x, dz = to.z - from.z
    const axes = [
      { start: x * nz - z * nx, change: dx * nz - dz * nx, half: halfWidth + padding },
      { start: x * nx + z * nz, change: dx * nx + dz * nz, half: halfDepth + padding },
    ]
    let near = -Infinity
    let far = best?.fraction ?? 1
    for (const axis of axes) {
      if (Math.abs(axis.change) < 1e-6) {
        if (Math.abs(axis.start) > axis.half) far = -Infinity
        continue
      }
      const a = (-axis.half - axis.start) / axis.change
      const b = (axis.half - axis.start) / axis.change
      near = Math.max(near, Math.min(a, b))
      far = Math.min(far, Math.max(a, b))
    }
    const fraction = Math.max(0, near)
    if (fraction <= far) best = { obstacle, fraction }
  }
  return best
}

function traceSweep(beam: Sweep, obstacles: readonly ArenaObstacle[]): Sweep {
  const hit = firstObstacle(beam.from, beam.to, obstacles)
  if (!hit) return beam
  return { ...beam, to: mixPoint(beam.from, beam.to, hit.fraction), impact: hit.obstacle.kind }
}

function activeSweeps(match: Match, now: number, obstacles: readonly ArenaObstacle[]) {
  return match.attacks.flatMap(attack => {
    if (attack.kind !== 'laser' || now < attack.at || now >= attack.until) return []
    const beam = drawLaser(attack, now)
    return beam ? [traceSweep(beam, obstacles)] : []
  })
}

function touchesSweep({ from, to, width }: Sweep, position: Vec, radius = 0) {
  const x = to.x - from.x, z = to.z - from.z
  const square = x * x + z * z
  if (square < .001) return false
  const t = ((position.x - from.x) * x + (position.z - from.z) * z) / square
  return t >= 0 && t <= 1 &&
    Math.hypot(position.x - from.x - t * x, position.z - from.z - t * z) <= width * .5 + radius
}

function drawBlast(plan: BlastPlan, now: number): Hazard {
  const t = unit((now - plan.launchedAt) / (plan.at - plan.launchedAt))
  const { origin, point } = plan
  const projectile = {
    x: lerp(origin.x, point.x, t),
    y: lerp(origin.y, point.y, t) + Math.sin(t * Math.PI) * 4.6,
    z: lerp(origin.z, point.z, t),
  }
  const heading = {
    x: point.x - origin.x,
    y: point.y - origin.y + Math.cos(t * Math.PI) * Math.PI * 4.6,
    z: point.z - origin.z,
  }
  return { kind: 'blast', id: plan.id, warning: now < plan.at, at: plan.at, until: plan.until, point, projectile, heading, radius: plan.radius }
}

function deployGuard(match: Match, now: number, phase: Phase, actors: readonly Actor[]) {
  if (phase < 4 || now < match.nextDroneAt || !actors.length) return false
  const wave = DIFFICULTIES[match.difficulty].guards[phase === 4 ? 0 : 1]
  if (match.phaseDroneCount >= wave.count) return false
  const alive = match.drones.filter(drone => drone.deadAt === undefined && drone.retreatAt === undefined)
  if (alive.length >= wave.alive || match.drones.length >= MAX_GUARD_MODELS ||
      match.exposure && now < match.exposure.openedAt + 1400) {
    match.nextDroneAt = now + 400
    return false
  }

  const id = match.droneCount + 1
  const side = random(match.seed, id * 43) < .5 ? -1 : 1
  const preferred = CENTER + side * 14.8
  const nearDefender = (tile: Tile) => Math.min(...actors.map(({ position }) => Math.hypot(position.x - tile.x, position.z - tile.z)))
  const lastGuard = alive[alive.length - 1]
  const hatchAt = now + DRONE_ENTRY
  const obstacles = arenaObstacles(match, hatchAt)
  let best: Tile | undefined
  let bestScore = Infinity
  for (const tile of TILES) {
    const distance = nearDefender(tile)
    const hatch = { x: tile.x, y: FLOOR + .72, z: tile.z }
    if (distance < 6.3 || !floorAt(match, tile.x, tile.z, hatchAt + 1600) ||
        firstObstacle(hatch, hatch, obstacles, .77) ||
        alive.some(guard => Math.hypot(guard.x - tile.x, guard.z - tile.z) < 3.3)) continue
    const inFormation = lastGuard && (lastGuard.x < CENTER) === (tile.x < CENTER)
    const score = Math.abs(distance - 10.7) + Math.abs(preferred - tile.x) * .16 + (inFormation ? 1.5 : 0)
    if (score < bestScore) {
      best = tile
      bestScore = score
    }
  }
  if (!best) {
    match.nextDroneAt = now + 400
    return false
  }

  const maxHealth = match.difficulty === 'hard' ? 3 : 2
  match.droneCount = id
  match.phaseDroneCount++
  match.nextDroneAt = now + wave.interval
  match.drones.push({ id, x: best.x, y: FLOOR + .72, z: best.z, at: now, health: maxHealth, maxHealth })
  return true
}

function orbitDrones(match: Match, now: number, phase: Phase, delta: number, actors: readonly Actor[]) {
  let changed = deployGuard(match, now, phase, actors)
  const obstacles = match.drones.length ? arenaObstacles(match, now) : []
  const sweeps = match.drones.length ? activeSweeps(match, now, obstacles) : []
  for (const drone of match.drones) {
    if (drone.deadAt !== undefined || drone.retreatAt !== undefined || now < drone.at + DRONE_ENTRY) continue
    const crushed = firstObstacle(drone, drone, obstacles, .59)
    if (crushed || sweeps.some(beam => touchesSweep(beam, drone, .42))) {
      drone.deadAt = now
      drone.health = 0
      changed = true
      continue
    }
    if (!floorAt(match, drone.x, drone.z, now)) {
      drone.retreatAt = now
      changed = true
      continue
    }
    if (drone.strikeAt !== undefined) {
      if (now < drone.strikeAt + DRONE_RECOVERY) continue
      delete drone.strikeAt
      changed = true
    }
    const target = actors.reduce<Vec | undefined>((best, actor) => {
      const p = actor.position
      if (actor.lives <= 0 || p.y < FLOOR - .3 || p.y > FLOOR + 5.4) return best
      return best && Math.hypot(drone.x - best.x, drone.z - best.z) <= Math.hypot(drone.x - p.x, drone.z - p.z) ? best : p
    }, undefined)
    if (target) {
      const x = target.x - drone.x
      const z = target.z - drone.z
      const distance = Math.hypot(x, z)
      const blocked = (to: Vec) => firstObstacle(drone, to, obstacles, .59) !== undefined
      if (distance <= DRONE_STRIKE_RADIUS - .20 && !blocked(target)) {
        const strikeAt = now + DRONE_WINDUP
        const crowded = match.drones.some(other => other !== drone && other.strikeAt !== undefined &&
          other.deadAt === undefined && other.retreatAt === undefined &&
          Math.abs(other.strikeAt - strikeAt) < 650 &&
          Math.hypot(other.x - target.x, other.z - target.z) <= DRONE_STRIKE_RADIUS)
        if (crowded) continue
        drone.strikeAt = strikeAt
        changed = true
      } else if (distance > .02) {
        const advance = Math.min(distance, delta * 3.05 * DIFFICULTIES[match.difficulty].flight)
        const heading = Math.atan2(z, x)
        const side = drone.id % 2 ? 1 : -1
        for (const turn of [0, side * .94, -side * .94, side * 1.53, -side * 1.53]) {
          const next = { x: drone.x + Math.cos(heading + turn) * advance, y: drone.y, z: drone.z + Math.sin(heading + turn) * advance }
          if (blocked(next) || !floorAt(match, next.x, next.z, now)) continue
          Object.assign(drone, next)
          if (sweeps.some(beam => touchesSweep(beam, drone, .42))) {
            drone.deadAt = now
            drone.health = 0
            changed = true
          }
          break
        }
      }
    }
  }
  const kept = match.drones.filter(drone => (drone.deadAt === undefined || now - drone.deadAt < 720) &&
    (drone.retreatAt === undefined || now - drone.retreatAt < 1750))
  if (kept.length !== match.drones.length) {
    match.drones = kept
    changed = true
  }
  return changed
}

function shuffled<T>(values: readonly T[], seed: number, salt: number) {
  const order = [...values]
  for (let i = order.length - 1; i > 0; i--) {
    const index = Math.floor(random(seed, salt + i) * (i + 1))
    const value = order[i]
    order[i] = order[index]
    order[index] = value
  }
  return order
}

function collapseSector(match: Match, sector: number, firstAt: number) {
  const order = shuffled([0, 1, 2, 3], match.seed, 401 + sector * 11)
  order.forEach((part, i) => {
    const tile = sector * TILE_PARTS + part
    const at = firstAt + i * 240
    match.collapse.push({ tile, warnAt: at - COLLAPSE_WARNING, at, drift: random(match.seed, 880 + tile) })
  })
}

function collapseCorners(match: Match, now: number, phase: Phase) {
  if (match.difficulty === 'hard') {
    const count = PHASES[phase - 1].brokenSectors * TILE_PARTS
    collapseHardTiles(match, now + (phase === 4 ? 5700 : 1860), count, 106 + phase * 17)
    return
  }
  const remaining = [0, 2, 6, 8].filter(sector =>
    !match.collapse.some(event => Math.floor(event.tile / TILE_PARTS) === sector))
  const count = PHASES[phase - 1].brokenSectors - Number(phase === 4 && match.difficulty === 'easy')
  shuffled(remaining, match.seed, 106 + phase * 17).slice(0, count)
    .forEach((sector, index) => collapseSector(match, sector, now + (phase === 4 ? 5700 + index * 5200 : 1860 + index * 720)))
}

function collapseFinale(match: Match, at: number) {
  if (match.difficulty === 'hard') {
    collapseHardTiles(match, at + 2820, 8, 621)
    return
  }
  const wing = TILES.filter(tile => tile.z > 19 && tile.z < 29 && (tile.x < 12 || tile.x > 36))
  shuffled(wing, match.seed, 621).slice(0, match.difficulty === 'easy' ? 2 : wing.length).forEach((tile, index) => {
    const impact = at + 2820 + index * 450
    match.collapse.push({ tile: tile.id, at: impact, warnAt: impact - COLLAPSE_WARNING, drift: random(match.seed, 910 + tile.id) })
  })
}

function collapseHardTiles(match: Match, firstAt: number, count: number, salt: number) {
  const dropping = new Set(match.collapse.map(event => event.tile))
  let safe = TILES.filter(tile => !dropping.has(tile.id))
  let at = firstAt
  for (const candidate of shuffled(safe, match.seed, salt)) {
    if (count === 0 || safe.length <= 16) break
    const remainder = safe.filter(tile => tile.id !== candidate.id)
    const connected = new Set([remainder[0]])
    const frontier = [remainder[0]]
    for (let i = 0; i < frontier.length; i++) {
      const tile = frontier[i]
      for (const next of remainder) {
        const distance = Math.abs(tile.x - next.x) + Math.abs(tile.z - next.z)
        if (connected.has(next) || Math.abs(distance - tile.width) > .01) continue
        connected.add(next)
        frontier.push(next)
      }
    }
    if (connected.size !== remainder.length) continue
    match.collapse.push({ tile: candidate.id, at, warnAt: at - COLLAPSE_WARNING,
      drift: random(match.seed, 910 + candidate.id) })
    safe = remainder
    count--
    at += 365 + Math.round(280 * random(match.seed, salt + candidate.id + 37))
  }
}

function canLaunch(phase: Phase, match: Match, now: number) {
  if (phase === 2 && match.difficulty !== 'hard' || match.exposure) return false
  if (match.difficulty === 'easy' && (match.counter || match.presses.some(plan =>
    now + LASER_CAMERA_LEAD >= plan.warnAt && now < plan.at + 450))) return false
  return !(match.roof && now < match.roof.strikeAt + 1350)
}

function glassFallOut(match: Match, glass: Glass) {
  return match.collapse.find(drop => drop.tile === glass.tile)?.at
}

function glassInPlace(match: Match, glass: Glass, now: number) {
  return glass.landedAt <= now && now < Math.min(glass.breakAt ?? Infinity, glassFallOut(match, glass) ?? Infinity)
}

function availableGlass(match: Match, now: number) {
  return match.glass.filter(glass => glass.crackedAt === undefined && glassInPlace(match, glass, now))
}

function chooseGlass(match: Match, target: Vec, source: Vec, until: number, nextId: number, strikeAt: number) {
  const remaining = TILES.filter(tile => floorAt(match, tile.x, tile.z, until))
  const originalEntry = remaining.find(tile => tile.x > CENTER && tile.x < CENTER + 4 && tile.z < 12)
  const entry = originalEntry ?? (match.difficulty === 'hard' ? [...remaining].sort((a, b) =>
    Math.hypot(a.x - SPAWN.x, a.z - SPAWN.z) - Math.hypot(b.x - SPAWN.x, b.z - SPAWN.z))[0] : undefined)
  const reachable = new Set<Tile>(entry ? [entry] : [])
  for (const tile of reachable) {
    for (const next of remaining) {
      if (Math.abs(next.x - tile.x) + Math.abs(next.z - tile.z) <= tile.width + .01) reachable.add(next)
    }
  }
  const selected: Glass[] = []
  for (let band = 0; band < 3; band++) {
    const positionsFor = (tile: Tile) => {
      if (selected.some(piece => piece.tile === tile.id)) return []
      const dz = (random(match.seed, nextId * 31 + tile.id) - .5) * 1.45
      // Try either edge when the panel needs more space behind it for cover.
      return [0, -1.65, 1.65].flatMap(offset => {
        const position = { x: tile.x + offset, y: FLOOR + GLASS_HALF_HEIGHT, z: tile.z + dz }
        const yaw = Math.atan2(source.x - position.x, source.z - position.z)
        if (Math.hypot(position.x - source.x, position.z - source.z) < 5 ||
          !floorAt(match, position.x - Math.sin(yaw) * GLASS_COVER_DISTANCE,
            position.z - Math.cos(yaw) * GLASS_COVER_DISTANCE, until)) return []
        const teaching = match.firstReboundAt === undefined
        const score = Math.abs(Math.hypot(target.x - position.x, target.z - position.z) - (teaching ? 6.4 : 8.5)) *
          (teaching ? .70 : .42) + (teaching && position.z < target.z - 1 ? 3.4 : 0) +
          3.6 * random(match.seed, nextId * 19 + tile.id) + .48 * Math.abs(offset) +
          selected.reduce((penalty, glass) => penalty + Math.max(0, 7 - Math.abs(glass.position.x - position.x)) * .29, 0)
        return [{ tile, position, score, yaw }]
      })
    }
    const local = [...reachable].filter(tile => Math.floor((tile.z - BOUNDS.min) / TILE_SPAN) === band).flatMap(positionsFor)
    const candidates = local.length || match.difficulty !== 'hard' ? local : [...reachable].flatMap(positionsFor)
    const landing = candidates.sort((a, b) => a.score - b.score)[0]
    if (!landing) return []
    const { tile, position, yaw } = landing
    const dropAt = strikeAt + 260 + band * 105
    selected.push({
      id: nextId * 3 + band, tile: tile.id, position, yaw,
      origin: { x: position.x + 1.28 - band * .96, y: FLOOR + 14.7 + band * .64, z: position.z - 1.65 + band * 1.12 },
      dropAt, landedAt: dropAt + GLASS_FALL,
    })
  }
  if (match.firstReboundAt === undefined) {
    const distance = ({ position }: Glass) => Math.hypot(target.x - position.x, target.z - position.z) +
      (position.z < target.z - 1 ? 4 : 0)
    selected.sort((a, b) => distance(a) - distance(b))
    selected.forEach((glass, index) => {
      glass.dropAt = strikeAt + 260 + index * 105
      glass.landedAt = glass.dropAt + GLASS_FALL
    })
  }
  return selected
}

function startCounter(match: Match, now: number, actors: readonly Actor[], phase: Phase) {
  const target = actors[match.counterCount % actors.length]
  const nextId = match.counterCount + 1
  let chargeAt = now
  const charge = match.firstReboundAt === undefined ? FIRST_BEAM_CHARGE : BEAM_CHARGE
  if (!availableGlass(match, now).length) {
    const pose = bodyPose(match, now, phase)
    const side = pose.x < CENTER ? -1 : 1
    const contact = { x: CENTER + side * 20, y: FLOOR + 9.7, z: pose.z < 28 ? 25.8 : 33 }
    const approach = { ...contact, x: contact.x - side * 4.9, y: contact.y - .8 }
    const strikeAt = now + WALL_WINDUP
    const end = strikeAt + GLASS_FALL + 470 + charge + PHASES[phase - 1].tracking
    const source = orbit(match, strikeAt + 295 + GLASS_FALL + charge, phase)
    const maybeGlass = chooseGlass(match, target.position, source, end, nextId, strikeAt)
    if (maybeGlass.length !== 3) return false
    match.glass = maybeGlass
    match.roof = { id: nextId, at: now, strikeAt, contact, approach }
    chargeAt = Math.max(...maybeGlass.map(glass => glass.landedAt)) - 175
  }
  const fireAt = chargeAt + charge
  match.counter = {
    id: ++match.counterCount, target: target.id, at: now, chargeAt, fireAt,
    until: fireAt + PHASES[phase - 1].tracking + ORB_VENT,
    aim: { ...target.position, y: target.position.y + .92 }, samples: [],
  }
  return true
}

function reservePress(match: Match, warnAt: number, x: number, z: number, lead: number, glassId?: number) {
  let earliest = Infinity
  let chosen = 0
  for (let slot = 0; slot < MAX_PRESSES; slot++) {
    const used = match.presses.filter(press => press.slot === slot)
    const freeAt = used.reduce((next, press) => Math.max(next, press.until + 80), warnAt)
    if (freeAt < earliest) {
      earliest = freeAt
      chosen = slot
    }
  }
  const press = planPress(earliest, x, z, lead, chosen, glassId)
  match.presses.push(press)
  return press
}

function cleanGlass(match: Match, at: number) {
  const hardFinale = match.difficulty === 'hard' && phaseFor(match) === 5
  const stagger = match.difficulty === 'easy' ? 1980 : hardFinale ? 1150 : 820
  const timing = DIFFICULTIES[match.difficulty]
  const firstWarning = hardFinale ? match.attacks.reduce((warning, attack) =>
    attack.kind === 'blast' && attack.until > at ?
      Math.max(warning, attack.at + HARD_PRESS_CLEARANCE - PRESS_EXTRA_WARNING - timing.pressLead) : warning, at) : at
  const intact = match.glass.filter(glass => glass.breakAt === undefined &&
    (glassFallOut(match, glass) ?? Infinity) > at)
  intact.forEach((glass, index) => {
    const warning = Math.max(firstWarning + 140 + index * stagger, glass.landedAt)
    const press = reservePress(match, warning, glass.position.x, glass.position.z, timing.pressLead, glass.id)
    glass.breakAt = press.at
  })
}

function schedulePressure(match: Match, now: number, phase: Phase, actors: readonly Actor[]) {
  if (now < match.nextPressAt || !actors.length) return false
  const difficulty = match.difficulty
  const rule = DIFFICULTIES[difficulty]
  if (difficulty === 'easy' && (match.counter || match.exposure ||
    match.attacks.some(attack => now < attack.until))) return false
  const active = match.presses.filter(press => now < press.until)
  const hardFinale = difficulty === 'hard' && phase === 5
  const impact = now + PRESS_EXTRA_WARNING + rule.pressLead
  const lostTiles = hardFinale ? match.collapse.filter(drop => drop.at <= impact + 630).length : 0
  const maxPresses = hardFinale ? (TILES.length - lostTiles <= 24 ? 1 : 2) :
    Math.min(MAX_PRESSES, rule.maxPresses + Math.floor(actors.length / 2))
  if (active.length >= maxPresses) return false
  if (hardFinale && match.attacks.some(attack => attack.kind === 'blast' && attack.launchedAt <= impact &&
    Math.abs(attack.at - impact) < HARD_PRESS_CLEARANCE)) return false
  const baseCount = difficulty === 'hard' && phase >= 3 && match.pressCount % 3 !== 0 ||
    difficulty === 'normal' && phase === 5 && match.pressCount % 4 === 0 ? 2 : 1
  const count = hardFinale ? 1 : baseCount + (actors.length >= 3 ? 1 : 0)
  for (let index = 0; index < Math.min(count, maxPresses - active.length); index++) {
    const target = actors[(match.pressCount + index) % actors.length].position
    const strikeAt = impact + index * 380
    const path = [-360, -140, 220, 690, 1110, 1420].map(elapsed => bodyPose(match, strikeAt + elapsed, phase))
    const candidates = TILES.filter(tile => floorAt(match, tile.x, tile.z, impact + 630) && !match.glass.some(glass =>
      glass.breakAt === undefined && Math.abs(tile.x - glass.position.x) < PRESS.width / 2 + GLASS_HALF_WIDTH &&
      Math.abs(tile.z - glass.position.z) < PRESS.depth / 2 + GLASS_HALF_WIDTH) &&
      !match.presses.some(press => now < press.until && Math.abs(press.x - tile.x) < PRESS.width + .3 &&
        Math.abs(press.z - tile.z) < PRESS.depth + .3))
    const intrusion = (tile: Tile) => path.reduce((risk, pose) => Math.max(risk,
      1 - smooth(Math.max(Math.abs(tile.x - pose.x) - PRESS.width / 2 - FLIGHT_HALF_WIDTH,
        Math.abs(tile.z - pose.z) - PRESS.depth / 2 - FLIGHT_HALF_DEPTH) / 3.5)), 0)
    const choices = candidates.map(tile => ({
      tile, score: Math.abs(Math.hypot(tile.x - target.x, tile.z - target.z) - (index ? 8 : 1)) +
        random(match.seed, match.pressCount * 19 + tile.id) * 2.3 + 22 * intrusion(tile),
    }))
    const slot = choices.sort((a, b) => a.score - b.score)[0]?.tile
    if (slot) reservePress(match, now + index * 380, slot.x, slot.z, rule.pressLead)
  }
  match.pressCount++
  const delay = hardFinale ? rule.pressEvery + lostTiles * 95 :
    rule.pressEvery - (actors.length - 1) * 275 - (phase - 1) * (difficulty === 'hard' ? 185 : 125)
  match.nextPressAt = now + delay
  return true
}

function sampledAim(counter: CounterPlan, now: number, lag: number) {
  const first = counter.samples[0]
  const next = counter.samples[1]
  if (!first) return counter.aim
  if (!next) return { ...first.position, y: first.position.y + .92 }
  const amount = unit((now - lag - first.at) / (next.at - first.at))
  const aim = mixPoint(first.position, next.position, amount)
  return { ...aim, y: aim.y + .92 }
}

function beamOrigin(boss: Vec, aim: Vec): Vec {
  const length = Math.hypot(aim.x - boss.x, aim.y - boss.y, aim.z - boss.z)
  return mixPoint(boss, aim, length > 1.65 ? 1.65 / length : 0)
}

function glassIntercept(from: Vec, aim: Vec, glass: Pick<Glass, 'position' | 'yaw'>, beamRadius: number) {
  const nx = Math.sin(glass.yaw)
  const nz = Math.cos(glass.yaw)
  const local = (p: Vec) => {
    const x = p.x - glass.position.x
    const z = p.z - glass.position.z
    return [x * nz - z * nx, x * nx + z * nz]
  }
  const enter = local(from)
  const exit = local(aim)
  // Cover follows the arena plane even when the eye or the player is airborne.
  const half = [GLASS_HALF_WIDTH, GLASS_HALF_THICKNESS]
  let first = 0
  let last = 1
  for (let axis = 0; axis < half.length; axis++) {
    const pad = half[axis] + beamRadius
    const change = exit[axis] - enter[axis]
    if (Math.abs(change) < 1e-6) {
      if (Math.abs(enter[axis]) > pad) return Infinity
      continue
    }
    const low = (-pad - enter[axis]) / change
    const high = (pad - enter[axis]) / change
    first = Math.max(first, Math.min(low, high))
    last = Math.min(last, Math.max(low, high))
    if (first > last) return Infinity
  }
  return first
}

function orbRadius(finale: boolean) {
  return finale ? .49 : .34
}

export function paneProvidesCover(pane: GlassView) {
  return pane.stage === 'ready' || pane.stage === 'cracked'
}

export function hasBeamCover(frame: Frame, avatar: Vec) {
  const beam = frame.counter
  return !!beam && (beam.stage === 'charging' || beam.stage === 'tracking') && avatar.y >= FLOOR - .25 &&
    frame.glass.some(pane => paneProvidesCover(pane) &&
      glassIntercept(beam.from, avatar, pane, orbRadius(frame.finale)) < Infinity)
}

function demoCoverSource(frame: Frame): Vec | undefined {
  if (frame.counter?.stage === 'charging' || frame.counter?.stage === 'tracking') return frame.counter.from
  if (!frame.counter && frame.phase >= 2 && frame.stage === 'flight') return frame.boss
  return undefined
}

export function demoHasCover(frame: Frame, position: Vec) {
  const source = demoCoverSource(frame)
  return !!source && position.y >= FLOOR - .25 && frame.glass.some(pane =>
    (frame.counter ? paneProvidesCover(pane) : pane.stage === 'ready') &&
    glassIntercept(source, position, pane, orbRadius(frame.finale)) < Infinity)
}

const demoTileCenters = TILES.map(tile => ({ x: tile.x, y: SPAWN.y, z: tile.z }))
const demoFootprint = [[0, 0], [.36, 0], [-.36, 0], [0, .36], [0, -.36]]
function demoFirmFloor(match: Match, x: number, z: number, at: number) {
  return demoFootprint.every(([dx, dz]) => floorAt(match, x + dx, z + dz, at))
}

export function demoSafePoint(match: Match, frame: Frame, position: Vec) {
  const now = frame.at
  const source = demoCoverSource(frame)
  const clear = (point: Vec) => supportHeight(match, point.x, point.z, now) !== undefined &&
    demoFirmFloor(match, point.x, point.z, now + 1450) &&
    !frame.presses.some(press => press.stage !== 'retracting' &&
      inside(press.support, point.x, point.z, .6)) &&
    !frame.hazards.some(hazard => hazard.kind === 'blast' &&
      Math.hypot(hazard.point.x - point.x, hazard.point.z - point.z) < hazard.radius + .45)
  const nearestClear = (points: Vec[]) => points.filter(clear).sort((a, b) =>
    Math.hypot(a.x - position.x, a.z - position.z) - Math.hypot(b.x - position.x, b.z - position.z))[0]
  if (!demoFirmFloor(match, position.x, position.z, now + 1450)) {
    const sideSteps = [2.0, 3.6, 5.7].flatMap(radius => Array.from({ length: 8 }, (_, i) => {
      const angle = i * Math.PI / 4
      return { x: position.x + radius * Math.cos(angle), y: SPAWN.y, z: position.z + radius * Math.sin(angle) }
    }))
    return nearestClear([...sideSteps, ...demoTileCenters])
  }
  if (source && !demoHasCover(frame, position)) {
    const width = orbRadius(frame.finale)
    const options: Vec[] = []
    for (const pane of frame.glass.filter(piece => piece.stage === 'ready')) {
      const dx = pane.position.x - source.x
      const dz = pane.position.z - source.z
      const distance = Math.hypot(dx, dz)
      if (distance < 1.5) continue
      const x = dx / distance
      const z = dz / distance
      for (const depth of [2.35, 3.3, 4.5]) {
        for (const side of [0, -.9, .9]) {
          const point = { x: pane.position.x + x * depth + z * side, y: SPAWN.y, z: pane.position.z + z * depth - x * side }
          if (glassIntercept(source, point, pane, width) < 1) options.push(point)
        }
      }
    }
    const nearest = nearestClear(options)
    if (nearest) return nearest
    const candidate = nearestClear(demoTileCenters.filter(point => demoHasCover(frame, point)))
    if (candidate) return candidate
  }
  const droneThreat = frame.drones.some(guard => guard.deadAt === undefined && guard.retreatAt === undefined &&
    guard.strikeAt !== undefined && guard.strikeAt - now < 550 &&
    Math.hypot(guard.x - position.x, guard.z - position.z) < DRONE_STRIKE_RADIUS + .25)
  if (!clear(position) || droneThreat) return nearestClear(demoTileCenters)
  return undefined
}

// Timed native walking does not resolve scene geometry. Only use it where the
// whole segment has room for the avatar and will still have support on arrival.
export function demoCanStride(match: Match, frame: Frame, from: Vec, to: Vec, duration: number) {
  const length = Math.hypot(to.x - from.x, to.z - from.z)
  const steps = Math.max(1, Math.ceil(length / .32))
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const x = lerp(from.x, to.x, t), z = lerp(from.z, to.z, t)
    const at = frame.at + duration * t
    const obstacles = arenaObstacles(match, at)
    const chest = { x, y: FLOOR + 1.24, z }
    if (firstObstacle(chest, chest, obstacles, .42)) return false
    if (!demoFirmFloor(match, x, z, at + (i === steps ? 780 : 120))) return false
  }
  return true
}

export function demoFootwork(match: Match, frame: Frame, position: Vec, beat: number) {
  if (demoHasCover(frame, position)) return undefined
  const angle = Math.atan2(frame.boss.x - position.x, frame.boss.z - position.z)
  const side = random(match.seed, beat * 3 + 14) < .5 ? -1 : 1
  const length = 1.8 + random(match.seed, beat * 3 + 15) * 2
  const diagonal = 1.12 + random(match.seed, beat * 3 + 16) * 1.05
  for (const step of [side * diagonal, -side * diagonal, Math.PI]) {
    const heading = angle + step
    const destination = { x: position.x + length * Math.sin(heading), y: position.y, z: position.z + length * Math.cos(heading) }
    const margin = frame.phase >= 4 ? 5.2 : 2.0
    if (Math.min(destination.x, destination.z) >= BOUNDS.min + margin &&
      Math.max(destination.x, destination.z) <= BOUNDS.max - margin &&
      demoCanStride(match, frame, position, destination, 760) && !demoSafePoint(match, frame, destination)) return destination
  }
  return undefined
}

// Search across deck tiles and around the edges of landed panes. Yield one reachable leg at a time.
export function demoWaypoint(match: Match, frame: Frame, position: Vec, destination: Vec): Vec | undefined {
  const at = frame.at
  const spacing = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.z - b.z)
  const clear = (x: number, z: number, when: number) => supportHeight(match, x, z, when) !== undefined
  const obstacles = arenaObstacles(match, at)
  const canWalk = (a: Vec, b: Vec, fromPlayer: boolean) => {
    const length = spacing(a, b)
    const steps = Math.max(1, Math.ceil(length / .68))
    let onDeck = clear(a.x, a.z, at)
    if (onDeck && firstObstacle({ ...a, y: FLOOR + .92 }, b, obstacles, .35)) return false
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      const x = lerp(a.x, b.x, t), z = lerp(a.z, b.z, t)
      const solid = clear(x, z, at) && clear(x, z, at + Math.min(1000, length * t * 150))
      if (!solid && (onDeck || !fromPlayer || length * t > 2.5)) return false
      onDeck = solid
    }
    return onDeck
  }
  if (canWalk(position, destination, true)) return destination

  const corners = frame.glass.filter(paneProvidesCover).flatMap(pane => {
    const nx = Math.sin(pane.yaw), nz = Math.cos(pane.yaw)
    return [-1, 1].flatMap(side => [-1, 1].map(face => {
      const along = side * (GLASS_HALF_WIDTH + 1.0), across = face * (GLASS_HALF_THICKNESS + .85)
      return { x: pane.position.x + nz * along + nx * across, y: SPAWN.y, z: pane.position.z - nx * along + nz * across }
    }))
  })
  const nodes = [position, destination, ...[...corners, ...TILES.map(tile => ({ ...tile, y: SPAWN.y }))]
    .filter(node => clear(node.x, node.z, at + 550))]
  const costs = nodes.map(() => Infinity)
  const visited = new Set<number>()
  const first = nodes.map(() => -1)
  costs[0] = 0
  let closest = 0
  while (visited.size < nodes.length) {
    let current = -1
    let best = Infinity
    for (let i = 0; i < nodes.length; i++) {
      const score = costs[i] + spacing(nodes[i], destination)
      if (!visited.has(i) && score < best) { current = i; best = score }
    }
    if (current === -1) break
    if (current === 1) return nodes[first[current]]
    visited.add(current)
    if (spacing(nodes[current], destination) < spacing(nodes[closest], destination)) closest = current
    for (let i = 1; i < nodes.length; i++) {
      if (visited.has(i)) continue
      const length = spacing(nodes[current], nodes[i])
      const cost = costs[current] + length
      if (cost >= costs[i] || length > TILE_SIZE * 2.1 || !canWalk(nodes[current], nodes[i], current === 0)) continue
      costs[i] = cost
      first[i] = current === 0 ? i : first[current]
    }
  }
  return closest === 0 ? undefined : nodes[first[closest]]
}

export function demoJumpNeeded(frame: Frame, position: Vec, velocity: Vec) {
  return [.10, .19, .30, .43].some(seconds => {
    const player = { x: position.x + velocity.x * seconds, y: FLOOR, z: position.z + velocity.z * seconds }
    return frame.hazards.some(beam => {
      const arrivesAt = frame.at + seconds * 1000
      if (beam.kind !== 'laser' || arrivesAt < beam.at || arrivesAt >= beam.until) return false
      const shift = { x: beam.velocity.x * seconds, z: beam.velocity.z * seconds }
      return touchesSweep(beam, { x: player.x - shift.x, y: player.y, z: player.z - shift.z }, .36)
    })
  })
}

export function teachingCover(match: Match, frame: Frame, avatar: Vec): GlassCover | undefined {
  const counter = frame.counter
  if (!counter || (counter.stage !== 'charging' && counter.stage !== 'tracking') || frame.teachingGlass === undefined) return undefined
  const ready = frame.glass.filter(piece => piece.stage === 'ready')
  const glass = ready.find(piece => piece.id === frame.teachingGlass) ?? ready[0]
  if (!glass) return undefined
  const dx = glass.position.x - counter.from.x
  const dz = glass.position.z - counter.from.z
  const distance = Math.hypot(dx, dz)
  if (distance < 2) return undefined
  const x = dx / distance, z = dz / distance
  const width = orbRadius(frame.finale)
  const covered = (point: Vec) => glassIntercept(counter.from, point, glass, width) < 1
  const across = (depth: number, side: number): Vec => ({
    x: glass.position.x + x * depth + z * side,
    y: FLOOR + .147,
    z: glass.position.z + z * depth - x * side,
  })
  // Mark a conservative strip inside the physical cover, starting beyond the pane collider.
  const clearance = Math.abs(x * Math.sin(glass.yaw) + z * Math.cos(glass.yaw)) * GLASS_HALF_THICKNESS +
    Math.abs(x * Math.cos(glass.yaw) - z * Math.sin(glass.yaw)) * GLASS_HALF_WIDTH
  const near = clearance + .52
  const usable = (point: Vec) => covered(point) && floorAt(match, point.x, point.z, frame.at)
  for (const length of [2.55, 1.65, .85]) {
    const corners = [across(near, -.92), across(near, .92), across(near + length, 1.22), across(near + length, -1.22)]
    if (!corners.every(usable) || !usable(across(near + length * .5, 0))) continue
    const depth = (avatar.x - glass.position.x) * x + (avatar.z - glass.position.z) * z
    return { paneId: glass.id, corners, protected: depth >= clearance && avatar.y >= FLOOR - .25 && covered(avatar) }
  }
  return undefined
}

function traceOrb(match: Match, boss: Vec, aim: Vec, now: number, phase: Phase) {
  const from = beamOrigin(boss, aim)
  const width = orbRadius(phase === 5)
  let fraction = Infinity
  let hit: Glass | undefined
  for (const glass of match.glass) {
    if (!glassInPlace(match, glass, now)) continue
    const depth = glassIntercept(from, aim, glass, width)
    if (depth >= fraction) continue
    hit = glass
    fraction = depth
  }
  if (!hit) return { from, to: aim, reflectorId: undefined }
  // Keep the generous catch volume, but draw the spark on the intact face of the pane.
  const { position, yaw } = hit
  const impact = mixPoint(from, aim, fraction)
  const nx = Math.sin(yaw)
  const nz = Math.cos(yaw)
  const across = clamp((impact.x - position.x) * nz - (impact.z - position.z) * nx,
    -GLASS_HALF_WIDTH * .69, GLASS_HALF_WIDTH * .49)
  const front = ((from.x - position.x) * nx + (from.z - position.z) * nz < 0 ? -1 : 1) * GLASS_HALF_THICKNESS
  return { from, reflectorId: hit.id, to: {
    x: position.x + across * nz + front * nx,
    y: position.y + clamp(impact.y - position.y, -GLASS_HALF_HEIGHT * .73, GLASS_HALF_HEIGHT * .44),
    z: position.z - across * nx + front * nz,
  } }
}

function fireDuringExposure(match: Match, now: number, phase: Phase, counter: CounterPlan, actors: readonly Actor[]) {
  if (match.difficulty !== 'normal' || phase !== 5 ||
      match.attacks.filter(attack => attack.kind === 'blast' && attack.until > now + 590).length >= MAX_BLASTS) return
  const delay = 2380
  const target = actors.find(actor => actor.id === counter.target)?.position ?? centerPoint
  match.attacks.push({
    kind: 'blast', id: 'blast-exposure-' + counter.id, launchedAt: now + 590,
    at: now + delay, until: now + delay + 560, origin: bodyPose(match, now + 590, phase),
    point: choosePoint(match, target, now + delay, 0), radius: 2.2 + phase * .11,
  })
}

function advanceCounter(match: Match, now: number, actors: readonly Actor[], phase: Phase) {
  const counter = match.counter
  const rules = DIFFICULTIES[match.difficulty]
  if (!counter) {
    if (phase === 1 || match.exposure || now < match.plate.readyAt || !actors.length) return false
    if (match.difficulty === 'easy' && match.presses.some(press => now < press.at + 440)) return false
    if (phase >= 3 && phase !== 4 && match.phaseAttackCount === 0) return false
    if (match.glass.some(glass => {
      const end = Math.min(glass.breakAt ?? Infinity, glassFallOut(match, glass) ?? Infinity)
      return glass.breakAt !== undefined && now < end + GLASS_SHATTER
    })) return false
    return startCounter(match, now, actors, phase)
  }
  if (now >= counter.until) {
    delete match.counter
    if (counter.reflectedAt === undefined) match.plate = plateWithDelay(match.plate.id, counter.until, PHASES[phase - 1].rearm)
    return true
  }
  if (counter.reflectedAt !== undefined || now < counter.chargeAt || now >= counter.until - ORB_VENT) return false
  let target = actors.find(actor => actor.id === counter.target) ?? actors[0]
  const distanceToAim = (p: Vec) => Math.hypot(p.x - counter.aim.x, p.z - counter.aim.z)
  if (target) {
    const closer = actors.find(actor => actor.id !== target?.id && distanceToAim(actor.position) + 1.2 <
      Math.min(3.8, distanceToAim(target!.position)))
    if (closer) target = closer
    counter.target = target.id
    const previous = counter.samples[counter.samples.length - 1]
    if (!previous || now - previous.at >= 64) {
      counter.samples.push({ at: now, position: { ...target.position } })
    }
  }
  while (counter.samples.length > 1 && counter.samples[1].at <= now - rules.beamLag) counter.samples.shift()
  counter.aim = sampledAim(counter, now, rules.beamLag)
  if (now < counter.fireAt + BEAM_IGNITION) return true
  const pose = bodyPose(match, now, phase)
  const impact = traceOrb(match, pose, counter.aim, now, phase)
  const reflected = availableGlass(match, now).find(piece => piece.id === impact.reflectorId)
  if (reflected) {
    counter.reboundPose = pose
    delete match.flightAvoidance
    counter.reflectorId = reflected.id
    counter.aim = impact.to
    counter.reflectedAt = now
    const first = match.firstReboundAt === undefined
    match.firstReboundAt ??= now
    counter.until = now + (first ? REBOUND_CINEMATIC : 520)
    const openedAt = now + (first ? REBOUND_CINEMATIC : BEAM_RETURN)
    const dx = pose.x - impact.to.x, dz = pose.z - impact.to.z
    const distance = Math.max(1, Math.hypot(dx, dz))
    match.stagger = { pose, hitAt: now + (first ? FIRST_BEAM_RETURN : BEAM_RETURN),
      resumeAt: openedAt + (first ? 710 : 280), away: { x: dx / distance, y: 0, z: dz / distance } }
    reflected.crackedAt = now
    const healthFloor = phase === 5 && match.difficulty !== 'easy' ?
      match.health - Math.ceil(phaseHealth(match.difficulty, match.partySize, 4) * .60) : 0
    match.exposure = {
      openedAt, until: openedAt + Math.round(PHASES[phase - 1].window * rules.window),
      ...(healthFloor > 0 ? { healthFloor } : {}),
    }
    cleanGlass(match, first ? now + FIRST_BEAM_RETURN : openedAt)
    fireDuringExposure(match, openedAt, phase, counter, actors)
  }
  return true
}

function counterView(match: Match, now: number, origin: Vec): CounterView | undefined {
  const counter = match.counter
  if (!counter || now < counter.chargeAt || (match.endedAt !== undefined && match.endedAt < counter.chargeAt)) return undefined
  const rebound = counter.reflectedAt
  const ventAt = match.endedAt ?? counter.until - ORB_VENT
  const endAt = rebound === undefined ? Math.min(counter.until, ventAt + ORB_VENT) : counter.until
  if (now >= endAt) return undefined
  const stage = rebound !== undefined ? 'rebound' : now >= ventAt ? 'venting' : now < counter.fireAt ? 'charging' : 'tracking'
  const start = rebound ?? (stage === 'charging' ? counter.chargeAt : stage === 'venting' ? ventAt : counter.fireAt)
  const end = stage === 'charging' ? counter.fireAt : stage === 'venting' ? ventAt + ORB_VENT : counter.until
  const aim = rebound === undefined ? sampledAim(counter, Math.min(now, ventAt), DIFFICULTIES[match.difficulty].beamLag) : counter.aim
  const beam = stage === 'tracking' || stage === 'venting' ?
    traceOrb(match, origin, aim, Math.min(now, ventAt), phaseFor(match)) : undefined
  return {
    id: counter.id, target: counter.target, stage,
    travel: rebound === undefined ? undefined : (rebound === match.firstReboundAt ? FIRST_BEAM_RETURN : BEAM_RETURN) / 1000,
    from: beam?.from ?? beamOrigin(counter.reboundPose ?? origin, aim), to: beam?.to ?? aim,
    reflector: rebound !== undefined || beam?.reflectorId !== undefined ? beam?.to ?? aim : undefined,
    progress: unit((now - start) / (end - start)), age: Math.max(0, now - start) / 1000,
  }
}

function guardTarget({ x, z }: Drone): Vec {
  return { x, y: FLOOR + GUARD_AIM_HEIGHT, z }
}

function guardTargetable(drone: Drone, at: number) {
  return drone.deadAt === undefined && drone.retreatAt === undefined && at >= drone.at + DRONE_ENTRY
}

function retireDrones(match: Match, at: number) {
  for (const drone of match.drones) if (drone.deadAt === undefined) drone.retreatAt ??= at
}

function impactAt(shot: Shot) {
  return shot.at + (shot.damage === 6 ? BARRAGE_TRAVEL : SHOT_TRAVEL)
}

function rearmExposure(match: Match, phase: Phase, at: number) {
  delete match.exposure
  match.plate = plateWithDelay(match.plate.id, at, PHASES[phase - 1].rearm)
  match.nextAttackAt = Math.max(match.nextAttackAt, at + 590)
}

function settleShots(match: Match, now: number, actors: readonly Actor[]) {
  // Count living teammates even while a fall or its recovery has them below the deck.
  const active = Math.min(match.partySize, actors.filter(actor => actor.lives > 0).length) || match.partySize
  const unitsPerDamage = BOSS_DAMAGE_UNITS * match.partySize / active
  let changed = false
  const incoming = match.shots.filter(shot => !shot.settled && impactAt(shot) <= now)
  incoming.sort((a, b) => impactAt(a) - impactAt(b))
  for (const shot of incoming) {
    const impact = impactAt(shot)
    shot.settled = true
    changed = true
    if (shot.kind === 'drone') {
      const drone = match.drones.find(item => item.id === shot.targetId && guardTargetable(item, impact))
      if (drone) {
        shot.to = guardTarget(drone)
        drone.health = Math.max(0, drone.health - shot.damage)
        if (drone.health === 0) drone.deadAt = impact
      }
    }
    if (match.result) continue
    const from = phaseFor(match)
    if (shot.kind !== 'boss' && shot.kind !== 'shield') continue
    const pose = bodyPose(match, impact, from)
    const exposed = damageKey(match, impact)
    if (shot.damage === 6 ? exposed === undefined :
      shot.kind === 'shield' || shot.exposure === undefined || exposed !== shot.exposure) {
      shot.kind = 'shield'
      shot.to = shieldImpact(shot.from, pose)
      continue
    }
    shot.kind = 'boss'
    shot.to = pose
    const nextHealth = PHASES.reduce((health, _, index) =>
      index >= from ? health + phaseHealth(match.difficulty, match.partySize, index) : health, 0)
    const healthFloor = match.exposure?.healthFloor ?? 0
    const damageUnits = shot.damage * unitsPerDamage + (match.bossDamageRemainder ?? 0)
    const damage = Math.floor(damageUnits / BOSS_DAMAGE_UNITS)
    const remaining = Math.max(nextHealth, healthFloor, match.health - damage)
    if (remaining > Math.max(nextHealth, healthFloor)) {
      match.bossDamageRemainder = damageUnits % BOSS_DAMAGE_UNITS
    } else {
      delete match.bossDamageRemainder
    }
    if (remaining > nextHealth) {
      match.health = remaining
      if (remaining === healthFloor) rearmExposure(match, from, impact)
      continue
    }
    const before = bodyPose(match, impact - 16, from)
    const velocity = { x: (pose.x - before.x) / 16, y: (pose.y - before.y) / 16, z: (pose.z - before.z) / 16 }
    match.health = remaining
    delete match.exposure
    if (nextHealth === 0) {
      match.result = 'won'
      match.endedAt = impact
      match.presses = match.presses.filter(press => press.glassId !== undefined || press.warnAt <= impact)
      retireDrones(match, impact)
      cleanGlass(match, impact)
    } else {
      delete match.stagger
      delete match.flightAvoidance
      const next = phaseFor(match)
      match.phaseChange = { at: impact, from, pose, velocity }
      match.plate = plateWithDelay(PHASES[next - 1].plate, impact, next === 2 ? 1780 : 2550)
      match.phaseAttackCount = 0
      match.phaseDroneCount = 0
      match.nextAttackAt = impact + PHASE_TRANSITION + 450
      match.nextDroneAt = impact + PHASE_TRANSITION + 700
      if (next === 5) {
        collapseFinale(match, impact)
      } else {
        collapseCorners(match, impact, next)
      }
    }
  }
  const kept = match.shots.filter(shot => now - shot.at < (shot.damage === 6 ? BARRAGE_TRAVEL + 520 : 620))
  if (kept.length === match.shots.length) return changed
  match.shots = kept
  return true
}

export function step(match: Match, now: number, actors: readonly Actor[] = []) {
  if (match.result || !Number.isFinite(now) || now < match.tick || now < match.startedAt) return false
  const deadline = arenaDeadline(match)
  const delta = clamp((now - match.tick) / 1000, 0, .125)
  match.tick = Math.min(now, deadline)
  // Settle shots that arrived before the limit even if this tick skipped the exact deadline.
  let changed = settleShots(match, Math.min(now, deadline - .001), actors)
  if (match.result) return true
  if (now >= deadline) return endMatch(match, deadline)
  const phase = phaseFor(match)
  if (match.exposure && now >= match.exposure.until) {
    rearmExposure(match, phase, match.exposure.until)
    changed = true
  }
  match.presses = match.presses.filter(press => now < press.until)
  const survivors = actors.filter(actor => actor.lives > 0 && finite(actor.position) && actor.position.y >= FLOOR - .24)
  if (phase === 5) pursueDefender(match, delta, survivors)
  if (schedulePressure(match, now, phase, survivors)) changed = true
  const nextIsLaser = phase >= 3 && isLaserWave(match.phaseAttackCount)
  const pendingLaser = match.partySize >= 3 && nextIsLaser &&
    match.attacks.some(attack => attack.kind === 'laser' && attack.until > now)
  const hardFinale = match.difficulty === 'hard' && phase === 5
  const nextMissileImpact = now + HARD_MISSILE_LEAD
  const lastMissileImpact = nextMissileImpact + (survivors.length >= 2 ? HARD_MISSILE_GAP : 0)
  const crowdedMissileWave = hardFinale && !nextIsLaser && now >= match.nextAttackAt && (
    match.attacks.filter(attack => attack.kind === 'laser' && attack.at <= nextMissileImpact && nextMissileImpact < attack.until).length >= 2 ||
    match.presses.some(press => press.at >= nextMissileImpact - HARD_PRESS_CLEARANCE && press.at <= lastMissileImpact + HARD_PRESS_CLEARANCE)
  )
  if (now >= match.nextAttackAt && !pendingLaser && !crowdedMissileWave && canLaunch(phase, match, now)) {
    launch(match, now, survivors)
    match.nextAttackAt = now + Math.round((phase === 1 ? 3910 : PHASES[phase - 1].interval) *
      DIFFICULTIES[match.difficulty].waveEvery * (1 - Math.max(0, survivors.length - 1) * .065))
    changed = true
  }
  if (advanceCounter(match, now, survivors, phase)) changed = true
  advanceFlightAvoidance(match, now, phase)
  const alive = match.attacks.filter(plan => now < plan.until)
  if (alive.length !== match.attacks.length) {
    match.attacks = alive
    changed = true
  }
  if (orbitDrones(match, now, phase, delta, survivors)) changed = true
  return changed
}

export function endMatch(match: Match, now: number) {
  if (match.result) return false
  delete match.exposure
  cleanGlass(match, now)
  retireDrones(match, now)
  match.result = 'lost'
  match.endedAt = now
  return true
}

export function encounterFrame(match: Match | undefined, now: number): Frame {
  if (!match) return {
    phase: 1, stage: 'idle',
    boss: { x: CENTER, y: FLOOR + 8.2 + Math.sin(now / 920) * .6, z: CENTER + 4, yaw: 10 * Math.sin(now / 1750), roll: 0 },
    plate: { id: 0, progress: 0, open: false }, hazards: [], laserSweep: false, jumpLesson: false,
    drones: [], shots: [], collapse: [], timeLeft: MATCH_DURATION, at: now, glass: [], presses: [], finale: false, difficulty: 'normal',
  }
  const phase = phaseFor(match)
  const endedAt = match.endedAt
  const plate = readPlate(match, now)
  const boss = bossPose(match, now, phase)
  const hazards: Hazard[] = []
  const obstacles = !match.result && match.attacks.some(attack => attack.kind === 'laser' && now >= attack.at && now < attack.until) ?
    arenaObstacles(match, now) : []
  const presses = match.result ? [] : match.presses.flatMap(plan => pressAt(plan, now) ?? [])
  const roof = match.result ? undefined : match.roof
  const reboundCinematic = reboundProgress(match, now)
  const opening = now < match.startedAt
  let jumpLesson = !match.result && phase === 3 && match.teachJump && match.phaseAttackCount === 0 &&
    canLaunch(phase, match, now) && now >= match.nextAttackAt - LESSON_LEAD
  let laserSweep = jumpLesson || !match.result && canLaunch(phase, match, now) &&
    phase >= 3 && isLaserWave(match.phaseAttackCount) && now >= match.nextAttackAt - LASER_CAMERA_LEAD
  for (const attack of match.attacks) {
    if (match.result || now >= attack.until) continue
    if (attack.kind === 'laser') {
      laserSweep = true
      if (attack.lesson && !match.result) jumpLesson = true
    }
    const hazard = attack.kind === 'laser' ?
      now >= attack.at && drawLaser(attack, now) : now >= attack.launchedAt && drawBlast(attack, now)
    if (hazard) hazards.push(hazard.kind === 'laser' ? traceSweep(hazard, obstacles) : hazard)
  }
  return {
    phase, stage: match.result ?? (opening ? 'opening' : plate.open ? 'exposed' : 'flight'),
    openingAge: opening ? Math.max(0, (now - (match.openingCut?.originalStart ?? match.startedAt) + ROUND_INTRO) / 1000) : undefined,
    boss, tracking: phase === 5 ? match.pursuit : undefined, plate, counter: match.result ? undefined : counterView(match, now, boss), presses, difficulty: match.difficulty, reboundCinematic,
    teachingGlass: match.firstReboundAt === undefined ? match.glass.find(piece =>
      piece.crackedAt === undefined && now < (glassFallOut(match, piece) ?? Infinity))?.id : undefined,
    glass: match.glass.flatMap(glass => {
      const view = glassView(match, glass, match.endedAt ?? now)
      return view && (!match.result || view.stage === 'ready' || view.stage === 'cracked') ? [view] : []
    }),
    roof: roof && now >= roof.at && now < roof.strikeAt + 1640 ? {
      ...roof, progress: unit((now - roof.at) / (roof.strikeAt - roof.at)), age: (now - roof.strikeAt) / 1000,
    } : undefined,
    finale: phase === 5,
    transition: !match.result && match.phaseChange && now < match.phaseChange.at + PHASE_TRANSITION
      ? { progress: unit((now - match.phaseChange.at) / PHASE_TRANSITION) } : undefined,
    hazards, laserSweep, jumpLesson,
    resultAge: match.endedAt === undefined ? undefined : Math.max(0, now - match.endedAt) / 1000,
    drones: match.result ? [] : match.drones.filter(drone => drone.retreatAt === undefined || now - drone.retreatAt < 1750)
      .map(drone => ({ ...drone, ...guardTarget(drone) })),
    shots: match.result ? [] : match.shots.filter(shot => now - shot.at < (shot.damage === 6 ? BARRAGE_TRAVEL + 520 : 620))
      .map(shot => {
        if (shot.damage !== 6 || shot.settled) return shot
        const to = plate.open ? boss : shieldImpact(shot.from, boss)
        return { ...shot, to }
      }), collapse: endedAt === undefined ? match.collapse : match.collapse.filter(event => event.at <= endedAt),
    at: now, timeLeft: clamp(match.startedAt + MATCH_DURATION - combatTime(match, match.endedAt ?? now), 0, MATCH_DURATION),
  }
}

function alongRay(origin: Vec, aim: Vec, distance: number): Vec {
  return { x: origin.x + aim.x * distance, y: origin.y + aim.y * distance, z: origin.z + aim.z * distance }
}

function rayHit(origin: Vec, ray: Vec, target: Vec, radius: number) {
  const x = target.x - origin.x
  const y = target.y - origin.y
  const z = target.z - origin.z
  const projection = x * ray.x + y * ray.y + z * ray.z
  const remaining = radius * radius - (x * x + y * y + z * z - projection * projection)
  if (projection <= 0 || remaining < 0) return Infinity
  return Math.max(0, projection - Math.sqrt(remaining))
}

export function cursorTarget(frame: Frame, origin: Vec, ray: Vec) {
  let best = aimScore(origin, ray, frame.boss, BOSS_TARGET_RADIUS, 2.6, .068)
  let target: ShotIntent['target'] = Number.isFinite(best) ? 'boss' : undefined
  for (const drone of frame.drones) {
    if (!guardTargetable(drone, frame.at)) continue
    const score = aimScore(origin, ray, drone, DRONE_TARGET_RADIUS, 1.85, .060)
    if (score >= best) continue
    best = score
    target = drone.id
  }
  return target
}

export function automaticTarget(frame: Frame, eye: Vec, view: Vec): ShotIntent['target'] {
  function visibleDistance(point: Vec) {
    const x = point.x - eye.x
    const y = point.y - eye.y
    const z = point.z - eye.z
    const distance = Math.hypot(x, y, z)
    return distance < SHOT_RANGE && (x * view.x + y * view.y + z * view.z) > .73 * distance ? distance : Infinity
  }

  const bossVisible = Number.isFinite(visibleDistance(frame.boss))
  if (bossVisible && frame.plate.open) return 'boss'
  let nearest = Infinity
  let target: ShotIntent['target'] = bossVisible ? 'boss' : undefined
  for (const drone of frame.drones) {
    if (!guardTargetable(drone, frame.at)) continue
    const distance = visibleDistance(drone)
    if (distance >= nearest) continue
    nearest = distance
    target = drone.id
  }
  return target
}

export function keyboardTarget(frame: Frame, origin: Vec): ShotIntent['target'] {
  const distance = (point: Vec) => Math.hypot(point.x - origin.x, point.y - origin.y, point.z - origin.z)
  const bossDistance = distance(frame.boss)
  let best = frame.plate.open ? bossDistance : SHOT_RANGE
  let target: ShotIntent['target'] = frame.plate.open && bossDistance <= SHOT_RANGE ? 'boss' : undefined
  best = Math.min(best, SHOT_RANGE)
  for (const drone of frame.drones) {
    if (!guardTargetable(drone, frame.at)) continue
    const range = distance(drone)
    if (range >= best) continue
    best = range
    target = drone.id
  }
  return target ?? (bossDistance <= SHOT_RANGE ? 'boss' : undefined)
}

function aimScore(origin: Vec, ray: Vec, target: Vec, radius: number, maxGap: number, cone: number) {
  const direct = rayHit(origin, ray, target, radius)
  // A direct hit always beats assistance, and the nearer surface wins between direct hits.
  if (Number.isFinite(direct)) return -1 / (1 + direct)
  const x = target.x - origin.x
  const y = target.y - origin.y
  const z = target.z - origin.z
  const depth = x * ray.x + y * ray.y + z * ray.z
  if (depth <= 0) return Infinity
  const gap = Math.hypot(x - depth * ray.x, y - depth * ray.y, z - depth * ray.z) - radius
  const angle = gap / depth
  return gap <= maxGap && angle <= cone ? angle : Infinity
}

export function aimPoint(frame: Frame, origin: Vec, ray: Vec, target?: ShotIntent['target']): Vec {
  if (target === 'boss') return frame.boss
  const drone = frame.drones.find(item => item.id === target && guardTargetable(item, frame.at))
  if (drone) return drone
  const floorDistance = ray.y < -.001 ? (FLOOR - origin.y) / ray.y : Infinity
  return alongRay(origin, ray, floorDistance > 0 && floorDistance < 95 ? floorDistance : 65)
}

function glassView(match: Match, glass: Glass, now: number): GlassView | undefined {
  const { id, origin, position, dropAt, landedAt, breakAt, crackedAt, yaw } = glass
  const fallout = glassFallOut(match, glass) ?? Infinity
  const removedAt = Math.min(fallout, breakAt ?? Infinity)
  const at = now - removedAt
  if (at >= GLASS_SHATTER) return undefined
  if (at >= 0) return { id, origin, position, yaw, stage: fallout <= (breakAt ?? Infinity) ? 'fallingOut' : 'broken',
    progress: unit(at / GLASS_SHATTER), age: at / 1000 }
  if (now < dropAt) return { id, origin, position, yaw, stage: 'overhead', progress: 0, age: (now - dropAt) / 1000 }
  if (now < landedAt) return { id, origin, position, yaw, stage: 'falling', progress: unit((now - dropAt) / (landedAt - dropAt)),
    age: (now - dropAt) / 1000 }
  return { id, origin, position, yaw, stage: crackedAt === undefined ? 'ready' : 'cracked', progress: 1, age: (now - landedAt) / 1000 }
}

export function shotCooldown(partySize: PartySize) {
  return 420 + (partySize - 1) * 30
}

export function chargedDamage(chargeAge: number, automatic = false): Damage {
  const partialAt = automatic ? IDLE_PARTIAL_SHOT : PARTIAL_SHOT
  return chargeAge >= CHARGED_SHOT ? 3 : chargeAge >= partialAt ? 2 : 1
}

export function idleChargeAge(now: number, startedAt: number, lastDischargeAt?: number) {
  return Math.max(0, now - (lastDischargeAt ?? startedAt))
}

function shieldImpact(from: Vec, center: Vec): Vec {
  const distance = Math.hypot(from.x - center.x, from.y - center.y, from.z - center.z)
  return mixPoint(center, from, distance > .001 ? Math.min(1, BOSS_SHIELD_RADIUS / distance) : 0)
}

export function shoot(match: Match, now: number, actorId: string, origin: Vec, intent: ShotIntent) {
  const { aim, damage, target } = intent
  if (match.result || !Number.isFinite(now) || now < match.tick || now < match.startedAt ||
    now >= arenaDeadline(match) || reboundProgress(match, now) !== undefined ||
    !finite(origin) || !finite(aim) || origin.y < FLOOR - .25 || origin.y > FLOOR + 7.5 ||
    (damage !== 1 && damage !== 2 && damage !== 3 && damage !== 6) || (damage === 6 && target !== 'boss')) return false
  const length = Math.hypot(aim.x, aim.y, aim.z)
  if (length < .001) return false
  const barrage = damage === 6
  const timings = barrage ? match.barrageTimes : match.weaponTimes
  const last = timings.find(entry => entry.actor === actorId)
  if (last && now - last.at < (barrage ? BARRAGE_COOLDOWN : shotCooldown(match.partySize))) return false
  const ray = { x: aim.x / length, y: aim.y / length, z: aim.z / length }
  const drone = typeof target === 'number' ?
    match.drones.find(item => item.id === target && guardTargetable(item, now)) : undefined
  const dronePosition = drone && guardTarget(drone)
  const boss = target === 'boss' ? bossPose(match, now, phaseFor(match)) : undefined
  // The release ray is client-local. Recheck its selected target against the simulated pose.
  const exposure = damageKey(match, now)
  const hitBoss = boss && rayHit(origin, ray, boss, BOSS_TARGET_RADIUS + 2.5) <= SHOT_RANGE ? boss : undefined
  if (barrage && !hitBoss) return false
  const hitDrone = dronePosition && rayHit(origin, ray, dronePosition, DRONE_TARGET_RADIUS + 1.65) <= SHOT_RANGE ? dronePosition : undefined
  if (last) last.at = now
  else timings.push({ actor: actorId, at: now })
  const from = { ...origin }
  const floor = ray.y < -.001 ? (FLOOR - from.y) / ray.y : Infinity
  const to = hitBoss ? (exposure !== undefined ? hitBoss : shieldImpact(from, hitBoss)) : hitDrone ??
    alongRay(from, ray, floor > 0 ? Math.min(floor, SHOT_RANGE) : SHOT_RANGE)
  match.shots.push({
    id: ++match.shotCount, at: now, from, to: { x: to.x, y: to.y, z: to.z }, damage,
    kind: hitBoss ? exposure !== undefined ? 'boss' : 'shield' : hitDrone ? 'drone' : 'miss',
    ...(hitDrone && drone ? { targetId: drone.id } : {}),
    ...(hitBoss && exposure !== undefined ? { exposure } : {}),
  })
  return true
}

export function hotPressAt(frame: Frame, position: Vec) {
  if (position.y < FLOOR + PRESS.height - .18) return undefined
  return frame.presses.find(press => {
    if (!inside(press.support, position.x, position.z, .16)) return false
    const top = pressBottom(press, FLOOR) + press.support.height
    return position.y >= top - .18 && position.y <= top + .23
  })
}

export function hazardHit(frame: Frame, position: Vec): string | undefined {
  if (frame.reboundCinematic !== undefined || (frame.stage !== 'flight' && frame.stage !== 'exposed') ||
    position.y < FLOOR - .25) return undefined
  const counter = frame.counter
  if (counter?.stage === 'tracking' && !counter.reflector && counter.age * 1000 >= BEAM_GRACE) {
    const torso = { ...position, y: position.y + 1.0 }
    const { from, to } = counter
    const x = to.x - from.x
    const y = to.y - from.y
    const z = to.z - from.z
    const span = x * x + y * y + z * z
    const t = span > .001 ? unit(((torso.x - from.x) * x + (torso.y - from.y) * y + (torso.z - from.z) * z) / span) : 0
    const withinReach = Math.hypot(torso.x - from.x - t * x, torso.y - from.y - t * y, torso.z - from.z - t * z) <= .76
    if (withinReach && !hasBeamCover(frame, position)) {
      return `orb-${counter.id}`
    }
  }
  const press = frame.presses.find(item => pressHitsAvatar(item, FLOOR, position))
  if (press) return 'press-' + press.slot + '-' + press.id
  for (const drop of frame.collapse) {
    if (frame.at < drop.at || frame.at > drop.at + 220 || position.y > FLOOR + 1.65) continue
    const tile = TILES[drop.tile]
    if (Math.hypot(position.x - tile.x, position.z - tile.z) < 1.37) return 'debris-' + drop.tile
  }
  for (const hazard of frame.hazards) {
    if (hazard.warning) continue
    if (hazard.kind === 'blast') {
      if (position.y > FLOOR + 1.24) continue
      if (Math.hypot(position.x - hazard.point.x, position.z - hazard.point.z) <= hazard.radius) return hazard.id
      continue
    }
    if (position.y > hazard.from.y + .22 || position.y + 1.52 < hazard.from.y - .13) continue
    if (touchesSweep(hazard, position)) return hazard.id
  }
  const drone = frame.drones.find(item => position.y <= FLOOR + 1.24 && item.strikeAt !== undefined &&
    frame.at >= item.strikeAt && frame.at < item.strikeAt + DRONE_STRIKE_HOLD &&
    item.deadAt === undefined && item.retreatAt === undefined &&
    Math.hypot(position.x - item.x, position.z - item.z) <= DRONE_STRIKE_RADIUS &&
    !frame.presses.some(press => firstObstacle(item, position, [pressObstacle(press)])) &&
    !frame.glass.some(piece => (piece.stage === 'ready' || piece.stage === 'cracked') &&
      glassIntercept(item, position, piece, 0) < Infinity))
  return drone ? `drone-${drone.id}-${drone.strikeAt}` : undefined
}
