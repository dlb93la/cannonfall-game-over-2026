const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const { test } = require('node:test')
const { compileFunction } = require('node:vm')
const ts = require('typescript')

const modules = new Map()
const compiled = new Map()
function loadSceneModule(name, mocks = {}, clock = Date) {
  if (!compiled.has(name)) {
    const filename = path.resolve(__dirname, '../src', name + '.ts')
    const source = ts.transpileModule(readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText
    compiled.set(name, compileFunction(source, ['require', 'exports', 'Date'], { filename }))
  }
  const exports = {}
  compiled.get(name)(id => {
    if (id in mocks) return mocks[id]
    assert(id.startsWith('./'), 'Unexpected dependency ' + id)
    if (id.endsWith('.json')) {
      return { default: JSON.parse(readFileSync(path.resolve(__dirname, '../src', id), 'utf8')) }
    }
    const dependency = id.slice(2)
    if (!modules.has(dependency)) modules.set(dependency, loadSceneModule(dependency))
    return modules.get(dependency)
  }, exports, clock)
  return exports
}

const E = loadSceneModule('encounter')
const R = loadSceneModule('route')
const { chargesAutomatically, encodeProfile, decodeProfile, initialEndingProgress, isOutfitUnlocked, keyboardLayouts } = loadSceneModule('profile')
const G = loadSceneModule('control-guide')
const { canvasInsets, mobileViewport } = loadSceneModule('mobile-layout')
const { battleEntry, canReplayDuringEnding, cannonStage, defeatAdvice, finishCinematic } = loadSceneModule('presentation')
const feet = (x, z) => ({ x, y: E.FLOOR + .15, z })

test('indexed floor matches the footprint reference, including seams and timed collapse', () => {
  const match = E.createMatch(0, 135, false, 'hard')
  match.collapse = E.TILES.filter(({ id }) => id % 3 === 0)
    .map(({ id }) => ({ tile: id, at: 100 + id, warnAt: 90, drift: .3 }))
  function check(x, z, now) {
    const brute = E.TILES.some(tile => Math.abs(x - tile.x) <= tile.width / 2 + 1e-5 &&
      Math.abs(z - tile.z) <= tile.depth / 2 + 1e-5 &&
      !match.collapse.some(drop => drop.tile === tile.id && now >= drop.at))
    assert.equal(E.floorAt(match, x, z, now), brute, `floor at ${x},${z},${now}`)
  }
  for (let x = 0; x <= 48; x += .59) {
    for (let z = 0; z <= 48; z += .47) check(x, z, 124)
  }
  for (let column = 0; column <= 6; column++) {
    for (let row = 0; row <= 6; row++) {
      for (const dx of [-2e-5, -1e-5, 0, 1e-5, 2e-5]) {
        for (const dz of [-2e-5, -1e-5, 0, 1e-5, 2e-5]) {
          check(E.BOUNDS.min + column * 38 / 6 + dx, E.BOUNDS.min + row * 38 / 6 + dz, 99)
          check(E.BOUNDS.min + column * 38 / 6 + dx, E.BOUNDS.min + row * 38 / 6 + dz, 140)
        }
      }
    }
  }
})

test('fall recovery avoids missing floor, near-term collapse and an oncoming press', () => {
  const now = 20_000
  const match = E.createMatch(0, 42, false, 'hard')
  const good = E.TILES.find(tile => tile.x > 25 && tile.z > 30)
  const pressed = E.TILES.find(tile => tile.x < 12 && tile.z > 20)
  const expiring = E.TILES.find(tile => tile.x < 20 && tile.z < 19)
  match.collapse = E.TILES.filter(tile => tile !== good && tile !== pressed)
    .map(tile => ({ tile: tile.id, at: tile === expiring ? now + 720 : now - 50, warnAt: now - 150, drift: .4 }))
  match.presses = [R.planPress(now + 200, pressed.x, pressed.z, 890, 0)]
  assert.deepEqual(E.respawnPoint(match, now, true), feet(good.x, good.z))
  assert.equal(E.supportHeight(match, pressed.x, pressed.z, now), E.FLOOR)
  assert.equal(E.supportHeight(match, 24, 15, now), undefined)
  match.collapse.push({ tile: good.id, at: now + 720, warnAt: now - 130, drift: .2 })
  assert.equal(E.respawnPoint(match, now, true), undefined)
})

test('the teaching strip stays behind movable covers and agrees with the beam collision', () => {
  const now = 15_000
  const match = E.createMatch(0, 10)
  for (const yaw of [0, Math.PI / 4, -Math.PI / 2, Math.PI]) {
    const direction = { x: Math.sin(yaw), z: Math.cos(yaw) }
    const glass = { id: 6, position: { ...feet(24, 24), y: E.FLOOR + R.GLASS_HALF_HEIGHT }, yaw, stage: 'ready' }
    const from = { x: 24 + direction.x * 13, y: E.FLOOR + 9, z: 24 + direction.z * 13 }
    const behind = feet(24 - direction.x * 2.35, 24 - direction.z * 2.35)
    const outside = feet(24 + direction.x * 3, 24 + direction.z * 3)
    const counter = { id: 9, stage: 'tracking', from, to: behind, age: 2, target: 'player' }
    const frame = { ...E.encounterFrame(undefined, now), stage: 'flight', counter, glass: [glass], teachingGlass: glass.id }
    const cover = E.teachingCover(match, frame, behind)
    assert(cover?.protected)
    assert.equal(cover.paneId, glass.id)
    for (const point of cover.corners) {
      const target = { ...point, y: E.FLOOR + 1.15 }
      assert.equal(E.hazardHit({ ...frame, counter: { ...counter, to: target } }, point), undefined)
    }
    assert.equal(E.teachingCover(match, frame, outside)?.protected, false)
    assert.equal(E.hazardHit({ ...frame, counter: { ...counter, to: { ...outside, y: outside.y + 1 } } }, outside), 'orb-9')
    const laterFrame = { ...frame, teachingGlass: undefined,
      counter: { ...counter, to: { ...behind, y: behind.y + 1 } } }
    assert.equal(E.teachingCover(match, laterFrame, behind), undefined)
    assert.equal(E.hasBeamCover(laterFrame, behind), true)
    assert.equal(E.hasBeamCover(laterFrame, outside), false)
    for (const stage of ['ready', 'cracked', 'falling', 'broken', 'fallingOut']) {
      const check = { ...laterFrame, glass: [{ ...glass, stage }] }
      const blocks = stage === 'ready' || stage === 'cracked'
      assert.equal(E.hasBeamCover(check, behind), blocks, stage)
      assert.equal(E.hazardHit(check, behind), blocks ? undefined : 'orb-9', stage)
    }
    assert.equal(E.teachingCover(match, { ...frame, glass: [{ ...glass, stage: 'fallingOut' }] }, behind), undefined)
  }
})

test('the first rebound returns to normal speed in two-thirds of the previous beat', () => {
  const start = 10_000
  const duration = 1353
  const match = E.createMatch(0, 42)
  match.firstReboundAt = start

  assert.equal(E.arenaClock(start, start - 200), start - 200)
  assert.equal(E.arenaRate(start, start), 1)
  assert(E.arenaRate(start, start + duration / 2) > .30)
  assert(E.arenaRate(start, start + duration / 2) < .31)
  assert(E.arenaClock(start, start + 910) < start + R.FIRST_BEAM_RETURN)
  assert(E.arenaClock(start, start + 950) > start + R.FIRST_BEAM_RETURN)
  assert(E.reboundProgress(match, E.arenaClock(start, start + duration - 1)) < 1)
  assert.equal(E.reboundProgress(match, E.arenaClock(start, start + duration)), undefined)
  assert.equal(E.arenaClock(start, start + duration + 300), start + R.REBOUND_CINEMATIC + 300)
  assert.equal(R.BEAM_RETURN, 165)
})

test('save codes round-trip settings and keyboard layouts, including legacy codes', () => {
  const options = ['suit', 'performance', 'steadyCamera', 'softFlashes', 'largeText', 'muted', 'skipBriefing',
    'autoAim', 'doubleTapDash', 'autoCharge', 'directionalWarnings']
  const codes = new Set()
  for (let bits = 0; bits < 1 << (options.length + 2); bits++) {
    const settings = {
      hardUnlocked: !!(bits & 1), completedRound: !!(bits & 2),
      options: Object.fromEntries(options.map((option, index) => [option, !!(bits & (4 << index))])),
    }
    for (const keyboardLayout of keyboardLayouts) {
      const profile = { ...settings, keyboardLayout }
      const code = encodeProfile(profile)
      assert(!codes.has(code))
      codes.add(code)
      assert.deepEqual(decodeProfile(code.toLowerCase()), profile)
    }
  }
  const first = [...codes][0]
  assert.equal(decodeProfile(first.slice(0, -1) + (first.endsWith('A') ? 'B' : 'A')), undefined)
  assert.equal(decodeProfile(first.replace('OF2-', 'OF0-')), undefined)
  assert.equal(decodeProfile('bogus'), undefined)
  assert.deepEqual(decodeProfile('OF1-AAAV3'), {
    keyboardLayout: 'arrows', hardUnlocked: false, completedRound: false,
    options: Object.fromEntries(options.map(option => [option, false])),
  })
  assert.deepEqual(decodeProfile('OF1-DAA93'), {
    keyboardLayout: 'oneHand', hardUnlocked: false, completedRound: false,
    options: Object.fromEntries(options.map(option => [option, option === 'doubleTapDash' || option === 'autoCharge'])),
  })
  assert.deepEqual(decodeProfile('OF1-JAAV3'), {
    keyboardLayout: 'wasd', hardUnlocked: false, completedRound: false,
    options: Object.fromEntries(options.map(option => [option, option === 'doubleTapDash'])),
  })
})

test('endings and rewards use a backward-compatible save code', () => {
  const base = decodeProfile('OF1-AAAV3')
  const progress = { won: true, lost: true, hardCelebration: true, hardReward: true, outfit: 'party' }
  const code = encodeProfile({ ...base, hardUnlocked: true, progress })
  assert.match(code, /^OF3-[A-Z2-9]{7}$/)
  assert.deepEqual(decodeProfile(code), { ...base, hardUnlocked: true, progress })
  assert.equal(decodeProfile(code.slice(0, -1) + (code.endsWith('A') ? 'B' : 'A')), undefined)
  assert.equal(decodeProfile(encodeProfile(base)).progress, undefined)
  assert.equal(decodeProfile(encodeProfile({ ...base, progress: { ...initialEndingProgress, lost: true } })).progress.lost, true)
  const withOpening = { ...base, hardUnlocked: true, progress: { ...progress, opening: true } }
  assert.deepEqual(decodeProfile(encodeProfile(withOpening)), withOpening)
})

test('outfits unlock at separate difficulty milestones and preserve the avatar preference in save codes', () => {
  const base = decodeProfile('OF1-AAAV3')
  for (const [normal, hard, allowed] of [
    [false, false, ['default']],
    [true, false, ['default', 'elite']],
    [true, true, ['default', 'elite', 'party']],
  ]) {
    for (const outfit of ['default', 'elite', 'party']) {
      assert.equal(isOutfitUnlocked(outfit, normal, hard), allowed.includes(outfit))
      const progress = { ...initialEndingProgress, won: true, hardReward: hard, outfit }
      const result = decodeProfile(encodeProfile({ ...base, hardUnlocked: normal, progress }))
      assert.equal(result.options.suit, false)
      assert.equal(result.progress.outfit, allowed.includes(outfit) ? outfit : 'default')
      assert.equal(result.progress.hardReward, hard)
    }
  }
})

test('the intro, win, loss and Hard celebration keep separate skip histories', () => {
  const progress = { ...initialEndingProgress }
  assert(finishCinematic(progress, 'opening'))
  assert(progress.opening)
  assert.equal(finishCinematic(progress, 'opening'), false)
  assert(finishCinematic(progress, 'lost'))
  assert.equal(progress.won, false)
  assert.equal(progress.hardCelebration, false)
  assert(finishCinematic(progress, 'hardCelebration'))
  assert.equal(finishCinematic(progress, 'won'), false)
  assert.equal(finishCinematic(progress, 'hardCelebration'), false)
})

test('automatic charging applies to One Hand E or to every fire input when enabled', () => {
  assert.equal(chargesAutomatically('oneHand', false, true), true)
  assert.equal(chargesAutomatically('oneHand', false, false), false)
  assert.equal(chargesAutomatically('arrows', false, true), false)
  assert.equal(chargesAutomatically('wasd', true, false), true)
})

test('fast shots stay weak in every party size, while idle firing builds and spends charge', () => {
  const start = 20_000
  assert.equal(E.idleChargeAge(start - 1, start), 0)
  assert.equal(E.chargedDamage(E.idleChargeAge(start, start), true), 1)
  for (const partySize of [1, 2, 3, 4]) {
    const lastFire = start + 1_000
    const nextFire = lastFire + E.shotCooldown(partySize)
    assert.equal(E.chargedDamage(E.idleChargeAge(nextFire, start, lastFire), true), 1)
  }
  assert.equal(E.chargedDamage(E.idleChargeAge(start + E.IDLE_PARTIAL_SHOT, start), true), 2)
  assert.equal(E.chargedDamage(E.idleChargeAge(start + E.CHARGED_SHOT, start), true), 3)
  assert.equal(E.chargedDamage(E.idleChargeAge(start + E.CHARGED_SHOT + 10, start, start + E.CHARGED_SHOT), true), 1)
  assert.equal(E.chargedDamage(E.PARTIAL_SHOT), 2)
})

test('the regular Hard victory can be skipped but the celebration runs for its full duration', () => {
  const { endingPlayback, HARD_CELEBRATION_START, HARD_CELEBRATION_DURATION } =
    loadSceneModule('film', { '@dcl/sdk/math': { Vector3: { create: (x, y, z) => ({ x, y, z }) } } })
  assert.equal(endingPlayback('hardCelebration', HARD_CELEBRATION_START - 0.1).canSkip, true)
  const startParty = endingPlayback('hardCelebration', 4, 0)
  assert.equal(startParty.celebrationAge, HARD_CELEBRATION_START)
  assert.equal(startParty.canSkip, false)
  assert.equal(startParty.resultReady, false)
  const lastPartyMoment = endingPlayback('hardCelebration', 100, HARD_CELEBRATION_DURATION - 0.1)
  assert.equal(lastPartyMoment.resultReady, false)
  assert.equal(lastPartyMoment.canSkip, false)
  assert.equal(endingPlayback('hardCelebration', 100, HARD_CELEBRATION_DURATION).resultReady, true)
  assert.equal(endingPlayback('hardCelebration', HARD_CELEBRATION_START).canSkip, false)
  assert.equal(endingPlayback('hardCelebration', HARD_CELEBRATION_START).resultReady, false)
  assert.equal(endingPlayback('won', 4, 0).resultReady, true)
  assert.equal(endingPlayback('lost', 4, 0).resultReady, true)
})

test('the controls atlas and all viewport layouts keep the six illustrated cards in proportion', () => {
  assert.equal(G.controlsLessons.length, 6)
  for (const [width, height] of [[1920, 1080], [1280, 720], [2560, 1080], [1024, 600], [406, 438]]) {
    const layout = G.controlGuideSize(width, height)
    assert.equal(layout.tileWidth * 9, layout.tileHeight * 16)
    assert(layout.panelWidth < width)
    const contentHeight = layout.rows * layout.tileHeight + (layout.rows - 1) * layout.gap
    assert(contentHeight + layout.header + layout.footer + 2 * layout.padding + 2 * layout.gap + 2 <= layout.safeHeight)
    assert.equal(layout.pageCount, Math.ceil(6 / layout.perPage))
  }
  const desktop = G.controlGuideSize(1920, 1080)
  assert.equal(desktop.pageCount, 1)
  assert(desktop.panelWidth >= 1450)
  assert(desktop.tileWidth >= 460)
  assert(G.controlGuideSize(1024, 600).pageCount > 1)
  const cells = G.controlsLessons.map((_, index) => G.controlIllustrationUvs(index))
  assert(cells.every(uv => uv.length === 8 && uv.every(value => value > 0 && value < 1)))
  assert(cells[0][4] < cells[1][0])
  assert(cells[3][3] < cells[0][1])
})

test('illustrated shortcuts use the selected layout and the actual charge and dash options', () => {
  const wasd = G.lessonShortcuts('wasd', true, false)
  assert.equal(wasd.dashKey, undefined)
  assert.equal(wasd.fireInstruction, 'Hold to charge. Release to fire.')
  assert.deepEqual(wasd.barrageKeys, ['F', '3'])
  assert.deepEqual(wasd.dashKeys, ['Left Shift', '1'])
  assert.equal(G.lessonShortcuts('wasd', false, false).dashKey, '1')
  const arrows = G.lessonShortcuts('arrows', true, true)
  assert.deepEqual(arrows.movement, ['↑', '←', '↓', '→'])
  assert.equal(arrows.fire, '2')
  assert.equal(arrows.dashKey, '1')
  assert.equal(arrows.fireInstruction, 'Wait to charge. Tap to fire.')
  const oneHand = G.lessonShortcuts('oneHand', true, false)
  assert.equal(oneHand.fire, 'E')
  assert.deepEqual(oneHand.barrageKeys, ['F', '3'])
  assert.equal(oneHand.fireInstruction, 'Wait to charge. Tap to fire.')
  assert.deepEqual(arrows.barrageKeys, ['3', 'F'])
})

test('floor laser waves and Hard crossfire enter only from the far and side edges', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) {
    for (const phase of [3, 4, 5]) {
      const angles = new Set()
      for (let wave = 0; wave < 5; wave++) {
        const match = E.createJudgeMatch(0, 297, difficulty, phase)
        match.phaseAttackCount = wave * 2
        E.step(match, match.nextAttackAt)
        const lasers = match.attacks.filter(attack => attack.kind === 'laser')
        assert(lasers.length > 0)
        if (difficulty === 'hard' && phase === 5) assert.equal(lasers.length, 4)
        for (const laser of lasers) {
          assert(Math.sin(laser.azimuth) < 1e-8, 'a sweep started at the near edge')
          angles.add(laser.azimuth)
        }
      }
      assert([...angles].some(angle => Math.sin(angle) < -.99))
      for (const side of [-1, 1]) assert([...angles].some(angle => side * Math.cos(angle) > .99))
    }
  }
})

