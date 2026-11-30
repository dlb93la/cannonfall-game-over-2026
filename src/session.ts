import { MessageBus } from '@dcl/sdk/message-bus'
import { getPlayer } from '@dcl/sdk/players'
import {
  Actor, arenaClock, arenaRate, BARRAGE_COOLDOWN, BOSS_DAMAGE_UNITS, BOUNDS, createJudgePreview, createMatch, endMatch, FLOOR, isPartySize, MAX_GUARD_MODELS, MAX_PLAYERS, type JudgeDestination, Match, maxHealthFor, reboundProgress, shoot, shotCooldown,
  ShotIntent, SPAWN, step, TILES, Vec,
} from './encounter'
import { isDifficulty, type Difficulty } from './difficulty'
import { MAX_PRESSES, PRESS_EXTRA_WARNING } from './route'

type Mode = 'solo' | 'team'
type Lives = 0 | 1 | 2 | 3 | 4
type QueueEntry = { ready: Ready; heardAt: number }
type Ready = { kind: 'ready'; ticket: string; at: number; teachJump: boolean; difficulty: Difficulty; partyReview?: true }
type Seat = {
  id: string
  ticket: string
  lives: Lives
  position: Vec
  command: number
}
type Snapshot = {
  kind: 'snapshot'
  match: Match
  seats: Seat[]
  term: number
  sequence: number
  sentAt: number
  partyReview?: true
}
type Packet = Ready | Snapshot
  | { kind: 'withdraw'; ticket: string }
  | { kind: 'status'; id: string; lives: Lives; position: Vec }
  | { kind: 'shot'; id: string; command: number; origin: Vec; intent: ShotIntent }

const CHANNEL = 'orbital-foundry:8'
let sharedBus: MessageBus | undefined
let receive: ((packet: Packet, senderId: string) => void) | undefined

function getBus() {
  if (!sharedBus) {
    sharedBus = new MessageBus()
    sharedBus.on(CHANNEL, (packet, senderId) => receive?.(packet, senderId))
  }
  return sharedBus
}
const SOLO_ID = 'practice'
let normalCleared = false
export const FULL_LIVES = 4
const HEARTBEAT = 910
const STALE = 5_600
const RENDEZVOUS = 1_250
const TEAM_GATHER = 6_000
const RECOVERY = 850
const SNAPSHOT_INTERVAL = 340
const UPDATE_MINIMUM = 145
const POSITION_INTERVAL = 135
const ACTION_MINIMUM = 255
const TEAM_OPENING_CUT_LEAD = 550

function isLives(value: unknown): value is Lives {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= FULL_LIVES
}

function isVec(value: unknown): value is Vec {
  if (!value || typeof value !== 'object') return false
  const vector = value as Vec
  return Number.isFinite(vector.x) && Number.isFinite(vector.y) && Number.isFinite(vector.z) &&
    Math.abs(vector.x) <= 128 && Math.abs(vector.y) <= 128 && Math.abs(vector.z) <= 128
}

function isPosition(value: unknown): value is Vec {
  return isVec(value) && value.x >= BOUNDS.min - 12 && value.x <= BOUNDS.max + 12 &&
    value.z >= BOUNDS.min - 12 && value.z <= BOUNDS.max + 12 &&
    value.y >= -6 && value.y <= FLOOR + 35
}

function isAim(value: unknown): value is Vec {
  if (!isVec(value)) return false
  const length = Math.hypot(value.x, value.y, value.z)
  return length >= .075 && length <= 1.3
}

function isDamage(value: unknown) {
  return value === 1 || value === 2 || value === 3 || value === 6
}

function isShot(intent: ShotIntent | undefined) {
  return !!intent && isAim(intent.aim) && isDamage(intent.damage) && (intent.damage !== 6 || intent.target === 'boss') &&
    (intent.target === undefined || intent.target === 'boss' ||
      (Number.isSafeInteger(intent.target) && intent.target > 0))
}

function distance(a: Vec, b: Vec) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

