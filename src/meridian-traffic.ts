import { DEFEAT_TIMING, OPENING_TIMING, VICTORY_TIMING, type Vec } from './encounter'

export type MeridianShot = 'arrival' | 'relief' | 'strike'
type Vehicle = 'taxi' | 'patrol' | 'cargo'
type Road = {
  vehicle: Vehicle
  start: Vec
  end: Vec
  speed: number
  entry: number
  strikeAt: number
  slide: number
  lift: number
  roll: number
  pitch: number
  duration: number
}

const roadHeight = .036
const roadPoint = (x: number, z: number): Vec => ({ x, y: roadHeight, z })
export const CANALS = [
  { west: -8.74, east: -5.76, south: -19.75, north: 19.50 },
  { west: 5.16, east: 7.94, south: -20.02, north: 20.02 },
] as const

// The two canal bridges carry pedestrians. Each road lane stays on one bank.
export const MERIDIAN_ROADS: readonly Road[] = [
  { vehicle: 'taxi', start: roadPoint(-3.25, -6.88), end: roadPoint(3.65, -6.88), speed: .94, entry: .10,
    strikeAt: .28, slide: 3.16, lift: 1.54, roll: 98, pitch: 13, duration: 1.02 },
  { vehicle: 'patrol', start: roadPoint(19.46, 16), end: roadPoint(19.46, -16), speed: 2.54, entry: .16,
    strikeAt: .56, slide: 1.95, lift: 0, roll: 4, pitch: -2, duration: .88 },
  { vehicle: 'cargo', start: roadPoint(17.8, 6.82), end: roadPoint(9.7, 6.82), speed: 1.33, entry: .15,
    strikeAt: .52, slide: -3.08, lift: 1.13, roll: -76, pitch: -9, duration: .84 },
  { vehicle: 'taxi', start: roadPoint(-19.47, -16), end: roadPoint(-19.47, 16), speed: 2.32, entry: .30,
    strikeAt: .52, slide: 1.42, lift: 0, roll: -3, pitch: -2, duration: .91 },
  { vehicle: 'patrol', start: roadPoint(9.65, -6.88), end: roadPoint(17.5, -6.88), speed: 1.46, entry: .14,
    strikeAt: .42, slide: 1.65, lift: 0, roll: 5, pitch: -3, duration: .77 },
]
export const VEHICLE_BOUNDS = {
  taxi: { halfWidth: .615, halfLength: 1.214, height: .881 },
  patrol: { halfWidth: .655, halfLength: 1.304, height: .817 },
  cargo: { halfWidth: .695, halfLength: 1.504, height: 1.139 },
} as const

const clamp = (t: number) => Math.max(0, Math.min(1, t))
const ease = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t))
const between = (value: number, from: number, to: number) => ease((value - from) / (to - from))
const mix = (a: number, b: number, t: number) => a + (b - a) * t

function roadLength(lane: Road) {
  return Math.hypot(lane.end.x - lane.start.x, lane.end.z - lane.start.z)
}

function roadPosition(lane: Road, fraction: number): Vec {
  return { x: mix(lane.start.x, lane.end.x, fraction), y: roadHeight, z: mix(lane.start.z, lane.end.z, fraction) }
}

function approachImpact(lane: Road, at: number) {
  const initial = DEFEAT_TIMING.city - DEFEAT_TIMING.impact
  return roadPosition(lane, mix(lane.entry, lane.strikeAt, between(at, initial, .64)))
}

// The ground plane is rendered with the wave's diameter, not its radius.
export function meridianShockRadius(age: number) {
  return age < 0 ? 0 : 1 + age * 8.9
}

function contactTime(positionAt: (age: number) => Vec) {
  let low = 0, high = 3.1
  for (let i = 0; i < 21; i++) {
    const middle = (low + high) / 2
    const point = positionAt(middle)
    if (meridianShockRadius(middle) >= Math.hypot(point.x, point.z)) high = middle
    else low = middle
  }
  return high
}

const strikes = MERIDIAN_ROADS.map(lane => {
  const contact = contactTime(at => approachImpact(lane, at))
  return { at: contact, point: approachImpact(lane, contact) }
})

function tiltedClearance(vehicle: Vehicle, pitch: number, roll: number) {
  const size = VEHICLE_BOUNDS[vehicle]
  const p = pitch * Math.PI / 180, r = roll * Math.PI / 180
  return Math.abs(Math.cos(p) * Math.sin(r)) * size.halfWidth +
    Math.abs(Math.sin(p)) * size.halfLength + Math.max(0, -Math.cos(p) * Math.cos(r)) * size.height
}

export type MeridianCar = {
  position: Vec
  yaw: number
  pitch: number
  roll: number
  brake: number
  powered: boolean
  lift: number
  landingAge: number
  contact: number
}