test('a floor sweep stops at angled glass without creating a reflected damage lane', () => {
  const match = E.createJudgeMatch(0, 42, 'hard', 3)
  const pane = { x: 24, y: E.FLOOR + R.GLASS_HALF_HEIGHT, z: 24 }
  match.glass.push({
    id: 1, tile: E.TILES[0].id, origin: pane, position: pane, yaw: Math.PI / 4, dropAt: 0, landedAt: 1,
  })
  match.attacks.push({
    kind: 'laser', id: 'flat-sweep', at: 100, until: 300, azimuth: -Math.PI / 2, offset: -1, speed: 10, width: 1.38,
  })
  const frame = E.encounterFrame(match, 200)
  const beam = frame.hazards.find(hazard => hazard.id === 'flat-sweep')
  assert.equal(beam.impact, 'glass')
  assert(beam.to.x < pane.x)
  assert.equal(E.hazardHit(frame, feet(18, 24)), beam.id)
  assert.equal(E.hazardHit(frame, feet(29, 24)), undefined)
  assert.equal(E.hazardHit(frame, feet(beam.to.x, 19)), undefined)
})

test('Hard finale limits missiles by party size and separates them from press impacts', () => {
  const at = 10_000
  const actors = [{ id: 'left', lives: 4, position: feet(10, 14) }, { id: 'right', lives: 4, position: feet(38, 14) }]
  for (const crew of [actors.slice(0, 1), actors]) {
    const match = E.createJudgeMatch(at, 42, 'hard', 5)
    match.collapse = []
    match.phaseAttackCount = 1
    match.nextAttackAt = at
    match.nextPressAt = Infinity
    match.presses = [R.planPress(at - 90, 24, 19, 890, 0)]
    E.step(match, at, crew)
    assert.equal(match.attacks.length, 0)
    assert.equal(match.phaseAttackCount, 1)
    E.step(match, at + 1000, crew)
    const missiles = match.attacks.filter(attack => attack.kind === 'blast')
    assert.equal(missiles.length, crew.length)
    assert.equal(missiles[0].at - missiles[0].launchedAt, 1800)
    if (missiles[1]) assert(missiles[1].at - missiles[0].at >= 700)
  }
})