function validCombat(match: Match) {
  const pursuit = match.pursuit
  if (pursuit !== undefined && (!pursuit || typeof pursuit.target !== 'string' || pursuit.target.length > 128 ||
    ![pursuit.x, pursuit.z].every(value => Number.isFinite(value) && value >= BOUNDS.min && value <= BOUNDS.max) ||
    !Number.isFinite(pursuit.lift) || pursuit.lift < 0 || pursuit.lift > 1)) return false
  const motion = match.flightAvoidance
  if (motion !== undefined && (!motion || ![motion.at, motion.x, motion.z, motion.vx, motion.vz].every(Number.isFinite) ||
    motion.at < match.startedAt || motion.at > match.tick ||
    Math.max(Math.abs(motion.x), Math.abs(motion.z)) > 48 || Math.max(Math.abs(motion.vx), Math.abs(motion.vz)) > 14)) return false
  if (!match.plate || ![0, 1, 2].includes(match.plate.id) ||
      !Number.isFinite(match.plate.rearmAt) || !Number.isFinite(match.plate.readyAt) ||
      match.plate.readyAt < match.plate.rearmAt ||
      (match.firstReboundAt !== undefined && (!Number.isFinite(match.firstReboundAt) ||
        match.firstReboundAt < match.startedAt || match.firstReboundAt > match.tick)) ||
      (match.stagger !== undefined && (!match.stagger || !isVec(match.stagger.pose) || !isVec(match.stagger.away) ||
        !Number.isFinite(match.stagger.pose.yaw) || !Number.isFinite(match.stagger.pose.roll) ||
        !Number.isFinite(match.stagger.hitAt) || !Number.isFinite(match.stagger.resumeAt) ||
        match.stagger.resumeAt < match.stagger.hitAt)) ||
      !Number.isSafeInteger(match.counterCount) || match.counterCount < 0 ||
      !Number.isFinite(match.nextPressAt) || !Number.isSafeInteger(match.pressCount) || match.pressCount < 1 ||
      (match.phaseChange !== undefined && (!match.phaseChange || !Number.isFinite(match.phaseChange.at) ||
        ![1, 2, 3, 4].includes(match.phaseChange.from) || !isVec(match.phaseChange.pose) ||
        !Number.isFinite(match.phaseChange.pose.yaw) || !Number.isFinite(match.phaseChange.pose.roll) ||
        !isVec(match.phaseChange.velocity))) ||
      (match.exposure !== undefined && (!match.exposure || !Number.isFinite(match.exposure.openedAt) ||
        !Number.isFinite(match.exposure.until) || match.exposure.until <= match.exposure.openedAt ||
        (match.exposure.healthFloor !== undefined && (!Number.isSafeInteger(match.exposure.healthFloor) ||
          match.exposure.healthFloor < 1 || match.exposure.healthFloor >= match.health))))) return false
  if (!Array.isArray(match.presses) || match.presses.length > MAX_PRESSES + 3 ||
    !match.presses.every(press => press && [press.x, press.z, press.warnAt, press.at, press.until].every(Number.isFinite) &&
      [press.x, press.z].every(value => value >= BOUNDS.min && value <= BOUNDS.max) &&
      Number.isInteger(press.slot) && press.slot >= 0 && press.slot < MAX_PRESSES &&
      press.warnAt + PRESS_EXTRA_WARNING < press.at && press.at < press.until &&
      (press.glassId === undefined || Number.isSafeInteger(press.glassId) && press.glassId >= 3))) return false
  const roof = match.roof
  if (roof !== undefined && (!roof || !Number.isSafeInteger(roof.id) || roof.id < 1 || roof.id > match.counterCount ||
    !Number.isFinite(roof.at) || !Number.isFinite(roof.strikeAt) || roof.strikeAt <= roof.at ||
    !isVec(roof.contact) || !isVec(roof.approach))) return false
  if (!Array.isArray(match.glass) || ![0, 3].includes(match.glass.length) ||
    !match.glass.every(glass => glass && Number.isSafeInteger(glass.id) && glass.id >= 3 && TILES[glass.tile] &&
      isVec(glass.position) && isVec(glass.origin) && Number.isFinite(glass.dropAt) &&
      Number.isFinite(glass.landedAt) && glass.dropAt < glass.landedAt &&
      (glass.crackedAt === undefined || Number.isFinite(glass.crackedAt) && glass.crackedAt >= glass.landedAt) &&
      Number.isFinite(glass.yaw) &&
      (glass.breakAt === undefined || Number.isFinite(glass.breakAt) && glass.breakAt >= glass.landedAt)) ||
    new Set(match.glass.map(glass => glass.id)).size !== match.glass.length) return false
  const counter = match.counter
  if (counter !== undefined && (!counter || typeof counter.target !== 'string' || counter.id !== match.counterCount ||
    ![counter.at, counter.chargeAt, counter.fireAt, counter.until].every(Number.isFinite) ||
    !(counter.at <= counter.chargeAt && counter.chargeAt < counter.fireAt && counter.fireAt < counter.until) ||
    !match.glass.length || !isVec(counter.aim) ||
    (counter.reboundPose !== undefined && (!isVec(counter.reboundPose) ||
      !Number.isFinite(counter.reboundPose.yaw) || !Number.isFinite(counter.reboundPose.roll))) ||
    (counter.reflectedAt !== undefined && (!Number.isFinite(counter.reflectedAt) ||
      counter.reflectedAt < counter.fireAt || counter.reflectedAt >= counter.until ||
      !match.glass.some(glass => glass.id === counter.reflectorId))) ||
    !Array.isArray(counter.samples) || counter.samples.length > 16 ||
    !counter.samples.every((sample, index) => sample && Number.isFinite(sample.at) && isPosition(sample.position) &&
      (index === 0 || sample.at > counter.samples[index - 1].at)))) return false
  return Array.isArray(match.attacks) && match.attacks.every(attack =>
    attack && typeof attack.id === 'string' && Number.isFinite(attack.at) && Number.isFinite(attack.until) &&
    attack.until > attack.at &&
    (attack.kind === 'laser' ? (attack.lesson === undefined || typeof attack.lesson === 'boolean') &&
      Number.isFinite(attack.azimuth) && Number.isFinite(attack.offset) &&
      Number.isFinite(attack.speed) && attack.speed > 0 && Number.isFinite(attack.width) && attack.width > 0
      : attack.kind === 'blast' && isVec(attack.origin) && isVec(attack.point) &&
        Number.isFinite(attack.radius) && Number.isFinite(attack.launchedAt))) &&
    Array.isArray(match.drones) && match.drones.length <= MAX_GUARD_MODELS && match.drones.every(drone => isVec(drone) &&
      Number.isSafeInteger(drone.id) && Number.isFinite(drone.at) &&
      (drone.maxHealth === 2 || drone.maxHealth === 3) && Number.isInteger(drone.health) &&
      drone.health >= 0 && drone.health <= drone.maxHealth &&
      (drone.deadAt === undefined || Number.isFinite(drone.deadAt)) &&
      (drone.strikeAt === undefined || Number.isFinite(drone.strikeAt) && drone.strikeAt >= drone.at) &&
      (drone.retreatAt === undefined || Number.isFinite(drone.retreatAt))) &&
    Array.isArray(match.shots) && match.shots.every(shot => shot && Number.isSafeInteger(shot.id) &&
      Number.isFinite(shot.at) && isVec(shot.from) && isVec(shot.to) && isDamage(shot.damage)) &&
    [match.weaponTimes, match.barrageTimes].every(times => Array.isArray(times) && times.length <= MAX_PLAYERS &&
      times.every(entry => entry && typeof entry.actor === 'string' && Number.isFinite(entry.at))) &&
    Array.isArray(match.collapse) && match.collapse.every(item => item &&
      TILES.some(tile => tile.id === item.tile) && Number.isFinite(item.warnAt) && Number.isFinite(item.at) &&
      item.warnAt < item.at && item.drift >= 0 && item.drift <= 1) &&
    Number.isFinite(match.nextDroneAt) && Number.isFinite(match.nextAttackAt) &&
    Number.isSafeInteger(match.droneCount) && match.droneCount >= 0 &&
    Number.isSafeInteger(match.phaseDroneCount) && match.phaseDroneCount >= 0 && match.phaseDroneCount <= match.droneCount &&
    Number.isSafeInteger(match.attackCount) &&
    Number.isSafeInteger(match.phaseAttackCount) && match.phaseAttackCount >= 0 && match.phaseAttackCount <= match.attackCount &&
    Number.isSafeInteger(match.shotCount)
}

