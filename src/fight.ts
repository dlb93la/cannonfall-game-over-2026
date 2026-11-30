import { engine, onDispose } from './mode'
import {
  Animator, AssetLoad, AudioSource, AvatarMask, AvatarModifierArea, AvatarModifierType, ColliderLayer, Entity, InputAction, InputModifier, LoadingState, MainCamera, MeshCollider, Physics, PlayerIdentityData, PointerEventType, PointerEventsResult, PointerLock, PrimaryPointerInfo,
  SkyboxTime, TouchScreenControls, Transform, UiCanvasInformation, VirtualCamera, assetLoadLoadingStateSystem, engine as sdkEngine, inputSystem,
} from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { isMobile } from '@dcl/sdk/platform'
import { getPlayer } from '@dcl/sdk/players'
import { movePlayerTo, triggerSceneEmote } from '~system/RestrictedActions'
import {
  BARRAGE_TRAVEL, CHARGED_SHOT, DASH_COOLDOWN, DEFEAT_TIMING, DISSOLVE_START, DRONE_STRIKE_RADIUS, DRONE_WINDUP, FLOOR, KNOCKOUT_CINEMATIC,
  MATCH_DURATION, MAX_HEALTH, MAX_PLAYERS, OPENING_TIMING, SPAWN, TILES, VICTORY_TIMING,
  aimPoint, automaticTarget, chargedDamage, cursorTarget, demoCanStride, demoFootwork, demoHasCover, demoJumpNeeded, demoSafePoint, demoWaypoint, encounterFrame, idleChargeAge, keyboardTarget, leftPlayableDeck,
  supportHeight, hasBeamCover, hazardHit, hotPressAt, paneProvidesCover, respawnPoint, teachingCover, type Damage, type Frame, type JudgeDestination, type Vec,
} from './encounter'
import { DIFFICULTIES } from './difficulty'
import { WALL_LUNGE_START } from './route'
import { controlGuideSize } from './control-guide'
import { canvasInsets, mobileViewport } from './mobile-layout'
import { installHud, isKeyboardDialogOpen, preloadHudArtwork, type BriefingAction, type FilmAction, type Hud, type Option } from './hud'
import { createSession, FULL_LIVES } from './session'
import { createJudgeClock } from './judge-clock'
import { battleEntry, canReplayDuringEnding, defeatAdvice, finishCinematic, type BattleStart, type EndingKind, type PlayMode } from './presentation'
import {
  chargesAutomatically, decodeProfile, encodeProfile, initialEndingProgress, isOutfitUnlocked, keyboardLayouts, type KeyboardLayout, type RewardOutfit,
} from './profile'
import { edgeWarnings, nearbyPress } from './warnings'
import {
  defeatShot, endingPlayback, filmProgress, HARD_CELEBRATION_START, openingShot,
  victoryShot, wardrobeShot, type FilmShot,
} from './film'
import { CLIMAX_TIME_LEFT_MS, climaxClip, climaxLevel, createScoreMix, endingScoreGain, scoreClips, scoreLevel, scoreLoopSeconds } from './score'
import { buildAimMark, buildAvatarPowers, buildBeamTarget, buildDashTrail, buildFoundryRig, buildHealth, buildJumpMarker, buildKnockout, buildPistol, buildWorld, celebrationCastIds, readCelebrationLook, pulseMuzzle, wardrobeAvatarId, type CelebrationLook, type KnockoutEffect } from './world'

const directions = [
  { input: InputAction.IA_FORWARD, side: 0, forward: 1 },
  { input: InputAction.IA_BACKWARD, side: 0, forward: -1 },
  { input: InputAction.IA_LEFT, side: -1, forward: 0 },
  { input: InputAction.IA_RIGHT, side: 1, forward: 0 },
] as const
const DOUBLE_TAP_WINDOW = 340
const JUDGE_LIMIT = 300_000
// The approved film cues end before the new closing shots. The score carries the last beat.
const FILM_CUE_SECONDS = { opening: 22, won: 22, lost: 24 } as const
const touchActions = [InputAction.IA_POINTER, InputAction.IA_PRIMARY, InputAction.IA_SECONDARY, InputAction.IA_JUMP,
  InputAction.IA_ACTION_3, InputAction.IA_ACTION_4, InputAction.IA_ACTION_5, InputAction.IA_ACTION_6]
const combatTouchActions = new Set([InputAction.IA_PRIMARY, InputAction.IA_SECONDARY, InputAction.IA_JUMP, InputAction.IA_ACTION_3])
const aimPoses = ['-l', '-fl', '', '-fr', '-r'] as const
function timer(milliseconds: number) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000))
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

function distance(a: Pick<Vec, 'x' | 'z'>, b: Pick<Vec, 'x' | 'z'>) {
  return Math.hypot(a.x - b.x, a.z - b.z)
}