test('Hard finale issues one pressure press and waits longer on a collapsed deck', () => {
  const at = 10_000
  const actors = [12, 18, 30, 36].map(x => ({ id: String(x), lives: 4, position: feet(x, 14) }))
  const interval = lost => {
    const match = E.createJudgeMatch(at, 53, 'hard', 5)
    match.presses = []
    match.collapse = E.TILES.slice(0, lost).map(tile => ({ tile: tile.id, warnAt: at - 1000, at: at - 100, drift: .3 }))
    match.nextPressAt = at
    match.nextAttackAt = Infinity
    E.step(match, at, actors)
    assert.equal(match.presses.length, 1)
    assert.equal(match.presses[0].warnAt, at)
    return match.nextPressAt - at
  }
  assert(interval(16) - interval(0) >= 1500)
})

test('Pulse uses gain-conserving linear crossfades, even when a phase interrupts a fade', () => {
  const { climaxLevel, createScoreMix, scoreLevel } = loadSceneModule('score')
  assert.deepEqual([1, 2, 3, 4, 5].map(scoreLevel), [0, 0, 1, 1, 2])
  const mix = createScoreMix()
  assert.deepEqual(mix(0, 0), [1, 0, 0, 0])
  assert.deepEqual(mix(1, 1000), [1, 0, 0, 0])
  assert.deepEqual(mix(1, 1625), [.75, .25, 0, 0])
  assert.deepEqual(mix(2, 2250), [.5, .5, 0, 0])
  assert.deepEqual(mix(2, 3500), [.25, .25, .5, 0])
  assert.deepEqual(mix(2, 4750), [0, 0, 1, 0])
  assert.deepEqual(mix(0, 5000), [0, 0, 1, 0])
  assert.deepEqual(mix(0, 7500), [1, 0, 0, 0])
  assert.deepEqual(mix(climaxLevel, 8000), [1, 0, 0, 0])
  assert.deepEqual(mix(climaxLevel, 8090), [.5, 0, 0, .5])
  assert.deepEqual(mix(climaxLevel, 8180), [0, 0, 0, 1])
  assert.deepEqual(mix(climaxLevel, 48_000), [0, 0, 0, 1])
  assert.deepEqual(mix(0, 48_000), [0, 0, 0, 1])
  assert.deepEqual(mix(0, 48_425), [.5, 0, 0, .5])
  assert.deepEqual(mix(0, 48_850), [1, 0, 0, 0])
})

test('timeout takes priority over the last hit and six lamps arm in order', () => {
  assert.equal(defeatAdvice(true, 'laser-13')?.cause, 'Cannon fired')
  assert.equal(defeatAdvice(false, 'laser-13')?.cause, 'Floor sweep')
  assert.equal(defeatAdvice(false, 'fall-3')?.cause, 'Fall into the foundry')
  assert.equal(defeatAdvice(false, 'unexpected'), undefined)
  assert.deepEqual([30001, 30000, 25001, 25000, 20000, 15000, 10000, 5000, 0].map(cannonStage),
    [0, 1, 1, 2, 3, 4, 5, 6, 6])
})

test('keyboard fire and the impact use the same chest position on the grounded guard', () => {
  const match = E.createMatch(0, 57, false, 'normal')
  const now = match.startedAt + 2200
  match.health = E.PHASES[3].health + E.PHASES[4].health
  const guard = { id: 12, x: 23, y: E.FLOOR + .72, z: 13.5, at: now - 1200, health: 2, maxHealth: 2 }
  match.drones.push(guard)
  const frame = E.encounterFrame(match, now)
  const target = frame.drones[0]
  const origin = { ...E.SPAWN, y: E.FLOOR + 1.2 }
  const aim = { x: target.x - origin.x, y: target.y - origin.y, z: target.z - origin.z }
  assert.equal(target.y, E.FLOOR + E.GUARD_AIM_HEIGHT)
  assert.equal(E.keyboardTarget(frame, origin), guard.id)
  assert(E.shoot(match, now, 'defender', origin, { target: guard.id, aim, damage: 3 }))
  E.step(match, now + E.SHOT_TRAVEL, [{ id: 'defender', position: E.SPAWN, lives: 4 }])
  assert.equal(guard.health, 0)
  assert.equal(guard.deadAt, now + E.SHOT_TRAVEL)
  assert.equal(match.shots[0].to.y, target.y)
  assert.equal(defeatAdvice(false, 'drone-12-900')?.cause, 'Alien guard')
})

function createRoom(size) {
  let now = 100_000
  let serial = 0
  const messages = []
  const clients = Array.from({ length: size }, (_, index) => ({
    id: 'crew-' + index, position: feet(24 + index, 9), online: true,
  }))
  for (const client of clients) {
    class MessageBus {
      on(_channel, receive) { client.receive = receive }
      emit(_channel, packet) {
        const delay = 65 + (serial++ % 7) * 14
        const body = JSON.stringify(packet)
        for (const receiver of clients) {
          if (receiver !== client && receiver.online) messages.push({ at: now + delay, sender: client, receiver, body })
        }
      }
    }
    client.link = loadSceneModule('session', {
      '@dcl/sdk/message-bus': { MessageBus },
      '@dcl/sdk/players': {
        getPlayer: query => {
          const player = query ? clients.find(entry => entry.id === query.userId && entry.online) : client
          return player && { userId: player.id, position: player.position }
        },
      },
    }, { now: () => now }).createSession()
  }
  return {
    clients,
    get now() { return now },
    advance(milliseconds) {
      const until = now + milliseconds
      for (; now < until; now += 25) {
        for (let i = 0; i < messages.length;) {
          const message = messages[i]
          if (message.at > now) { i++; continue }
          messages.splice(i, 1)
          if (message.receiver.online) message.receiver.receive(JSON.parse(message.body), message.sender.id)
        }
        for (const client of clients) {
          if (client.online) client.link.tick(now, client.position)
        }
      }
    },
  }
}