function validSnapshot(packet: Snapshot) {
  const { match, seats, term, sequence, sentAt } = packet
  if (packet.partyReview !== undefined) return false
  if (!match || typeof match.id !== 'string' || !Number.isFinite(match.startedAt) || typeof match.teachJump !== 'boolean' ||
      !Number.isFinite(match.seed) || !Number.isFinite(match.tick) ||
      !Number.isInteger(match.health) || !isDifficulty(match.difficulty) || !isPartySize(match.partySize) ||
      match.maxHealth !== maxHealthFor(match.difficulty, match.partySize) ||
      match.health < 0 || match.health > match.maxHealth ||
      (match.bossDamageRemainder !== undefined && (!Number.isInteger(match.bossDamageRemainder) ||
        match.bossDamageRemainder < 0 || match.bossDamageRemainder >= BOSS_DAMAGE_UNITS)) ||
      (match.result !== undefined && match.result !== 'won' && match.result !== 'lost') ||
      (match.endedAt !== undefined && !Number.isFinite(match.endedAt)) ||
      (match.openingCut !== undefined && (!match.openingCut ||
        !Number.isFinite(match.openingCut.at) || !Number.isFinite(match.openingCut.originalStart) ||
        match.openingCut.at >= match.startedAt || match.startedAt >= match.openingCut.originalStart)) ||
      !validCombat(match) ||
      !Number.isFinite(sentAt) || !Number.isSafeInteger(term) || term < 0 ||
      !Number.isSafeInteger(sequence) || sequence < 1 || !Array.isArray(seats) || seats.length < 2 || seats.length !== match.partySize) return false
  function validSeat(seat: Seat | undefined) {
    return !!seat && typeof seat.id === 'string' && typeof seat.ticket === 'string' &&
      isLives(seat.lives) && seat.lives <= livesFor(match.difficulty, match.partySize) && isPosition(seat.position) &&
      Number.isSafeInteger(seat.command) && seat.command >= 0
  }
  return seats.every(validSeat) && new Set(seats.map(seat => seat.id)).size === seats.length
}