function ease(value: number) {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

function dashDirection(avatar: Quaternion, camera: Quaternion, tap?: typeof directions[number]) {
  const side = tap?.side ?? Number(inputSystem.isPressed(InputAction.IA_RIGHT)) - Number(inputSystem.isPressed(InputAction.IA_LEFT))
  const forward = tap?.forward ?? Number(inputSystem.isPressed(InputAction.IA_FORWARD)) - Number(inputSystem.isPressed(InputAction.IA_BACKWARD))
  const heading = Vector3.rotate(Vector3.Forward(), side || forward ? camera : avatar)
  const flat = Vector3.normalize(Vector3.create(heading.x, 0, heading.z))
  if (!side && !forward) return flat
  return Vector3.normalize(Vector3.create(flat.x * forward + flat.z * side, 0, flat.z * forward - flat.x * side))
}

type Relocation = {
  target: Vec; until: number; accepted: boolean; after?: () => void; onFailure?: () => void
}

type Knockout = KnockoutEffect & { at: number; cameraRay: Vec; snapshot: Frame }

export function startFight() {
  preloadHudArtwork()
  const world = buildWorld()
  const link = createSession()
  const reviewClock = createJudgeClock()
  const demoForce = engine.addEntity()
  const reviewHold = engine.addEntity()
  Transform.create(reviewHold, { scale: Vector3.create(1.65, .20, 1.65) })
  const pausedAnimations = new Map<Entity, (number | undefined)[]>()
  let disposed = false
  onDispose(() => {
    disposed = true
    stopDemo()
    link.dispose()
  })
  const drawPlayerHealth = buildHealth(FULL_LIVES)
  const drawRig = buildFoundryRig()
  const drawAvatarPowers = buildAvatarPowers()
  const drawTeammateHealth = Array.from({ length: MAX_PLAYERS - 1 }, () => buildHealth(FULL_LIVES))
  const drawPistol = buildPistol()
  const drawAimMark = buildAimMark()
  const drawKnockout = buildKnockout()
  const hideArea = engine.addEntity()
  Transform.create(hideArea)
  const privacyArea = engine.addEntity()
  Transform.create(privacyArea, { position: Vector3.create(24, 24, 24) })
  let privacyKey = ''
  const drawJumpMarker = buildJumpMarker()
  const drawDash = buildDashTrail()
  const drawBeamTarget = buildBeamTarget()
  SkyboxTime.createOrReplace(engine.RootEntity, { fixedTime: 75400 })
  const followCamera = engine.addEntity()
  const openingCamera = engine.addEntity()
  const resultCamera = engine.addEntity()
  const knockoutCamera = engine.addEntity()
  const wardrobeCamera = engine.addEntity()
  let cameraPosition = Vector3.create(24, 27, .70)
  let cameraFocus = Vector3.create(24, 12, 19)
  let sweepBlend = 0
  let baitBlend = 0
  let reboundSide: number | undefined
  Transform.create(followCamera, {
    position: cameraPosition,
    rotation: Quaternion.fromLookAt(cameraPosition, cameraFocus),
  })
  const overview = Vector3.create(24, 31.6, .54)
  VirtualCamera.create(followCamera, { fov: 66, defaultTransition: { transitionMode: VirtualCamera.Transition.Time(.50) } })
  Transform.create(openingCamera)
  VirtualCamera.create(openingCamera, { fov: 52, defaultTransition: { transitionMode: VirtualCamera.Transition.Time(0) } })
  applyFilmShot(openingCamera, openingShot(0, SPAWN, SPAWN, { position: cameraPosition, focus: cameraFocus, fov: 66 }, false))
  Transform.create(resultCamera, { position: overview })
  VirtualCamera.create(resultCamera, { fov: 60, defaultTransition: { transitionMode: VirtualCamera.Transition.Time(.65) } })
  Transform.create(knockoutCamera, { position: overview })
  VirtualCamera.create(knockoutCamera, { fov: 52, defaultTransition: { transitionMode: VirtualCamera.Transition.Time(.18) } })
  Transform.create(wardrobeCamera)
  VirtualCamera.create(wardrobeCamera, { fov: 46, defaultTransition: { transitionMode: VirtualCamera.Transition.Time(0) } })

  function applyFilmShot(entity: Entity, clip: FilmShot) {
    const camera = Transform.getMutable(entity)
    camera.position = clip.position
    camera.rotation = Quaternion.fromLookAt(clip.position, clip.focus)
    if (Math.abs((VirtualCamera.get(entity).fov ?? 0) - clip.fov) > .08)
      VirtualCamera.getMutable(entity).fov = clip.fov
  }

  let insideScene = false
  PointerLock.createOrReplace(engine.CameraEntity, { isPointerLocked: false })
  let touchCombat: boolean | undefined
  function setTouchControls(combat: boolean) {
    if (touchCombat === combat) return
    touchCombat = combat
    TouchScreenControls.createOrReplace(engine.RootEntity, {
      hideJoystick: !combat, hideCrosshair: true,
      mainAction: InputAction.IA_PRIMARY,
      touchInputs: touchActions.map(inputAction => ({ inputAction, hide: !combat || !combatTouchActions.has(inputAction) })),
    })
  }
  setTouchControls(false)

  const attackCue = engine.addEntity()
  const impactCue = engine.addEntity()
  const localCue = engine.addEntity()
  const damageCue = engine.addEntity()
  const knockoutCue = engine.addEntity()
  const weaponCue = engine.addEntity()
  const chargeCue = engine.addEntity()
  const roundCue = engine.addEntity()
  const fightConfirmCue = engine.addEntity()
  const orbCue = engine.addEntity()
  const outcomeCue = engine.addEntity()
  const shieldCue = engine.addEntity()
  const returnCue = engine.addEntity()
  const coreOpenCue = engine.addEntity()
  const warningCue = engine.addEntity()
  const pressAlertCue = engine.addEntity()
  const score = [...scoreClips, climaxClip].map(clip => ({
    entity: engine.addEntity(), path: 'assets/foundry/' + clip,
  }))
  const scoreMix = createScoreMix()
  const scorePositions = score.map(() => 0)
  let restoreScorePosition = false
  const scorePreload = engine.addEntity()
  const pendingScore = new Set(score.slice(0, climaxLevel).map(layer => layer.path))
  let scoreReadyAt = Infinity
  let scoreStarted = false
  let climaxReady = false
  let climaxRound: string | undefined
  assetLoadLoadingStateSystem.registerAssetLoadLoadingStateEntity(scorePreload, ({ asset, currentState }) => {
    if (currentState === LoadingState.FINISHED) {
      if (asset === score[climaxLevel].path) climaxReady = true
      if (pendingScore.delete(asset) && pendingScore.size === 0) scoreReadyAt = Date.now()
    } else if (currentState === LoadingState.NOT_FOUND || currentState === LoadingState.FINISHED_WITH_ERROR) {
      console.error('[Cannonfall] Pulso could not be loaded: ' + asset)
    }
  })
  onDispose(() => assetLoadLoadingStateSystem.removeAssetLoadLoadingStateEntity(scorePreload))
  AssetLoad.create(scorePreload, { assets: score.map(layer => layer.path) })
  const ambience = engine.addEntity()
  const sentinelsMotor = engine.addEntity()
  const beamLoop = engine.addEntity()
  const transmitters = Array.from({ length: 10 }, () => engine.addEntity())
  let nextTransmitter = 0
  const fieldAudio = [ambience, sentinelsMotor, beamLoop, returnCue, warningCue, pressAlertCue, ...transmitters]
  const cues = [attackCue, impactCue, localCue, damageCue, knockoutCue, weaponCue, chargeCue, roundCue, fightConfirmCue, shieldCue, coreOpenCue,
    orbCue, outcomeCue, ...fieldAudio]
  for (const node of [...score.map(layer => layer.entity), ...cues]) Transform.create(node, { position: SPAWN })
  let sceneShakeAt = -Infinity
  let sceneShakeStrength = 0

  // Give Explorer time to attach the preloaded, stopped sources before issuing one start batch.
  score.forEach(({ entity, path }, index) => AudioSource.create(entity, {
    audioClipUrl: path, playing: false, loop: true, global: true, volume: index === 0 ? 1 : 0,
  }))

  function track(level: ReturnType<typeof scoreLevel>, climax: boolean, master: number, local: number, delta: number) {
    if (!scoreStarted) {
      if (!insideScene || local - scoreReadyAt < 160) return
      scoreStarted = true
      restoreScorePosition = false
      score.slice(0, climaxLevel).forEach(({ entity }, index) => {
        const layer = AudioSource.getMutable(entity)
        layer.volume = index === 0 ? master : 0
        layer.playing = true
      })
      // Warm brief warnings and the rebound while the player is still in the menu.
      AssetLoad.create(engine.addEntity(), { assets: [
        'assets/opening.wav', 'assets/victory.wav', 'assets/foundry/city-fall.wav', 'assets/combat-start.wav',
        ...['press-arming', 'press-alert', 'laser-alert', 'floor-warning',
          'beam-ignition', 'glass-rebound', 'beam-return', 'long-beam-return', 'rebound-impact', 'core-open',
          'sentinel-charge', 'wall-rupture', 'ceiling-fracture']
          .map(cue => 'assets/foundry/' + cue + '.wav'),
      ] })
      return
    }

    const target = climax ? (climaxReady ? climaxLevel : scoreLevel(5)) : level
    const gain = scoreMix(target, local)
    score.forEach(({ entity }, index) => {
      const volume = gain[index] * master
      const playing = index !== climaxLevel || target === climaxLevel || gain[index] > 0
      const current = AudioSource.get(entity)
      if (current.playing) scorePositions[index] += delta
      if (!playing) scorePositions[index] = 0
      if (!restoreScorePosition && current.currentTime === undefined &&
          current.volume === volume && current.playing === playing) return
      const layer = AudioSource.getMutable(entity)
      layer.volume = volume
      layer.playing = playing
      layer.currentTime = restoreScorePosition && playing ? scorePositions[index] % scoreLoopSeconds[index] : undefined
    })
    restoreScorePosition = false
  }

  function loop(entity: Entity, clip: string, volume: number, rate: number, position?: Vec) {
    const playing = AudioSource.getOrNull(entity)
    if (!playing) {
      if (volume > 0) AudioSource.create(entity, {
        audioClipUrl: 'assets/foundry/' + clip, volume: 0, loop: true, global: !position, playing: true,
      })
    } else {
      const current = playing.volume ?? 0
      const level = current + (volume - current) * rate
      if (volume === 0 && level < .004) AudioSource.deleteFrom(entity)
      else if (Math.abs(level - current) > .001 || volume === 0 && current > 0) {
        AudioSource.getMutable(entity).volume = level
      }
    }
    if (position) Transform.getMutable(entity).position = position
  }

  function sound(entity: Entity, clip: string, volume: number, position?: Vec, currentTime?: number) {
    if (disposed || view.options.muted) return
    if (position) Transform.getMutable(entity).position = position
    AudioSource.createOrReplace(entity, { audioClipUrl: 'assets/foundry/' + clip + '.wav',
      volume, loop: false, global: !position, playing: true, currentTime })
  }

  function spatial(clip: string, position: Vec, volume: number) {
    if (view.options.muted || disposed) return
    sound(transmitters[nextTransmitter], clip, volume, position)
    nextTransmitter = (nextTransmitter + 1) % transmitters.length
  }

  function shake(local: number, strength: number) {
    sceneShakeAt = local
    sceneShakeStrength = strength
  }
  function audio(entity: Entity, clip: string, volume: number, currentTime?: number) {
    if (disposed || view.options.muted) return
    AudioSource.createOrReplace(entity, { audioClipUrl: `assets/${clip}.wav`, volume, loop: false, global: true, playing: true, currentTime })
  }

  const view: Hud = {
    activeScene: false, guide: '', difficulty: 'normal', hardUnlocked: link.hardUnlocked, hardNoticeUntil: 0, unlockedThisRound: false,
    clock: timer(MATCH_DURATION), elapsed: '00:00', phase: 1, health: MAX_HEALTH, maxHealth: MAX_HEALTH,
    status: 'ready', damage: Infinity, endedAge: 0,
    open: false, teamCount: 1, hidden: false, warnings: [], completedRound: false, optionsOpen: false, optionsTab: 'general',
    judgeRound: false, judgePanel: false, judgeDock: true, judgePaused: false, judgeImmune: false, judgeAuto: false, judgePhase: 1,
    keyboardLayout: 'wasd', profileCode: '',
    judgeHardPreview: false, launching: false, hardReward: false, wardrobeOpen: false, rewardOutfit: 'default',
    options: { suit: true, performance: false, steadyCamera: false, softFlashes: false, largeText: false, muted: false,
      skipBriefing: false, autoAim: false, doubleTapDash: true, autoCharge: false, directionalWarnings: false },
  }

  let judgeJump: JudgeDestination | undefined
  let wardrobeAngle = 0
  let demoShotAt = -Infinity
  let demoChargeAt: number | undefined
  let demoMoveAt = -Infinity
  let demoJumpAt = -Infinity
  let demoDoubleJump = false
  let demoGoal: Vec | undefined
  let demoDrift: Vec | undefined
  let demoStride: { until: number } | undefined
  let demoStrideRetryAt = -Infinity
  let demoStep = 0
  let demoFootworkAt = -Infinity
  let demoAbilityUntil = -Infinity
  let demoPosition: Vec | undefined
  let demoVelocity = Vector3.Zero()
  let activeCamera = followCamera
  let movementMode: 'normal' | 'frozen' | 'combat' = 'normal'
  let showLesson = false
  let uiAt = -Infinity
  let requestedStart: BattleStart | undefined
  type FilmCut = { film: NonNullable<Hud['skipFilm']>; matchId: string; replay?: boolean }
  let requestedCut: FilmCut | undefined
  let pendingCut: FilmCut | undefined
  let openingFilmId: string | undefined
  let skippedOutroAt: number | undefined
  let outro: { matchId: string; kind: EndingKind; repeat: boolean; roster: readonly string[] } | undefined
  const celebrationLooks = new Map<string, CelebrationLook>()
  let sampleCelebrationAt = -Infinity
  const progress = { ...initialEndingProgress }
  const judgeFilmProgress = { ...initialEndingProgress }
  let menuAfterResult = false
  let round = ''
  let previousStage = ''
  let previousPhase = 0
  let lastShot = -Infinity
  let lastDischargeAt: number | undefined
  let lastPower: Damage = 1
  let barrageUsedAt = -Infinity
  let barrageDeniedUntil = 0
  let lastWarningSound = -Infinity
  let lastPressAlert = -Infinity
  let lastBarragePress = -Infinity
  let poseAt = -Infinity
  let commandPoseUntil = 0
  let poseAvailable = true
  let lastPose: typeof aimPoses[number] | undefined
  let charging: { action: InputAction; since: number; pressTimestamp: number; ready: boolean; warming?: boolean; ray?: Vec;
    automatic: boolean } | undefined
  let pulseTimbre = 0
  let lastWeaponPress = -Infinity
  let observedShot = -1
  let observedOutcome = ''
  let fatalHit: string | undefined
  let knockout: Knockout | undefined
  let exclusionsAt = -Infinity
  let hitAt = -Infinity
  let pressSlipAt = -Infinity
  let recoveringFall = false
  let dash: { at: number; from: Vec } | undefined
  const lastDirectionPress = directions.map(() => -Infinity)
  let lastTap: { index: number; at: number } | undefined
  let move: Relocation | undefined
  let entryRecenterAt = 0
  let entryFacingRequested = false
  const announced = new Set<string>()
  let playtest = DEBUG ? { phases: [] as number[], hits: [] as [number, string][], windows: [] as number[] } : undefined
  let rootTimestamp = 0
  for (const event of PointerEventsResult.get(engine.RootEntity)) rootTimestamp = Math.max(event.timestamp, rootTimestamp)
  let lastSecondaryHeld = false

  function lockMovement(freeze: boolean, fighting = false) {
    const mode = freeze ? 'frozen' : fighting ? 'combat' : 'normal'
    if (mode === movementMode) return
    movementMode = mode
    if (mode === 'normal') {
      InputModifier.deleteFrom(engine.PlayerEntity)
      return
    }
    // Right Ctrl is the Explorer's Walk action. Keep jogging while it charges a shot.
    InputModifier.createOrReplace(engine.PlayerEntity, {
      mode: InputModifier.Mode.Standard({
        disableAll: freeze, disableWalk: true, disableJog: freeze, disableRun: freeze, disableJump: freeze,
        disableDoubleJump: freeze, disableGliding: freeze, disableEmote: freeze,
      }),
    })
  }

  function stopDemo(stopStrideInPlace = true) {
    if (demoPosition) Physics.removeForceFromPlayer(demoForce)
    const position = stopStrideInPlace && demoStride && !move && Transform.getOrNull(engine.PlayerEntity)?.position
    demoStride = undefined
    if (position && insideScene && !disposed)
      void movePlayerTo({ newRelativePosition: { ...position }, duration: .04 }).catch(() => {})
    demoPosition = undefined
    demoGoal = undefined
    demoDrift = undefined
    demoVelocity = Vector3.Zero()
    demoMoveAt = -Infinity
    demoFootworkAt = -Infinity
    demoChargeAt = undefined
  }

  function performDash(direction: Vec, position: Vec, local: number) {
    Physics.applyImpulseToPlayer(direction, 17.5)
    dash = { at: local, from: { ...position } }
    audio(localCue, 'dash', .47)
  }

  function driveDemo(match: NonNullable<typeof link.state>, frame: Frame, position: Vec, forward: Vec,
    grounded: boolean, local: number, delta: number) {
    if (demoPosition) {
      const measured = Vector3.scale(Vector3.subtract(position, demoPosition), 1 / Math.max(delta, .01))
      measured.y = 0
      demoVelocity = Vector3.lerp(demoVelocity, measured, 1 - Math.exp(-delta * 13))
    }
    demoPosition = { ...position }
    if (demoStride && local < demoStride.until) return
    demoStride = undefined

    const covered = demoHasCover(frame, position)
    const urgent = demoSafePoint(match, frame, position)
    if (covered || urgent) demoDrift = undefined
    if (!urgent && !covered && (demoDrift === undefined || distance(position, demoDrift) < .40) && local >= demoFootworkAt) {
      demoDrift = demoFootwork(match, frame, position, demoStep++)
      demoFootworkAt = local + 880 + (demoStep % 4) * 180
      demoMoveAt = local
    }
    if (covered && !urgent) demoGoal = undefined
    if (local >= demoMoveAt) {
      const destination = urgent ?? demoDrift
      demoGoal = destination && demoWaypoint(match, frame, position, destination)
      demoMoveAt = local + (urgent ? 110 : 230 + (demoStep % 3) * 55)
    }

    const offset = demoGoal ? Vector3.create(demoGoal.x - position.x, 0, demoGoal.z - position.z) : Vector3.Zero()
    const length = Vector3.length(offset)
    const direction = length > .30 ? Vector3.scale(offset, 1 / length) : Vector3.Zero()
    const pace = urgent ? 7.35 : 3.7 + (demoStep % 4) * .71
    const velocity = Vector3.scale(direction, Math.min(pace, length * 4.2))

    const jumpAge = local - demoJumpAt
    const lowAir = !grounded && !demoDoubleJump && jumpAge > 420 && jumpAge < 1150 &&
      position.y > FLOOR + .20 && position.y < FLOOR + 1.12
    const canJump = !covered || demoHasCover(frame, { ...position, y: position.y + 1.05 })
    if (canJump && (grounded && jumpAge > 550 || lowAir) && demoJumpNeeded(frame, position, velocity)) {
      if (grounded) demoJumpAt = local
      demoDoubleJump = lowAir
      demoAbilityUntil = local + 145
      Physics.applyImpulseToPlayer(Vector3.Up(), lowAir ? 7.2 : 9.1)
      if (DEBUG) console.log(lowAir ? '[Cannonfall] Auto Demo double jump' : '[Cannonfall] Auto Demo jump')
    }
    if (local < demoAbilityUntil) return

    const ahead = (length: number) => Vector3.add(position, Vector3.scale(direction, length))
    if (grounded && !covered && length > 4.1 && (urgent || demoStep % 3 === 0) &&
      local - (dash?.at ?? -Infinity) >= DASH_COOLDOWN &&
      Vector3.dot(direction, forward) > .62 && demoCanStride(match, frame, position, ahead(6.3), 630)) {
      Physics.removeForceFromPlayer(demoForce)
      performDash(direction, position, local)
      demoAbilityUntil = local + 430
      if (DEBUG) console.log('[Cannonfall] Auto Demo dash')
      return
    }

    const leg = Math.min(length, frame.laserSweep ? 1.85 : urgent ? 2.8 : 2.55)
    const duration = Math.max(.17, leg / pace)
    const target = ahead(leg)
    if (grounded && local >= demoStrideRetryAt && leg > .30 && demoCanStride(match, frame, position, target, duration * 1000)) {
      Physics.removeForceFromPlayer(demoForce)
      const request = { until: local + duration * 1000 + 180 }
      demoStride = request
      // Force-driven movement alone plays an idle pose in Explorer. Timed ground
      // movement turns and animates the real avatar. Jump and dash stay physical.
      const finishStride = (success: boolean) => {
        if (demoStride !== request) return
        demoStride = undefined
        if (!success) demoStrideRetryAt = local + 1400
      }
      void movePlayerTo({ newRelativePosition: target, duration })
        .then(result => finishStride(result.success), () => finishStride(false))
      return
    }

    // Recover through collisions on edges and keep steering while airborne.
    const steering = Vector3.add(Vector3.scale(velocity, grounded ? 6 : 2),
      Vector3.scale(Vector3.subtract(velocity, demoVelocity), grounded ? 7 : 4))
    const force = Vector3.length(steering)
    if (force > .6) Physics.applyForceToPlayer(demoForce, Vector3.scale(steering, Math.min(1, 68 / force)))
    else Physics.removeForceFromPlayer(demoForce)
  }

  function pauseReview(wall: number) {
    stopDemo()
    reviewClock.pause(wall)
    view.judgePaused = true
    lockMovement(true)
    setTouchControls(false)
    charging = undefined
    lastTap = undefined
    cues.forEach(cue => AudioSource.deleteFrom(cue))
    for (const { entity } of score) AudioSource.getMutable(entity).playing = false
    for (const [entity, animation] of sdkEngine.getEntitiesWith(Animator)) {
      if (!animation.states.some(state => state.playing)) continue
      pausedAnimations.set(entity, animation.states.map(state => state.speed))
      for (const state of Animator.getMutable(entity).states) {
        if (state.playing) state.speed = 0
      }
    }
    const feet = Transform.getOrNull(engine.PlayerEntity)?.position
    if (feet && view.status === 'running' && feet.y >= FLOOR - .16) {
      Transform.getMutable(reviewHold).position = Vector3.create(feet.x, feet.y - .115, feet.z)
      MeshCollider.setBox(reviewHold, ColliderLayer.CL_PHYSICS)
    }
  }

  function resumeReview(wall: number, resumeFilm: boolean) {
    if (!reviewClock.paused) return
    reviewClock.resume(wall)
    view.judgePaused = false
    MeshCollider.deleteFrom(reviewHold)
    for (const [entity, speeds] of pausedAnimations) {
      if (!Animator.has(entity)) continue
      Animator.getMutable(entity).states.forEach((state, index) => { state.speed = speeds[index] })
    }
    pausedAnimations.clear()
    restoreScorePosition = true
    if (!resumeFilm) return
    if (view.opening !== undefined && view.opening < FILM_CUE_SECONDS.opening) audio(roundCue, 'opening', .42, view.opening)
    if (view.status === 'won' && view.endedAge < FILM_CUE_SECONDS.won) audio(outcomeCue, 'victory', .58, view.endedAge)
    if (view.status === 'lost' && view.endedAge < FILM_CUE_SECONDS.lost)
      sound(outcomeCue, 'city-fall', .58, undefined, view.endedAge)
  }

  function hideEliminated(position: Vec | undefined, time: number) {
    if (!position) {
      if (AvatarModifierArea.has(hideArea)) AvatarModifierArea.deleteFrom(hideArea)
      exclusionsAt = -Infinity
      return
    }
    Transform.getMutable(hideArea).position = Vector3.add(position, Vector3.create(0, .82, 0))
    if (time - exclusionsAt < 340) return
    exclusionsAt = time
    const excluded = Array.from(sdkEngine.getEntitiesWith(PlayerIdentityData))
      .filter(([id]) => id !== engine.PlayerEntity)
      .map(([, identity]) => identity.address)
    AvatarModifierArea.createOrReplace(hideArea, {
      area: Vector3.create(1.05, 3.4, 1.05), excludeIds: excluded,
      modifiers: [AvatarModifierType.AMT_HIDE_AVATARS, AvatarModifierType.AMT_HIDE_NAMETAGS],
    })
  }

  function isolateAvatars(isolated: boolean, visibleIds?: readonly string[]) {
    const players = isolated ? visibleIds ?? link.visibleAvatarIds : []
    const key = players.join(',')
    if (key === privacyKey) return
    privacyKey = key
    if (!key) {
      AvatarModifierArea.deleteFrom(privacyArea)
      return
    }
    AvatarModifierArea.createOrReplace(privacyArea, {
      area: Vector3.create(48, 74, 48), excludeIds: [...players],
      modifiers: [AvatarModifierType.AMT_HIDE_AVATARS, AvatarModifierType.AMT_HIDE_NAMETAGS, AvatarModifierType.AMT_DISABLE_PASSPORTS],
    })
  }

  function openBriefing(page: 0 | 1 | 'confirm', mode?: PlayMode) {
    uiAt = Date.now()
    view.briefing = { page, mode, guidePage: 0 }
  }

  function navigateBriefing(action: BriefingAction) {
    const briefing = view.briefing
    if (!briefing || view.launching) return
    uiAt = Date.now()
    const { page, mode } = briefing
    const canvas = UiCanvasInformation.getOrNull(engine.RootEntity)
    const width = canvas?.width || 1080
    const height = canvas?.height || 680
    const mobile = isMobile() ? mobileViewport(width, height, canvas?.screenInsetArea, canvas?.interactableArea) : undefined
    const lastGuidePage = controlGuideSize(width, height, mobile && canvasInsets(mobile.safe, mobile.scale)).pageCount - 1
    const guidePage = Math.min(briefing.guidePage, lastGuidePage)
    switch (action) {
      case 'back':
        if (page === 'confirm') {
          briefing.page = 1
          briefing.guidePage = lastGuidePage
        } else if (page === 1 && guidePage > 0) briefing.guidePage = guidePage - 1
        else if (page === 1 && mode) briefing.page = 0
        else view.briefing = undefined
        break
      case 'next':
        if (page === 0 && mode) {
          briefing.page = 1
          briefing.guidePage = 0
        } else if (page === 0) view.briefing = undefined
        else if (page === 1 && guidePage < lastGuidePage) briefing.guidePage = guidePage + 1
        else if (page === 1 && mode) briefing.page = 'confirm'
        else if (page === 1) view.briefing = undefined
        break
      case 'skip':
        if (mode && view.completedRound) briefing.page = 'confirm'
        break
      case 'close':
        view.briefing = undefined
        break
      case 'start':
        if (mode && page === 'confirm') {
          view.launchError = undefined
          view.launching = true
          audio(fightConfirmCue, 'confirm-fight', .45)
          requestedStart = { route: 'play', mode, confirmed: true }
        }
        break
    }
  }

  function toggleOption(option: Option) {
    uiAt = Date.now()
    if (option === 'skipBriefing' && !view.completedRound) return
    view.options[option] = !view.options[option]
    if (option === 'muted' && view.options.muted) {
      cues.forEach(cue => AudioSource.deleteFrom(cue))
      score.forEach(({ entity }) => {
        if (AudioSource.has(entity)) AudioSource.getMutable(entity).volume = 0
      })
    }
    refreshProfileCode()
  }

  function refreshProfileCode() {
    view.profileCode = encodeProfile({ options: view.options, hardUnlocked: link.hardUnlocked,
      completedRound: view.completedRound, keyboardLayout: view.keyboardLayout, progress })
  }

  function restoreProfile(code: string) {
    const profile = decodeProfile(code)
    if (!profile) return false
    if (profile.hardUnlocked || profile.progress?.hardReward) link.restoreNormalClear()
    view.completedRound ||= profile.completedRound || profile.hardUnlocked
    if (profile.progress) {
      progress.opening ||= profile.progress.opening
      progress.won ||= profile.progress.won
      progress.lost ||= profile.progress.lost
      progress.hardCelebration ||= profile.progress.hardCelebration
      progress.hardReward ||= profile.progress.hardReward
      if (profile.hardUnlocked || profile.progress.hardReward) progress.outfit = profile.progress.outfit
      view.hardReward = progress.hardReward
      view.rewardOutfit = progress.outfit
    }
    for (const [key, value] of Object.entries(profile.options)) {
      const option = key as keyof typeof profile.options
      if (view.options[option] !== value) toggleOption(option)
    }
    selectKeyboardLayout(profile.keyboardLayout)
    return true
  }

  refreshProfileCode()

  function skipFilm(action: FilmAction) {
    const film = view.skipFilm
    const matchId = link.state?.id
    if (!film || !matchId || view.judgePaused) return
    if (action === 'replay' && !view.earlyReplay) return
    uiAt = Date.now()
    if (action === 'cancel') {
      pendingCut = undefined
      view.skipConfirm = undefined
      return
    }
    if (action === 'confirm') {
      if (pendingCut?.film !== film || pendingCut.matchId !== matchId) return
      requestedCut = pendingCut
    } else if (view.skipNeedsConfirmation) {
      pendingCut = { film, matchId, replay: action === 'replay' }
      view.skipConfirm = pendingCut.replay ? 'replay' : 'skip'
      return
    } else requestedCut = { film, matchId, replay: action === 'replay' }
    pendingCut = undefined
    view.skipConfirm = undefined
  }

  function setWardrobe(open: boolean) {
    if (open && view.launching) return
    uiAt = Date.now()
    view.wardrobeOpen = open
    view.wardrobePreview = open ? progress.outfit : undefined
    wardrobeAngle = 0
  }

  function selectOutfit(outfit: RewardOutfit) {
    if (!view.wardrobeOpen || !isOutfitUnlocked(outfit, link.hardUnlocked, progress.hardReward)) return
    progress.outfit = outfit
    view.rewardOutfit = outfit
    setWardrobe(false)
    refreshProfileCode()
  }

  function openOptions(open: boolean, tab: Hud['optionsTab'] = 'general') {
    if (open && view.launching) return
    uiAt = Date.now()
    view.optionsOpen = open
    view.optionsTab = tab
  }

  function selectKeyboardLayout(layout: KeyboardLayout) {
    uiAt = Date.now()
    view.keyboardLayout = layout
    refreshProfileCode()
  }

  function openKeyboardDialog() {
    draftKeyboardLayout(view.keyboardLayout)
  }

  function draftKeyboardLayout(layout: KeyboardLayout) {
    uiAt = Date.now()
    view.keyboardDraft = layout
  }

  function confirmKeyboardDialog() {
    if (view.keyboardDraft === undefined) return
    selectKeyboardLayout(view.keyboardDraft)
    view.keyboardDraft = undefined
  }

  function backFromKeyboardDialog() {
    uiAt = Date.now()
    view.keyboardDraft = undefined
  }

  function cycleKeyboardLayout() {
    const index = keyboardLayouts.indexOf(view.keyboardDraft ?? view.keyboardLayout)
    draftKeyboardLayout(keyboardLayouts[(index + 1) % keyboardLayouts.length])
  }

  function openReviewSetup() {
    if (view.launching || (link.state && !link.state.result)) return
    uiAt = Date.now()
    if (link.waiting) link.cancelWaiting()
    resumeReview(uiAt, false)
    requestedStart = undefined
    view.optionsOpen = false
    view.launchError = undefined
    view.judgePanel = true
  }

  function closeReviewSetup() {
    if (view.launching) return
    uiAt = Date.now()
    view.judgePanel = false
    view.launchError = undefined
  }

  function startReview() {
    if (!view.judgePanel || view.launching) return
    uiAt = Date.now()
    view.launchError = undefined
    view.launching = true
    requestedStart = { route: 'review', difficulty: view.judgeHardPreview ? 'hard' : 'normal', phase: view.judgePhase }
  }

  function returnToMenu() {
    uiAt = Date.now()
    resumeReview(uiAt, false)
    if (view.judgeRound) {
      stopDemo()
      link.endReview()
      move = undefined
      recoveringFall = false
      cues.forEach(cue => AudioSource.deleteFrom(cue))
    }
    reviewClock.reset()
    requestedStart = undefined
    pendingCut = requestedCut = undefined
    judgeJump = undefined
    view.judgeRound = false
    view.judgePanel = false
    view.judgeClock = undefined
    view.launchError = undefined
    menuAfterResult = true
  }

  installHud(view, mode => {
    if (view.launching || view.judgePanel || view.judgeRound) return
    uiAt = Date.now()
    view.launchError = undefined
    requestedStart = { route: 'play', mode }
  }, difficulty => {
    if (view.launching || view.judgePanel || view.judgeRound) return
    uiAt = Date.now()
    view.launchError = undefined
    if (difficulty === 'hard' && !link.hardUnlocked) {
      view.hardNoticeUntil = uiAt + 4200
      return
    }
    view.hardNoticeUntil = 0
    if (link.waiting && view.difficulty !== difficulty) link.cancelWaiting()
    view.difficulty = difficulty
  }, navigateBriefing, page => openBriefing(page), openOptions, toggleOption, returnToMenu, skipFilm, restoreProfile, {
    open: openKeyboardDialog, select: draftKeyboardLayout, confirm: confirmKeyboardDialog, back: backFromKeyboardDialog,
  }, {
    dock: () => { uiAt = Date.now(); view.judgeDock = !view.judgeDock },
    pause: () => {
      if (!view.judgeRound || view.judgePanel || view.celebration || menuAfterResult) return
      uiAt = Date.now()
      if (reviewClock.paused) resumeReview(uiAt, true)
      else pauseReview(uiAt)
    },
    destination: destination => {
      if (!view.judgeRound || view.judgePanel || view.celebration || menuAfterResult) return
      uiAt = Date.now()
      resumeReview(uiAt, false)
      judgeJump = destination
    },
    open: openReviewSetup,
    close: closeReviewSetup,
    start: startReview,
    exit: returnToMenu,
    immunity: () => {
      if (view.launching) return
      uiAt = Date.now()
      view.judgeImmune = !view.judgeImmune
    },
    demo: () => {
      if (view.launching) return
      uiAt = Date.now()
      view.judgeAuto = !view.judgeAuto
    },
    phase: phase => {
      if (!view.launching) view.judgePhase = phase
    },
    difficulty: difficulty => {
      if (!view.launching) view.judgeHardPreview = difficulty === 'hard'
    },
  }, { open: () => setWardrobe(true), close: () => setWardrobe(false), preview: outfit => {
    if (view.wardrobeOpen && isOutfitUnlocked(outfit, link.hardUnlocked, progress.hardReward)) view.wardrobePreview = outfit
  }, select: selectOutfit, toggleSuit: () => toggleOption('suit'), turn: degrees => { wardrobeAngle += degrees } })

  function pointToFire(local: number, avatarForward: Vec, shot: Vec) {
    const angle = Math.atan2(shot.x, shot.z) - Math.atan2(avatarForward.x, avatarForward.z)
    const relative = Math.atan2(Math.sin(angle), Math.cos(angle))
    if (Math.abs(relative) > Math.PI / 2 + 1e-5 || local < commandPoseUntil) return
    const pose = aimPoses[Math.round(relative / (Math.PI / 4)) + 2]
    if (!poseAvailable || local - poseAt < (pose === lastPose ? 510 : 120)) return
    poseAt = local
    lastPose = pose
    void triggerSceneEmote({ src: `assets/foundry/aim${pose}_emote.glb`, loop: false, mask: AvatarMask.AM_UPPER_BODY })
      .then(result => {
        poseAvailable = result.success
        if (!poseAvailable) console.log('[Cannonfall] Aim pose unavailable in this client.')
      })
      .catch(error => {
        poseAvailable = false
        console.log('[Cannonfall] aim pose', error)
      })
  }

  function reportLaunchFailure() {
    view.launching = false
    view.launchError = 'Could not board. Tap Play or Start Fight to retry.'
  }

  function deny() {
    audio(localCue, 'armor', .37)
  }

  function relocate(target: Vec, local: number, after?: () => void, face?: Vec, onFailure?: () => void) {
    if (move) return
    const request: Relocation = {
      target, until: local + 2000, accepted: false, after, onFailure,
    }
    move = request
    function failure() {
      if (move === request) {
        move = undefined
        onFailure?.()
        deny()
      }
    }
    // Face the fighting deck before the first locomotion input updates the avatar.
    const avatarTarget = face ?? Vector3.create(24, target.y, 32)
    void movePlayerTo({ newRelativePosition: target, avatarTarget }).then(result => {
      if (result.success) request.accepted = true
      else failure()
    }, failure)
  }

  engine.addSystem(delta => {
    const wall = Date.now()
    const local = view.judgeRound ? reviewClock.now(wall) : wall
    const avatar = Transform.getOrNull(engine.PlayerEntity)
    const position = avatar?.position
    const present = !!position && position.x >= 0 && position.x < 48 && position.z >= 0 && position.z < 48
    if (present !== insideScene) {
      insideScene = present
      view.activeScene = present
      if (present) {
        lockMovement(true)
        entryRecenterAt = 0
        entryFacingRequested = false
        MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: activeCamera })
        PointerLock.createOrReplace(engine.CameraEntity, { isPointerLocked: false })
      } else {
        stopDemo()
        resumeReview(wall, false)
        lockMovement(false)
        setTouchControls(false)
        world.clear()
      }
    }
    if (!present) {
      if (view.launching) { view.launching = false; requestedStart = undefined }
      if (charging) AudioSource.deleteFrom(chargeCue)
      charging = undefined
      hideEliminated(undefined, local)
      isolateAvatars(false)
      drawRig(false)
      drawKnockout(undefined)
      drawBeamTarget(undefined, undefined, undefined, local, true)
      drawAimMark(undefined, undefined)
      lastTap = undefined
      view.warnings = []
      for (const cue of cues) AudioSource.deleteFrom(cue)
      drawPlayerHealth(0, 0)
      drawAvatarPowers(undefined, Quaternion.Identity(), 0, Infinity, 0, Infinity, false, 0)
      const round = link.state
      track(0, !!round && !round.result && climaxRound === round.id, 0, local, delta)
      return
    }
    if (reviewClock.paused) {
      for (const event of PointerEventsResult.get(engine.RootEntity)) rootTimestamp = Math.max(event.timestamp, rootTimestamp)
      return
    }
    link.tick(local, position)
    if (judgeJump !== undefined && view.judgeRound && !move) {
      const destination = judgeJump
      judgeJump = undefined
      if (link.judgeScene(local, destination) && link.state) {
        if (reviewClock.finished) reviewClock.begin(wall)
        menuAfterResult = false
        skippedOutroAt = undefined
        cues.forEach(cue => AudioSource.deleteFrom(cue))
        const landing = typeof destination === 'number' ? respawnPoint(link.state, local, destination === 5) : SPAWN
        if (landing && distance(position, landing) > .45) relocate(landing, local)
      }
    }
    const cut = requestedCut
    requestedCut = undefined
    if (cut?.film === 'opening' && cut.matchId === link.state?.id) link.skipOpening(local)
    const now = link.now(local)
    const sceneRate = link.clockRate(local)
    const match = link.state
    const actors = link.actors
    const teammates = actors.filter(actor => actor.id !== link.localActorId)
    const [spectateTarget] = teammates
    const actualFrame = encounterFrame(match, now)
    const outcome = match?.result
    const cinematicProgress = view.judgeRound ? judgeFilmProgress : progress
    if (!match || !outcome) {
      outro = undefined
      skippedOutroAt = undefined
    } else if (outro?.matchId !== match.id) {
      const kind = outcome === 'won' && match.difficulty === 'hard' ? 'hardCelebration' : outcome
      outro = { matchId: match.id, kind, repeat: cinematicProgress[outcome], roster: link.resultRoster }
      skippedOutroAt = undefined
      celebrationLooks.clear()
      sampleCelebrationAt = -Infinity
    }
    const hardOutro = outro?.kind === 'hardCelebration'
    const naturalEndingAge = actualFrame.resultAge ?? 0
    if (outro && cut?.film === 'outro' && cut.matchId === outro.matchId && !menuAfterResult &&
      skippedOutroAt === undefined && endingPlayback(outro.kind, naturalEndingAge).canSkip) {
      skippedOutroAt = local
      AudioSource.deleteFrom(outcomeCue)
      if (cut.replay && outcome === 'lost' && link.mode) {
        requestedStart = { route: 'play', mode: link.mode, replay: true, confirmed: true }
      }
    }
    const ending = endingPlayback(outro?.kind, naturalEndingAge,
      skippedOutroAt === undefined ? undefined : (local - skippedOutroAt) / 1000)
    const frame = skippedOutroAt === undefined ? actualFrame : { ...actualFrame, resultAge: ending.age }
    const resultReady = ending.resultReady
    if (outro && resultReady && finishCinematic(cinematicProgress, outro.kind) && !view.judgeRound) {
      refreshProfileCode()
    }
    const celebrationAge = menuAfterResult ? undefined : ending.celebrationAge
    const celebrating = celebrationAge !== undefined && celebrationAge >= HARD_CELEBRATION_START
    const stagingCelebration = celebrationAge !== undefined && celebrationAge >= HARD_CELEBRATION_START - .85
    const roster = outro?.roster ?? []
    const localAvatarId = link.localAvatarId
    if (celebrationAge !== undefined && local >= sampleCelebrationAt && celebrationLooks.size < roster.length) {
      sampleCelebrationAt = local + 300
      for (const id of roster) {
        if (celebrationLooks.has(id)) continue
        const look = readCelebrationLook(id === localAvatarId ? getPlayer() : getPlayer({ userId: id }),
          id === localAvatarId && view.options.suit ? progress.outfit : undefined)
        if (look) celebrationLooks.set(id, look)
      }
    }
    const partyAge = (celebrationAge ?? 0) - HARD_CELEBRATION_START
    view.celebration = celebrating ? { age: partyAge } : undefined
    view.resultReveal = outcome ? ending.resultAt : undefined
    view.earlyReplay = canReplayDuringEnding(outcome, resultReady, menuAfterResult, view.judgeRound)
    const bossStaggered = !!match?.stagger && now >= match.stagger.hitAt && now < match.stagger.resumeAt
    const finale = frame.finale
    const pressWarning = frame.presses.some(press => press.stage === 'warning')
    const roof = frame.roof
    const counter = frame.counter
    const shotProgress = frame.reboundCinematic
    const cinematic = shotProgress !== undefined
    const beamTarget = actors.find(actor => actor.id === counter?.target)
    const active = !!match && !match.result
    const opening = frame.stage === 'opening'
    const playing = active && !opening
    if (opening && match) openingFilmId = match.id
    else if (openingFilmId !== undefined) {
      if (playing && match?.id === openingFilmId && finishCinematic(cinematicProgress, 'opening') && !view.judgeRound) {
        refreshProfileCode()
      }
      openingFilmId = undefined
    }
    const dropped = playing && leftPlayableDeck(position)
    if (!dropped && !move) recoveringFall = false
    const autoDemo = playing && view.judgeRound && view.judgeAuto
    const atEntry = distance(position, SPAWN) < .52 &&
      position.y >= FLOOR - .12 && position.y <= SPAWN.y + .46
    const holdAtEntry = !active && (!outcome || resultReady) || opening
    if (!holdAtEntry) entryFacingRequested = false
    world.holdEntry(holdAtEntry && atEntry)
    if (holdAtEntry && !move && local >= entryRecenterAt) {
      const facing = avatar && Vector3.rotate(Vector3.Forward(), avatar.rotation)
      const needsTurn = !entryFacingRequested && !!facing && facing.z < .97
      if (!atEntry || needsTurn) {
        entryRecenterAt = local + 750
        entryFacingRequested = true
        relocate(atEntry ? position : SPAWN, local)
      }
    }
    if (view.wardrobeOpen) isolateAvatars(true, localAvatarId ? [localAvatarId, wardrobeAvatarId] : [wardrobeAvatarId])
    else isolateAvatars(!!match && !menuAfterResult, stagingCelebration ? celebrationCastIds : undefined)
    const cover = match && playing && position && counter?.target === link.localActorId && link.lives > 0 ?
      teachingCover(match, frame, position) : undefined
    const coverPulse = drawBeamTarget(playing ? counter : undefined, beamTarget?.position, cover, local, view.options.softFlashes)
    view.skipFilm = menuAfterResult ? undefined : ending.canSkip ? 'outro' :
      opening && link.canSkipOpening(local) ? 'opening' : undefined
    view.skipNeedsConfirmation = view.skipFilm === 'opening' ? !cinematicProgress.opening :
      view.skipFilm === 'outro' && !outro?.repeat
    if (!view.skipFilm || pendingCut?.matchId !== match?.id || pendingCut?.film !== view.skipFilm) pendingCut = undefined
    view.skipConfirm = pendingCut && (pendingCut.replay ? 'replay' : 'skip')
    const events = Array.from(PointerEventsResult.get(engine.RootEntity)).filter(event => event.timestamp > rootTimestamp)
    for (const event of events) rootTimestamp = Math.max(event.timestamp, rootTimestamp)
    const commandFor = (action: InputAction, state: PointerEventType) =>
      inputSystem.getInputCommand(action, state) ?? events.find(event => event.button === action && event.state === state)
    const down = (action: InputAction) => !!commandFor(action, PointerEventType.PET_DOWN)
    const primary = commandFor(InputAction.IA_PRIMARY, PointerEventType.PET_DOWN) ??
      commandFor(InputAction.IA_ACTION_4, PointerEventType.PET_DOWN)
    const click = commandFor(InputAction.IA_POINTER, PointerEventType.PET_DOWN)
    const secondaryPress = commandFor(InputAction.IA_ACTION_5, PointerEventType.PET_DOWN) ??
      commandFor(InputAction.IA_SECONDARY, PointerEventType.PET_DOWN)
    const secondaryHeld = inputSystem.isPressed(InputAction.IA_SECONDARY) || inputSystem.isPressed(InputAction.IA_ACTION_5)
    const secondary = !!secondaryPress || (secondaryHeld && !lastSecondaryHeld)
    lastSecondaryHeld = secondaryHeld
    const utilityKey = down(InputAction.IA_ACTION_6)
    const desktopMenuKeys = !isMobile()
    if (desktopMenuKeys && view.skipFilm && !view.judgePanel && !isKeyboardDialogOpen(view) && wall - uiAt > 160) {
      if (secondary && view.skipConfirm) skipFilm('cancel')
      else if (primary) skipFilm(view.skipConfirm ? 'confirm' : 'request')
      else if (secondary && view.earlyReplay) skipFilm('replay')
    }
    if (desktopMenuKeys && wall - uiAt > 135) {
      if (view.wardrobeOpen) {
        if (secondary) setWardrobe(false)
      } else if (view.judgePanel) {
        if (secondary) closeReviewSetup()
        else if (primary) startReview()
      } else if (isKeyboardDialogOpen(view)) {
        if (primary) confirmKeyboardDialog()
        else if (utilityKey) cycleKeyboardLayout()
        else if (secondary) backFromKeyboardDialog()
      } else if (view.briefing) {
        if (secondary) navigateBriefing('back')
        else if (primary) navigateBriefing(view.briefing.page === 'confirm' ? 'start' : 'next')
        else if (utilityKey && view.briefing.page !== 0) openKeyboardDialog()
      } else if (view.optionsOpen) {
        if (secondary) openOptions(false)
        else if (view.optionsTab === 'accessibility' && utilityKey) openKeyboardDialog()
        else if (utilityKey) openOptions(false)
      } else if (view.judgeRound && resultReady && !menuAfterResult) {
        if (secondary) returnToMenu()
        else if (primary) openReviewSetup()
      } else if (!active && !view.judgeRound && utilityKey && (!outcome || resultReady)) {
        openOptions(true)
      }
    }
    const menuModal = !!view.briefing || view.optionsOpen || isKeyboardDialogOpen(view) || view.judgePanel || view.wardrobeOpen
    const piloting = autoDemo && !dropped && !cinematic && !move && !menuModal && link.lives > 0
    if (!piloting) stopDemo(!dropped)
    const ctrlPress = playing ? commandFor(InputAction.IA_WALK, PointerEventType.PET_DOWN) : undefined
    const wantsBarrage = !!secondaryPress && secondaryPress.timestamp > lastBarragePress
    const dashKey = down(InputAction.IA_MODIFIER) || down(InputAction.IA_ACTION_3)
    if (playing && utilityKey) view.hidden = !view.hidden
    const deathDuck = knockout && local - knockout.at < KNOCKOUT_CINEMATIC * 1000
    const returnAge = counter?.stage === 'rebound' ? counter.age : undefined
    const travel = counter?.travel ?? 0
    const exposure = match?.exposure
    const openAge = exposure ? (now - exposure.openedAt) / 1000 : Infinity
    const returnDuck = returnAge === undefined ? 1 : .28 + .72 * ease((returnAge - travel - .07) / .58)
    const openDuck = openAge < 0 || openAge > .48 ? 1 : .54 + .46 * ease(openAge / .48)
    const impactDuck = deathDuck ? .25 : local - sceneShakeAt < 360 && sceneShakeStrength > .28 ? .79 : 1
    const duck = Math.min(returnDuck, openDuck, impactDuck)
    const outcomeAge = frame.resultAge ?? 0
    const filmLength = ending.resultAt
    const cueLength = outcome === 'won' ? FILM_CUE_SECONDS.won : FILM_CUE_SECONDS.lost
    const underOutro = !!outcome && !menuAfterResult && outcomeAge < filmLength
    const openingAge = frame.openingAge
    const openingDuck = openingAge === undefined ? 0 : .66 * filmProgress(openingAge, 0, .48) *
      (1 - filmProgress(openingAge, OPENING_TIMING.sentinel + 1, FILM_CUE_SECONDS.opening + .8))
    const criticalBeat = outcome === 'won' ? VICTORY_TIMING.rupture : DEFEAT_TIMING.impact
    const quietUntil = outcome === 'won' ? VICTORY_TIMING.relief + .22 : FILM_CUE_SECONDS.lost - 1.17
    const breath = filmProgress(outcomeAge, criticalBeat + .24, criticalBeat + 1.18) *
      (1 - filmProgress(outcomeAge, quietUntil, quietUntil + .96))
    const filmDuck = underOutro ? (.57 + .29 * breath) * filmProgress(outcomeAge, 0, .50) *
      (1 - filmProgress(outcomeAge, cueLength - .88, cueLength + 1.4)) : 0
    const scoreGain = outcome === 'won' && underOutro ? endingScoreGain(outcomeAge, filmLength) :
      1 - Math.max(openingDuck, filmDuck)
    if (match && (playing && (finale || frame.timeLeft <= CLIMAX_TIME_LEFT_MS) || underOutro && outcome === 'won'))
      climaxRound = match.id
    const musicGain = view.options.muted ? 0 : scoreGain
    // Once armed, keep the same passage through reflection, recovery and the ending shot.
    const climax = !!match && climaxRound === match.id && (playing || underOutro) && !celebrating
    track(scoreLevel(playing || underOutro && !celebrating ? frame.phase : 1), climax, musicGain, local, delta)
    const audioRate = 1 - Math.exp(-delta * 9)
    loop(ambience, 'machinery.ogg', view.options.muted || match?.result || opening ? 0 : playing ? .14 * duck : .075, audioRate)
    const motorGain = counter || exposure ? .045 : .09
    loop(sentinelsMotor, 'sentinel-motor.ogg', !view.options.muted && playing ? motorGain * duck : 0,
      audioRate, frame.boss)
    loop(beamLoop, 'continuous-beam.ogg',
      !view.options.muted && playing && counter?.stage === 'tracking' ? .21 : 0, audioRate, counter?.to)

    if (match && match.id !== round) {
      round = match.id
      AudioSource.deleteFrom(outcomeCue)
      if (DEBUG) console.log('[Cannonfall] difficulty ' + match.difficulty)
      previousStage = ''
      previousPhase = 0
      sweepBlend = 0
      baitBlend = 0
      observedShot = -1
      observedOutcome = ''
      announced.clear()
      view.unlockedThisRound = false
      view.unlockedRewardThisRound = false
      if (DEBUG) playtest = { phases: [], hits: [], windows: [] }
      hitAt = -Infinity
      pressSlipAt = -Infinity
      lastShot = -Infinity
      lastDischargeAt = undefined
      barrageUsedAt = -Infinity
      barrageDeniedUntil = 0
      lastWarningSound = -Infinity
      lastPressAlert = -Infinity
      charging = undefined
      demoShotAt = -Infinity
      demoJumpAt = -Infinity
      demoDoubleJump = false
      demoAbilityUntil = -Infinity
      demoStep = 0
      stopDemo()
      fatalHit = undefined
      knockout = undefined
      recoveringFall = false
      dash = undefined
      lastTap = undefined
      showLesson = link.needsJumpLesson
      if (opening && (frame.openingAge ?? 0) < FILM_CUE_SECONDS.opening) audio(roundCue, 'opening', .42, frame.openingAge)
      if (DEBUG) console.log(`[Cannonfall] start ${link.mode}`)
    }
    if (playing && (previousStage === 'opening' || previousStage === '')) {
      audio(roundCue, 'combat-start', .41)
    }
    const jumpLesson = playing && frame.jumpLesson && showLesson && link.lives > 0
    if (jumpLesson && !announced.has('jump-tutorial')) {
      announced.add('jump-tutorial')
      link.learnJump()
    }

    if (move && position) {
      const request = move
      if (request.accepted && distance(position, request.target) < .8 && Math.abs(position.y - request.target.y) < 1.15) {
        move = undefined
        request.after?.()
      } else if (local >= request.until) {
        move = undefined
        request.onFailure?.()
        deny()
      }
    }

    let target: ReturnType<typeof cursorTarget>
    let pistol: Vec | undefined
    let aim: Vec = Vector3.Forward()
    let charge = 0
    if (position && avatar) {
      const camera = Transform.getOrNull(engine.CameraEntity)
      const rotation = camera?.rotation ?? avatar.rotation
      const pointer = PrimaryPointerInfo.getOrNull(engine.RootEntity)
      const canFire = playing && !dropped && !cinematic && link.lives > 0 && !move && !menuModal && !autoDemo
      const nativeTouch = !desktopMenuKeys
      const passiveCharge = chargesAutomatically(view.keyboardLayout, view.options.autoCharge, !nativeTouch)
      const press = click ?? ctrlPress ?? primary
      let newCharge = false
      if (charging && !canFire) {
        AudioSource.deleteFrom(chargeCue)
        charging = undefined
      }
      if (press && press.timestamp > lastWeaponPress) {
        lastWeaponPress = press.timestamp
        if (canFire && !charging && (!click || wall - uiAt > 160)) {
          charging = {
            since: local, ready: false, action: press.button, pressTimestamp: press.timestamp, ray: press.hit?.direction,
            automatic: chargesAutomatically(view.keyboardLayout, view.options.autoCharge,
              !nativeTouch && press.button === InputAction.IA_PRIMARY),
          }
          newCharge = true
        }
      }
      // A release can be reported on the scene root and the aimed entity on separate ticks.
      const up = charging && commandFor(charging.action, PointerEventType.PET_UP)
      const release = charging && up && up.timestamp >= charging.pressTimestamp ? up : undefined
      const ray = [release?.hit?.direction, newCharge ? press?.hit?.direction : undefined, pointer?.worldRayDirection, charging?.ray]
        .find(direction => direction && Vector3.lengthSquared(direction) > .0001)
      const looking = Vector3.rotate(Vector3.Forward(), rotation)
      const cursorDirection = ray ? Vector3.normalize(ray) : looking
      const eye = camera?.position ?? Vector3.add(position, Vector3.create(0, 1.65, 0))
      const forward = Vector3.rotate(Vector3.Forward(), avatar.rotation)
      const horizontal = Vector3.create(forward.x, 0, forward.z)
      if (playing) {
        const keyAiming = !!charging && charging.action !== InputAction.IA_POINTER
        target = autoDemo && frame.plate.open ? 'boss' : autoDemo || keyAiming ? keyboardTarget(frame, position) :
          cursorTarget(frame, eye, cursorDirection) ?? (view.options.autoAim ? automaticTarget(frame, eye, looking) : undefined)
        const point = aimPoint(frame, eye, cursorDirection, target)
        const toTarget = Vector3.subtract(point, position)
        const viewFlat = Vector3.create(looking.x, 0, looking.z)
        const direction = Vector3.normalize(Vector3.lengthSquared(viewFlat) > .001 ? viewFlat : horizontal)
        const offset = Vector3.create(direction.x * .40 + direction.z * 1.47, 1.15 + .065 * Math.sin(now / 164),
          direction.z * .40 - direction.x * 1.47)
        if (link.lives > 0) pistol = Vector3.add(position, offset)
        const toPoint = Vector3.subtract(point, Vector3.add(position, offset))
        aim = (target !== undefined || Vector3.lengthSquared(toTarget) > 2.8) && Vector3.lengthSquared(toPoint) > .0001 ?
          Vector3.normalize(toPoint) : cursorDirection
        drawAimMark((autoDemo || canFire && (keyAiming || view.options.autoAim)) && target !== undefined ? point : undefined, eye, target === 'boss')
        if (newCharge) pointToFire(local, horizontal, aim)
      } else {
        drawAimMark(undefined, undefined)
      }

      let tap: typeof directions[number] | undefined
      const allowTap = view.options.doubleTapDash &&
        canFire && !menuModal && position.y >= FLOOR - .25
      if (!allowTap) lastTap = undefined
      for (let i = 0; i < directions.length; i++) {
        const press = commandFor(directions[i].input, PointerEventType.PET_DOWN)
        if (!press || press.timestamp <= lastDirectionPress[i]) continue
        lastDirectionPress[i] = press.timestamp
        if (!allowTap) continue
        if (lastTap?.index === i && local - lastTap.at <= DOUBLE_TAP_WINDOW) {
          tap = directions[i]
          lastTap = undefined
        } else lastTap = { index: i, at: local }
      }
      const ground = supportHeight(match, position.x, position.z, now)
      const firmGround = ground !== undefined && position.y >= ground - .18 && position.y <= ground + .45
      const keyboardMode = desktopMenuKeys && !view.judgeRound && !menuModal && wall - uiAt > 160 ?
        (secondary ? 'team' : primary ? 'solo' : undefined) : undefined
      const start: BattleStart | undefined = requestedStart ?? (keyboardMode ? { route: 'play', mode: keyboardMode } : undefined)
      if (!move) requestedStart = undefined
      const mayStart = !match || resultReady
      if (start && !move && !mayStart && view.launching) reportLaunchFailure()
      if (mayStart && start && !move && !(link.waiting && start.route === 'play' && start.mode === 'team')) {
        const previous = !menuAfterResult && match?.result && link.mode ?
          { mode: link.mode, difficulty: match.difficulty, review: view.judgeRound } : undefined
        const { entry, mode, difficulty, reviewPhase } = battleEntry(start, {
          previous, difficulty: view.difficulty, skipBriefing: view.completedRound && view.options.skipBriefing,
        })
        const retry = entry === 'retry'
        const review = reviewPhase !== undefined
        if (!menuModal && !view.judgeRound && (entry === 'story' || entry === 'confirm')) {
          if (link.waiting) link.cancelWaiting()
          openBriefing(entry === 'story' ? 0 : 'confirm', mode)
        } else if (review ? view.judgePanel && view.launching : !view.judgeRound &&
          (!menuModal || (start.route === 'play' && start.confirmed && view.launching && view.briefing?.page === 'confirm'))) {
          view.launching = true
          const enter = () => {
            const beginsAt = Date.now()
            if (link.start(beginsAt, mode, difficulty, retry, review)) {
              view.launching = false
              view.briefing = undefined
              view.judgePanel = false
              AudioSource.deleteFrom(outcomeCue)
              reviewClock.reset()
              if (review) reviewClock.begin(beginsAt)
              menuAfterResult = false
              view.judgeRound = review
              view.judgeDock = true
              judgeJump = reviewPhase && reviewPhase > 1 ? reviewPhase : undefined
            } else reportLaunchFailure()
          }
          if ((atEntry || firmGround) && (!match?.result || distance(position, SPAWN) < .7)) enter()
          else relocate(SPAWN, local, enter, undefined, reportLaunchFailure)
        }
      } else if (piloting && match) {
        driveDemo(match, frame, position, horizontal, ground !== undefined && Math.abs(position.y - ground) < .20, local, delta)
        if (pistol && target !== undefined && (target !== 'boss' || frame.plate.open)) {
          const damage = target === 'boss' && link.barrageProgress(local) >= 1 ? 6 : 3
          if (local >= demoShotAt) demoChargeAt ??= local
          charge = demoChargeAt === undefined ? 0 : Math.min(1, (local - demoChargeAt) / CHARGED_SHOT)
          if (local >= demoShotAt && (damage === 6 || charge >= 1) && link.shot(local, pulseMuzzle(pistol, aim),
            damage === 6 ? { aim, target: 'boss', damage } : { aim, target, damage })) {
            demoShotAt = local + (damage === 6 ? 430 : 135) + (demoStep % 4) * 42
            demoChargeAt = undefined
            lastShot = local
            lastDischargeAt = now
            lastPower = 3
            if (damage === 6) {
              barrageUsedAt = local
              commandPoseUntil = local + 935
              void triggerSceneEmote({ src: 'assets/foundry/command_emote.glb', loop: false, mask: AvatarMask.AM_UPPER_BODY })
                .catch(error => console.log('[Cannonfall] Barrage gesture', error))
            } else pointToFire(local, horizontal, aim)
            sound(weaponCue, damage === 6 ? 'barrage' : 'launcher-discharge', .64)
          }
        } else {
          // Hold a charge while taking cover so the next opening can be punished immediately.
          if (local >= demoShotAt) demoChargeAt ??= local
          charge = demoChargeAt === undefined ? 0 : Math.min(1, (local - demoChargeAt) / CHARGED_SHOT)
        }
      } else if (playing && !dropped && !menuModal && link.lives > 0 && !move) {
        if (!cinematic && (dashKey || tap) && position.y >= FLOOR - .25 && local - (dash?.at ?? -Infinity) >= DASH_COOLDOWN) {
          const direction = dashDirection(avatar.rotation, rotation, dashKey ? undefined : tap)
          performDash(direction, position, local)
          if (DEBUG) console.log(dashKey ? '[Cannonfall] dash' : '[Cannonfall] dash (double tap)')
        }
        if (pistol && !cinematic && !move && wantsBarrage && secondaryPress) {
          lastBarragePress = secondaryPress.timestamp
          const toBoss = Vector3.normalize(Vector3.subtract(frame.boss, pistol))
          const committed = link.barrageProgress(local) >= 1 &&
            link.shot(local, pulseMuzzle(pistol, toBoss), { aim: toBoss, target: 'boss', damage: 6 })
          if (committed) {
            barrageUsedAt = local
            if (charging) {
              charging = undefined
              AudioSource.deleteFrom(chargeCue)
            }
            lastShot = local
            lastDischargeAt = now
            lastPower = 3
            commandPoseUntil = local + 935
            void triggerSceneEmote({ src: 'assets/foundry/command_emote.glb', loop: false, mask: AvatarMask.AM_UPPER_BODY })
              .catch(error => console.log('[Cannonfall] Barrage gesture', error))
            sound(weaponCue, 'barrage', .69)
          } else barrageDeniedUntil = local + 490
        }
        const idleAge = idleChargeAge(now, match?.startedAt ?? now, lastDischargeAt)
        if (canFire && passiveCharge) charge = Math.min(1, idleAge / CHARGED_SHOT)
        if (charging) {
          const held = charging.automatic ? idleAge : local - charging.since
          if (release) {
            AudioSource.deleteFrom(chargeCue)
            const damage = chargedDamage(held, charging.automatic)
            if (pistol && !cinematic && !move && wall - uiAt > 160 &&
                link.shot(local, pulseMuzzle(pistol, aim), { aim, target, damage })) {
              pointToFire(local, horizontal, aim)
              lastShot = local
              lastDischargeAt = now
              lastPower = damage
              charge = 0
              const clip = damage === 3 ? 'launcher-discharge' : damage === 2 ? 'launcher-double' :
                'launcher-pulse-' + (1 + pulseTimbre++ % 2)
              sound(weaponCue, clip, damage === 3 ? .68 : damage === 2 ? .59 : .50)
            }
            charging = undefined
          } else {
            charge = Math.min(1, held / CHARGED_SHOT)
            if (!charging.automatic && charge === 1 && !charging.ready) {
              charging.ready = true
              sound(chargeCue, 'launcher-charge-ready', .58)
            } else if (!charging.automatic && held > 170 && !charging.warming && !charging.ready) {
              charging.warming = true
              sound(chargeCue, 'launcher-charging', .49)
            }
          }
        }
      }

      if (playing && (!cinematic || dropped) && link.lives > 0 && !move) {
        const hit = dropped ? recoveringFall ? undefined : 'fall' : hazardHit(frame, position)
        const immune = view.judgeRound && view.judgeImmune
        if (hit && !immune && link.takeHit(local, dropped ? undefined : hit, dropped ? 'fall' : 'hazard')) {
          playtest?.hits.push([frame.phase, hit.split('-')[0]])
          hitAt = local
          if (link.lives === 0) {
            fatalHit = hit
            const point = dropped ? Vector3.create(position.x, FLOOR - .14, position.z) : { ...position }
            const flat = Vector3.create(cameraPosition.x - position.x, 0, cameraPosition.z - position.z)
            const cameraRay = Vector3.lengthSquared(flat) > .01 ? Vector3.normalize(flat) : Vector3.create(0, 0, -1)
            knockout = { point, at: local, fall: dropped, rotation: { ...avatar.rotation }, cameraRay, snapshot: frame }
            lockMovement(true)
            sound(knockoutCue, 'fatal-hit', .85)
          } else audio(damageCue, 'damage', .61)
          if (DEBUG) console.log(`[Cannonfall] damage ${hit} · lives=${link.lives}`)
        }
        if (dropped) {
          recoveringFall = true
          if (charging) AudioSource.deleteFrom(chargeCue)
          charging = undefined
          pistol = undefined
          if (link.lives > 0 && match) {
            const landing = respawnPoint(match, now, finale)
            if (landing) relocate(landing, local)
          }
        }
        if (!dropped && link.lives > 0 && local - pressSlipAt >= 180) {
          const press = hotPressAt(frame, position)
          if (press) {
            const { x, z, width, depth } = press.support
            const dx = position.x - x
            const dz = position.z - z
            const exitX = width / 2 - Math.abs(dx) < depth / 2 - Math.abs(dz)
            const slip = Vector3.normalize(Vector3.create(exitX ? Math.sign(dx) || 1 : 0, .23,
              exitX ? 0 : Math.sign(dz) || 1))
            Physics.applyImpulseToPlayer(slip, 11.5)
            pressSlipAt = local
          }
        }
        if (link.lives === 0) {
          if (charging) AudioSource.deleteFrom(chargeCue)
          charging = undefined
          pistol = undefined
        }
      }

      const boss = frame.boss
      const subject = knockout && spectateTarget ? spectateTarget.position : position
      const separation = Math.min(27, distance(subject, boss))
      const bossWeight = finale ? .22 : .32
      const followX = subject.x + (boss.x - subject.x) * bossWeight
      const entryFraming = 1 - filmProgress(subject.z, SPAWN.z + .8, SPAWN.z + 8.2)
      const cameraAnchorZ = finale ? subject.z : Math.min(subject.z, boss.z - 3.2)
      const wanted = Vector3.create(Math.max(1, Math.min(47, followX)), FLOOR + 8.3 + separation * .33 - 3.1 * entryFraming,
        Math.max(.60, cameraAnchorZ - 10.8 - separation * .12))
      const focus = Vector3.create(followX, FLOOR + .20 + Math.max(0, boss.y - FLOOR) * .22,
        subject.z + (boss.z - subject.z) * (finale ? .20 : .35) + 1.8 - 2.0 * entryFraming)
      const easing = 1 - Math.exp(-delta * 4.3)
      sweepBlend += ((frame.laserSweep || frame.presses.length >= 2 || finale && !frame.plate.open ? 1 : 0) - sweepBlend) * easing
      const fallingGlass = frame.glass.filter(piece => piece.stage === 'falling')
      const landing = fallingGlass.find(piece => piece.id === frame.teachingGlass) ?? fallingGlass[0]
      const focalPoint = roof && roof.age < .22 ? roof.contact : landing?.position ?? counter?.reflector
      baitBlend += ((focalPoint ? 1 : 0) - baitBlend) * easing
      if (focalPoint && baitBlend > .01) {
        const emphasis = baitBlend * (finale ? .5 : 1)
        const lateral = Math.max(-3.0, Math.min(3.0, (focalPoint.x - followX) * .20)) * emphasis
        wanted.x += lateral * .55
        focus.x += lateral
        focus.z += Math.max(-1.7, Math.min(1.7, (focalPoint.z - focus.z) * .17)) * emphasis
      }
      const wideX = Math.max(19, Math.min(29, 24 + (subject.x - 24) * .32))
      const wideCamera = finale ? Vector3.create(Math.max(15, Math.min(33, 24 + (subject.x - 24) * .50)),
        23.5, Math.max(2, subject.z - 15))
        : Vector3.create(wideX, 24.4, .85)
      const wideFocus = finale ? Vector3.create(followX, 11.45, Math.min(43.5, subject.z + 5.8))
        : Vector3.create(wideX, 11.25, 21.5)
      cameraPosition = Vector3.lerp(cameraPosition, Vector3.lerp(wanted, wideCamera, sweepBlend), easing)
      cameraFocus = Vector3.lerp(cameraFocus, Vector3.lerp(focus, wideFocus, sweepBlend), easing)
      const shakeAge = (local - hitAt) / 1000
      const joltAge = (local - sceneShakeAt) / 1000
      const jolt = !view.options.steadyCamera && joltAge < .65 ? sceneShakeStrength * Math.exp(-joltAge * 7.2) * Math.sin(joltAge * 51) : 0
      const kick = jolt + (!view.options.steadyCamera && shakeAge < .30 ? .28 * Math.exp(-shakeAge * 12) * Math.sin(shakeAge * 54) : 0)
      const t = Transform.getMutable(followCamera)
      t.position = Vector3.add(cameraPosition, Vector3.create(kick * .63, -kick * .74, 0))
      let look = cameraFocus
      let fov = 66 + 11 * sweepBlend + 6 * baitBlend * (1 - sweepBlend)
      if (!view.options.steadyCamera && shotProgress !== undefined && counter?.reflector) {
        const glass = counter.reflector
        const eye = counter.from
        const dx = eye.x - glass.x
        const dz = eye.z - glass.z
        const span = Math.max(1, Math.hypot(dx, dz))
        const middle = Vector3.lerp(glass, eye, .48)
        if (reboundSide === undefined) {
          const inward = (middle.x - 24) * dz - (middle.z - 24) * dx > 0 ? -1 : 1
          reboundSide = Math.abs(dx) > span * .22 ? Math.sign(dx) : inward
        }
        const side = reboundSide
        const arm = 11 + span * .31
        const composition = Vector3.create(Math.max(3.5, Math.min(44.5, middle.x + dz / span * arm * side - dx / span * 4)),
          Math.min(24.5, middle.y + 3.8 + span * .16),
          Math.max(3.5, Math.min(43.5, middle.z - dx / span * arm * side - dz / span * 4)))
        const settle = ease(shotProgress / .23) * (1 - ease((shotProgress - .79) / .21))
        const impact = ease((shotProgress - .48) / .38)
        t.position = Vector3.lerp(t.position, composition, settle)
        look = Vector3.lerp(look, Vector3.lerp(glass, eye, .47 + impact * .17), settle)
        fov += (58 - fov) * settle
      } else reboundSide = undefined
      t.rotation = Quaternion.fromLookAt(t.position, look)
      if (Math.abs(VirtualCamera.get(followCamera).fov! - fov) > .18) VirtualCamera.getMutable(followCamera).fov = fov
    }

    const sceneTime = (now / 1000) % 4096
    const dashAge = (now - link.now(dash?.at ?? -Infinity)) / 1000
    drawPistol(pistol, aim, charge, (now - link.now(lastShot)) / 1000, lastPower, sceneTime, view.options.softFlashes)
    drawDash(playing ? dash?.from : undefined, position, dashAge)
    drawJumpMarker(playing && frame.laserSweep && link.lives > 0 && position &&
      supportHeight(match, position.x, position.z, now) !== undefined ? position : undefined)

    if (frame.phase !== previousPhase && playing) {
      if (match) playtest?.phases.push(Math.round((now - match.startedAt) / 100) / 10)
      if (previousPhase > 0 && frame.transition) {
        shake(local, frame.phase >= 4 ? .42 : .19)
      }
      previousPhase = frame.phase
      if (DEBUG) console.log(`[Cannonfall] phase ${frame.phase}`)
    }
    if (frame.stage !== previousStage) {
      previousStage = frame.stage
      if (playing && frame.phase > 1 && frame.stage === 'exposed') {
        if (match) playtest?.windows.push(Math.round((now - match.startedAt) / 100) / 10)
        if (DEBUG) console.log(`[Cannonfall] core em curto · refletor=${frame.plate.id}`)
      }
    }
    if (playing && !link.state?.result && !menuAfterResult) {
      for (const press of frame.presses) {
        const key = 'press-' + press.slot + '-' + press.id + '-' + press.stage
        if (!announced.has(key)) {
          announced.add(key)
          if (press.stage === 'warning') spatial('press-arming', { x: press.support.x, y: FLOOR + 1, z: press.support.z }, .79)
          if (press.stage === 'impact') {
            spatial('press-impact', { x: press.support.x, y: FLOOR + .3, z: press.support.z }, .80)
            const proximity = position ? distance(position, press.support) : 20
            if (proximity < 11) {
              shake(local, .32 + .26 * (1 - proximity / 11))
            }
          }
          if (DEBUG) console.log('[Cannonfall] press ' + press.stage)
        }
      }
      if (roof && roof.age < 0 && roof.progress >= WALL_LUNGE_START && !announced.has('investida-' + roof.id)) {
        announced.add('investida-' + roof.id)
        spatial('sentinel-charge', frame.boss, .91)
      }
      if (roof && roof.age >= 0 && !announced.has('ceiling-' + roof.id)) {
        announced.add('ceiling-' + roof.id)
        spatial('wall-rupture', roof.contact, .91)
        sound(shieldCue, 'ceiling-fracture', .78)
        shake(local, .85)
        if (DEBUG) console.log('[Cannonfall] foundry rachou · lote=' + roof.id)
      }
      for (const glass of frame.glass) {
        const key = 'glass-' + glass.id + '-' + glass.stage
        if (announced.has(key)) continue
        announced.add(key)
        if (glass.stage === 'falling') {
          spatial('support-lowering', glass.position, .52)
          if (DEBUG) console.log('[Cannonfall] refletor ' + glass.id + ' cai · ' +
            [glass.position.x, glass.position.y, glass.position.z].map(value => value.toFixed(2)).join(','))
        } else if (glass.stage === 'ready') {
          spatial('glass-landing', glass.position, .86)
        } else if (glass.stage === 'broken') {
          spatial('glass-shatter', glass.position, .92)
          if (DEBUG) console.log('[Cannonfall] press broke reflector ' + glass.id)
        }
      }
      if (counter && playing) {
        const key = 'orb-' + counter.id + '-' + counter.stage
        if (!announced.has(key)) {
          announced.add(key)
          if (counter.stage === 'charging') {
            const clip = finale ? 'superbeam-charge' : frame.teachingGlass !== undefined ? 'initial-beam-charge' : 'beam-charge'
            sound(orbCue, clip, .63)
          }
          if (counter.stage === 'tracking') {
            sound(orbCue, 'beam-ignition', finale ? .73 : .61)
            shake(local, finale ? .33 : .17)
          }
          if (counter.stage === 'rebound') {
            if (counter.age < .28) spatial('glass-rebound', counter.to, .84)
            if (counter.age < travel) sound(returnCue, cinematic ? 'long-beam-return' : 'beam-return', .76, counter.to)
          }
          if (DEBUG) console.log('[Cannonfall] orb ' + counter.stage + ' · ciclo=' + counter.id)
        }
      }
      if (counter?.stage === 'rebound') {
        if (counter.age < travel && travel > 0) {
          Transform.getMutable(returnCue).position = Vector3.lerp(counter.to, counter.from, counter.age / travel)
        } else {
          const impact = 'rebound-impact-' + counter.id
          if (!announced.has(impact)) {
            announced.add(impact)
            if (counter.age - travel < .25) {
              spatial('rebound-impact', counter.from, .62)
              shake(local, .43)
            }
          }
        }
      }
      if (frame.plate.open && openAge >= 0 && openAge < .42 && exposure) {
        const key = `core-open-${exposure.openedAt}`
        if (!announced.has(key)) {
          announced.add(key)
          sound(coreOpenCue, 'core-open', .77)
        }
      }
      if (frame.plate.open && frame.plate.closing && exposure) {
        const key = `shield-return-${exposure.openedAt}`
        if (!announced.has(key)) {
          announced.add(key)
          audio(shieldCue, 'shield-return', .55)
        }
      }
      for (const drone of frame.drones) {
        if (drone.deadAt !== undefined || drone.retreatAt !== undefined || drone.strikeAt === undefined ||
          now >= drone.strikeAt || announced.has(`drone-windup-${drone.id}-${drone.strikeAt}`)) continue
        announced.add(`drone-windup-${drone.id}-${drone.strikeAt}`)
        spatial('drone-windup', drone, .56)
      }
      for (const attack of frame.hazards) {
        if (attack.kind === 'laser') {
          const wave = attack.id.slice(0, attack.id.lastIndexOf('-'))
          if (announced.has(wave)) continue
          announced.add(wave)
          if (now - attack.at < 450) {
            const ray = Vector3.subtract(attack.to, attack.from)
            const along = position ? Math.max(0, Math.min(1, Vector3.dot(Vector3.subtract(position, attack.from), ray) /
              Math.max(.01, Vector3.lengthSquared(ray)))) : .5
            spatial('floor-sweep', Vector3.lerp(attack.from, attack.to, along), .66)
          }
          if (DEBUG) console.log(`[Cannonfall] varredura ${wave}`)
          continue
        }
        const label = attack.warning ? `warning-${attack.id}` : `impacto-${attack.id}`
        if (announced.has(label)) continue
        announced.add(label)
        if (attack.warning) audio(attackCue, 'warning', .31)
        else if (now - attack.at < 450) audio(attackCue, 'collapse', .42)
        if (DEBUG) console.log(`[Cannonfall] ${attack.warning ? 'warning' : 'impacto'} ${attack.kind} ${attack.id}`)
      }
      for (const drop of frame.collapse) {
        if (now < drop.warnAt) continue
        const tile = TILES[drop.tile]
        const target = { x: tile.x, y: FLOOR + .9, z: tile.z }
        const label = 'piso-' + drop.tile
        if (now < drop.at && !announced.has(label + '-warning')) {
          announced.add(label + '-warning')
          if (now - drop.warnAt < 330) spatial('support-lowering', target, .72)
        }
        if (now < drop.at && position && distance(position, target) < tile.width * .64 &&
          !announced.has(label + '-perto')) {
          announced.add(label + '-perto')
          sound(localCue, 'floor-warning', .55)
        }
        if (now < drop.at || announced.has(label)) continue
        announced.add(label)
        if (now - drop.at < 300) {
          spatial('support-impact', target, .91)
          const proximity = position ? Math.max(0, 1 - distance(position, target) / 17) : 0
          if (proximity > .35) shake(local, proximity * .42)
        }
        if (DEBUG) console.log('[Cannonfall] piso ' + drop.tile + ' caiu')
      }
      for (const shot of frame.shots) {
        if (shot.id <= observedShot || !shot.settled || now - shot.at < 260) continue
        observedShot = shot.id
        if (now - shot.at > 1000) continue
        if (shot.kind === 'drone') {
          if (shot.damage === 6) sound(impactCue, 'rebound-impact', .78)
          else audio(impactCue, 'hit-confirm', .56)
        }
        if (shot.kind === 'shield') sound(impactCue, shot.damage === 6 ? 'rebound-impact' : 'shield-block', shot.damage === 6 ? .81 : .71)
        if (DEBUG) console.log(`[Cannonfall] shot ${shot.kind} · power=${shot.damage} · core=${match?.health ?? MAX_HEALTH}`)
      }
    }
    if (match?.result && match.id === link.state?.id && match.result !== observedOutcome) {
      observedOutcome = match.result
      for (const cue of [attackCue, impactCue, localCue, weaponCue, chargeCue, damageCue, shieldCue, coreOpenCue,
        roundCue, orbCue, ...fieldAudio]) {
        if (!AudioSource.has(cue)) continue
        const source = AudioSource.getMutable(cue)
        source.playing = false
        source.volume = 0
      }
      const x = Math.max(4, frame.boss.x - 8)
      const camera = Transform.getMutable(resultCamera)
      camera.position = Vector3.create(x, 25.8, 3.5)
      camera.rotation = Quaternion.fromLookAt(camera.position, Vector3.create(x + 1.5, 16.2, frame.boss.z))
      VirtualCamera.getMutable(resultCamera).fov = 60
      const age = frame.resultAge ?? 0
      if (match.result === 'won' && age < FILM_CUE_SECONDS.won) audio(outcomeCue, 'victory', .58, age)
      if (match.result === 'lost' && age < FILM_CUE_SECONDS.lost) sound(outcomeCue, 'city-fall', .58, undefined, age)
      if (match.result === 'won' && !view.judgeRound) {
        const wasUnlocked = link.hardUnlocked
        link.recordVictory()
        view.unlockedThisRound = !wasUnlocked && link.hardUnlocked
        if (hardOutro && localAvatarId && roster.includes(localAvatarId)) {
          view.unlockedRewardThisRound = !progress.hardReward
          progress.hardReward = true
          view.hardReward = true
        }
      }
      if (!view.judgeRound) {
        view.completedRound = true
        refreshProfileCode()
      }
      if (DEBUG) console.log(`[Cannonfall] result ${match.result} · core=${match.health}`)
      if (DEBUG && playtest) console.log('[Cannonfall] test ' + JSON.stringify({
        mode: link.mode, difficulty: match.difficulty, phases_s: playtest.phases,
        firstRebound_s: match.firstReboundAt === undefined ? null :
          Math.round((match.firstReboundAt - match.startedAt) / 100) / 10,
        windows_s: playtest.windows, localDamage: playtest.hits,
      }))
    }
    const calm = view.options.steadyCamera
    const filmOptions = { steady: calm, softFlashes: view.options.softFlashes }
    const followShot = { position: cameraPosition, focus: cameraFocus, fov: VirtualCamera.get(followCamera).fov ?? 66 }
    if (openingAge !== undefined) applyFilmShot(openingCamera, openingShot(openingAge, position ?? SPAWN, frame.boss, followShot, calm))
    const knockoutAge = knockout ? Math.max((local - knockout.at) / 1000, skippedOutroAt === undefined ? 0 : KNOCKOUT_CINEMATIC) :
      undefined
    const deathBeat = knockoutAge !== undefined && knockoutAge < KNOCKOUT_CINEMATIC
    if (knockout && deathBeat) {
      const t = knockoutAge / KNOCKOUT_CINEMATIC
      const eased = t * t * (3 - 2 * t)
      const orbit = Vector3.rotate(knockout.cameraRay, Quaternion.fromEulerDegrees(0, 12 + eased * 30, 0))
      const center = Vector3.add(knockout.point, Vector3.create(0, knockout.fall ? .48 - eased : .91 - eased * .20, 0))
      const space = Vector3.add(center, Vector3.scale(orbit, 5.15 - eased * .76))
      const camera = Transform.getMutable(knockoutCamera)
      camera.position = Vector3.create(Math.max(.24, Math.min(47.76, space.x)),
        space.y + 1.60 - eased * .32, Math.max(.24, Math.min(47.76, space.z)))
      camera.rotation = Quaternion.fromLookAt(camera.position, center)
      const fov = 51 - eased * 5
      if (Math.abs(VirtualCamera.get(knockoutCamera).fov! - fov) > .12) VirtualCamera.getMutable(knockoutCamera).fov = fov
    }
    hideEliminated(!stagingCelebration && knockout && knockoutAge !== undefined && knockoutAge >= DISSOLVE_START ?
      position : undefined, local)
    drawKnockout(knockout, knockoutAge)
    const victory = match?.result === 'won' && !menuAfterResult
    const defeat = match?.result === 'lost' && !menuAfterResult
    if (victory) applyFilmShot(resultCamera, victoryShot(outcomeAge, position ?? SPAWN, frame.boss, filmOptions, celebrating))
    if (defeat) applyFilmShot(resultCamera, defeatShot(outcomeAge, frame.boss, followShot, frame.timeLeft === 0, filmOptions))
    const wardrobeOutfit = view.wardrobeOpen ?
      (view.options.suit ? view.wardrobePreview ?? progress.outfit : 'avatar') : undefined
    if (view.wardrobeOpen) {
      const size = UiCanvasInformation.getOrNull(engine.RootEntity)
      applyFilmShot(wardrobeCamera, wardrobeShot(!!size && (size.width < 640 || size.width < size.height * 1.23)))
    }
    world.showWardrobe(wardrobeOutfit, wardrobeAngle, delta)
    const nextCamera = wardrobeOutfit !== undefined ? wardrobeCamera : defeat && deathBeat && !calm ? knockoutCamera :
      defeat || victory ? resultCamera : opening ? openingCamera : !calm && deathBeat ? knockoutCamera : followCamera
    if (nextCamera !== activeCamera) {
      activeCamera = nextCamera
      MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: activeCamera })
    }
    lockMovement(menuModal || !playing || dropped || recoveringFall || cinematic || autoDemo || link.lives === 0,
      playing)
    setTouchControls(playing && !dropped && !recoveringFall && !cinematic && !menuModal && !autoDemo && link.lives > 0)

    const avatarVisible = playing && !deathBeat && link.lives > 0
    drawRig(view.options.suit, progress.outfit)
    drawPlayerHealth(link.lives, link.maxLives, undefined, avatarVisible)
    drawAvatarPowers(avatarVisible ? position : undefined, avatar?.rotation ?? Quaternion.Identity(),
      Math.min(1, dashAge * 1000 / DASH_COOLDOWN), dashAge, link.barrageProgress(local),
      (now - link.now(barrageUsedAt)) / 1000, barrageDeniedUntil > local, sceneTime)
    drawTeammateHealth.forEach((draw, index) => {
      const teammate = teammates[index]
      draw(playing ? teammate?.lives ?? 0 : 0, link.maxLives, teammate?.id)
    })
    const sceneCamera = Transform.get(activeCamera).position
    // A solo knockout can hold the impact pose while the result timer keeps running.
    if (knockout && deathBeat && link.mode === 'solo') {
      const attackVisibility = 1 - Math.max(0, Math.min(1, (knockoutAge - DISSOLVE_START) / .43))
      view.setChangeFade = world.draw(knockout.snapshot, knockout.snapshot.at + knockoutAge * 155, attackVisibility, undefined,
        { ...view.options, cameraPosition: sceneCamera, playerFeet: position })
    } else {
      view.setChangeFade = world.draw(frame, now, 1, beamTarget?.position ?? position, {
        ...view.options, clockRate: sceneRate, hideOutro: menuAfterResult, bossStaggered, cameraPosition: sceneCamera, playerFeet: position,
        celebration: celebrationAge === undefined ? undefined : { looks: roster.map(id => celebrationLooks.get(id)), age: celebrationAge, seed: match?.seed ?? 0 },
        cover: cover && coverPulse > 0 ? { paneId: cover.paneId, pulse: coverPulse } : undefined,
      })
    }
    view.status = menuAfterResult ? 'ready' : link.waiting && !active ? 'waiting' : match?.result ?? (opening ? 'opening' : active ? 'running' : 'ready')
    view.hardUnlocked = link.hardUnlocked
    view.health = match?.health ?? MAX_HEALTH
    view.maxHealth = match?.maxHealth ?? MAX_HEALTH
    view.phase = frame.phase
    view.teamCount = link.teamCount
    view.clock = timer(frame.timeLeft)
    view.elapsed = timer(MATCH_DURATION - frame.timeLeft)
    // A start button can replace the match after this tick sampled its result.
    if (view.judgeRound && resultReady && !menuAfterResult && match?.id === link.state?.id) reviewClock.finish(wall)
    view.judgeClock = view.judgeRound ? timer(JUDGE_LIMIT - reviewClock.elapsed(wall)) : undefined
    view.endedAge = frame.resultAge ?? 0
    view.completedDifficulty = match?.result ? match.difficulty : undefined
    view.knockoutAge = knockoutAge
    view.spectating = !!spectateTarget && !match?.result && knockoutAge !== undefined && !deathBeat
    view.opening = openingAge
    view.openingCutFade = opening && match?.openingCut ? filmProgress(now, match.openingCut.at, match.startedAt - 110) : 0
    const nearWarning = playing && position && link.lives > 0 ? position : undefined
    const pressNearby = nearWarning && frame.presses.some(press => press.stage === 'warning' && nearbyPress(press, nearWarning))
    const collapseNearby = nearWarning && frame.collapse.some(drop => {
      const tile = TILES[drop.tile]
      return now >= drop.warnAt && now < drop.at && Math.abs(nearWarning.x - tile.x) < tile.width * .56 &&
        Math.abs(nearWarning.z - tile.z) < tile.width * .56
    })
    const guardNearby = nearWarning && frame.drones.some(guard => guard.deadAt === undefined && guard.retreatAt === undefined &&
      guard.strikeAt !== undefined && now >= guard.strikeAt - DRONE_WINDUP && now < guard.strikeAt &&
      Math.hypot(guard.x - nearWarning.x, guard.z - nearWarning.z) < DRONE_STRIKE_RADIUS + .6)
    view.choreography = !playing ? undefined :
      pressNearby ? 'Move clear of the press shadow.' :
      collapseNearby ? 'Leave the marked platform.' :
      guardNearby ? 'Move outside the guard’s pulse ring.' :
      jumpLesson ? (isMobile() ? 'TAP JUMP · CLEAR THE FLOOR SWEEP' : 'SPACE · JUMP OVER THE FLOOR SWEEP') : undefined
    view.finale = finale
    view.damage = (local - hitAt) / 1000
    view.open = frame.plate.open
    view.bossStaggered = bossStaggered
    view.hasReflector = frame.glass.some(paneProvidesCover)
    view.beamCovered = !!(playing && position && counter?.target === link.localActorId && hasBeamCover(frame, position))
    view.blocked = frame.shots.some(shot => shot.kind === 'shield' && shot.settled &&
      now - shot.at < (shot.damage === 6 ? BARRAGE_TRAVEL + 330 : 580))
    view.counter = frame.counter
    view.reboundCinematic = shotProgress
    const camera = Transform.getOrNull(engine.CameraEntity)
    const canvas = UiCanvasInformation.getOrNull(engine.RootEntity)
    view.warnings = view.options.directionalWarnings && playing && !cinematic && link.lives > 0 && camera && position ?
      edgeWarnings(frame, position, { position: camera.position, rotation: camera.rotation,
        fov: VirtualCamera.get(activeCamera).fov ?? 66, aspect: canvas?.height ? canvas.width / canvas.height : 16 / 9 }) : []
    if (playing && !cinematic && position && link.lives > 0 && local - lastPressAlert >= 560) {
      const nearby = frame.presses.flatMap(press => nearbyPress(press, position) ?? [])
        .filter(press => !announced.has('alert-' + press.id))
      const directional = view.warnings.find(entry => entry.kind === 'press' && nearby.some(press => press.id === entry.id))
      const press = directional ?? nearby.sort((a, b) => a.priority - b.priority)[0]
      if (press) {
        // Overlapping presses form one warning. Keep the edge alert panned without the distant motor's falloff.
        nearby.forEach(press => announced.add('alert-' + press.id))
        lastPressAlert = local
        const offset = directional && camera ? Vector3.subtract(press.source, camera.position) : undefined
        const source = offset && camera ? Vector3.add(camera.position, Vector3.scale(offset,
          Math.min(1, 2.8 / Math.max(.01, Vector3.length(offset))))) : undefined
        sound(pressAlertCue, 'press-alert', source ? .76 : .53, source)
      }
    }
    if (local - lastWarningSound >= 520) {
      const warning = view.warnings.find(entry => entry.kind === 'laser' && !announced.has('direction-' + entry.id))
      if (warning) {
        announced.add('direction-' + warning.id)
        lastWarningSound = local
        sound(warningCue, 'laser-alert', .88, warning.source)
      }
    }
    view.counterRole = link.mode === 'team' && beamTarget ?
      beamTarget.id === link.localActorId ? 'bait' : 'support' : undefined
    view.transition = frame.transition?.progress
    view.coreClosing = !!frame.plate.closing
    if (match?.result) {
      view.defeat = outcome === 'lost' ? defeatAdvice(frame.timeLeft === 0, fatalHit) : undefined
      view.guide = match.result === 'won' ? 'The Sentinel took the cannon down with it.' :
        frame.timeLeft === 0 ? 'The cannon reached full power and fired.' : 'With the crew down, the Sentinel diverted power to the cannon.'
    }
  })
}