test('cinematic markers fit the full round budget and the combat clock starts at handoff', () => {
  const start = 20_000
  const match = E.createMatch(start, 831)
  assert.equal(match.startedAt - start, 28_000)
  assert.equal(E.MATCH_DURATION, 180_000)
  assert.equal(E.VICTORY_REVEAL, 29_000)
  assert.equal(E.RESULT_REVEAL, 31_000)
  for (const timing of [E.OPENING_TIMING, E.VICTORY_TIMING, E.DEFEAT_TIMING]) {
    const markers = Object.values(timing)
    assert(markers.every((at, index) => index === 0 || at > markers[index - 1]))
  }
  const before = E.encounterFrame(match, match.startedAt - 1)
  assert.equal(before.stage, 'opening')
  assert.equal(before.timeLeft, E.MATCH_DURATION)
  const openingMove = E.encounterFrame(match, match.startedAt)
  assert.equal(openingMove.stage, 'exposed')
  assert.equal(openingMove.timeLeft, E.MATCH_DURATION)
  assert.equal(E.encounterFrame(match, match.startedAt + 1000).timeLeft, E.MATCH_DURATION - 1000)
  match.firstReboundAt = match.startedAt + 20_000
  const limit = match.startedAt + E.MATCH_DURATION
  const beforeLimit = E.arenaClock(match.firstReboundAt, limit - 200)
  assert.equal(E.encounterFrame(match, beforeLimit).timeLeft, 200)
  E.step(match, beforeLimit)
  assert.equal(match.result, undefined)
  const atLimit = E.arenaClock(match.firstReboundAt, limit)
  E.step(match, atLimit)
  assert.equal(match.result, 'lost')
  assert.equal(E.encounterFrame(match, atLimit).timeLeft, 0)
  const briefingAllowance = 20_000
  for (const result of [E.VICTORY_REVEAL, E.RESULT_REVEAL]) {
    assert(briefingAllowance + E.ROUND_INTRO + E.MATCH_DURATION + result <= 300_000)
  }
})

test('Last Stand follows a living defender, climbs when critical, then falls onto the cannon', () => {
  const match = E.createJudgeMatch(10_000, 831, 'normal', 5)
  match.nextPressAt = match.nextAttackAt = Infinity
  match.plate = { id: 0, readyAt: Infinity, rearmAt: Infinity }
  let now = match.startedAt
  const advance = (id, x, z) => {
    for (let i = 0; i < 14; i++) {
      now += 120
      E.step(match, now, [{ id, lives: 3, position: feet(x, z) }])
    }
    return E.encounterFrame(match, now)
  }
  const left = advance('first', 9, 12)
  const right = advance('second', 36, 23)
  assert.equal(match.pursuit.target, 'second')
  assert(right.boss.x > left.boss.x + 16)
  assert(right.boss.z > left.boss.z + 7)
  match.health = 1
  const critical = advance('second', 36, 23)
  assert(critical.boss.y > right.boss.y + 3.5)
  match.health = 0
  match.result = 'won'
  match.endedAt = now
  const at = offset => E.encounterFrame(match, now + offset * 1000).boss
  const { drop, rupture } = E.VICTORY_TIMING
  const peak = at(drop)
  const midway = at((drop + rupture) / 2)
  const impact = at(rupture)
  assert(peak.y > critical.boss.y)
  assert(peak.y > midway.y && midway.y > impact.y)
  assert(peak.y - midway.y < midway.y - impact.y)
  assert.deepEqual({ x: impact.x, y: impact.y, z: impact.z }, E.CANNON_IMPACT)
})

test('solo intro skip preserves the round and all combat timers start from the skip', () => {
  const room = createRoom(1)
  const [{ link }] = room.clients
  assert(link.start(room.now, 'solo'))
  const { seed, id } = link.state
  assert(link.canSkipOpening(room.now))
  assert(link.skipOpening(room.now))
  assert.equal(link.state.id, id)
  assert.equal(link.state.seed, seed)
  assert.equal(link.state.startedAt, room.now)
  assert.equal(link.state.nextAttackAt, room.now + 220)
  assert.equal(link.state.presses[0].warnAt, room.now + R.PRESS_WARNING)
  assert.equal(link.skipOpening(room.now), false)
})

test('parallel solo and team sessions never share combat state or visible avatar lists', () => {
  const room = createRoom(4)
  const [soloA, soloB, host, guest] = room.clients
  assert(soloA.link.start(room.now, 'solo'))
  room.advance(25)
  assert(soloB.link.start(room.now, 'solo'))
  for (const member of [host, guest]) assert(member.link.start(room.now, 'team'))
  room.advance(7700)
  assert.equal(host.link.state.id, guest.link.state.id)
  assert.notEqual(soloA.link.state.id, soloB.link.state.id)
  for (const member of [soloA, soloB]) {
    assert.equal(member.link.actors.length, 1)
    assert.deepEqual(member.link.visibleAvatarIds, [member.id])
    assert.notEqual(member.link.state.id, host.link.state.id)
  }
  assert.deepEqual(host.link.visibleAvatarIds, [host.id, guest.id])
  assert.equal(guest.link.judgeScene(room.now, 'victory'), false)
  assert(soloA.link.skipOpening(room.now))
  assert(soloA.link.takeHit(room.now, 'press-first'))
  assert(soloA.link.takeHit(room.now + 25, undefined, 'fall'))
  assert.equal(soloA.link.lives, 2)
  assert.equal(soloA.link.state.result, undefined)
  assert.equal(soloA.link.takeHit(room.now + 50, 'laser'), false)
  assert(soloA.link.takeHit(room.now + 2500, undefined, 'fall'))
  assert.equal(soloA.link.lives, 1)
  assert(soloA.link.takeHit(room.now + 5000, undefined, 'fall'))
  assert.equal(soloA.link.lives, 0)
  assert.equal(soloA.link.state.result, 'lost')
  assert.equal(soloB.link.lives, 4)
  assert.equal(host.link.state.result, undefined)
})

test('Judge Hard bypass is solo-only and never grants ordinary access', () => {
  const room = createRoom(1)
  const [{ link }] = room.clients
  assert.equal(link.start(room.now, 'solo', 'hard'), false)
  assert.equal(link.start(room.now, 'team', 'hard', false, true), false)
  assert(link.start(room.now, 'solo', 'hard', false, true))
  assert.equal(link.state.difficulty, 'hard')
  assert.equal(link.hardUnlocked, false)
  assert(link.judgeScene(room.now, 'victory'))
  assert.equal(link.state.result, 'won')
  assert.equal(link.hardUnlocked, false)
})

test('reviews can leave an active or completed match without carrying progress into player sessions', () => {
  const room = createRoom(1)
  const [{ link }] = room.clients
  assert(link.start(room.now, 'team', 'easy'))
  assert(link.waiting)
  assert(link.start(room.now, 'solo', 'normal', false, true))
  assert.equal(link.mode, 'solo')
  assert.equal(link.waiting, false)
  link.learnJump()
  assert.equal(link.needsJumpLesson, false)
  assert(link.judgeScene(room.now, 'victory'))
  link.recordVictory()
  assert.equal(link.hardUnlocked, false)
  link.endReview()
  assert.equal(link.state, undefined)
  assert.equal(link.mode, undefined)
  assert(link.start(room.now, 'solo', 'hard', false, true))
  assert.equal(link.needsJumpLesson, true)
  link.endReview()
  assert.equal(link.start(room.now, 'solo', 'hard'), false)
  assert(link.start(room.now, 'solo', 'normal'))
  assert.equal(link.needsJumpLesson, true)
  assert.equal(link.judgeScene(room.now, 'victory'), false)
  const playerBattle = link.state
  link.endReview()
  assert.equal(link.state, playerBattle)
  playerBattle.result = 'won'
  link.recordVictory()
  assert.equal(link.hardUnlocked, true)
  assert(link.start(room.now, 'team', 'hard'))
  assert(link.waiting)
})