function livesFor(difficulty: Difficulty, partySize: number): Lives {
  if (difficulty === 'hard') return FULL_LIVES
  if (difficulty === 'normal') return partySize >= 3 ? 3 : FULL_LIVES
  return partySize >= 3 ? 2 : 3
}

function freshSeat(id: string, ticket: string, position: Vec, lives: Lives): Seat {
  return { id, ticket, position, lives, command: 0 }
}

export function createSession() {
  const bus = getBus()
  const queue = new Map<string, QueueEntry>()
  const consumed = new Map<string, string>()
  const presence = new Map<string, number>()
  const hitHazards = new Set<number | string>()
  let self: string | undefined
  let mode: Mode | undefined
  let intent: Ready | undefined
  let match: Match | undefined
  let seats: Seat[] | undefined
  let solo: Seat | undefined
  let owner: string | undefined
  let lastOwnerSeen = 0
  let term = 0
  let sequence = 0
  let beatAt = 0
  let updateAt = 0
  let dirty = false
  let offset = 0
  let gatherUntil: number | undefined
  let localLives: Lives = FULL_LIVES
  let localPosition: Vec = SPAWN
  let lastReportedPosition: Vec | undefined
  let positionAt = 0
  let recoveryUntil = 0
  let command = 0
  let shotAt = 0
  let barragePendingUntil = 0
  let learnedJump = false
  let learnedReviewJump = false
  let reviewing = false
  let judgeVisit = 0

  function identity() {
    self ??= getPlayer()?.userId?.toLowerCase()
    return self
  }

  function send(packet: Packet) {
    if (self) bus.emit(CHANNEL, packet)
  }

  function syncedTime(local: number) {
    return mode === 'team' ? Math.round(local + offset) : local
  }

  function now(local: number) {
    return Math.round(arenaClock(match?.firstReboundAt, syncedTime(local)))
  }

  function ownSeat() {
    return solo ?? seats?.find(seat => seat.id === self)
  }

  function present(player: string, local: number) {
    return player === self || player === SOLO_ID || local - (presence.get(player) ?? -Infinity) < STALE
  }

  function actors(local: number): Actor[] {
    const players = solo ? [solo] : seats ?? []
    return players.filter(seat => seat.lives > 0 && present(seat.id, local)).map(seat => ({
      id: seat.id,
      position: seat.id === self || seat.id === SOLO_ID ? localPosition : seat.position,
      lives: seat.lives,
    }))
  }

  function resetDamage(lives: Lives) {
    localLives = lives
    recoveryUntil = 0
    command = 0
    shotAt = 0
    barragePendingUntil = 0
    positionAt = 0
    lastReportedPosition = undefined
    hitHazards.clear()
  }

  function publish(local: number) {
    if (!match || !seats || !self || owner !== self) return
    const ours = ownSeat()
    if (ours) ours.position = localPosition
    beatAt = local + SNAPSHOT_INTERVAL
    updateAt = local + UPDATE_MINIMUM
    dirty = false
    send({ kind: 'snapshot', match, seats, term, sequence: ++sequence, sentAt: syncedTime(local) })
  }

  function scheduleSnapshot(local: number) {
    dirty = true
    if (local >= updateAt) publish(local)
  }

  function status(local: number) {
    if (!match) return
    beatAt = local + HEARTBEAT
    positionAt = local + POSITION_INTERVAL
    lastReportedPosition = localPosition
    send({ kind: 'status', id: match.id, lives: localLives, position: localPosition })
  }

  function trustedRemote(seat: Seat, position: Vec, tolerance: number) {
    const tracked = getPlayer({ userId: seat.id })?.position
    return distance(seat.position, position) <= tolerance ||
      (isPosition(tracked) && distance(tracked, position) <= tolerance)
  }

  function openTeam(members: [string, QueueEntry][], local: number) {
    const size = members.length
    if (!self || !intent || size < 2 || !isPartySize(size)) return
    const lives = livesFor(intent.difficulty, size)
    seats = members.map(([id, entry]) => {
      const tracked = id === self ? localPosition : getPlayer({ userId: id })?.position
      return freshSeat(id, entry.ready.ticket, isPosition(tracked) ? tracked : SPAWN, lives)
    })
    owner = self
    presence.clear()
    lastOwnerSeen = local
    term = 0
    sequence = 0
    offset = 0
    const seed = Math.floor(Math.random() * 0x100000000)
    match = createMatch(local, seed, members.some(([, entry]) => entry.ready.teachJump), intent.difficulty, size)
    resetDamage(lives)
    for (const seat of seats) {
      presence.set(seat.id, local)
      queue.delete(seat.id)
      consumed.set(seat.id, seat.ticket)
    }
    gatherUntil = undefined
    intent = undefined
    publish(local)
  }

  function availableTeam(local: number) {
    return [...queue.entries()].filter(([, entry]) =>
      local - entry.heardAt < STALE && entry.ready.difficulty === intent?.difficulty)
  }

  function findTeam(local: number) {
    if (!self || !intent) return
    const candidates = availableTeam(local)
    if (candidates.length === 0) {
      gatherUntil = undefined
      return
    }
    candidates.push([self, { ready: intent, heardAt: local }])
    candidates.sort((a, b) => a[1].ready.at - b[1].ready.at || a[0].localeCompare(b[0]))
    gatherUntil ??= local + TEAM_GATHER
    if (candidates[0][0] === self && local >= intent.at + RENDEZVOUS &&
        (candidates.length >= MAX_PLAYERS || local >= gatherUntil)) {
      openTeam(candidates.slice(0, MAX_PLAYERS), local)
    }
  }

  function adopt(packet: Snapshot, sender: string, local: number) {
    if (!validSnapshot(packet) || !self || !packet.seats.some(seat => seat.id === sender)) return
    for (const seat of packet.seats) {
      consumed.set(seat.id, seat.ticket)
      if (queue.get(seat.id)?.ready.ticket === seat.ticket) queue.delete(seat.id)
    }
    if (mode !== 'team') return
    const ours = packet.seats.find(seat => seat.id === self)
    if (!ours) return

    const newRound = !match
    if (newRound) {
      if (!intent || ours.ticket !== intent.ticket || intent.difficulty !== packet.match.difficulty ||
          packet.term !== 0 || packet.seats[0].id !== sender) return
    } else {
      if (match?.id !== packet.match.id || match.difficulty !== packet.match.difficulty || packet.term < term) return
      if (packet.term === term && (owner !== sender || packet.sequence <= sequence)) return
      if (!seats || seats.length !== packet.seats.length ||
          seats.some((seat, i) => seat.id !== packet.seats[i].id || seat.ticket !== packet.seats[i].ticket)) return
    }

    const changedHost = owner !== sender
    const observed = packet.sentAt - local
    offset = changedHost || newRound ? observed : offset + Math.max(-120, Math.min(120, observed - offset)) * .22
    owner = sender
    lastOwnerSeen = local
    presence.set(sender, local)
    term = packet.term
    sequence = packet.sequence
    match = packet.match
    seats = packet.seats
    if (newRound) {
      resetDamage(ours.lives)
      for (const seat of seats) presence.set(seat.id, local)
      gatherUntil = undefined
      intent = undefined
      queue.delete(self)
      status(local)
    } else {
      localLives = Math.min(localLives, ours.lives) as Lives
      ours.lives = localLives
      if (changedHost) status(local)
    }
  }

  function advanceCombat(local: number) {
    if (!match || match.result) return false
    return step(match, now(local), actors(local))
  }

  const onPacket = (packet: Packet, senderId: string) => {
    const local = Date.now()
    const sender = typeof senderId === 'string' ? senderId.toLowerCase() : ''
    if (mode === 'solo' || !packet || !sender || sender === 'self' || sender === identity()) return
    if (packet.kind === 'ready') {
      if (typeof packet.ticket === 'string' && Number.isFinite(packet.at) && typeof packet.teachJump === 'boolean' &&
          isDifficulty(packet.difficulty) && packet.partyReview === undefined &&
          consumed.get(sender) !== packet.ticket)
        queue.set(sender, { ready: packet, heardAt: local })
      return
    }
    if (packet.kind === 'withdraw') {
      if (queue.get(sender)?.ready.ticket === packet.ticket) queue.delete(sender)
      if (typeof packet.ticket === 'string') consumed.set(sender, packet.ticket)
      // A withdrawal can cross the first snapshot while an invited player still sees the lobby.
      const seat = seats?.find(member => member.id === sender && member.ticket === packet.ticket)
      if (owner === self && seat && match && local < match.startedAt) {
        seat.lives = 0
        scheduleSnapshot(local)
      }
      return
    }
    if (packet.kind === 'snapshot') {
      adopt(packet, sender, local)
      return
    }
    if ((packet.kind !== 'status' && packet.kind !== 'shot') || mode !== 'team' || !match || packet.id !== match.id) return
    const seat = seats?.find(member => member.id === sender)
    if (!seat) return
    presence.set(sender, local)
    if (packet.kind === 'status' && isLives(packet.lives) && isPosition(packet.position)) {
      const tracked = getPlayer({ userId: sender })?.position
      if (!isPosition(tracked) || distance(tracked, packet.position) <= 7) seat.position = packet.position
      if (packet.lives < seat.lives) {
        seat.lives = packet.lives
        if (owner === self) scheduleSnapshot(local)
      }
      return
    }
    if (packet.kind !== 'shot' || owner !== self || match.result || seat.lives === 0 ||
        !Number.isSafeInteger(packet.command) || packet.command <= seat.command) return
    seat.command = packet.command
    const changed = advanceCombat(local)
    const at = now(local)
    const action = isPosition(packet.origin) && isShot(packet.intent) && trustedRemote(seat, packet.origin, 4.2) &&
      shoot(match, at, seat.id, packet.origin, packet.intent)
    if (changed || action) scheduleSnapshot(local)
  }
  receive = onPacket

  function start(local: number, next: Mode, difficulty: Difficulty = 'normal', skipSoloIntro = false,
    review = false) {
    if (review && next !== 'solo' || difficulty === 'hard' && !normalCleared && !review) return false
    identity()
    if (match && !match.result) return false
    if (mode === 'team' && intent && next === 'team') return true
    if (intent) send({ kind: 'withdraw', ticket: intent.ticket })
    mode = next
    reviewing = review
    learnedReviewJump = false
    match = undefined
    seats = undefined
    solo = undefined
    owner = undefined
    presence.clear()
    offset = 0
    beatAt = local
    updateAt = local
    dirty = false
    gatherUntil = undefined
    intent = undefined
    const lives = livesFor(difficulty, 1)
    resetDamage(lives)
    if (next === 'solo') {
      solo = freshSeat(SOLO_ID, '', localPosition, lives)
      match = createMatch(local, Math.floor(Math.random() * 0x100000000), reviewing || !learnedJump, difficulty, 1,
        skipSoloIntro ? 0 : undefined)
    } else {
      intent = { kind: 'ready', at: local, ticket: `${local.toString(36)}-${Math.random().toString(36).slice(2)}`,
        teachJump: !learnedJump, difficulty }
      send(intent)
      beatAt = local + HEARTBEAT
    }
    return true
  }

  function cancelWaiting() {
    if (!intent) return
    send({ kind: 'withdraw', ticket: intent.ticket })
    intent = undefined
    mode = undefined
    gatherUntil = undefined
  }

  function canSkipOpening(local: number) {
    return !!match && !match.result && !match.openingCut &&
      (mode === 'solo' || mode === 'team' && self !== undefined && owner === self) &&
      now(local) + (mode === 'team' ? TEAM_OPENING_CUT_LEAD : 0) < match.startedAt
  }

  function skipOpening(local: number) {
    if (!match || !canSkipOpening(local)) return false
    const at = now(local)
    const team = mode === 'team'
    const { id, seed, teachJump, difficulty, partySize, startedAt } = match
    match = { ...createMatch(at, seed, teachJump, difficulty, partySize, team ? TEAM_OPENING_CUT_LEAD : 0), id,
      openingCut: team ? { at, originalStart: startedAt } : undefined }
    if (team) publish(local)
    return true
  }

  function judgeScene(local: number, destination: JudgeDestination) {
    if (!reviewing || !match) return false
    match = createJudgePreview(local, match.seed, match.difficulty, destination)
    match.id += '-review-' + ++judgeVisit
    const lives = livesFor(match.difficulty, 1)
    resetDamage(lives)
    solo = freshSeat(SOLO_ID, '', localPosition, lives)
    return true
  }

  function endReview() {
    if (!reviewing) return
    reviewing = false
    match = undefined
    solo = undefined
    mode = undefined
  }

  function tick(local: number, position?: Vec) {
    identity()
    if (isPosition(position)) localPosition = { ...position }
    if (mode === 'team' && intent && !match) {
      for (const [id, entry] of queue) if (local - entry.heardAt >= STALE) queue.delete(id)
      if (local >= beatAt) {
        send(intent)
        beatAt = local + HEARTBEAT
      }
      findTeam(local)
      return
    }
    if (!match) return
    if (mode === 'solo') {
      advanceCombat(local)
      return
    }
    if (!seats || !self) return
    // Everyone sends presence updates. Only the first remaining seat takes over.
    if (owner !== self && local - lastOwnerSeen >= STALE &&
        seats.find(seat => seat.id !== owner && present(seat.id, local))?.id === self) {
      owner = self
      term++
      sequence = 0
      publish(local)
    }
    if (owner === self) {
      const isActive = seats.some(seat => seat.lives > 0 && present(seat.id, local))
      if (!isActive ? endMatch(match, now(local)) : advanceCombat(local)) dirty = true
      const pollAt = match.result ? updateAt + HEARTBEAT : beatAt
      if (local >= pollAt || (dirty && local >= updateAt)) publish(local)
    } else if (local >= beatAt || (local >= positionAt &&
      (!lastReportedPosition || distance(lastReportedPosition, localPosition) >= .30))) status(local)
  }

  function discharge(local: number, origin: Vec, intent: ShotIntent) {
    const seat = ownSeat()
    if (!match || match.result || !seat || localLives === 0 || !isPosition(origin) || !isShot(intent) ||
        now(local) < match.startedAt || reboundProgress(match, now(local)) !== undefined ||
        distance(localPosition, origin) > 3.4) return false
    if (mode === 'solo' || owner === self) {
      const applied = shoot(match, now(local), seat.id, origin, intent)
      if (applied && mode === 'team') scheduleSnapshot(local)
      return applied
    }
    if (intent.damage === 6) {
      if (barrageProgress(local) < 1) return false
      barragePendingUntil = local + 950
    } else {
      if (local < shotAt) return false
      shotAt = local + shotCooldown(match.partySize)
    }
    send({ kind: 'shot', id: match.id, command: ++command, origin, intent })
    return true
  }

  function barrageProgress(local: number) {
    const id = ownSeat()?.id
    const last = match?.barrageTimes.find(entry => entry.actor === id)?.at
    if (local < barragePendingUntil && (last === undefined || now(local) - last >= BARRAGE_COOLDOWN)) return 0
    return last === undefined ? 1 : Math.max(0, Math.min(1, (now(local) - last) / BARRAGE_COOLDOWN))
  }

  function takeHit(local: number, hazardId?: number | string, kind: 'hazard' | 'fall' = 'hazard') {
    if (!match || match.result || now(local) < match.startedAt || localLives === 0 ||
        (kind === 'hazard' && local < recoveryUntil) || (hazardId !== undefined && hitHazards.has(hazardId))) return false
    if (hazardId !== undefined) hitHazards.add(hazardId)
    recoveryUntil = local + (match.difficulty === 'normal' ? 1450 : RECOVERY)
    localLives = (localLives - 1) as Lives
    const seat = ownSeat()
    if (seat) seat.lives = localLives
    if (mode === 'solo') {
      if (localLives === 0) endMatch(match, now(local))
    } else if (owner === self) scheduleSnapshot(local)
    else status(local)
    return true
  }

  return {
    canSkipOpening, skipOpening,
    clockRate: (local: number) => arenaRate(match?.firstReboundAt, syncedTime(local)),
    get state() { return match },
    get hardUnlocked() { return normalCleared },
    restoreNormalClear() { normalCleared = true },
    recordVictory() {
      if (!reviewing && match?.result === 'won' && match.difficulty === 'normal') normalCleared = true
    },
    get mode() { return mode },
    get waiting() { return mode === 'team' && !!intent },
    get teamCount() { return intent ? Math.min(MAX_PLAYERS, 1 + availableTeam(Date.now()).length) : match?.partySize ?? 1 },
    get maxLives() { return livesFor(match?.difficulty ?? 'normal', match?.partySize ?? 1) },
    get localActorId() { return ownSeat()?.id },
    get localAvatarId() { return identity() },
    get resultRoster() {
      if (!match?.result) return []
      if (mode === 'team') return seats?.map(seat => seat.id) ?? []
      const local = identity()
      return local ? [local] : []
    },
    get visibleAvatarIds() {
      const local = identity()
      return local ? [local, ...(mode === 'team' ? (seats ?? []).filter(seat => seat.id !== local && seat.lives > 0)
        .map(seat => seat.id) : [])] : []
    },
    get lives() { return localLives },
    get actors() { return actors(Date.now()) },
    get needsJumpLesson() { return reviewing ? !learnedReviewJump : !learnedJump },
    learnJump() {
      if (reviewing) learnedReviewJump = true
      else learnedJump = true
    },
    dispose() {
      if (intent) send({ kind: 'withdraw', ticket: intent.ticket })
      if (receive === onPacket) receive = undefined
    },
    start, cancelWaiting, judgeScene, endReview, barrageProgress, shot: discharge, takeHit, tick, now,
  }
}