export function meridianCar(index: number, shot: MeridianShot, age: number): MeridianCar {
  const lane = MERIDIAN_ROADS[index]
  const length = roadLength(lane)
  const yaw = Math.atan2(lane.start.x - lane.end.x, lane.start.z - lane.end.z) * 180 / Math.PI
  const strike = strikes[index]
  const still = { yaw, pitch: 0, roll: 0, brake: 0, powered: true, lift: 0, landingAge: -Infinity, contact: strike.at }
  if (shot === 'arrival') {
    const braking = clamp((age - OPENING_TIMING.threat) / 1.25)
    const movingFor = Math.min(age, OPENING_TIMING.threat) + 1.25 * (braking - braking ** 2 / 2)
    const travel = Math.min(1, lane.entry + lane.speed * Math.max(0, movingFor) / length)
    return { ...still, position: roadPosition(lane, travel), brake: travel >= 1 ? .76 : between(braking, 0, .68) }
  }
  if (shot === 'relief') {
    const release = VICTORY_TIMING.traffic - .65 + index * .60
    const elapsed = Math.max(0, age - release)
    const movingFor = elapsed - .95 * (1 - Math.exp(-elapsed / .95))
    const travel = Math.min(1, lane.entry + lane.speed * movingFor / length)
    return { ...still, position: roadPosition(lane, travel), powered: elapsed > 0, brake: travel >= 1 ? .75 : 0 }
  }

  const hitAge = age - DEFEAT_TIMING.impact
  const reaction = hitAge - strike.at
  if (reaction < 0) {
    return { ...still, position: approachImpact(lane, hitAge), brake: between(hitAge, -.38, .28) }
  }

  const launched = lane.lift > 0
  const flight = clamp(reaction / lane.duration)
  const slide = 1 - (1 - clamp(reaction / (lane.duration + (launched ? .77 : .19)))) ** 2
  const landingAge = reaction - lane.duration
  const lift = 4 * lane.lift * flight * (1 - flight)
  const pitch = lane.pitch * Math.sin(Math.PI * flight)
  const roll = lane.roll * (launched ? between(flight, .09, 1) : Math.sin(Math.PI * flight))
  const position = {
    x: strike.point.x + (lane.end.x - lane.start.x) / length * lane.slide * slide,
    y: roadHeight + tiltedClearance(lane.vehicle, pitch, roll) + lift,
    z: strike.point.z + (lane.end.z - lane.start.z) / length * lane.slide * slide,
  }
  return { position, yaw, pitch, roll, brake: launched ? 0 : 1 - between(reaction, .45, 1.30), powered: false,
    lift, landingAge, contact: strike.at }
}

const ferryX = -7.28
const ferryWaterline = .16
function ferryApproach(shot: MeridianShot, age: number) {
  const render = shot === 'arrival' ? between(age + .3, 0, 3.55) :
    shot === 'relief' ? between(age, VICTORY_TIMING.traffic - 1, VICTORY_TIMING.traffic + 3.7) :
      between(age + .25, DEFEAT_TIMING.city, DEFEAT_TIMING.city + 3)
  const leave = shot === 'arrival' ? between(age, OPENING_TIMING.threat + .35, OPENING_TIMING.threat + 2.5) * 3.30 : 0
  return { x: ferryX, y: ferryWaterline, z: -5.80 + 3.35 * render + leave, wake: Math.max(
    Math.sin(Math.PI * render), Math.sin(Math.PI * leave / 3.30)) }
}

const ferryContact = contactTime(at => ferryApproach('strike', DEFEAT_TIMING.impact + at))
const ferryHit = ferryApproach('strike', DEFEAT_TIMING.impact + ferryContact)

export function meridianFerry(shot: MeridianShot, age: number) {
  const reaction = age - DEFEAT_TIMING.impact - ferryContact
  if (shot !== 'strike' || reaction < 0) {
    const { x, y, z, wake } = ferryApproach(shot, age)
    return { position: { x, y: y + Math.sin(age * 4.1) * .021, z }, pitch: 0, yaw: 0, roll: 0,
      wake, sprayAge: -Infinity, powered: true }
  }

  const shove = between(reaction, .07, 1.29)
  const settling = between(reaction, .70, 1.86)
  const crest = Math.sin(Math.PI * clamp(reaction / .84))
  const dockBump = Math.sin(Math.PI * clamp((reaction - 1.13) / .55))
  const position = { x: ferryHit.x - .33 * shove + .038 * dockBump,
    y: mix(ferryHit.y, -.079, settling) + .23 * crest +
      Math.sin(age * 4.1) * .021 * (1 - between(reaction, 0, .36)),
    z: ferryHit.z - .71 * shove }
  return { position, pitch: 4 * crest - 4 * settling, yaw: -6.6 * shove, roll: 10 * settling + 12 * crest,
    wake: 0, sprayAge: reaction, powered: false }
}