test('Judge phase selection creates a clean solo phase and keeps the actual stage logic', () => {
  const room = createRoom(1)
  const [{ link }] = room.clients
  assert(link.start(room.now, 'solo', 'normal', false, true))
  for (const phase of [5, 2, 4, 3, 1]) {
    room.advance(250)
    const previous = link.state.id
    assert(link.judgeScene(room.now, phase))
    const frame = E.encounterFrame(link.state, room.now)
    assert.notEqual(link.state.id, previous)
    assert.equal(frame.phase, phase)
    assert.equal(frame.timeLeft, E.MATCH_DURATION)
    assert.equal(frame.plate.open, phase === 1)
    assert.equal(frame.finale, phase === 5)
    assert.equal(link.lives, 4)
    assert(E.respawnPoint(link.state, room.now, frame.finale))
  }
})

test('Judge cinematic previews switch independently without recording a normal victory', () => {
  const room = createRoom(1)
  const [{ link }] = room.clients
  assert(link.start(room.now, 'solo', 'normal', false, true))
  const intro = E.encounterFrame(link.state, room.now)
  assert.equal(intro.stage, 'opening')
  assert(link.judgeScene(room.now, 'victory'))
  assert.equal(E.encounterFrame(link.state, room.now).stage, 'won')
  assert.equal(link.state.health, 0)
  assert.equal(link.hardUnlocked, false)
  const previous = link.state.id
  assert(link.judgeScene(room.now, 'defeat'))
  assert.notEqual(link.state.id, previous)
  assert.equal(E.encounterFrame(link.state, room.now).stage, 'lost')
  assert(link.judgeScene(room.now, 'opening'))
  assert.equal(link.state.startedAt - room.now, E.ROUND_INTRO)
  assert.equal(E.encounterFrame(link.state, room.now).openingAge, 0)
  assert.equal(link.hardUnlocked, false)
})

test('Judge pause freezes elapsed arena time and preserves the next update on resume', () => {
  const { createJudgeClock } = loadSceneModule('judge-clock')
  const clock = createJudgeClock()
  const match = E.createJudgeMatch(clock.now(1000), 187, 'normal', 3)
  E.step(match, clock.now(3000))
  const before = E.encounterFrame(match, clock.now(3000))
  clock.pause(3000)
  clock.pause(4000)
  assert.equal(clock.paused, true)
  assert.deepEqual(E.encounterFrame(match, clock.now(9000)), before)
  clock.resume(9000)
  assert.equal(clock.now(9000), before.at)
  E.step(match, clock.now(9200))
  assert.equal(E.encounterFrame(match, clock.now(9200)).timeLeft, before.timeLeft - 200)
  clock.reset()
  assert.equal(clock.now(9500), 9500)
  assert.equal(clock.elapsed(9500), 0)
  clock.begin(10_000)
  clock.ensureStarted(15_000)
  assert.equal(clock.elapsed(17_000), 7000)
  clock.pause(17_000)
  assert.equal(clock.elapsed(22_400), 7000)
  clock.resume(22_400)
  clock.finish(25_400)
  assert.equal(clock.finished, true)
  assert.equal(clock.elapsed(30_000), 10_000)
  clock.begin(30_000)
  assert.equal(clock.finished, false)
  assert.equal(clock.elapsed(30_100), 100)
})

test('mobile safe margins fit the whole viewport and keep the centered lobby clear of native controls', () => {
  for (const [width, height] of [[960, 432], [1280, 720], [2340, 1080], [412, 900]]) {
    const layout = mobileViewport(width, height,
      { top: 0, left: 32, right: 0, bottom: 12 }, { top: 48, left: 104, right: 115, bottom: 119 })
    assert(Math.abs(layout.width / layout.height - width / height) < 1e-6)
    const panel = Math.min(448, layout.contentWidth * .90)
    const left = layout.safe.left + (layout.contentWidth - panel) / 2
    assert(left > layout.safe.left && left + panel < layout.width - layout.safe.right)
    assert(layout.safe.bottom > 18)
    const inset = canvasInsets(layout.safe, layout.scale)
    const guide = G.controlGuideSize(width, height, inset)
    assert.equal(guide.top, inset.top)
    assert.equal(guide.left, inset.left)
    assert(guide.panelWidth <= guide.contentWidth)
    assert(guide.top + guide.safeHeight <= height - inset.bottom + 1e-6)
  }
})

test('fall and hull checks distinguish intact floor, jumps, and an escape below the deck', () => {
  assert.equal(E.leftPlayableDeck(E.SPAWN), false)
  assert.equal(E.leftPlayableDeck({ ...E.SPAWN, y: E.FLOOR + 5 }), false)
  assert(E.leftPlayableDeck({ ...E.SPAWN, y: E.FLOOR - 1.8 }))
  assert(E.leftPlayableDeck({ ...E.SPAWN, z: E.HULL.entry - .6 }))
  assert(E.leftPlayableDeck({ ...E.SPAWN, x: E.HULL.sideMax + .6 }))
})

test('Judge demo can clear all five phases using real glass reflections and shots', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) {
    const match = E.createJudgeMatch(100_000, 422, difficulty, 1)
    const actor = { id: 'practice', position: E.SPAWN, lives: 4 }
    let planAt = 0
    let waypoint
    let fireAt = 0
    let moved = 0
    let rebounds = 0
    let finaleRebounds = 0
    let previousReflection
    for (let time = match.startedAt; time <= match.startedAt + E.MATCH_DURATION && !match.result; time += 50) {
      const now = E.arenaClock(match.firstReboundAt, time)
      E.step(match, now, [actor])
      const frame = E.encounterFrame(match, now)
      if (match.counter?.reflectedAt !== undefined && match.counter.reflectedAt !== previousReflection) {
        previousReflection = match.counter.reflectedAt
        rebounds++
        if (frame.finale) finaleRebounds++
      }
      if (frame.reboundCinematic !== undefined) continue
      if (time >= planAt) {
        const safe = E.demoSafePoint(match, frame, actor.position)
        waypoint = safe && E.demoWaypoint(match, frame, actor.position, safe)
        planAt = time + 175
      }
      if (waypoint) {
        const dx = waypoint.x - actor.position.x, dz = waypoint.z - actor.position.z
        const distance = Math.hypot(dx, dz)
        if (distance > .18) {
          const speed = Math.min(7.4, distance * 3.8) * .05 / distance
          actor.position = { ...actor.position, x: actor.position.x + dx * speed, z: actor.position.z + dz * speed }
          moved++
        }
      }
      if (!frame.plate.open || time < fireAt) continue
      const origin = { ...actor.position, y: E.FLOOR + 1.3 }
      const aim = { x: frame.boss.x - origin.x, y: frame.boss.y - origin.y, z: frame.boss.z - origin.z }
      const ability = match.barrageTimes.find(entry => entry.actor === actor.id)
      const damage = !ability || now - ability.at >= E.BARRAGE_COOLDOWN ? 6 : 3
      if (E.shoot(match, now, actor.id, origin, { aim, target: 'boss', damage })) fireAt = time + (damage === 6 ? 380 : E.CHARGED_SHOT + 100)
    }
    assert.equal(match.result, 'won', difficulty + ' / ' + JSON.stringify({ phase: E.encounterFrame(match, match.tick).phase, rebounds }))
    assert(rebounds >= 4)
    if (difficulty !== 'easy') assert(finaleRebounds >= 2)
    assert(moved > 30)
  }
})

test('Auto Demo only requests native strides over clear supported deck', () => {
  const at = 20_000
  const match = E.createMatch(0, 57, false, 'hard')
  const frame = E.encounterFrame(undefined, at)
  const before = feet(20.9, 18)
  const after = feet(23.3, 18)
  assert(E.demoCanStride(match, frame, before, after, 480))
  const steps = Array.from({ length: 12 }, (_, beat) => E.demoFootwork(match, frame, before, beat)).filter(Boolean)
  assert(steps.some(next => next.x < before.x) && steps.some(next => next.x > before.x))
  assert(steps.every(next => E.demoCanStride(match, frame, before, next, 760)))

  const section = E.TILES.find(tile => Math.abs(after.x - tile.x) < tile.width / 2 &&
    Math.abs(after.z - tile.z) < tile.depth / 2)
  assert(section)
  match.collapse = [{ tile: section.id, warnAt: at, at: at + 420, drift: 0 }]
  assert(!E.demoCanStride(match, frame, before, after, 480))
  const escape = E.demoSafePoint(match, frame, after)
  assert(escape && E.floorAt(match, escape.x, escape.z, at + 1450))
  match.collapse = []

  const pane = { x: 22.1, y: E.FLOOR + R.GLASS_HALF_HEIGHT, z: 18 }
  match.glass = [{ id: 3, tile: section.id, position: pane, origin: pane, yaw: Math.PI / 2, dropAt: at - 900, landedAt: at - 50 }]
  assert(!E.demoCanStride(match, frame, before, after, 480))
})

test('Auto Demo reaches glass before the tracking beam charges', () => {
  const at = 20_000
  const match = E.createMatch(0, 57, false, 'normal')
  const pane = { x: 24, y: E.FLOOR + R.GLASS_HALF_HEIGHT, z: 20 }
  const tile = E.TILES.find(tile => Math.abs(tile.x - pane.x) <= tile.width / 2 &&
    Math.abs(tile.z - pane.z) <= tile.depth / 2)
  match.glass = [{ id: 3, tile: tile.id, position: pane, origin: pane, yaw: 0, dropAt: at - 1100, landedAt: at - 50 }]
  const frame = { ...E.encounterFrame(match, at), boss: { x: 24, y: 19, z: 30 }, stage: 'flight', phase: 4 }
  assert.equal(frame.counter, undefined)
  const defender = feet(28, 24)
  const target = E.demoSafePoint(match, frame, defender)
  assert(target && E.demoWaypoint(match, frame, defender, target))
  assert(E.demoHasCover(frame, target))
  assert.equal(E.demoFootwork(match, frame, target, 0), undefined)
  assert.equal(E.demoHasCover({ ...frame, stage: 'exposed' }, target), false)
})

for (const partySize of [2, 3, 4]) {
  test(`only the host can skip the team opening and all ${partySize} players adopt one combat start`, () => {
    checkTeamOpening(partySize)
  })
}

test('the temporary finale queue cannot enter the ordinary Hard lobby', () => {
  const room = createRoom(2)
  const [host, guest] = room.clients
  host.link.restoreNormalClear()
  assert(host.link.start(room.now, 'team', 'hard'))
  host.receive({ kind: 'ready', at: room.now - 1000, ticket: 'legacy-finale',
    teachJump: false, difficulty: 'hard', partyReview: true }, guest.id)
  assert.equal(host.link.teamCount, 1)
  room.advance(9000)
  assert.equal(host.link.state, undefined)
  guest.link.restoreNormalClear()
  assert(guest.link.start(room.now, 'team', 'hard'))
  room.advance(7200)
  assert.equal(host.link.state.id, guest.link.state.id)
  assert.equal(host.link.state.result, undefined)
})

test('celebration guests cycle through different emotes', () => {
  const { celebrationBeat } = loadSceneModule('film', {
    '@dcl/sdk/math': { Vector3: { create: (x, y, z) => ({ x, y, z }) } },
  })
  const openingPoses = Array.from({ length: 5 }, (_, index) => celebrationBeat(0, index))
  assert.equal(new Set(openingPoses.map(pose => pose.emote)).size, 4)
  for (let index = 0; index < 5; index++) {
    const next = celebrationBeat(3, index)
    assert.notEqual(next.emote, openingPoses[index].emote)
    assert.equal(next.timestamp, openingPoses[index].timestamp + 1)
  }
})

function checkTeamOpening(partySize) {
  const room = createRoom(partySize)
  for (const { link } of room.clients) {
    assert(link.start(room.now, 'team', 'normal'))
    room.advance(175)
  }
  room.advance(7650)
  const [{ link: host }, ...guests] = room.clients
  const original = host.state
  assert(original)
  for (const { link } of guests) {
    assert.equal(link.state.id, original.id)
    assert.equal(link.canSkipOpening(room.now), false)
    assert.equal(link.skipOpening(room.now), false)
    assert.equal(link.state.startedAt, original.startedAt)
  }
  const cutAt = host.now(room.now)
  assert(host.canSkipOpening(room.now))
  assert(host.skipOpening(room.now))
  const { startedAt } = host.state
  assert(startedAt > cutAt && startedAt < original.startedAt)
  assert.equal(host.skipOpening(room.now), false)
  room.advance(275)
  for (const { link } of room.clients) {
    assert.equal(link.state.id, original.id)
    assert.equal(link.state.seed, original.seed)
    assert.equal(link.state.maxHealth, E.maxHealthFor('normal', partySize))
    assert.equal(link.lives, partySize >= 3 ? 3 : 4)
    assert.equal(link.state.startedAt, startedAt)
    assert.equal(link.state.nextAttackAt, startedAt + 220)
    assert.equal(link.state.presses[0].warnAt, startedAt + R.PRESS_WARNING)
    const frame = E.encounterFrame(link.state, link.now(room.now))
    assert.equal(frame.stage, 'opening')
    assert.equal(frame.openingAge, (link.now(room.now) - original.startedAt + E.ROUND_INTRO) / 1000)
  }
  const handoffs = new Map()
  while (room.now < startedAt + 200 && handoffs.size < partySize) {
    room.advance(25)
    for (const { link } of room.clients) {
      if (link.now(room.now) >= startedAt && !handoffs.has(link)) handoffs.set(link, room.now)
    }
  }
  assert.equal(handoffs.size, partySize)
  assert(Math.max(...handoffs.values()) - Math.min(...handoffs.values()) < 180)
  const clocks = room.clients.map(({ link }) => {
    const frame = E.encounterFrame(link.state, link.now(room.now))
    assert.equal(frame.stage, 'exposed')
    assert.equal(link.canSkipOpening(room.now), false)
    return frame.timeLeft
  })
  assert(Math.max(...clocks) - Math.min(...clocks) < 180)
}

test('remaining defenders share proportional boss damage as the party shrinks or returns', () => {
  const match = E.createMatch(100_000, 17, false, 'hard', 4, 0)
  const crew = Array.from({ length: 4 }, (_, index) => ({
    id: 'crew-' + index, lives: 4, position: feet(24 + index, 9),
  }))
  const initialHealth = match.maxHealth
  const phaseOneFloor = initialHealth - 24
  let now = match.startedAt

  function hit(baseDamage, activeCrew) {
    const health = match.health
    const defender = crew[0]
    const origin = { ...defender.position, y: E.FLOOR + 1.3 }
    const boss = E.encounterFrame(match, now).boss
    const aim = { x: boss.x - origin.x, y: boss.y - origin.y, z: boss.z - origin.z }
    const firedAt = now
    assert(E.shoot(match, firedAt, defender.id, origin, { aim, target: 'boss', damage: baseDamage }))
    const travel = baseDamage === 6 ? E.BARRAGE_TRAVEL : E.SHOT_TRAVEL
    E.step(match, firedAt + travel, activeCrew)
    now = firedAt + 925
    return health - match.health
  }

  assert.equal(hit(1, crew), 1)
  crew[3].position.y = E.FLOOR - 2
  crew[3].lives = 1
  assert.equal(hit(1, crew), 1, 'falling with a heart left still counts as active')
  crew[3].lives = 0
  assert.deepEqual([hit(1, crew), hit(1, crew), hit(1, crew)], [1, 1, 2])
  assert.equal(hit(2, crew.slice(0, 2)), 4, 'a disconnected defender no longer counts')
  assert.equal(hit(1, crew.slice(0, 1)), 4)
  assert.equal(hit(1, crew.slice(0, 3)), 1, 'returning defenders reduce the multiplier')
  assert.equal(hit(6, crew.slice(0, 1)), 9, 'the boosted barrage stops at the phase boundary')
  assert.equal(match.maxHealth, initialHealth)

  const defeatShield = E.encounterFrame(match, now)
  assert.equal(defeatShield.phase, 2)
  assert.equal(match.health, phaseOneFloor)
  assert.equal(hit(3, crew.slice(0, 1)), 0, 'the shield still blocks a boosted shot')
})

test('four independent Hard clients finish the same round after elimination and a phase-four host departure', () => {
  const room = createRoom(4)
  const [host, replacement, eliminated, gunner] = room.clients
  for (const player of room.clients) {
    assert.equal(player.link.start(room.now, 'team', 'hard'), false)
    player.link.restoreNormalClear()
    assert(player.link.start(room.now, 'team', 'hard'))
    room.advance(175)
  }
  room.advance(8000)
  const match = host.link.state
  assert(match)
  const hostOpening = E.encounterFrame(match, host.link.now(room.now))
  assert.equal(hostOpening.stage, 'opening')
  for (const player of room.clients) {
    assert.equal(player.link.state?.id, match.id)
    assert.equal(player.link.state?.startedAt, match.startedAt)
    assert.equal(player.link.teamCount, 4)
    const frame = E.encounterFrame(player.link.state, player.link.now(room.now))
    assert.equal(frame.stage, 'opening')
    assert(Math.abs(frame.openingAge - hostOpening.openingAge) < .18)
    assert.equal(frame.timeLeft, E.MATCH_DURATION)
    assert.equal(player.link.canSkipOpening(room.now), player === host)
  }
  room.advance(match.startedAt - room.now + 3400)
  assert.equal(eliminated.link.maxLives, 4)
  assert(eliminated.link.takeHit(room.now, 'press-1'))
  room.advance(1000)
  assert.equal(eliminated.link.takeHit(room.now, 'press-1'), false)
  assert(eliminated.link.takeHit(room.now, 'press-2'))
  room.advance(1000)
  assert(eliminated.link.takeHit(room.now, 'press-3'))
  room.advance(1000)
  assert(eliminated.link.takeHit(room.now, 'press-4'))
  room.advance(1500)
  assert.equal(eliminated.link.lives, 0)
  assert.equal(host.link.actors.length, 3)

  function shootBoss(damage) {
    const from = { ...gunner.position, y: gunner.position.y + 1 }
    const boss = E.encounterFrame(gunner.link.state, gunner.link.now(room.now)).boss
    const width = Math.hypot(boss.x - from.x, boss.y - from.y, boss.z - from.z)
    return gunner.link.shot(room.now, from, { target: 'boss', damage,
      aim: { x: (boss.x - from.x) / width, y: (boss.y - from.y) / width, z: (boss.z - from.z) / width } })
  }
  assert(shootBoss(1))
  room.advance(1000)
  for (const { link } of room.clients) {
    assert.equal(link.state.health, match.maxHealth - 1)
    assert.equal(link.state.bossDamageRemainder, E.BOSS_DAMAGE_UNITS / 3)
  }

  // Start the handoff at a deterministic health value with the actual SDK session still in control.
  while (E.encounterFrame(match, room.now).phase < 4) match.health--
  room.advance(800)
  assert.equal(E.encounterFrame(replacement.link.state, room.now).phase, 4)
  host.online = false
  const before = replacement.link.state.tick
  room.advance(7000)
  assert(replacement.link.state.tick > before + 6000)
  assert.equal(replacement.link.actors.length, 2)
  assert.equal(gunner.link.state.id, match.id)
  assert(Math.abs(replacement.link.now(room.now) - gunner.link.now(room.now)) < 180)

  for (let i = 0; i < 12 && room.clients.some(({ link, online }) =>
    online && E.reboundProgress(link.state, link.now(room.now)) !== undefined); i++) room.advance(250)
  const final = replacement.link.state
  final.health = 6
  final.counter = undefined
  const openedAt = replacement.link.now(room.now)
  final.exposure = { openedAt, until: openedAt + 4800 }
  room.advance(550)
  assert.equal(gunner.link.lives, 4)
  assert.equal(gunner.link.state.health, 6)
  assert.equal(E.reboundProgress(gunner.link.state, gunner.link.now(room.now)), undefined)
  assert.equal(E.encounterFrame(gunner.link.state, gunner.link.now(room.now)).plate.open, true)
  assert(shootBoss(3))
  room.advance(1300)
  for (const player of room.clients.filter(player => player.online)) {
    assert.equal(player.link.state.id, match.id)
    assert.equal(player.link.state.result, 'won')
    assert.equal(player.link.state.health, 0)
    assert.deepEqual(player.link.resultRoster, room.clients.map(crew => crew.id))
  }
})

test('Meridian traffic keeps each vehicle on its bank and moves continuously across all cinematic beats', () => {
  const M = loadSceneModule('meridian-traffic')
  const clips = { arrival: E.OPENING_TIMING.results, relief: E.VICTORY_TIMING.results, strike: E.DEFEAT_TIMING.results }
  for (const [scene, duration] of Object.entries(clips)) {
    for (const [i, lane] of M.MERIDIAN_ROADS.entries()) {
      const bounds = M.VEHICLE_BOUNDS[lane.vehicle]
      let previous = M.meridianCar(i, scene, 0)
      for (let at = .025; at <= duration; at += .025) {
        const car = M.meridianCar(i, scene, at)
        const halfX = lane.start.x !== lane.end.x ? bounds.halfLength : bounds.halfWidth
        const halfZ = lane.start.x !== lane.end.x ? bounds.halfWidth : bounds.halfLength
        assert(M.CANALS.every(canal =>
          car.position.x + halfX < canal.west || car.position.x - halfX > canal.east ||
          car.position.z + halfZ < canal.south || car.position.z - halfZ > canal.north),
        scene + ' car ' + i + ' crossed a canal at ' + at)
        assert(Math.hypot(car.position.x - previous.position.x, car.position.y - previous.position.y,
          car.position.z - previous.position.z) < .3, scene + ' car ' + i + ' jumped at ' + at)
        assert(car.position.y >= lane.start.y)
        previous = car
      }
    }
  }
})

test('the Meridian shockwave reaches tilted wrecks in order and leaves the ferry afloat at the quay', () => {
  const M = loadSceneModule('meridian-traffic')
  const impact = E.DEFEAT_TIMING.impact
  for (const [i, lane] of M.MERIDIAN_ROADS.entries()) {
    const hit = M.meridianCar(i, 'strike', impact).contact
    const before = M.meridianCar(i, 'strike', impact + hit - .001)
    const during = M.meridianCar(i, 'strike', impact + hit + lane.duration / 2)
    const parked = M.meridianCar(i, 'strike', impact + hit + lane.duration + 1.4)
    assert(before.powered)
    assert(Math.abs(Math.hypot(before.position.x, before.position.z) - M.meridianShockRadius(hit)) < .015)
    assert(!during.powered)
    assert.equal(during.lift > 1, lane.vehicle === 'cargo' || i === 0)
    assert(parked.landingAge > 1)
    if (lane.lift) assert(Math.abs(parked.roll) > 70 && parked.position.y > .5)
    const end = M.meridianCar(i, 'strike', E.DEFEAT_TIMING.results)
    assert.deepEqual(end.position, parked.position)
  }
  let peak = -Infinity
  let previous = M.meridianFerry('strike', impact)
  for (let at = .025; at < 5; at += .025) {
    const boat = M.meridianFerry('strike', impact + at)
    const reach = .794 + 2.141 * Math.sin(Math.abs(boat.yaw) * Math.PI / 180) +
      .38 * Math.sin(Math.abs(boat.roll) * Math.PI / 180)
    assert(boat.position.x - reach > M.CANALS[0].west)
    assert(boat.position.x + reach < M.CANALS[0].east)
    assert(Math.hypot(boat.position.x - previous.position.x, boat.position.y - previous.position.y,
      boat.position.z - previous.position.z) < .08)
    peak = Math.max(peak, boat.position.y)
    previous = boat
  }
  assert(peak > .32)
  const moored = M.meridianFerry('strike', E.DEFEAT_TIMING.results)
  assert(!moored.powered && moored.wake === 0 && moored.position.y < 0)
  assert.deepEqual(moored.position, previous.position)
})

test('press damage is evaluated before a stationary collider can occupy the same space', () => {
  const plan = R.planPress(1000, 24, 20, 1210, 0)
  const inside = feet(24, 20)
  const clear = feet(24 + R.PRESS.width / 2 + .65, 20)
  assert.equal(plan.at - plan.warnAt, 2210)
  const overhead = R.pressAt(plan, plan.warnAt)
  assert.equal(R.pressHitsAvatar(overhead, E.FLOOR, inside), false)
  const extraWarning = R.pressAt(plan, plan.warnAt + 999)
  assert.equal(extraWarning.stage, 'warning')
  assert.equal(R.pressBottom(extraWarning, E.FLOOR), R.pressBottom(overhead, E.FLOOR))
  const impact = R.pressAt(plan, plan.at)
  assert.equal(R.pressHitsAvatar(impact, E.FLOOR, inside), true)
  assert.equal(R.pressCanSeatCollider(impact, E.FLOOR, clear), false)
  const seated = R.pressAt(plan, plan.at + R.PRESS_IMPACT_HOLD)
  assert.equal(R.pressHitsAvatar(seated, E.FLOOR, inside), true)
  assert.equal(R.pressHitsAvatar(seated, E.FLOOR, clear), false)
  assert.equal(R.pressCanSeatCollider(seated, E.FLOOR, inside), false)
  assert.equal(R.pressCanSeatCollider(seated, E.FLOOR, clear), true)
  assert.equal(R.pressAt(plan, plan.at + 499).stage, 'seated')
  const lift = R.pressAt(plan, plan.at + 500)
  assert.equal(lift.stage, 'retracting')
  assert.equal(R.pressCanSeatCollider(lift, E.FLOOR, clear), false)
  assert.equal(R.pressHitsAvatar(lift, E.FLOOR, inside), false)
  assert.equal(R.pressAt(plan, plan.at + 980), undefined)
  const frame = { ...E.encounterFrame(undefined, plan.at), stage: 'flight', presses: [impact] }
  assert.equal(E.hazardHit(frame, inside), 'press-0-' + plan.at)
  assert.equal(E.leftPlayableDeck(inside), false)
})

test('all difficulties and both entry modes use the briefing and explicit fight confirmation', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) {
    const options = { difficulty, skipBriefing: false }
    for (const mode of ['solo', 'team']) {
      const selection = { route: 'play', mode }
      assert.deepEqual(battleEntry(selection, options), { entry: 'story', mode, difficulty, reviewPhase: undefined })
      assert.equal(battleEntry(selection, { ...options, skipBriefing: true }).entry, 'confirm')
      assert.equal(battleEntry({ ...selection, confirmed: true }, options).entry, 'start')
      assert.equal(battleEntry(selection, { ...options, previous: { mode, difficulty, review: false } }).entry, 'retry')
    }
  }
  const previous = { mode: 'solo', difficulty: 'normal', review: false }
  const options = { difficulty: 'normal', skipBriefing: false, previous }
  assert.equal(battleEntry({ route: 'play', mode: 'solo' }, { ...options, difficulty: 'easy' }).entry, 'story')
  assert.equal(battleEntry({ route: 'play', mode: 'team' }, options).entry, 'story')
  assert.equal(battleEntry({ route: 'play', mode: 'solo', replay: true }, { ...options, difficulty: 'easy' }).difficulty, 'normal')
})

test('review difficulty and starting phase are independent from the player menu and replay route', () => {
  const options = { difficulty: 'easy', skipBriefing: false,
    previous: { mode: 'solo', difficulty: 'hard', review: true } }
  for (const difficulty of ['normal', 'hard']) {
    for (const phase of [1, 2, 3, 4, 5]) {
      assert.deepEqual(battleEntry({ route: 'review', difficulty, phase }, options),
        { entry: 'start', mode: 'solo', difficulty, reviewPhase: phase })
    }
  }
  assert.deepEqual(battleEntry({ route: 'play', mode: 'solo' }, { ...options, difficulty: 'hard' }),
    { entry: 'story', mode: 'solo', difficulty: 'hard', reviewPhase: undefined })
  assert.deepEqual(battleEntry({ route: 'play', mode: 'team' }, options),
    { entry: 'story', mode: 'team', difficulty: 'easy', reviewPhase: undefined })
})

test('the replay shortcut is available during defeat and leaves victory cinematics to their own controls', () => {
  assert.equal(canReplayDuringEnding('lost', false, false, false), true)
  assert.equal(canReplayDuringEnding('won', false, false, false), false)
  assert.equal(canReplayDuringEnding(undefined, false, false, false), false)
  assert.equal(canReplayDuringEnding('lost', true, false, false), false)
  assert.equal(canReplayDuringEnding('lost', false, true, false), false)
  assert.equal(canReplayDuringEnding('lost', false, false, true), false)
})

test('solo replay starts at the full combat clock and leaves the intro out', () => {
  const { clients: [{ link }], now } = createRoom(1)
  assert(link.start(now, 'solo', 'normal', true))
  const frame = E.encounterFrame(link.state, now)
  assert.equal(frame.openingAge, undefined)
  assert.equal(frame.stage, 'exposed')
  assert.equal(frame.timeLeft, E.MATCH_DURATION)
})

test('victory lowers the battle bed smoothly and restores menu level at results', () => {
  const { endingScoreGain } = loadSceneModule('score')
  const end = E.VICTORY_TIMING.results
  assert.equal(endingScoreGain(0, end), 1)
  assert(endingScoreGain(.5, end) > endingScoreGain(1.18, end))
  assert(endingScoreGain(6, end) > 0 && endingScoreGain(6, end) < .3)
  assert.equal(endingScoreGain(end, end), 1)
})

test('ending cuts retire combat hazards and keep only the deck damage that has happened', () => {
  const match = E.createJudgeMatch(10_000, 831, 'hard', 5)
  const at = match.startedAt + 3000
  match.presses = [R.planPress(at - 300, 24, 18, 600, 0)]
  match.collapse = [
    { tile: 1, warnAt: at - 2000, at: at - 1000, drift: 0 },
    { tile: 2, warnAt: at - 200, at: at + 600, drift: 0 },
  ]
  assert.equal(E.encounterFrame(match, at).presses.length, 1)
  match.result = 'won'
  match.endedAt = at
  for (const time of [at, at + 1200]) {
    const frame = E.encounterFrame(match, time)
    for (const field of ['presses', 'hazards', 'drones', 'shots']) assert.equal(frame[field].length, 0)
    assert.equal(frame.counter, undefined)
    assert.deepEqual(frame.collapse.map(event => event.tile), [1])
  }
})

test('victory camera matches the boss-to-cannon shot without framing above the back wall', () => {
  const Vector3 = {
    create: (x, y, z) => ({ x, y, z }),
    add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }),
    lerp: (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t }),
  }
  const { victoryShot } = loadSceneModule('film', { '@dcl/sdk/math': { Vector3 } })
  const { drop, rupture, surface } = E.VICTORY_TIMING
  for (const steady of [false, true]) {
    for (const x of [11, 36]) {
      const boss = { x, y: 25.9, z: 35.5 }
      for (const age of [0, drop, rupture, surface - .15]) {
        const { position, focus, fov } = victoryShot(age, E.SPAWN, boss, { steady, softFlashes: false })
        const span = Math.hypot(focus.x - position.x, focus.z - position.z)
        const edge = (43.7 - position.z) * span / (focus.z - position.z)
        const pitch = Math.atan2(focus.y - position.y, span)
        assert(position.y + Math.tan(pitch + fov * Math.PI / 360) * edge <= 30.31)
        const from = age < rupture - .12 ? boss : E.CANNON_IMPACT
        const aim = Math.atan2(from.y - position.y, Math.hypot(from.x - position.x, from.z - position.z))
        assert(Math.abs(aim - pitch) < fov * Math.PI / 360)
      }
    }
  }
})

test('finale health doubles on Normal and gets an additional Hard bonus before party scaling', () => {
  for (const [difficulty, total, finale] of [['easy', 61, 15], ['normal', 72, 18], ['hard', 91, 25]]) {
    assert.equal(E.maxHealthFor(difficulty), total)
    const match = E.createJudgeMatch(1000, 65, difficulty, 5)
    assert.equal(match.health, finale)
    assert.equal(E.encounterFrame(match, 1000).phase, 5)
  }
  assert.equal(E.maxHealthFor('normal', 4), 159)
  assert.equal(E.maxHealthFor('hard', 4), 200)
})

test('each late guard wave enforces its quota, telegraph and active limit', () => {
  for (const [difficulty, phase, quota, simultaneous] of [
    ['easy', 4, 1, 1], ['easy', 5, 2, 1],
    ['normal', 4, 2, 2], ['normal', 5, 4, 2],
    ['hard', 4, 3, 3], ['hard', 5, 6, 2],
  ]) {
    const match = E.createJudgeMatch(1000, 65, difficulty, phase)
    const defender = { id: 'practice', lives: 4, position: E.SPAWN }
    match.collapse = []
    match.plate.readyAt = match.nextAttackAt = match.nextPressAt = Number.MAX_SAFE_INTEGER
    const deployed = new Set()
    let peak = 0
    for (let now = match.startedAt; now < match.startedAt + 31_000; now += 50) {
      E.step(match, now, [defender])
      const alive = match.drones.filter(guard => guard.deadAt === undefined && guard.retreatAt === undefined)
      peak = Math.max(peak, alive.length)
      assert(match.drones.length <= E.MAX_GUARD_MODELS)
      for (const guard of alive) {
        if (deployed.has(guard.id)) continue
        deployed.add(guard.id)
        assert(Math.hypot(defender.position.x - guard.x, defender.position.z - guard.z) >= 6.3)
        assert(E.floorAt(match, guard.x, guard.z, now + E.DRONE_ENTRY + 1600))
        const origin = { x: guard.x, y: E.FLOOR + E.GUARD_AIM_HEIGHT, z: guard.z - 3 }
        assert.notEqual(E.keyboardTarget(E.encounterFrame(match, now), origin), guard.id)
      }
      if (alive.length === simultaneous && deployed.size < quota) {
        const guard = alive.find(guard => now >= guard.at + E.DRONE_ENTRY)
        if (guard) {
          guard.health = 0
          guard.deadAt = now
        }
      }
    }
    assert.equal(deployed.size, quota, difficulty + ' phase ' + phase)
    assert.equal(peak, simultaneous)
    assert.equal(match.phaseDroneCount, quota)
  }
})
