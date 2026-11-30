import { engine, entityGroup, onDispose } from './mode'
import {
  Animator, AssetLoad, AvatarAnchorPointType, AvatarAttach, AvatarBase, AvatarEquippedData, AvatarShape, Billboard, BillboardMode, ColliderLayer, Entity, GltfContainer, GltfNodeModifiers, Material, MaterialTransparencyMode, MeshCollider,
  InputAction, LightSource, MeshRenderer, Name, PlayerIdentityData, PointerEvents, PointerEventType, TextureWrapMode, Transform,
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { getPlayer } from '@dcl/sdk/players'
import {
  BOSS_SHIELD_RADIUS, BOSS_TARGET_RADIUS, BOUNDS, BARRAGE_TRAVEL, CHARGED_SHOT, DISSOLVE_START, type Collapse, DRONE_TARGET_RADIUS, FLOOR, MAX_BLASTS, MAX_GUARD_MODELS, MAX_LASERS, MAX_PLAYERS, PARTIAL_SHOT,
  CANNON_IMPACT, CANNON_RECEIVER, CINEMATIC_SET_LEAD, COLONY_GROUND, DEFEAT_TIMING, DRONE_ENTRY, DRONE_STRIKE_RADIUS, DRONE_WINDUP, GUARD_AIM_HEIGHT,
  OPENING_TIMING, SHOT_TRAVEL, SPAWN, TILES, VICTORY_TIMING,
  type Damage, type Frame, type GlassCover, type GlassView, type Hazard, type Vec,
} from './encounter'
import { cannonStage } from './presentation'
import { sentinelAssets, sentinelPose, sentinelRig } from './sentinel'
import { BOARDING_HATCH, celebrationBeat, HARD_CELEBRATION_START, HARD_VICTORY_END, hardCelebrationSlot, openingBoarding, openingWarship, victoryFlyby, WARSHIP_SCALE } from './film'
import { MERIDIAN_ROADS, meridianCar, meridianFerry, meridianShockRadius, VEHICLE_BOUNDS, type MeridianShot } from './meridian-traffic'

import {
  BEAM_GRACE, BEAM_RETURN, GLASS_HALF_HEIGHT, GLASS_HALF_THICKNESS, GLASS_HALF_WIDTH, MAX_PRESSES, PRESS, PRESS_RAIL_Y, WALL_LUNGE_START, pressBottom, pressCanSeatCollider,
} from './route'

type RGB = readonly [number, number, number]
const ink: RGB = [.054, .083, .14]
const slate: RGB = [.18, .26, .35]
const steel: RGB = [.38, .51, .62]
const cyan: RGB = [.19, .83, 1]
const gold: RGB = [1, .66, .28]
const amber: RGB = [1, .49, .17]
const red: RGB = [1, .19, .145]
const finaleRed: RGB = [1, .105, .095]
const violet: RGB = [.69, .46, 1]
const white: RGB = [.91, .99, 1]
const phaseGlow: readonly RGB[] = [cyan, violet, [.39, 1, .53], [1, .40, .22], red]
const ZERO = Vector3.Zero()
const ONE = Vector3.One()
const IDENTITY = Quaternion.Identity()
const Y = FLOOR
const CENTER = (BOUNDS.min + BOUNDS.max) / 2
const TAU = Math.PI * 2
const saturate = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (v: number) => {
  const t = saturate(v)
  return t * t * (3 - 2 * t)
}

function point(x: number, y: number, z: number) { return Vector3.create(x, y, z) }

function tint(id: Entity, rgb: RGB, glow = 0, alpha = 1) {
  Material.setPbrMaterial(id, {
    albedoColor: Color4.create(...rgb, alpha), emissiveColor: Color3.create(...rgb),
    emissiveIntensity: glow, metallic: .19, roughness: .48, castShadows: alpha === 1 && glow === 0,
    transparencyMode: alpha === 1 ? MaterialTransparencyMode.MTM_OPAQUE : MaterialTransparencyMode.MTM_ALPHA_BLEND,
  })
}

function group(position: Vec = ZERO, parent?: Entity, name?: string) {
  const id = engine.addEntity()
  if (name) Name.create(id, { value: name })
  Transform.create(id, { position, parent })
  return id
}

function model(asset: string, position: Vec = ZERO, parent?: Entity, name?: string) {
  const id = group(position, parent, name)
  GltfContainer.create(id, { src: `assets/${asset}.glb`, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
  return id
}

function box(position: Vec, size: Vec, rgb: RGB, parent?: Entity, glow = 0, alpha = 1) {
  const id = group(position, parent)
  Transform.getMutable(id).scale = size
  MeshRenderer.setBox(id)
  tint(id, rgb, glow, alpha)
  return id
}

function cylinder(position: Vec, size: Vec, rgb: RGB, parent?: Entity, glow = 0, alpha = 1) {
  const id = group(position, parent)
  Transform.getMutable(id).scale = size
  MeshRenderer.setCylinder(id)
  tint(id, rgb, glow, alpha)
  return id
}

function sphere(position: Vec, size: Vec, rgb: RGB, parent?: Entity, glow = 0, alpha = 1) {
  const id = group(position, parent)
  Transform.getMutable(id).scale = size
  MeshRenderer.setSphere(id)
  tint(id, rgb, glow, alpha)
  return id
}

function light(position: Vec, rgb: RGB, intensity: number, range: number) {
  const id = group(position)
  LightSource.create(id, {
    active: intensity > 0, color: Color3.create(...rgb), intensity, range, shadow: false, type: { $case: 'point', point: {} },
  })
  return id
}

function colorGlow(id: Entity, texture: string, rgb: RGB, opacity: number, emission: number) {
  const map = Material.Texture.Common({ src: `assets/${texture}.png` })
  Material.setPbrMaterial(id, {
    texture: map, emissiveTexture: map, albedoColor: Color4.create(...rgb, opacity), emissiveColor: Color3.create(...rgb),
    emissiveIntensity: emission, roughness: 1, metallic: 0, castShadows: false,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
  })
}

function glowPlane(texture: string, rgb: RGB, opacity: number, emission: number) {
  const id = group()
  MeshRenderer.setPlane(id)
  colorGlow(id, texture, rgb, opacity, emission)
  setScale(id, 0)
  return id
}

const horizontalPlane = Quaternion.fromEulerDegrees(90, 0, 0)

function segment(id: Entity, from: Vec, to: Vec, width: number, height = width) {
  const t = Transform.getMutable(id)
  const span = Vector3.distance(from, to)
  if (span < .0001) { t.scale = ZERO; return }
  t.position = Vector3.lerp(from, to, .5)
  t.rotation = Quaternion.fromLookAt(from, to)
  t.scale = point(width, height, span)
}

function setScale(id: Entity, value: number) {
  const scale = Transform.get(id).scale
  if (scale.x !== value || scale.y !== value || scale.z !== value) Transform.getMutable(id).scale = point(value, value, value)
}

export function buildJumpMarker() {
  const marker = group(ZERO, undefined, 'Jump marker')
  const size = 8
  const marks = Array.from({ length: size }, (_, i) => {
    const angle = i * TAU / size
    const dash = box(point(Math.sin(angle) * .82, 0, Math.cos(angle) * .82), point(.29, .024, .047),
      white, marker, 1.05)
    Transform.getMutable(dash).rotation = Quaternion.fromEulerDegrees(0, angle * 180 / Math.PI, 0)
    return dash
  })
  const trail = box(ZERO, ZERO, cyan, undefined, .8, .32)
  let raised = false
  return (avatar?: Vec) => {
    if (!avatar) {
      setScale(marker, 0)
      setScale(trail, 0)
      return
    }
    const height = Math.max(0, avatar.y - Y - .13)
    if ((height > .24) !== raised) {
      raised = !raised
      marks.forEach(mark => tint(mark, raised ? cyan : white, raised ? 1.65 : .85))
    }
    const guide = Transform.getMutable(marker)
    guide.position = point(avatar.x, Y + .212, avatar.z)
    guide.scale = point(1 + height * .23, 1, 1 + height * .23)
    const stem = Transform.getMutable(trail)
    stem.position = point(avatar.x, Y + .19 + height * .48, avatar.z)
    stem.scale = height > .24 ? point(.085, height * .84, .085) : ZERO
  }
}

// Park disabled boxes above the arena. Keeping the component registered avoids
// collider removal and re-registration while a different cinematic set loads.
const parkedCollider = point(24, 70, 24)
function collisionBox(size: Vec, name?: string, position = parkedCollider) {
  const collider = group(position, undefined, name)
  Transform.getMutable(collider).scale = size
  MeshCollider.setBox(collider, ColliderLayer.CL_PHYSICS)
  return collider
}

function placeCollider(entity: Entity, position = parkedCollider) {
  const current = Transform.get(entity).position
  if (current.x !== position.x || current.y !== position.y || current.z !== position.z)
    Transform.getMutable(entity).position = position
}

function pointerTarget(parent: Entity, radius: number) {
  const target = group(ZERO, parent, 'Weapon reticle')
  MeshCollider.setSphere(target, ColliderLayer.CL_POINTER)
  setScale(target, radius * 2)
  PointerEvents.create(target, { pointerEvents: [PointerEventType.PET_DOWN, PointerEventType.PET_UP].map(eventType => ({
    eventType, eventInfo: {
      button: InputAction.IA_POINTER, maxDistance: 90, showFeedback: false, showHighlight: false,
    },
  })) })
  return target
}

export function pulseMuzzle(position: Vec, aim: Vec) {
  const rotation = Quaternion.fromLookAt(ZERO, aim)
  return Vector3.add(position, Vector3.rotate(point(0, .035, .39), rotation))
}

export function buildPistol() {
  const gun = group(ZERO, undefined, 'Pulse drone')
  const shell = group(ZERO, gun, 'Pulse drone chassis')
  cylinder(point(0, -.082, 0), point(.56, .080, .56), ink, shell)
  const hull = cylinder(point(0, -.012, 0), point(.74, .118, .74), steel, shell)
  cylinder(point(0, .058, 0), point(.66, .061, .66), slate, shell)
  cylinder(point(0, .096, 0), point(.41, .022, .41), ink, shell)
  cylinder(point(0, .111, 0), point(.22, .026, .22), cyan, shell, 1.7)

  const lights = Array.from({ length: 10 }, (_, i) => {
    const angle = i / 10 * TAU
    const orientation = Quaternion.fromEulerDegrees(0, angle * 180 / Math.PI, 0)
    const panel = box(point(Math.sin(angle) * .339, -.013, Math.cos(angle) * .339),
      point(.154, .088, .052), ink, shell)
    const led = box(point(Math.sin(angle) * .367, -.009, Math.cos(angle) * .367),
      point(.097, .034, .019), cyan, shell, 2.0)
    Transform.getMutable(panel).rotation = orientation
    Transform.getMutable(led).rotation = orientation
    return led
  })
  const upperHalo = group(point(0, .159, 0), shell)
  const upperArc = glowPlane('foundry/alignment', cyan, .88, 1.65)
  const arc = Transform.getMutable(upperArc)
  arc.parent = upperHalo
  arc.rotation = horizontalPlane
  arc.scale = point(1.20, 1.20, 1)
  const lift = glowPlane('halo-radial', cyan, .62, 1.07)
  const liftTransform = Transform.getMutable(lift)
  liftTransform.parent = shell
  liftTransform.rotation = horizontalPlane
  liftTransform.position = point(0, -.146, 0)
  const emitter = sphere(point(0, .035, .375), point(.115, .115, .115), cyan, gun, 2.35)
  const flash = glowPlane('halo-radial', cyan, .91, 1.68)
  Billboard.create(flash)
  const chargeAura = glowPlane('halo-radial', cyan, .60, 1.35)
  Billboard.create(chargeAura)
  const chargeRing = glowPlane('foundry/alignment', cyan, .91, 1.73)
  const ring = Transform.getMutable(chargeRing)
  ring.parent = shell
  ring.rotation = horizontalPlane
  const motes = Array.from({ length: 5 }, (_, i) => box(ZERO, ZERO, i % 2 ? cyan : white, undefined, 1.7))
  let previousCharge = -1
  let visible = false
  setScale(gun, 0)
  setScale(flash, 0)

  return (position: Vec | undefined, direction: Vec, charge: number, shotAge: number, power: Damage, time: number, softFlashes: boolean) => {
    if (!position) {
      if (visible) [gun, flash, chargeAura, ...motes].forEach(entity => setScale(entity, 0))
      visible = false
      return
    }
    visible = true
    const recoil = Math.max(0, 1 - shotAge * 8) ** 2 * (.065 + power * .033)
    const tr = Transform.getMutable(gun)
    tr.position = Vector3.subtract(position, Vector3.scale(direction, recoil))
    tr.rotation = Quaternion.fromLookAt(ZERO, direction)
    tr.scale = ONE
    const chassis = Transform.getMutable(shell)
    const pitch = Math.asin(Math.max(-1, Math.min(1, direction.y))) * 180 / Math.PI
    chassis.rotation = Quaternion.fromEulerDegrees(pitch * .78, 0, Math.sin(time * 5.5) * 5)
    Transform.getMutable(upperHalo).rotation = Quaternion.fromEulerDegrees(0, time * (34 + charge * 46), 0)
    const halo = 1.04 + charge * .29 + .045 * Math.sin(time * 7)
    arc.scale = point(halo, halo, 1)
    const hoverLight = .50 + .05 * Math.sin(time * 9)
    liftTransform.scale = point(hoverLight, hoverLight, 1)
    const stage = charge >= 1 ? 3 : charge >= PARTIAL_SHOT / CHARGED_SHOT ? 2 : charge > 0 ? 1 : 0
    if (previousCharge !== stage) {
      previousCharge = stage
      const hue = stage === 3 ? gold : cyan
      colorGlow(upperArc, 'foundry/alignment', hue, .88, 1.65)
      colorGlow(flash, 'halo-radial', hue, .91, 1.68)
      colorGlow(chargeAura, 'halo-radial', hue, .62, 1.34)
      colorGlow(chargeRing, 'foundry/alignment', hue, .90, 1.73)
      tint(hull, stage === 0 ? steel : hue, stage === 0 ? 0 : .32 + stage * .27)
      tint(emitter, hue, 2.35)
      lights.forEach((led, index) => tint(led, hue, 1.4 + (index < stage * 3 ? 2.4 : 0)))
    }
    const bloom = Math.max(0, 1 - shotAge * 6.8)
    setScale(emitter, .11 + charge * .105 + bloom * .17)
    const muzzle = pulseMuzzle(tr.position, direction)
    const glint = Transform.getMutable(flash)
    glint.position = muzzle
    const radius = charge * .56 + bloom * (.4 + power * .16)
    glint.scale = point(radius, radius, 1)
    const aura = Transform.getMutable(chargeAura)
    aura.position = tr.position
    const pulse = softFlashes ? 1 : .90 + .10 * Math.sin(time * 11)
    const envelope = smooth(charge * 1.7) * (1.04 + charge * .54) * pulse + bloom * .28
    aura.scale = point(envelope, envelope * .83, 1)
    ring.position = point(0, -.19 + (.5 + .5 * Math.sin(time * 5.2)) * .40 * charge, 0)
    ring.scale = charge > .09 ? point(.82 + charge * .52, .82 + charge * .52, 1) : ZERO
    motes.forEach((entity, i) => {
      const phase = (time * 1.5 + i * .2) % 1
      const angle = i * TAU / motes.length + time * 4
      const distance = (.62 - phase * .37) * charge
      const t = Transform.getMutable(entity)
      t.position = Vector3.add(tr.position, point(Math.cos(angle) * distance,
        (phase - .5) * .68, Math.sin(angle) * distance))
      t.scale = charge > .18 ? point(.042, .042, .10) : ZERO
    })
  }
}

export function buildHealth(count: number) {
  const row = group(ZERO, undefined, 'Avatar life hearts')
  Billboard.create(row)
  setScale(row, 0)
  const hearts = Array.from({ length: count }, () => {
    const heart = glowPlane('foundry/health-heart', red, .96, .82)
    Transform.getMutable(heart).parent = row
    return heart
  })
  let previousLives = 0
  let previousMaximum = 0
  return (lives: number, maximum: number, avatarId?: string, visible = !!avatarId) => {
    const position = lives > 0 && visible ?
      avatarId ? getPlayer({ userId: avatarId })?.position : Transform.getOrNull(engine.PlayerEntity)?.position : undefined
    const top = Transform.getMutable(row)
    if (!position) {
      top.scale = ZERO
      return
    }
    const camera = Transform.getOrNull(engine.CameraEntity)?.position
    const x = (camera?.x ?? position.x) - position.x, z = (camera?.z ?? position.z - 1) - position.z
    const distance = Math.max(1, Math.hypot(x, z))
    // Keep the row clear of the boots and independent of foot animations.
    top.position = point(position.x + x / distance * .67, position.y + .32, position.z + z / distance * .67)
    top.scale = ONE
    if (lives === previousLives && maximum === previousMaximum) return
    hearts.forEach((heart, i) => {
      const tr = Transform.getMutable(heart)
      tr.position = point((i - (maximum - 1) / 2) * .295, 0, 0)
      tr.scale = i < maximum ? point(.28, .28, 1) : ZERO
      const filled = i < lives
      colorGlow(heart, 'foundry/health-heart', filled ? [1, .22, .31] : [.37, .22, .26],
        filled ? .98 : .59, filled ? .85 : .21)
    })
    previousLives = lives
    previousMaximum = maximum
  }
}

export function buildAimMark() {
  const reticle = group(ZERO, undefined, 'Auto-aim target marker')
  Billboard.create(reticle)
  for (const x of [-1, 1]) for (const y of [-1, 1]) {
    box(point(x * .84, y, 0), point(.35, .075, .022), cyan, reticle, .95)
    box(point(x, y * .84, 0), point(.075, .35, .022), cyan, reticle, .95)
  }
  setScale(reticle, 0)
  return (target: Vec | undefined, eye: Vec | undefined, boss = false) => {
    const t = Transform.getMutable(reticle)
    if (!target || !eye) {
      t.scale = ZERO
      return
    }
    const towardCamera = Vector3.subtract(eye, target)
    const distance = Vector3.length(towardCamera)
    const offset = Math.min(distance * .5, boss ? 5.45 : 1.53)
    t.position = Vector3.add(target, Vector3.scale(towardCamera, offset / Math.max(distance, .001)))
    const size = boss ? 2.8 : 1.02
    t.scale = point(size, size, size)
  }
}

export type FoundryOutfit = 'default' | 'elite' | 'party'
const stockAvatar = 'urn:decentraland:off-chain:base-avatars:'

function foundryWearables(bodyShape: string, equipped: readonly string[], outfit: FoundryOutfit) {
  const body = bodyShape.toLowerCase().endsWith('basefemale') ? 'b' : 'a'
  return [...equipped.slice(0, 29),
    `assets/foundry/uniform/${outfit === 'default' ? 'foundry' : outfit}-${body}_upper_body.glb`,
    stockAvatar + (outfit === 'party' ? 'f_jeans' : 'hip_hop_joggers'),
    stockAvatar + (outfit === 'party' ? 'sport_blue_shoes' : 'sport_black_shoes')]
}

function foundryPartyHat(avatarId?: string) {
  const anchor = group()
  AvatarAttach.create(anchor, { avatarId, anchorPointId: AvatarAnchorPointType.AAPT_HEAD })
  const hat = model('foundry/celebration-party-hat', point(0, .18, .01), anchor, 'Meridian party hat')
  Transform.getMutable(hat).rotation = Quaternion.fromEulerDegrees(0, 12, -13)
  return hat
}

function foundryPauldrons(avatarId?: string) {
  return [AvatarAnchorPointType.AAPT_LEFT_ARM, AvatarAnchorPointType.AAPT_RIGHT_ARM].map(anchorPointId => {
    const anchor = group()
    AvatarAttach.create(anchor, { avatarId, anchorPointId })
    return model('foundry/vanguard-pauldron', ZERO, anchor, 'Vanguard shoulder plate')
  })
}

export function buildFoundryRig() {
  let appliedAddress: string | undefined
  let appliedBody: string | undefined
  let appliedWearables: readonly string[] | undefined
  let appliedOutfit: FoundryOutfit | undefined
  let partyHat: Entity | undefined
  let pauldrons: Entity[] | undefined

  function restoreProfile() {
    if (partyHat !== undefined) setScale(partyHat, 0)
    pauldrons?.forEach(plate => setScale(plate, 0))
    if (appliedAddress === undefined) return
    AvatarShape.deleteFrom(engine.PlayerEntity)
    appliedAddress = undefined
    appliedWearables = undefined
    appliedOutfit = undefined
  }

  onDispose(restoreProfile)
  return (enabled: boolean, outfit: FoundryOutfit = 'default') => {
    if (!enabled) {
      restoreProfile()
      return
    }
    const identity = PlayerIdentityData.getOrNull(engine.PlayerEntity)
    const profile = AvatarBase.getOrNull(engine.PlayerEntity)
    const equipped = AvatarEquippedData.getOrNull(engine.PlayerEntity)
    if (!identity || !profile || !equipped) return
    if (appliedAddress === identity.address && appliedBody === profile.bodyShapeUrn &&
      appliedWearables === equipped.wearableUrns && appliedOutfit === outfit) return
    appliedAddress = identity.address
    appliedBody = profile.bodyShapeUrn
    appliedWearables = equipped.wearableUrns
    appliedOutfit = outfit

    // Append the three outfit pieces within the 32-wearable limit. Keep the player's
    // face and hair, and use the stock skeleton corresponding to their body.
    AvatarShape.createOrReplace(engine.PlayerEntity, {
      id: identity.address,
      emotes: [],
      wearables: foundryWearables(profile.bodyShapeUrn, equipped.wearableUrns, outfit),
    })
    if (outfit === 'party') {
      partyHat ??= foundryPartyHat()
    }
    if (partyHat !== undefined) setScale(partyHat, outfit === 'party' ? 1 : 0)
    if (outfit === 'elite') pauldrons ??= foundryPauldrons()
    pauldrons?.forEach(plate => setScale(plate, outfit === 'elite' ? 1 : 0))
  }
}

export function buildAvatarPowers() {
  const feet = [AvatarAnchorPointType.AAPT_LEFT_FOOT, AvatarAnchorPointType.AAPT_RIGHT_FOOT].map(anchorPointId => {
    const foot = group()
    AvatarAttach.create(foot, { anchorPointId })
    const flare = glowPlane('halo-radial', cyan, .87, 1.8)
    Transform.getMutable(flare).parent = foot
    Billboard.create(flare)
    return flare
  })
  const relay = group(ZERO, undefined, 'Avatar power indicators')
  const cells = Array.from({ length: 3 }, () => box(ZERO, ZERO, gold, relay, 2.3))
  const launch = glowPlane('halo-radial', amber, .93, 2.5)
  Billboard.create(launch)
  const commandWave = glowPlane('foundry/alignment', gold, .93, 1.64)
  Transform.getMutable(commandWave).rotation = horizontalPlane
  let previousBarrageDenied = false
  return (position: Vec | undefined, heading: Quaternion, dash: number, dashAge: number,
    barrage: number, barrageAge: number, barrageDenied: boolean, time: number) => {
    const boot = position ? .10 + .43 * dash ** 5 + Math.max(0, 1 - dashAge * 3.3) * .84 : 0
    feet.forEach(flare => { Transform.getMutable(flare).scale = point(boot, boot, 1) })
    if (!position) {
      setScale(relay, 0)
      setScale(launch, 0)
      setScale(commandWave, 0)
      return
    }
    const body = Transform.getMutable(relay)
    body.position = Vector3.add(position, point(0, 1.19, 0))
    body.rotation = heading
    body.scale = ONE
    cells.forEach((entity, i) => {
      const angle = time * (barrage >= 1 ? 2.9 : 1.2) + i * TAU / cells.length
      const t = Transform.getMutable(entity)
      const orbit = barrage >= 1 ? .88 : .66
      t.position = point(Math.cos(angle) * orbit, .12 + Math.sin(angle * 2) * .16, Math.sin(angle) * orbit)
      t.rotation = Quaternion.fromEulerDegrees(0, angle * 180 / Math.PI, 23)
      const energy = saturate(barrage * cells.length - i)
      t.scale = point(.13 * energy, .36 * energy, .12 * energy)
    })
    if (barrageDenied !== previousBarrageDenied) {
      previousBarrageDenied = barrageDenied
      colorGlow(launch, 'halo-radial', barrageDenied ? red : amber, .93, 2.5)
    }
    const flash = barrageDenied ? .22 : Math.max(0, 1 - barrageAge * 2.4)
    const flare = Transform.getMutable(launch)
    flare.position = point(position.x, position.y + 1.98, position.z)
    flare.scale = point(flash * 2.42, flash * 1.70, 1)
    const warning = Transform.getMutable(commandWave)
    warning.position = point(position.x, position.y + .14, position.z)
    const radius = barrageAge < .48 ? (1.05 + barrageAge * 4.2) * (1 - smooth((barrageAge - .21) / .27)) : 0
    warning.scale = point(radius, radius, 1)
  }
}

const lavaY = 2.73

function flame(style: 'jet' | 'ground' | 'press') {
  const id = model(style === 'press' ? 'foundry/platen-flame' : 'foundry/volume-flame',
    ZERO, undefined, style === 'press' ? 'Press flame bed' : 'Volumetric foundry flame')
  setScale(id, 0)
  const clip = 'Burn'
  Animator.create(id, { states: [{ clip, playing: false, loop: true }] })
  let speed = 0

  function setAnimation(next: number) {
    if (next === speed) return
    speed = next
    const state = Animator.getClip(id, clip)
    state.playing = next > 0
    if (next > 0) state.speed = next
  }

  function hide() {
    setScale(id, 0)
    setAnimation(0)
  }
  return {
    hide,
    draw(base: Vec, scale: Vec, time: number, phase: number, performance = false, rate = 1) {
      if (scale.x <= .015) {
        hide()
        return
      }
      const tempo = (style === 'ground' ? .87 : 1.13) * (performance ? .76 : 1) + phase % 9 * .035
      setAnimation(tempo * (Math.round(rate * 20) / 20))
      const t = Transform.getMutable(id)
      t.position = base
      t.scale = scale
      if (style !== 'press') {
        const direction = style === 'ground' ? (phase % 3 - 1) * 16 : (phase * 51) % 360
        t.rotation = Quaternion.fromEulerDegrees(0, direction + Math.sin(time * 4 + phase) * 6, 0)
      }
    },
  }
}

function plume(opacity: number) {
  const smoke = glowPlane('foundry/smoke', [.33, .26, .22], opacity, .10)
  Billboard.create(smoke)
  return smoke
}

function lavaSurface(position: Vec, width: number, length: number, repeats = 1, rotation = horizontalPlane) {
  const id = group(position)
  const texture = Material.Texture.Common({ src: 'assets/foundry/lava.png', wrapMode: TextureWrapMode.TWM_REPEAT })
  MeshRenderer.setPlane(id, [0, 0, 1, 0, 1, repeats, 0, repeats, 0, 0, 1, 0, 1, repeats, 0, repeats])
  Material.setPbrMaterial(id, {
    texture, emissiveTexture: texture, emissiveColor: Color3.create(1, .73, .48),
    emissiveIntensity: 1.13, roughness: .86, castShadows: false,
  })
  const t = Transform.getMutable(id)
  t.rotation = rotation
  t.scale = point(width, length, 1)
  return id
}

function buildFoundryHeat() {
  const basin = lavaSurface(point(CENTER, lavaY, CENTER), 47.5, 47.5, 3.2)
  Name.create(basin, { value: 'Lava basin' })
  const hardLight = light(point(CENTER, lavaY + 2.4, 24), [1, .29, .075], 4100, 26)
  const channels = [-1, 1].flatMap(side => [8.4, 20.6, 33.1, 40.6].map(z => {
    const start = point(CENTER + side * 18.96, Y - .23, z)
    const end = point(CENTER + side * 22.29, lavaY + .28, z)
    const slope = Vector3.subtract(end, start)
    const rotation = Quaternion.multiply(Quaternion.fromLookAt(start, end), horizontalPlane)
    const middle = Vector3.lerp(start, end, .5)
    lavaSurface(middle, 1.10, Vector3.length(slope), 1.5, rotation)
    const stream = glowPlane('halo-radial', gold, .71, 1.63)
    const t = Transform.getMutable(stream)
    t.rotation = rotation
    return { start, end, stream }
  }))
  const gutters = [-1, 1].map(side => {
    const x = CENTER + side * 20.60
    lavaSurface(point(x, Y - .435, 24), 1.29, 38.74, 4)
    return x
  })
  const vents = channels.map(({ start, end }, index) => ({
    fire: flame('jet'), smoke: plume(.65), x: index % 3 === 0 ? end.x : start.x + Math.sign(end.x - start.x) * .86, z: end.z,
    ground: index % 3 === 0 ? lavaY + .30 : start.y - .43,
  }))
  const glows = gutters.map(x => {
    const line = glowPlane('halo-radial', amber, .34, 1.16)
    const t = Transform.getMutable(line)
    t.position = point(x, Y - .12, 24)
    t.rotation = horizontalPlane
    t.scale = point(3.5, 36, 1)
    return t
  })
  let lastHeatFrame = -1
  let previousPerformance: boolean | undefined
  return (time: number, effects: SceneEffects) => {
    if (effects.performance === previousPerformance &&
        lastHeatFrame >= 0 && (time - lastHeatFrame + 4096) % 4096 < 1 / (effects.performance ? 12 : 30)) return
    previousPerformance = effects.performance
    lastHeatFrame = time
    const lavaLight = LightSource.getMutable(hardLight)
    lavaLight.active = !effects.performance
    if (!effects.performance) lavaLight.intensity = 4100 + (effects.softFlashes ? 0 : Math.sin(time * 2.2) * 280)
    channels.forEach(({ start, end, stream }, index) => {
      if (effects.performance) { setScale(stream, 0); return }
      const age = (time * .63 + index * .38) % 1
      const t = Transform.getMutable(stream)
      const current = Vector3.lerp(start, end, age)
      t.position = point(current.x, current.y + .14, current.z)
      const width = .71 + .29 * Math.sin(age * Math.PI)
      t.scale = point(width, width * (2.26 + age * .54), 1)
    })
    vents.forEach(({ fire, smoke, x, z, ground }, index) => {
      if (effects.performance && index % 2) {
        fire.hide()
        setScale(smoke, 0)
        return
      }
      const cycle = (time * (.49 + index % 3 * .035) + index * .37) % 1
      const flicker = Math.sin(cycle * Math.PI) * (effects.softFlashes ? .66 : .55 + .31 * Math.sin(time * 12.6 + index) ** 2)
      const steam = Transform.getMutable(smoke)
      fire.draw(point(x, ground, z),
        point(flicker * 2.06, flicker * 3.74, flicker * 1.52), time, index * 3, effects.performance, effects.clockRate)
      steam.position = point(x + .52 * Math.sin(cycle * 4 + index), ground + 2.6 + cycle * 3.35, z + cycle * 1.4)
      const swell = (1.52 + cycle * 2.69) * Math.sin(cycle * Math.PI)
      steam.scale = effects.performance ? ZERO : point(swell, swell * 1.33, 1)
    })
    glows.forEach((t, i) => { t.scale = point(3.6 + .33 * Math.sin(time * 3.5 + i * 2.6), 36, 1) })
  }
}

type HeatMark = {
  at: number; position: Vec; strength: number
  plate?: { x: number; z: number; width: number; depth: number }
}

function buildHeatMarks() {
  const pool = Array.from({ length: 8 }, () => {
    const patch = glowPlane('foundry/splashes', white, .83, 1.36)
    const ring = glowPlane('halo-radial', amber, .79, 2.11)
    const drip = glowPlane('foundry/splashes', gold, .68, 1.63)
    const hotSteel = glowPlane('foundry/hot-metal', white, .68, 1.04)
    const fire = flame('ground')
    const smoke = plume(.46)
    const sparks = model('foundry/sparks')
    setScale(sparks, 0)
    for (const id of [patch, ring, drip, hotSteel]) {
      Transform.getMutable(id).rotation = horizontalPlane
    }
    setScale(hotSteel, 0)
    let steelLevel = -1
    let active = false
    return (mark: HeatMark | undefined, now: number, time: number, effects: SceneEffects) => {
      if (!mark) {
        if (active) {
          fire.hide()
          for (const id of [patch, ring, drip, hotSteel, smoke, sparks]) setScale(id, 0)
        }
        active = false
        return
      }
      active = true
      const { position, strength, plate } = mark
      const age = Math.max(0, (now - mark.at) / 1000)
      const fade = smooth((2.65 - age) / 1.04)
      const flash = Math.exp(-age * 5.7)
      const steel = Transform.getMutable(hotSteel)
      if (plate && fade > .015) {
        steel.position = point(plate.x, Y + .108, plate.z)
        steel.scale = point(plate.width, plate.depth, 1)
        const level = Math.ceil(fade * 12)
        if (level !== steelLevel) {
          steelLevel = level
          colorGlow(hotSteel, 'foundry/hot-metal', white, .67 * level / 12, .66 + .44 * level / 12)
        }
      } else steel.scale = ZERO
      const molten = Transform.getMutable(patch)
      molten.position = position
      const spread = (1.03 + smooth(age * 1.38) * 1.44) * strength * fade
      molten.scale = point(spread, spread * .62, 1)
      const halo = Transform.getMutable(ring)
      halo.position = point(position.x, position.y + .013, position.z)
      halo.scale = point(strength * (3.8 * flash + spread), strength * (4.6 * flash + spread), 1)
      const downhill = Math.sign(position.x - CENTER) || 1
      const stream = Transform.getMutable(drip)
      const runoff = smooth(age / 1.22)
      stream.position = point(position.x + downhill * runoff * 1.55, position.y + .03, position.z + .28)
      stream.scale = position.y > Y ? point((1.0 + runoff * 2.0) * fade, .42 * strength * fade, 1) : ZERO
      const flicker = (effects.softFlashes ? .89 : .82 + .18 * Math.sin(time * 11 + position.x) ** 2) * fade * strength
      if (plate && effects.performance) fire.hide()
      else fire.draw(position, point(2.23 * flicker, (.93 + flash * .55) * flicker, .97 * flicker), time,
        Math.floor(position.x), effects.performance, effects.clockRate)
      if (age < 1.36) {
        const t = Transform.getMutable(sparks)
        const energy = (1 - smooth((age - .45) / .91)) * strength
        const spread = (.56 + age * 3.2) * energy
        t.position = point(position.x, position.y + .15 + age * (3.95 - age * 2.55), position.z)
        t.rotation = Quaternion.fromEulerDegrees(13 + age * 26, position.x * 18 - age * 23, 7)
        t.scale = point(spread, (.39 + age) * energy, spread)
      } else setScale(sparks, 0)
      const trail = Transform.getMutable(smoke)
      trail.position = point(position.x + age * .47, position.y + age * 1.53, position.z + age * .39)
      const size = (1.0 + age * 1.35) * fade * strength
      trail.scale = effects.performance ? ZERO : point(size, size * 1.15, 1)
    }
  })
  const marks = new Map<string, HeatMark>()
  let last = 0
  return (frame: Frame, now: number, time: number, effects: SceneEffects) => {
    if (now < last - 200 || frame.stage === 'idle' || frame.resultAge !== undefined) marks.clear()
    last = now
    const add = (id: string, at: number, position: Vec, strength: number, plate?: HeatMark['plate']) => {
      if (now < at || now - at > 2650 || marks.has(id)) return
      marks.set(id, { at, position, strength, plate })
    }
    for (const drop of frame.resultAge === undefined ? frame.collapse : []) {
      const tile = TILES[drop.tile]
      const { x, z } = tile
      add('lava-' + drop.tile, drop.at + 1115,
        point(x + (x - CENTER) * .088, lavaY + .065, z + (z - CENTER) * .088), 2.02)
    }
    for (const press of frame.presses) {
      if (press.stage !== 'impact') continue
      const { x, z } = press.support
      const age = now - press.id
      if (age < 0 || age > 2650) continue
      const tile = TILES.find(tile => Math.abs(x - tile.x) <= tile.width / 2 && Math.abs(z - tile.z) <= tile.depth / 2)
      if (tile && frame.collapse.some(drop => drop.tile === tile.id && now >= drop.at)) continue
      add('press-' + press.slot + '-' + press.id, press.id, point(x, Y + .128, z - press.support.depth * .46), 1.40, press.support)
    }
    for (const hit of frame.hazards) {
      if (hit.kind === 'blast' && !hit.warning) add(hit.id, hit.at, point(hit.point.x, Y + .129, hit.point.z), .93)
    }
    for (const glass of frame.glass) {
      if (frame.resultAge === undefined && glass.stage === 'ready' && glass.age < .3) add('glass-' + glass.id, now - glass.age * 1000,
        point(glass.position.x + .72, Y + .131, glass.position.z), .70)
    }
    for (const [id, mark] of marks) if (now - mark.at > 2650) marks.delete(id)
    const current = [...marks.values()].sort((a, b) => b.at - a.at).slice(0, pool.length)
    pool.forEach((draw, i) => draw(current[i], now, time, effects))
  }
}

function buildForge() {
  const deckOrigin = point(CENTER, 0, 0)
  const aftBulkhead = model('foundry/aft-bulkhead', deckOrigin, undefined, 'Aft pressure bulkhead')
  model('foundry/cannon-relay', deckOrigin, undefined, 'Cannon relay power buses')

  model('foundry/frame', deckOrigin, undefined, 'Foundry pressure hull')
  model('foundry/accelerator', point(CENTER, 23.3, 45.0), undefined, 'Orbital cannon accelerator')
  const receiver = model('foundry/orbital-receiver', CANNON_RECEIVER, undefined, 'Orbital cannon receiving lens')
  const aperture = glowPlane('halo-radial', gold, .55, .81)
  const lensGlow = Transform.getMutable(aperture)
  lensGlow.position = point(CANNON_RECEIVER.x, CANNON_RECEIVER.y, CANNON_RECEIVER.z - .36)
  const rotor = model('foundry/rotor', point(CENTER, 23.3, 44.25))
  const innerRotor = model('foundry/rotor', point(CENTER, 23.3, 44.23))
  setScale(innerRotor, .75)
  const reactorKey = light(point(CENTER, 20.8, 38.0), amber, 4200, 29)
  const accentLights = [
    light(point(9.1, 16.9, 20.6), [.60, .83, 1], 3600, 22),
    light(point(38.5, 18.2, 30.9), [1, .57, .29], 3300, 23),
  ]
  const decorations: Entity[] = []
  const mistPlanes: Entity[] = []
  const turbineAxis = Quaternion.fromEulerDegrees(0, 90, 0)
  const turbineRotors = [15.4, 29.6].map((z, i) => {
    const position = point(3.82, 17.1 + i * 1.95, z)
    const housing = model('foundry/coolant-turbine', position, undefined, 'Port coolant turbine')
    const rotor = model('foundry/coolant-turbine-rotor', position, undefined, 'Coolant turbine rotor')
    const wash = glowPlane('halo-radial', [1, .32, .10], .19, .48)
    const glow = Transform.getMutable(wash)
    glow.position = point(position.x - .14, position.y, position.z)
    glow.rotation = turbineAxis
    Transform.getMutable(housing).rotation = turbineAxis
    Transform.getMutable(rotor).rotation = turbineAxis
    setScale(housing, 1.28)
    setScale(rotor, 1.28)
    decorations.push(rotor)
    return { rotor, glow }
  })
  model('foundry/crucible-ribs', deckOrigin, undefined, 'Crucible ribs below the combat deck')
  light(point(23.4, 18.1, 5.45), [.89, .83, .73], 3400, 26)

  for (const side of [-1, 1]) {
    const x = CENTER + side * 20.7
    const exit = model('foundry/third-party/door-double-closed', point(CENTER + side * 17, 10.47, 43.89))
    setScale(exit, 2.15)
    const coupler = model('foundry/third-party/pipe-ring', point(x, 26.1, 44.55))
    setScale(coupler, 3.15)
    decorations.push(coupler)
    const mist = glowPlane('halo-radial', amber, .15, .28)
    mistPlanes.push(mist)
    const t = Transform.getMutable(mist)
    t.position = point(CENTER + side * 13, 11.8, 41.65)
    t.scale = point(22, 10.5, 1)
    t.rotation = Quaternion.fromEulerDegrees(0, side * -19, side * 18)
  }

  const corona = glowPlane('halo-radial', amber, .31, .39)
  const halo = Transform.getMutable(corona)
  halo.position = point(CENTER, 23.3, 43.77)
  halo.scale = point(32, 32, 1)
  const lamps = Array.from({ length: 6 }, (_, i) => box(
    point(CENTER + (i < 3 ? -1 : 1) * (13.1 + i % 3 * 1.10), 16.53, 42.76),
    point(.69, .22, .105), cyan, undefined, .82))
  const embers = Array.from({ length: 24 }, (_, i) => box(ZERO, ZERO,
    i % 6 ? amber : white, undefined, 1.3))
  let state = ''
  let litCoils = -1
  let spin = 0
  let lastTime: number | undefined
  let coolantAngle = 0
  let intensity = 4200
  let lean = false
  const detailedModels = decorations.map(entity => ({ entity, container: { ...GltfContainer.get(entity) } }))
  return (frame: Frame, time: number, effects: SceneEffects) => {
    // Reveal the deck when the follow camera pulls back through the rear bulkhead.
    setScale(aftBulkhead, effects.cameraPosition && effects.cameraPosition.z < 5.05 ? 0 : 1)
    if (lean !== effects.performance) {
      lean = effects.performance
      detailedModels.forEach(({ entity, container }) => {
        if (lean) GltfContainer.deleteFrom(entity)
        else GltfContainer.createOrReplace(entity, container)
      })
      accentLights.forEach(entity => { LightSource.getMutable(entity).active = !lean })
      mistPlanes.forEach(entity => { Transform.getMutable(entity).scale = lean ? ZERO : point(22, 10.5, 1) })
    }
    const off = frame.stage === 'won'
    const lost = frame.stage === 'lost'
    const critical = frame.phase >= 4
    const ignition = frame.stage === 'flight' || frame.stage === 'exposed' ? cannonStage(frame.timeLeft) : 0
    const resultAge = frame.resultAge ?? 0
    const openingAge = frame.openingAge
    const boot = openingAge === undefined ? 0 :
      smooth((openingAge - OPENING_TIMING.foundry) / (OPENING_TIMING.sentinel - OPENING_TIMING.foundry))
    const wake = openingAge === undefined ? 0 : smooth((openingAge - OPENING_TIMING.sentinel) / .62)
    const ruptureAt = VICTORY_TIMING.rupture
    const residue = off ? 1 - smooth((resultAge - ruptureAt - .32) / (VICTORY_TIMING.surface - ruptureAt - .42)) : 0
    const amplified = lost ? smooth((resultAge - DEFEAT_TIMING.feed - .24) /
      (DEFEAT_TIMING.city - DEFEAT_TIMING.feed - .46)) : 0
    const focusSize = off ? (4.9 - 4 * smooth((resultAge - ruptureAt) / .40)) * residue : openingAge === undefined ?
      5.4 + ignition * .38 + amplified * (effects.softFlashes ? 1.65 : 4.60) : 3.4 + boot * 1.8 + .9 * wake
    lensGlow.scale = point(focusSize, focusSize, 1)
    const delta = lastTime === undefined ? .016 : Math.max(0, Math.min(.09, (time - lastTime + 4096) % 4096))
    lastTime = time
    const pulse = effects.softFlashes ? .84 : .82 + Math.sin(time * (critical ? 9 : 2.4)) * .18
    const drive = off ? 21 * (1 - smooth((resultAge - ruptureAt) / 1.25)) :
      lost ? 7 + 68 * smooth((resultAge - DEFEAT_TIMING.aim) / (DEFEAT_TIMING.feed - DEFEAT_TIMING.aim)) + 49 * amplified :
        68 * boot + ignition * 5 + (frame.finale ? 33 : critical ? 12 : 5)
    spin = (spin + drive * delta) % 360
    coolantAngle = (coolantAngle + delta * (off ? 10 * residue : critical ? 70 : 44)) % 360
    turbineRotors.forEach(({ rotor, glow }, i) => {
      Transform.getMutable(rotor).rotation = Quaternion.multiply(
        turbineAxis, Quaternion.fromEulerDegrees(0, 0, (i ? -1 : 1) * coolantAngle))
      const radius = effects.performance ? 0 : off ? 2.8 * residue : 3.5 + ignition * .23
      glow.scale = point(radius, radius, 1)
    })
    const fracture = off ? smooth((resultAge - ruptureAt) / 1.32) : 0
    const lensAge = off ? Math.max(0, resultAge - ruptureAt) : 0
    const lens = Transform.getMutable(receiver)
    lens.position = Vector3.add(CANNON_RECEIVER, point(-1.45 * fracture, -(lensAge ** 2), .65 * fracture))
    lens.rotation = Quaternion.fromEulerDegrees(58 * fracture, -31 * fracture, -26 * fracture)
    setScale(receiver, lensAge < 1.35 ? 1 : 0)
    const outer = Transform.getMutable(rotor)
    outer.position = point(CENTER - fracture * .73, 23.3 - fracture * 1.45, 44.25)
    outer.rotation = Quaternion.fromEulerDegrees(fracture * 23, fracture * -22, -spin - fracture * 29)
    const inner = Transform.getMutable(innerRotor)
    inner.position = point(CENTER + fracture * 1.38, 23.3 - fracture * .80, 44.23)
    inner.rotation = Quaternion.fromEulerDegrees(fracture * -31, fracture * 55, spin)
    const lightState = LightSource.getMutable(reactorKey)
    const transition = frame.transition ? Math.sin(Math.PI * frame.transition.progress) : 0
    const stageLight = off ?
      380 + 1480 * residue + (effects.softFlashes ? 690 : 5550) * Math.exp(-((resultAge - ruptureAt - .18) ** 2) * 8) :
      lost ? 3100 + (effects.softFlashes ? 1100 : 4500) * amplified :
      openingAge !== undefined ? 2200 + boot * 1650 + wake * (effects.softFlashes ? 900 : 2450) :
        (critical ? 5100 : 3950) * pulse + transition * (effects.softFlashes ? 420 : 2900) +
        ignition * (effects.softFlashes ? 90 : 245)
    intensity += (stageLight - intensity) * (1 - Math.exp(-delta * 5))
    lightState.intensity = intensity
    const coils = ignition
    const nextState = off ? 'off' : critical || lost || ignition > 0 ? 'critical' : 'active'
    if (state !== nextState || litCoils !== coils) {
      state = nextState
      litCoils = coils
      const color = off ? cyan : nextState === 'critical' ? red : amber
      lightState.color = Color3.create(...color)
      lamps.forEach((id, i) => {
        const lit = i % 3 * 2 + Math.floor(i / 3) < coils
        const hue = off ? ink : lit || lost ? amber : slate
        tint(id, hue, off ? .08 : lit || lost ? 2.1 : .21)
      })
      colorGlow(corona, 'halo-radial', color, off ? .27 : .39, off ? .14 : .46)
    }
    embers.forEach((id, i) => {
      if (lean && i >= 6) { setScale(id, 0); return }
      const r = (i * .618 + time * (.075 + i % 5 * .016)) % 1
      const t = Transform.getMutable(id)
      const side = i % 2 ? 1 : -1
      const hatch = i % 4 < 2
      t.position = point(hatch ? CENTER + side * (13.8 + i % 5 * 1.42) + Math.sin(r*7+i) :
        CENTER + Math.sin(i * 1.94) * 18, 1.5 + r * (critical ? 27 : 18),
        hatch ? 5 + i % 11 * 3.3 : 40 + Math.cos(r*6+i)*2.6)
      t.rotation = Quaternion.fromEulerDegrees(16, i * 52, r * 60)
      const size = Math.sin(r * Math.PI) * (off ? .043 * residue : critical ? .072 : .046)
      t.scale = point(size, size * (1.6 + i % 4), size)
    })
  }
}

function buildTileSupport(tile: typeof TILES[number]) {
  return collisionBox(point(tile.width, .80, tile.depth), undefined, point(tile.x, Y - .40, tile.z))
}

function buildTile(tile: typeof TILES[number], collider: Entity) {
  const center = point(tile.x, Y, tile.z)
  const panel = group(center)
  const panelSize = ONE
  const deck = model('foundry/plate', ZERO, panel)
  const yaw = tile.id % 4 * 90
  Transform.getMutable(deck).rotation = Quaternion.fromEulerDegrees(0, yaw, 0)
  if (Math.abs(tile.x - CENTER) < tile.width * .61) {
    const offset = (CENTER - tile.x) * .78
    model('foundry/guide', point(offset, .012, 0), panel)
  }
  const warning = glowPlane('foundry/danger', white, .96, 1.26)
  const warningTransform = Transform.getMutable(warning)
  warningTransform.position = point(tile.x, Y + .105, tile.z)
  warningTransform.rotation = horizontalPlane
  let walkable = true
  let wasWarning = false
  let reset = false
  return (event: Collapse | undefined, now: number) => {
    const collapseTime = event ? (now - event.at) / 1000 : -1
    const falls = !!event && collapseTime >= 0
    const danger = !!event && now >= event.warnAt && !falls
    if (danger !== wasWarning) {
      wasWarning = danger
      Transform.getMutable(warning).scale = danger ? point(tile.width * .985, tile.depth * .985, 1) : ZERO
    }
    const supportsPlayer = !falls
    if (walkable !== supportsPlayer) {
      walkable = supportsPlayer
      placeCollider(collider, walkable ? point(tile.x, Y - .40, tile.z) : undefined)
    }
    if (!falls) {
      if (reset) {
        reset = false
        const t = Transform.getMutable(panel)
        t.position = center
        t.rotation = IDENTITY
        t.scale = panelSize
      }
      return
    }
    reset = true
    const age = Math.min(2.3, collapseTime)
    const dx = (tile.x - CENTER) * .08
    const dz = (tile.z - CENTER) * .08
    const t = Transform.getMutable(panel)
    t.position = point(tile.x + dx * age, Y - .34 * age - 5.45 * age ** 2, tile.z + dz * age)
    t.rotation = Quaternion.fromEulerDegrees(-dz * age * 55, age * 9, dx * age * 44)
    t.scale = collapseTime > 2.2 ? ZERO : panelSize
  }
}

function buildCollapseImpact() {
  const brace = group(ZERO, undefined, 'Falling beam')
  model('foundry/support-beam', ZERO, brace)
  const shadow = glowPlane('halo-radial', red, .87, 1.04)
  Transform.getMutable(shadow).rotation = horizontalPlane
  const smoke = Array.from({ length: 3 }, (_, i) => {
    const cloud = glowPlane('halo-radial', i === 0 ? slate : amber, i === 0 ? .36 : .27, .31)
    Billboard.create(cloud)
    return cloud
  })
  const trail = box(ZERO, ZERO, amber, undefined, 1.38, .32)
  const fragments = Array.from({ length: 7 }, (_, i) => box(ZERO, ZERO, i % 3 === 0 ? gold : steel, undefined, i % 3 === 0 ? 2.4 : .08))
  const visuals = [brace, shadow, trail, ...smoke, ...fragments]
  visuals.forEach(id => setScale(id, 0))
  let active = false
  return (drop: Collapse | undefined, now: number) => {
    if (!drop) {
      if (active) visuals.forEach(id => setScale(id, 0))
      active = false
      return
    }
    active = true
    const tile = TILES[drop.tile]
    const angle = drop.drift * TAU
    const t = Transform.getMutable(brace)
    const age = (now - drop.at) / 1000
    const mark = Transform.getMutable(shadow)
    mark.position = point(tile.x, Y + .072, tile.z)
    if (age < 0) {
      const progress = saturate((now - drop.warnAt) / (drop.at - drop.warnAt))
      const offset = (1 - progress) * 3.8
      const tip = point(tile.x + Math.cos(angle) * offset, Y + 1.3 + 12.7 * (1 - progress ** 1.85), tile.z + Math.sin(angle) * offset)
      t.position = tip
      t.rotation = Quaternion.fromEulerDegrees(8 + (1 - progress) * 94, angle * 180 / Math.PI + progress * 160, -14 + progress * 25)
      t.scale = ONE
      const size = 1.4 + 2.3 * progress
      mark.scale = point(size, size, 1)
      segment(trail, tip, point(tip.x + Math.cos(angle) * .7, tip.y + 1.7 + 3 * progress, tip.z + Math.sin(angle) * .7), .18)
      smoke.forEach(id => setScale(id, 0))
      fragments.forEach(id => setScale(id, 0))
      return
    }
    t.position = point(tile.x, Y + 1.25 - age * 2 - age * age * 13, tile.z)
    t.rotation = Quaternion.fromEulerDegrees(8 + age * 244, angle * 180 / Math.PI + 160, 11 + age * 210)
    setScale(brace, age < .62 ? 1 : 0)
    setScale(trail, 0)
    const flash = Math.max(0, 1 - age * 4.5)
    mark.scale = point((4 + age * 9) * flash, (4 + age * 9) * flash, 1)
    smoke.forEach((cloud, i) => {
      const a = angle + i * TAU / smoke.length
      const spread = .37 + age * (2.4 + i * .46)
      const effect = Transform.getMutable(cloud)
      effect.position = point(tile.x + Math.cos(a) * spread, Y + .29 + age * (1.3 + i * .25), tile.z + Math.sin(a) * spread)
      const size = (1.3 + age * 5) * Math.max(0, 1 - age / .78)
      effect.scale = point(size, size * .72, 1)
    })
    fragments.forEach((id, i) => {
      const a = angle + i * 2.39996
      const radius = .62 + age * (3.5 + i * .53)
      const part = Transform.getMutable(id)
      part.position = point(tile.x + Math.cos(a) * radius, Y + .18 + age * (3.6 + i * .50) - age * age * 8.2,
        tile.z + Math.sin(a) * radius)
      part.rotation = Quaternion.fromEulerDegrees(i * 39 + age * 250, age * 175, age * 205)
      const size = (.10 + i % 3 * .09) * Math.max(0, 1 - age / .86)
      part.scale = point(size, size * .83, size * 2.6)
    })
  }
}

function buildReflection() {
  const sight = box(ZERO, ZERO, amber, undefined, 2.20, .64)
  const core = box(ZERO, ZERO, white, undefined, 4.3)
  const shell = box(ZERO, ZERO, red, undefined, 2.58, .47)
  const returned = box(ZERO, ZERO, white, undefined, 4)
  const returnHalo = box(ZERO, ZERO, cyan, undefined, 2.55, .43)
  const returnPacket = box(ZERO, ZERO, white, undefined, 4.5)
  const muzzle = glowPlane('halo-radial', amber, .92, 2.2)
  const burn = glowPlane('halo-radial', red, .78, 1.1)
  const glint = glowPlane('halo-radial', cyan, .89, 1.75)
  const surge = glowPlane('halo-radial', cyan, .91, 2.3)
  Billboard.create(muzzle)
  Billboard.create(glint)
  Billboard.create(surge)
  Transform.getMutable(burn).rotation = horizontalPlane
  const sparks = Array.from({ length: 14 }, (_, i) => box(ZERO, ZERO, i % 3 ? cyan : white, undefined, 2.3))
  const embers = Array.from({ length: 6 }, (_, i) => box(ZERO, ZERO, i % 3 ? amber : white, undefined, 1.65))
  const beams = [sight, core, shell, returned, returnHalo, returnPacket]
  const visuals = [...beams, muzzle, burn, glint, surge, ...sparks, ...embers]
  visuals.forEach(entity => setScale(entity, 0))
  let visible = false
  return (frame: Frame, beamMuzzle: Vec, time: number, visibility: number, effects: SceneEffects) => {
    const attack = frame.counter
    if (!attack || visibility <= .008) {
      if (visible) visuals.forEach(entity => setScale(entity, 0))
      visible = false
      return
    }
    visible = true
    const { to, stage, progress, age } = attack
    const reflector = attack.reflector ?? to
    const chargeSize = frame.finale ? 1.43 : 1
    const beamFade = visibility * (stage === 'venting' ? 1 - smooth(progress) : 1)
    const from = beamMuzzle
    const charging = stage === 'charging'
    const tracking = stage === 'tracking' || stage === 'venting'
    const rebound = stage === 'rebound'
    const travel = attack.travel ?? BEAM_RETURN / 1000
    const cinematic = frame.reboundCinematic !== undefined
    beams.forEach(entity => setScale(entity, 0))
    const emitter = Transform.getMutable(muzzle)
    emitter.position = from
    const ignite = charging ? 0 : rebound ? 1 : smooth(age * 1000 / BEAM_GRACE)
    const bloom = effects.softFlashes ? .8 + progress * .40 : charging ? .7 + progress * 1.8 : (2.41 + ignite * 1.73) * (rebound ? 1 - progress : 1)
    emitter.scale = point(bloom * beamFade * chargeSize, bloom * beamFade * chargeSize, 1)
    if (charging) segment(sight, from, to, .04 + .035 * progress)
    if (tracking || rebound) {
      const intensity = rebound ? Math.max(0, 1 - age * (cinematic ? 3.7 : 13)) : ignite
      segment(core, from, to, (.060 + .11 * intensity) * (rebound ? intensity : 1) * beamFade * chargeSize)
      segment(shell, from, to, (.19 + .48 * intensity) * (rebound ? intensity : 1) * beamFade * chargeSize)
    }
    const scorch = Transform.getMutable(burn)
    scorch.position = point(to.x, Y + .074, to.z)
    const scorchSize = tracking ? (1.8 + ignite * 2.4) * beamFade : 0
    scorch.scale = point(scorchSize, scorchSize, 1)
    embers.forEach((id, i) => {
      const f = (time * 3 + i * .197) % 1
      const a = i * 2.39996 + time
      const t = Transform.getMutable(id)
      t.position = point(to.x + Math.cos(a) * f * 1.4, Y + .12 + Math.sin(f * Math.PI) * 1.35, to.z + Math.sin(a) * f * 1.4)
      t.rotation = Quaternion.fromEulerDegrees(f * 220, 20 * i, a * 180 / Math.PI)
      t.scale = tracking ? point(.047 * beamFade, .047 * beamFade, (.33 - f * .21) * ignite * beamFade) : ZERO
    })
    const flash = Transform.getMutable(glint)
    flash.position = reflector
    const prism = rebound ? (effects.softFlashes ? 1.7 : 5.9) * Math.max(0, 1 - age * 7.5) : attack.reflector && tracking ? 1.7 * beamFade : 0
    flash.scale = point(prism, prism, 1)
    const blow = Transform.getMutable(surge)
    blow.position = from
    const shockAge = age - travel
    const blast = rebound && shockAge >= 0 ? (effects.softFlashes ? 2.7 : 8.2) * chargeSize * Math.max(0, 1 - shockAge * 3.7) : 0
    blow.scale = point(blast, blast, 1)
    if (rebound) {
      const returnedAt = saturate(age / travel)
      const tip = Vector3.lerp(reflector, from, returnedAt)
      const tail = Vector3.lerp(reflector, from, Math.max(0, returnedAt - .25))
      const energy = 1 - progress ** 2
      segment(returned, reflector, tip, (cinematic ? .25 : .19) * energy)
      segment(returnHalo, reflector, tip, (cinematic ? 1.03 : .62) * energy)
      if (returnedAt < 1) segment(returnPacket, tail, tip, cinematic ? .61 : .38)
    }
    sparks.forEach((entity, i) => {
      const onCore = i >= 6
      const elapsed = onCore ? shockAge : age
      const fade = rebound && elapsed >= 0 ? Math.max(0, 1 - elapsed * 2.6) : 0
      const impact = onCore ? from : reflector
      const a = i * 2.39996
      const distance = .44 + Math.max(0, elapsed) * (4.6 + i % 3 * 2.8)
      const t = Transform.getMutable(entity)
      t.position = point(impact.x + Math.cos(a) * distance,
        impact.y + Math.sin(a) * distance - Math.max(0, elapsed) ** 2 * 3.8,
        impact.z + Math.sin(a * 2) * distance * .65)
      t.rotation = Quaternion.fromEulerDegrees(i * 58, time * 130, a * 180 / Math.PI)
      t.scale = point(.059 * fade, .059 * fade, .65 * fade)
    })
  }
}

export function buildBeamTarget() {
  const lock = glowPlane('foundry/alignment', red, .95, 1.94)
  const path = Array.from({ length: 4 }, () => box(ZERO, ZERO, cyan, undefined, 1.45, .8))
  Transform.getMutable(lock).rotation = horizontalPlane
  const all = [lock, ...path]
  let visible = false
  let aligned: boolean | undefined
  let pulseAt = -Infinity
  return (counter: Frame['counter'], target: Vec | undefined, cover: GlassCover | undefined, now: number, softFlashes: boolean) => {
    if (!counter || !target || counter.stage !== 'charging' && counter.stage !== 'tracking') {
      if (visible) all.forEach(id => setScale(id, 0))
      visible = false
      aligned = undefined
      return 0
    }
    visible = true
    const protectedByGlass = !!cover?.protected
    if (protectedByGlass !== aligned) {
      aligned = protectedByGlass
      if (aligned) pulseAt = now
      colorGlow(lock, 'foundry/alignment', aligned ? cyan : red, .95, 1.94)
    }
    const pulse = aligned && !softFlashes ? Math.max(0, 1 - (now - pulseAt) / 440) : 0
    const marker = Transform.getMutable(lock)
    marker.position = point(target.x, Y + .146, target.z)
    const lockOn = (counter.stage === 'charging' ? 2.58 - counter.progress * 1.27 : 1.32) + pulse * .44
    marker.scale = point(lockOn, lockOn, 1)
    path.forEach((id, i) => {
      if (!cover) {
        setScale(id, 0)
        return
      }
      segment(id, cover.corners[i], cover.corners[(i + 1) % path.length], .095 + pulse * .024, .024)
    })
    return pulse
  }
}

export function buildDashTrail() {
  const lines = Array.from({ length: 6 }, (_, i) => box(ZERO, ZERO, i % 2 ? cyan : white, undefined, 1.45, .38))
  const skid = glowPlane('beam-halo', cyan, .84, 1.32)
  const impulse = glowPlane('foundry/alignment', cyan, .87, 1.12)
  Transform.getMutable(impulse).rotation = horizontalPlane
  const visuals = [...lines, skid, impulse]
  return (from: Vec | undefined, to: Vec | undefined, age: number) => {
    if (!from || !to || age > .40) {
      for (const entity of visuals) setScale(entity, 0)
      return
    }
    const alpha = saturate(1 - age / .40)
    const wake = Transform.getMutable(skid)
    const length = Math.hypot(to.x - from.x, to.z - from.z)
    if (length > .06) {
      const start = point(from.x, from.y + .13, from.z)
      const end = point(to.x, to.y + .13, to.z)
      wake.position = Vector3.lerp(start, end, .5)
      wake.rotation = Quaternion.multiply(Quaternion.fromLookAt(start, end), horizontalPlane)
      wake.scale = point(.95 * alpha, length, 1)
    } else wake.scale = ZERO
    const ring = Transform.getMutable(impulse)
    ring.position = point(from.x, from.y + .12, from.z)
    const width = (.94 + age * 3.8) * alpha
    ring.scale = point(width, width, 1)
    lines.forEach((line, i) => {
      const x = (i % 3 - 1) * .36
      const y = .35 + Math.floor(i / 3) * .48
      segment(line, point(from.x + x, from.y + y, from.z), point(to.x + x, to.y + y, to.z), .088 * alpha)
    })
  }
}

const sentinelMissile = 'sentinel-missile'
const SENTINEL_LENS_Z = -1.955
const SENTINEL_VISUAL_SCALE = 1.08
const SENTINEL_REACTOR = 'foundry/sentinel-ash/reactor'

function buildBoss() {
  const body = group(point(CENTER, Y + 8, CENTER), undefined, 'Vector Sentinel')
  const hitbox = pointerTarget(body, BOSS_TARGET_RADIUS)
  const shell = group(ZERO, body)
  model('foundry/' + sentinelRig.body, ZERO, shell)
  const iris = group(point(0, 0, SENTINEL_LENS_Z), shell)
  const lens = group(point(0, 0, -.012), iris)
  MeshRenderer.setPlane(lens)
  Transform.getMutable(lens).scale = point(1.34, 1.34, 1)
  colorGlow(lens, SENTINEL_REACTOR, gold, 1, .86)
  const eyeHalo = glowPlane('halo-radial', amber, .78, 1.25)
  Billboard.create(eyeHalo)
  const coreRing = glowPlane('foundry/alignment', [.38, 1, .7], .89, 1.47)
  Billboard.create(coreRing)
  const hitRing = glowPlane('foundry/alignment', white, .91, 1.85)
  Billboard.create(hitRing)
  const arms = sentinelRig.arms.map(({ assets, offsets }) => {
    const joints: Entity[] = []
    for (let index = 0; index < assets.length; index++) {
      const parent = index === 0 ? shell : joints[Math.min(2, index - 1)]
      const [x, y, z] = offsets[index]
      joints.push(model('foundry/' + assets[index], point(x, y, z), parent))
    }
    return joints
  })
  const coreKey = light(point(CENTER, Y + 4, CENTER), amber, 1950, 18)
  const floorWash = glowPlane('halo-radial', amber, .43, .74)
  Transform.getMutable(floorWash).rotation = horizontalPlane
  const arcs = Array.from({ length: 13 }, (_, i) => box(ZERO, ZERO, i % 3 ? amber : white, shell, 1.85))
  let previous = ''
  let aimPose = IDENTITY
  let staggerAge = Infinity
  let dip = 0
  let glance = ZERO
  return (frame: Frame, now: number, time: number, delta: number, gaze: Vec | undefined, effects: SceneEffects) => {
    const root = Transform.getMutable(body)
    root.position = frame.boss
    const counter = frame.counter
    const open = frame.plate.open && (frame.stage === 'flight' || frame.stage === 'exposed')
    const stun = !!effects.bossStaggered
    const lost = frame.stage === 'lost'
    const lossAge = lost ? frame.resultAge ?? 0 : 0
    const wall = !lost && frame.roof && frame.roof.age < .28 ? frame.roof : undefined
    const lossTurn = lost ? smooth((lossAge - DEFEAT_TIMING.aim + .24) /
      (DEFEAT_TIMING.feed - DEFEAT_TIMING.aim - .13)) : 0
    const firing = lost && lossAge >= DEFEAT_TIMING.feed
    const cannonCharge = lost ? smooth((lossAge - DEFEAT_TIMING.aim) / (DEFEAT_TIMING.feed - DEFEAT_TIMING.aim)) *
      (1 - .43 * smooth((lossAge - DEFEAT_TIMING.feed - .16) / (DEFEAT_TIMING.city - DEFEAT_TIMING.feed))) : 0
    const charge = lost ? cannonCharge : counter?.stage === 'charging' ? smooth(counter.progress) : counter ? 1 : 0
    const lunge = wall ? saturate((wall.progress - WALL_LUNGE_START) / (1 - WALL_LUNGE_START)) ** 2 : 0
    const wallKick = wall && wall.age >= 0 ? Math.exp(-wall.age * 12) : 0
    const recoil = !lost && counter?.stage === 'tracking' ? Math.exp(-counter.age * 13) :
      wall && wall.age >= 0 ? Math.exp(-wall.age * 11) : 0
    const reflected = counter?.stage === 'rebound' ? smooth((counter.age - (counter.travel ?? 0)) / .20) : 0
    const closing = open && frame.plate.closing ? smooth((.24 - (frame.plate.remaining ?? 1)) / .24) : 0
    const off = frame.stage === 'won'
    const deathAge = off ? frame.resultAge ?? 0 : 0
    const shutdown = off ? smooth((deathAge - VICTORY_TIMING.failure * .4) / (VICTORY_TIMING.drop - .25)) : 0
    const rupture = frame.phase >= 4
    const restart = frame.transition ? Math.sin(smooth(frame.transition.progress) * Math.PI) : 0
    const openingAge = frame.openingAge
    const wake = openingAge === undefined ? 1 : smooth((openingAge - OPENING_TIMING.sentinel + .12) / .52)
    const dormant = openingAge !== undefined && openingAge < OPENING_TIMING.sentinel - .12
    const fallen = lost ? (gaze ? point(gaze.x, Math.max(Y + .8, gaze.y + 1.05), gaze.z) :
      point(CENTER, Y + 1.4, 16)) : undefined
    const pursuit = frame.tracking ? point(frame.tracking.x, Y + 1.3, frame.tracking.z) : undefined
    const trackingAim = pursuit ? Quaternion.fromLookAt(
      point(pursuit.x, Math.max(pursuit.y, frame.boss.y - 5.7), pursuit.z), frame.boss) : undefined
    const aimAt = off ? Quaternion.fromEulerDegrees(-shutdown * 13 + Math.max(0, deathAge - VICTORY_TIMING.drop) * 47,
      frame.boss.yaw, frame.boss.roll) :
      fallen ? Quaternion.slerp(Quaternion.fromLookAt(fallen, frame.boss),
        Quaternion.fromLookAt(CANNON_RECEIVER, frame.boss), lossTurn) :
      wall ? Quaternion.fromEulerDegrees(-lunge * 15 + wallKick * 14, Math.sign(wall.contact.x - CENTER) * lunge * 14,
        frame.boss.roll * .80) :
      counter ? Quaternion.fromLookAt(counter.to, counter.from) : !stun && trackingAim ? trackingAim : Quaternion.fromEulerDegrees(
      stun ? 7 * Math.sin(time * 26) : 5 * Math.sin(time * 2.1),
      Math.max(-40, Math.min(40, frame.boss.yaw)),
      (stun ? 14 + 6 * Math.cos(time * 25) : frame.boss.roll * .65) + shutdown * 27)
    aimPose = firing || wall && lunge > .10 ? aimAt :
      Quaternion.slerp(aimPose, aimAt, 1 - Math.exp(-delta * 8))
    const armor = Transform.getMutable(shell)
    const press = frame.presses.find(press => press.stage === 'impact' || press.stage === 'warning')
    const pound = press?.stage === 'warning' ? smooth((press.descentProgress - .67) / .33) : press?.stage === 'impact' ? 1 : 0
    const desiredDip = lost ? 0 : stun ? .46 : reflected * .77 + restart * .38 + pound * .85
    dip = firing ? 0 : dip + (desiredDip - dip) * (1 - Math.exp(-delta * 10))
    armor.position = point(0, -dip + recoil * .25, recoil * .45)
    armor.rotation = aimPose
    const intoRing = smooth((deathAge - VICTORY_TIMING.rupture) / .26)
    const shellSize = SENTINEL_VISUAL_SCALE * (off ? 1 - intoRing : 1)
    armor.scale = point(shellSize, shellSize, shellSize)
    const returnImpact = counter?.stage === 'rebound' ? counter.age - (counter.travel ?? 0) : -1
    const hits = frame.shots.flatMap(shot => shot.kind === 'boss' && shot.settled ?
      [(now - shot.at - (shot.damage === 6 ? BARRAGE_TRAVEL : SHOT_TRAVEL)) / 1000] : [])
    const hitAge = Math.min(Infinity, ...hits.filter(age => age >= 0))
    const hitPulse = 1 - smooth(hitAge / .23)
    const struck = returnImpact >= 0 && returnImpact < .20 || hitAge < .11
    const blackout = !effects.softFlashes && closing > .20 && Math.sin(time * 27) > .38
    setScale(hitbox, frame.stage === 'flight' || frame.stage === 'exposed' ? BOSS_TARGET_RADIUS * 2 : 0)
    const mode = off ? 'off' : lost ? (firing ? 'orbital' : 'aim') : dormant ? 'dormant' :
      struck ? 'hit' : open ? blackout ? 'blink' : 'open' : stun ? 'stunned' :
      counter?.stage === 'tracking' ? 'lock' : counter ? 'charge' : rupture ? 'rupture' : 'shield'
    const palette = frame.finale ? 'finale:' + mode : mode
    if (palette !== previous) {
      previous = palette
      const hue: RGB = off ? steel : dormant ? slate : lost ? firing ? gold : amber : struck ? white :
        open ? blackout ? slate : [.38, 1, .70] : stun ? [.48, .84, 1] :
        frame.finale ? finaleRed : counter?.stage === 'tracking' ? red : counter || rupture ? amber : gold
      colorGlow(lens, SENTINEL_REACTOR, off || dormant ? slate : hue, off || dormant ? .56 : 1,
        off ? .04 : dormant ? .11 : open || stun ? 1.85 : .98)
      colorGlow(eyeHalo, 'halo-radial', hue, off || dormant ? .14 : .63, off || dormant ? .05 : .96)
      colorGlow(floorWash, 'halo-radial', hue, off || dormant ? .18 : .36, off || dormant ? .03 : .54)
      LightSource.getMutable(coreKey).color = Color3.create(...hue)
      const spark = stun ? cyan : frame.finale ? finaleRed : amber
      arcs.forEach((arc, i) => tint(arc, i % 3 ? spark : white, 1.85))
    }
    const visibleTarget = fallen ? Vector3.lerp(fallen, CANNON_RECEIVER, lossTurn) : counter?.to ?? pursuit ?? gaze
    const reverse = Quaternion.create(-aimPose.x, -aimPose.y, -aimPose.z, aimPose.w)
    const focus = visibleTarget && !off ? Vector3.rotate(Vector3.normalize(Vector3.subtract(visibleTarget, frame.boss)), reverse) : ZERO
    const look = point(Math.max(-.15, Math.min(.15, focus.x * .24)), Math.max(-.11, Math.min(.11, focus.y * .18)), 0)
    glance = firing ? ZERO : Vector3.lerp(glance, look, 1 - Math.exp(-delta * 7.6))
    const trackingSide = visibleTarget ? Math.max(-1, Math.min(1, focus.x * 1.8)) : 0
    const hoverFrame = 1 + (time * 24 + 64) % 64
    const poseEasing = 1 - Math.exp(-delta * 9)
    let motionFrame = hoverFrame
    let motionWeight = Math.abs(trackingSide) * .76 * wake
    let mirrored = false
    let fast = false
    staggerAge = stun && !Number.isFinite(staggerAge) ? 0 : staggerAge + delta
    if (!stun && staggerAge > .86) staggerAge = Infinity
    if (Number.isFinite(staggerAge)) {
      motionFrame = 258 + 67 * saturate(staggerAge / .86)
      motionWeight = 1 - .38 * smooth((staggerAge - .58) / .28)
      fast = staggerAge < .12
    } else if (wall) {
      mirrored = wall.contact.x < CENTER
      motionFrame = wall.age < 0 ? wall.progress < WALL_LUNGE_START ?
        194 + 21 * smooth(wall.progress / WALL_LUNGE_START) :
        215 + 6 * saturate((wall.progress - WALL_LUNGE_START) / (1 - WALL_LUNGE_START)) ** 2 :
        221 + 37 * saturate(wall.age / .28)
      motionWeight = 1
      fast = wall.progress > WALL_LUNGE_START
    } else if (counter?.stage === 'charging' || lost) {
      motionFrame = 115 + 51 * charge
      motionWeight = 1
    } else if (counter) {
      motionFrame = counter.stage === 'rebound' ? 194 : 171 + 23 * saturate(counter.age / .28)
      motionWeight = 1
      fast = counter.stage === 'tracking' && counter.age < .13
    } else {
      motionFrame = trackingSide < 0 ? 65 + 13 * motionWeight : 65 + 31 * motionWeight
    }
    if (off) {
      motionFrame = 258 + 37 * saturate(deathAge / .9)
      motionWeight = 1
    }

    const hover = sentinelPose(hoverFrame)
    const acting = sentinelPose(motionFrame)
    for (let index = 0; index < arms.length; index++) {
      const side = index % 2 ? 1 : -1
      const shoulder = Transform.getMutable(arms[index][0])
      const [x, y, z] = sentinelRig.arms[index].offsets[0]
      const detaching = off ? smooth((deathAge - VICTORY_TIMING.rupture + .21 + side * .06) / .40) : 0
      const insideWall = BOUNDS.max - CENTER + 1.12 - side * (frame.boss.x - CENTER)
      const clearance = smooth((insideWall - 3.7) / 3.75)
      const tuck = (1 - clearance) * (index < 2 ? 43 : 24)
      shoulder.position = point(x + side * detaching * 2.2, y - detaching * 1.93 + (pound - .4 * restart) * .13, z)
      const armSize = 1 - detaching
      shoulder.scale = point(armSize, armSize, armSize)
      for (let joint = 0; joint < arms[index].length; joint++) {
        const target = Quaternion.slerp(hover(index, joint), acting(mirrored ? index ^ 1 : index, joint, mirrored),
          motionWeight)
        const t = Transform.getMutable(arms[index][joint])
        const pose = joint === 0 ? Quaternion.multiply(target, Quaternion.fromEulerDegrees(
          0, -side * tuck, side * (detaching * 140 + (1 - clearance) * 14))) : target
        t.rotation = Quaternion.slerp(t.rotation, pose, fast ? 1 - Math.exp(-delta * 28) : poseEasing)
      }
    }

    const energy = off ? .60 * Math.exp(-Math.max(0, deathAge - VICTORY_TIMING.failure) * 1.55) :
      openingAge !== undefined ? wake * (1 - smooth((openingAge - OPENING_TIMING.sentinel - .45) / 1.3)) * .72 :
        stun ? 1.15 : Math.max(restart, hitPulse * .95)
    arcs.forEach((arc, i) => {
      const f = (time * (1.12 + i % 3 * .28) + i * .618) % 1
      const angle = i * TAU / arcs.length + (i % 2 ? -1 : 1) * f
      const radius = 1.4 + f * 4.9
      const t = Transform.getMutable(arc)
      t.position = point(Math.cos(angle) * radius, Math.sin(angle) * radius - f * .9, -.85 - f * .43)
      t.rotation = Quaternion.fromEulerDegrees(i * 17, i * 60, angle * 180 / Math.PI + 92)
      t.scale = energy > .10 ? point(.075 * (1 - f), .076, (1 - f) * .67 * energy) : ZERO
    })
    const eye = Transform.getMutable(eyeHalo)
    const eyeOffset = point(glance.x * armor.scale.x, glance.y * armor.scale.y, (SENTINEL_LENS_Z - .10) * armor.scale.z)
    eye.position = Vector3.add(Vector3.add(frame.boss, armor.position), Vector3.rotate(eyeOffset, aimPose))
    const bloom = off ? 2.2 * (1 - intoRing) : openingAge !== undefined ? .82 + wake * 1.93 :
      2.12 + charge * 1.43 + reflected * 1.63 + recoil * 1.33
    eye.scale = point(bloom, bloom, 1)
    const exposed = Transform.getMutable(coreRing)
    exposed.position = eye.position
    const size = open && !blackout ? 4.5 + .15 * Math.sin(time * 5) : 0
    exposed.scale = point(size, size, 1)
    const damaged = Transform.getMutable(hitRing)
    damaged.position = eye.position
    const flashSize = !off && hitAge < .23 ? (2.4 + 11 * hitAge) * hitPulse * (effects.softFlashes ? .52 : 1) : 0
    damaged.scale = point(flashSize, flashSize, 1)
    const wash = Transform.getMutable(floorWash)
    wash.position = point(frame.boss.x, Y + .051, frame.boss.z)
    wash.scale = point(8.7 + charge * 2.6, 8.7 + charge * 2.6, 1)
    const key = LightSource.getMutable(coreKey)
    key.intensity = off ? (275 + 3100 * (1 - shutdown) ** 2) * (1 - intoRing) :
      openingAge !== undefined ? 780 + wake * 1470 : struck ? 4700 :
        1750 + wake * 500 + charge * 1780 + reflected * 1450 + restart * 1550
    Transform.getMutable(coreKey).position = point(frame.boss.x, frame.boss.y - 2.22, frame.boss.z)
    return eye.position
  }
}

function buildShield() {
  const body = group(ZERO, undefined, 'Sentinel shield')
  const blue: RGB = [.28, .68, 1]
  const bubble = sphere(ZERO, ONE, blue, body)
  tint(bubble, blue, .29, .125)
  const railMaterial = (path: string, color: RGB, emission: number) => ({
    path,
    material: { material: { $case: 'pbr' as const, pbr: {
      albedoColor: Color4.create(...color, 1), emissiveColor: Color3.create(...color),
      emissiveIntensity: emission, metallic: .19, roughness: .48, castShadows: false,
    } } },
  })
  const normalRails = [railMaterial('shield_blue', blue, 1.66), railMaterial('shield_white', white, 2.7)]
  const finaleRails = [railMaterial('shield_blue', finaleRed, 1.66), railMaterial('shield_white', [1, .52, .43], 2.7)]
  const rings = [-1, 1].map(side => {
    const rail = model('foundry/shield-ring', ZERO, body)
    setScale(rail, BOSS_SHIELD_RADIUS)
    return { rail, side }
  })
  const flash = glowPlane('halo-radial', cyan, .78, 1.82)
  const ripple = glowPlane('foundry/alignment', cyan, .92, 2.32)
  Billboard.create(flash)
  Billboard.create(ripple)
  setScale(body, 0)
  setScale(flash, 0)
  setScale(ripple, 0)
  let visible = 0
  let hitId = -1
  let hitDirection = ZERO
  let finalePalette = false
  return (frame: Frame, now: number, time: number, delta: number) => {
    if (frame.finale !== finalePalette) {
      finalePalette = frame.finale
      const tone = finalePalette ? finaleRed : cyan
      const modifiers = finalePalette ? finaleRails : normalRails
      tint(bubble, finalePalette ? finaleRed : blue, .29, .125)
      rings.forEach(({ rail }) => GltfNodeModifiers.createOrReplace(rail, { modifiers }))
      colorGlow(flash, 'halo-radial', tone, .78, 1.82)
      colorGlow(ripple, 'foundry/alignment', tone, .92, 2.32)
    }
    const beam = frame.counter
    const rupture = beam?.stage === 'rebound' && beam.age >= (beam.travel ?? 0)
    const closed = frame.phase > 1 && frame.stage === 'flight' && !rupture
    visible += ((closed ? 1 : 0) - visible) * (1 - Math.exp(-delta * (closed ? 16 : 21)))
    const storm = frame.shots.filter(shot => shot.kind === 'shield' && shot.settled &&
      now - shot.at >= SHOT_TRAVEL && now - shot.at < SHOT_TRAVEL + 310)
    const hit = storm[storm.length - 1]
    const age = hit ? (now - hit.at - SHOT_TRAVEL) / 310 : 1
    const intensity = Math.max(0, 1 - age)
    const root = Transform.getMutable(body)
    root.position = frame.boss
    setScale(body, visible < .008 ? 0 : .74 + visible * .26 + intensity * .028)
    setScale(bubble, visible < .008 ? 0 : BOSS_SHIELD_RADIUS * 2 * (.98 + intensity * .025))
    rings.forEach(({ rail, side }) => {
      const spin = time * (side === 1 ? 22 : -17) % 360
      Transform.getMutable(rail).rotation = Quaternion.fromEulerDegrees(39 * side, spin, -33 * side)
    })
    if (hit && hit.id !== hitId) {
      hitId = hit.id
      hitDirection = Vector3.normalize(Vector3.subtract(hit.to, frame.boss))
    } else if (!hit) hitId = -1
    const contact = Vector3.add(frame.boss, Vector3.scale(hitDirection, BOSS_SHIELD_RADIUS * 1.016))
    const flare = Transform.getMutable(flash)
    flare.position = contact
    const beamPulse = rupture ? Math.max(0, 1 - (beam.age - (beam.travel ?? 0)) * 3.4) : 0
    const glow = Math.max(intensity ** 2 * (hit?.damage === 3 ? 4.35 : 3.26), beamPulse * 3.9)
    if (rupture) flare.position = beam.from
    flare.scale = point(glow, glow, 1)
    const ring = Transform.getMutable(ripple)
    ring.position = rupture ? beam.from : contact
    const diameter = Math.max((.95 + age * 4.50) * intensity ** .64, beamPulse * (1 - beamPulse) * 39)
    ring.scale = point(diameter, diameter, 1)
  }
}

function buildBlast() {
  const mark = cylinder(ZERO, ZERO, red, undefined, .38, .22)
  const projectile = model('foundry/' + sentinelMissile, ZERO, undefined, 'Sentinel missile')
  const exhaust = box(ZERO, ZERO, gold, undefined, 3.15)
  const trail = box(ZERO, ZERO, red, undefined, 1.84, .66)
  const impact = glowPlane('halo-radial', gold, .91, 1.9)
  Billboard.create(impact)
  const ring = model('foundry/impact-ring')
  setScale(ring, 0)
  const sparks = Array.from({ length: 8 }, (_, i) => box(ZERO, ZERO, i % 2 ? gold : white, undefined, .91))
  let visible = false
  const dynamic = [mark, projectile, exhaust, trail, impact, ring, ...sparks]
  setScale(projectile, 0)
  return (hazard: Extract<Frame['hazards'][number], { kind: 'blast' }> | undefined, now: number, time: number) => {
    if (!hazard) {
      if (visible) dynamic.forEach(id => setScale(id, 0))
      visible = false
      return
    }
    visible = true
    const age = Math.max(0, (now - hazard.at) / 1000)
    const pointAt = hazard.point
    const radius = hazard.radius * (hazard.warning ? 1 : saturate(age * 4 + .16))
    const ground = Transform.getMutable(mark)
    ground.position = point(pointAt.x, Y + .089, pointAt.z)
    const marked = hazard.radius * 2 * (hazard.warning ? 1 : 1 - smooth(age / .56))
    ground.scale = point(marked, .022, marked)
    if (hazard.warning) {
      const direction = Vector3.normalize(hazard.heading)
      const missile = Transform.getMutable(projectile)
      missile.position = hazard.projectile
      missile.rotation = Quaternion.fromLookAt(ZERO, direction)
      const missileScale = .96
      setScale(projectile, missileScale)
      const nozzle = Vector3.subtract(missile.position, Vector3.scale(direction, .94 * missileScale))
      const wake = .70 + .16 * Math.sin(time * 26)
      const flameTip = Vector3.subtract(nozzle, Vector3.scale(direction, wake))
      segment(exhaust, flameTip, nozzle, .22)
      segment(trail, Vector3.subtract(flameTip, Vector3.scale(direction, 1.64)), flameTip, .155)
      setScale(impact, 0)
    } else {
      setScale(projectile, 0)
      setScale(exhaust, 0)
      setScale(trail, 0)
      const boom = Transform.getMutable(impact)
      boom.position = point(pointAt.x, Y + .26 + age * .83, pointAt.z)
      const size = hazard.radius * 1.33 * Math.max(0, 1 - age * 2.75)
      boom.scale = point(size, size * .62, size)
    }
    const rim = Transform.getMutable(ring)
    rim.position = point(pointAt.x, Y + .11, pointAt.z)
    rim.scale = point(radius, hazard.warning ? .063 + .017 * Math.sin(time * 11) : .10, radius)
    sparks.forEach((id, i) => {
      const t = Transform.getMutable(id)
      if (hazard.warning || age >= .78) { t.scale = ZERO; return }
      const a = i * 2.39996
      const radius = age * (4.2+i*.49)
      t.position = point(pointAt.x + Math.cos(a)*radius, Y+.24+age*(3.1+i*.31)-age**2*6.2, pointAt.z+Math.sin(a)*radius)
      t.rotation = Quaternion.fromEulerDegrees(i*52+age*170, age*120, age*236)
      t.scale = point(.12, .12, .42)
    })
  }
}

function buildLaser(slot: number) {
  const decal = glowPlane('beam-halo', red, .71, .62)
  const corona: RGB = [1, .22, .36]
  const plasma = box(ZERO, ZERO, corona, undefined, 2.35)
  const needle = box(ZERO, ZERO, [1, .92, .97], undefined, 3.85)
  const fringes = [glowPlane('beam-halo', corona, .73, 1.45), glowPlane('beam-halo', corona, .70, 1.02)]
  const focus = glowPlane('halo-radial', corona, .83, 1.3)
  const carriage = box(ZERO, ZERO, corona, undefined, 1.4)
  Billboard.create(focus)
  const contact = glowPlane('halo-radial', red, .75, 1.25)
  const collisionFlash = glowPlane('halo-radial', gold, .9, 1.24)
  Billboard.create(collisionFlash)
  const source = slot < 2 ? light(ZERO, red, 0, 12) : undefined
  const sparks = Array.from({ length: 10 }, (_, i) => box(ZERO, ZERO, i % 3 ? corona : gold, undefined, 1.35))
  const visuals = [decal, plasma, needle, ...fringes, focus, carriage, contact, collisionFlash, ...sparks]
  visuals.forEach(id => setScale(id, 0))
  let on = false
  return (hazard: Extract<Hazard, { kind: 'laser' }> | undefined, time: number, effects: SceneEffects) => {
    if (!hazard) {
      if (on) {
        visuals.forEach(id => setScale(id, 0))
        if (source !== undefined) LightSource.getMutable(source).active = false
      }
      on = false
      return
    }
    on = true
    const { x: fromX, z: fromZ } = hazard.from
    const { x: toX, z: toZ } = hazard.to
    const { from, to } = hazard
    const span = Math.max(.02, Vector3.distance(from, to))
    const rotation = Quaternion.fromLookAt(from, to)
    const pulse = effects.softFlashes ? .92 : .92 + .08 * Math.sin(time * 33 + slot * 1.71)
    const ground = Transform.getMutable(decal)
    ground.position = Vector3.lerp(point(fromX, Y + .056, fromZ), point(toX, Y + .056, toZ), .5)
    ground.rotation = Quaternion.multiply(rotation, horizontalPlane)
    ground.scale = point(hazard.width * 1.95, span, 1)
    for (let i = 0; i < 2; i++) {
      const glaze = Transform.getMutable(fringes[i])
      glaze.position = Vector3.lerp(from, to, .5)
      glaze.rotation = Quaternion.multiply(rotation,
        i === 0 ? horizontalPlane : Quaternion.multiply(Quaternion.fromEulerDegrees(0, 0, 90), horizontalPlane))
      glaze.scale = effects.performance && i === 1 ? ZERO : point((i ? 1.28 : 1.78) * pulse, span, 1)
    }
    segment(plasma, from, to, .31 * pulse, .32 * pulse)
    segment(needle, from, to, .10, .11)
    Transform.getMutable(collisionFlash).position = to
    setScale(collisionFlash, hazard.impact ? 1.35 * pulse : 0)
    const launch = Transform.getMutable(focus)
    launch.position = from
    const bloom = .64 + pulse * .18
    launch.scale = point(bloom, bloom, bloom)
    const muzzle = Transform.getMutable(carriage)
    muzzle.position = from
    muzzle.rotation = rotation
    muzzle.scale = point(.40, .19, .31)
    const patch = Transform.getMutable(contact)
    patch.position = point(to.x, Y + .064, to.z)
    patch.rotation = horizontalPlane
    patch.scale = point(4.1 * pulse, 4.1 * pulse, 1)
    if (source !== undefined) {
      const tip = slot === 0 ? from : to
      Transform.getMutable(source).position = point(tip.x, tip.y + .4, tip.z)
      const emitter = LightSource.getMutable(source)
      emitter.active = !effects.performance
      emitter.intensity = (effects.softFlashes ? 1250 : 3300) * pulse
    }
    sparks.forEach((id, i) => {
      if (effects.performance && i >= 3) { setScale(id, 0); return }
      const flight = (time * 2.5 + i * .173 + slot * .23) % 1
      const t = Transform.getMutable(id)
      if (i < 6) {
        t.position = Vector3.lerp(from, to, flight)
        t.position.y += .44 * Math.sin(i * 4.69 + time * 12)
        t.rotation = rotation
        t.scale = point(.054, .061, .45 + flight * .67)
      } else {
        const a = i * 2.39996
        t.position = point(toX + Math.cos(a) * flight * 2, Y + .20 + Math.sin(flight * Math.PI) * 1.5,
          toZ + Math.sin(a) * flight * 2)
        t.rotation = Quaternion.fromEulerDegrees(i * 72, time * 160, i * 113)
        t.scale = point(.07, .08, (1 - flight) * .33)
      }
    })
  }
}

function buildAlienGuard(slot: number) {
  const modelRoot = model('foundry/alien-guard', ZERO, undefined, `Alien guard ${slot + 1}`)
  const hitbox = pointerTarget(group(point(0, GUARD_AIM_HEIGHT, 0), modelRoot), DRONE_TARGET_RADIUS)
  const clips = ['Idle', 'March', 'Pulse'] as const
  type GuardClip = typeof clips[number]
  Animator.create(modelRoot, { states: clips.map((clip, i) => ({
    clip, playing: false, loop: i < 2, shouldReset: true, speed: 1,
  })) })
  const life = group()
  Billboard.create(life)
  const pips = Array.from({ length: 3 }, () => box(ZERO, ZERO, red, life, 1.38))
  setScale(life, 0)
  const glare = glowPlane('halo-radial', red, .85, 1.3)
  Billboard.create(glare)
  const burst = glowPlane('halo-radial', amber, .68, 1.35)
  Billboard.create(burst)
  const strike = glowPlane('foundry/alignment', amber, .89, 1.13)
  const hatch = model('foundry/security-hatch', ZERO, undefined, 'Guard deployment hatch')
  setScale(hatch, 0)
  Transform.getMutable(strike).rotation = horizontalPlane
  setScale(strike, 0)
  const particles = Array.from({ length: 6 }, (_, i) => box(ZERO, ZERO, i % 3 ? amber : steel, undefined, i % 3 ? 1.45 : .28))
  let id = -1
  let previousPosition = ZERO
  let active = false
  let turn = 0
  let heading = 0
  let movingUntil = -Infinity
  let currentClip: GuardClip | undefined
  setScale(modelRoot, 0)

  function animation(next?: GuardClip) {
    if (currentClip === next) return
    if (currentClip) Animator.getClip(modelRoot, currentClip).playing = false
    if (next) Animator.getClip(modelRoot, next).playing = true
    currentClip = next
  }

  return (guard: Frame['drones'][number] | undefined, now: number, time: number, effects: SceneEffects, delta: number) => {
    if (!guard) {
      if (active) {
        [modelRoot, life, glare, burst, strike, hatch, ...particles].forEach(entity => setScale(entity, 0))
        animation()
      }
      active = false
      id = -1
      return
    }
    active = true
    const reset = id !== guard.id
    if (reset) {
      id = guard.id
      movingUntil = -Infinity
      heading = turn = Math.atan2(CENTER - guard.x, 18 - guard.z) * 180 / Math.PI
      animation()
    } else {
      const dx = guard.x - previousPosition.x
      const dz = guard.z - previousPosition.z
      if (Math.hypot(dx, dz) > .006) {
        heading = Math.atan2(dx, dz) * 180 / Math.PI
        movingUntil = now + 240
      }
    }
    previousPosition = point(guard.x, guard.y, guard.z)
    const marching = now < movingUntil
    const yawError = (heading - turn + 540) % 360 - 180
    // Keep the walk cycle aligned when obstacle avoidance changes the next step abruptly.
    const remaining = yawError * Math.exp(-delta * 22)
    const lag = marching ? Math.max(-20, Math.min(20, remaining)) : remaining
    turn = (heading - lag + 540) % 360 - 180
    const age = guard.deadAt === undefined ? -1 : (now - guard.deadAt) / 1000
    const entering = now - guard.at
    const leaving = guard.retreatAt === undefined ? -1 : now - guard.retreatAt
    setScale(hitbox, entering >= DRONE_ENTRY && age < 0 && leaving < 0 ? DRONE_TARGET_RADIUS * 2 : 0)
    const emergence = smooth((entering - 120) / (DRONE_ENTRY - 210))
    const docking = leaving < 0 ? 1 : 1 - smooth((leaving - 320) / 640)
    const activeHatch = age < 0 && (entering < DRONE_ENTRY + 280 || leaving >= 0)
    if (activeHatch) {
      const lift = leaving < 0 ? smooth(entering / 160) * (1 - smooth((entering - DRONE_ENTRY) / 280)) :
        smooth(leaving / 240) * (1 - smooth((leaving - 960) / 160))
      const latch = Transform.getMutable(hatch)
      latch.position = point(guard.x, Y + .028, guard.z)
      latch.rotation = Quaternion.fromEulerDegrees(0, turn, 0)
      latch.scale = point(lift, lift, lift)
    } else setScale(hatch, 0)
    const strikeAge = guard.strikeAt === undefined || age >= 0 || leaving >= 0 ? Infinity : now - guard.strikeAt
    const next = age >= 0 ? undefined : strikeAge < 390 ? 'Pulse' :
      entering >= DRONE_ENTRY && marching ? 'March' : 'Idle'
    animation(next)
    const pose = Transform.getMutable(modelRoot)
    pose.position = point(guard.x, guard.y - GUARD_AIM_HEIGHT + .04 * (1 - emergence), guard.z)
    pose.rotation = Quaternion.fromEulerDegrees(0, turn, 0)
    setScale(modelRoot, age < 0 ? emergence * docking : 0)
    const meter = Transform.getMutable(life)
    meter.position = point(guard.x, guard.y + 1.20, guard.z)
    meter.scale = age < 0 && leaving < 0 && entering >= 550 ? ONE : ZERO
    pips.forEach((pip, i) => {
      const chip = Transform.getMutable(pip)
      chip.position = point((i - (guard.maxHealth - 1) / 2) * .34, 0, 0)
      chip.scale = i < guard.health ? point(.26, .075, .035) : ZERO
    })
    const ball = Transform.getMutable(glare)
    ball.position = point(guard.x, guard.y + .1, guard.z)
    const windup = strikeAge < 0 ? saturate(1 + strikeAge / DRONE_WINDUP) : 0
    const discharge = strikeAge >= 0 && strikeAge < 380 ? 1 - strikeAge / 380 : 0
    const blink = effects.softFlashes ? 1 : .88 + .12 * Math.sin(time * 21)
    const arrival = Math.sin(Math.PI * saturate(entering / DRONE_ENTRY))
    const withdrawal = leaving < 0 ? 0 : Math.sin(Math.PI * saturate(leaving / 1120))
    const gateGlow = age < 0 ? Math.max(arrival, withdrawal) * (effects.softFlashes ? .52 : .87) : 0
    setScale(glare, age < 0 ? (gateGlow + .65 * windup + 2.15 * discharge) * blink : 0)
    const flare = Transform.getMutable(burst)
    const flash = age >= 0 && age < .30 ? (1 - smooth(age / .30)) ** .65 : 0
    const radius = (effects.softFlashes ? .92 : 1.68) * flash
    flare.position = point(guard.x, guard.y - .12, guard.z)
    flare.scale = radius > .015 ? point(radius, radius, 1) : ZERO
    const ring = Transform.getMutable(strike)
    ring.position = point(guard.x, Y + .166, guard.z)
    const diameter = DRONE_STRIKE_RADIUS * 2
    const size = strikeAge < 0 ? diameter * (.78 + .22 * windup) : discharge > 0 ? diameter * (1.14 - .14 * discharge) : 0
    ring.scale = point(size, size, size)
    particles.forEach((entity, i) => {
      const part = Transform.getMutable(entity)
      if (age < 0 || age >= .58 || (effects.performance && i >= 3)) { part.scale = ZERO; return }
      const azimuth = (i + (guard.id % 7) * .41) * TAU / particles.length
      const travel = .15 + age * (2.2 + i * .17)
      const fade = 1 - smooth((age - .105) / .475)
      const lift = age * (1.36 + (i % 3) * .71) - age * age * 4.1
      part.position = point(guard.x + Math.cos(azimuth) * travel, guard.y - .17 + lift,
        guard.z + Math.sin(azimuth) * travel)
      part.scale = point(.065 * fade, .072 * fade, (i % 3 ? .23 : .11) * fade)
      part.rotation = Quaternion.fromEulerDegrees(20 - age * 115, 90 - azimuth * 180 / Math.PI, i * 41 + age * 205)
    })
  }
}

function buildShot() {
  const bolt = box(ZERO, ZERO, cyan, undefined, 1.48)
  const streak = box(ZERO, ZERO, cyan, undefined, 1.24, .64)
  const spark = glowPlane('halo-radial', white, .94, 1.46)
  Billboard.create(spark)
  const rays = Array.from({ length: 4 }, () => box(ZERO, ZERO, white, undefined, 1.3))
  const hues: Record<Frame['shots'][number]['kind'], RGB> = { boss: gold, drone: cyan, miss: steel, shield: violet }
  let id = -1
  let kind = ''
  let active = false
  return (shot: Frame['shots'][number] | undefined, now: number) => {
    if (!shot) {
      if (active) [bolt, streak, spark, ...rays].forEach(entity => setScale(entity, 0))
      active = false
      return
    }
    active = true
    if (id !== shot.id || kind !== shot.kind) {
      id = shot.id
      kind = shot.kind
      const hue = shot.damage === 3 && shot.kind !== 'shield' ? gold : hues[shot.kind]
      tint(bolt, shot.damage === 3 ? white : hue, shot.damage === 3 ? 3.15 : 1.7)
      tint(streak, hue, shot.damage === 3 ? 2.35 : 1.39, .69)
      colorGlow(spark, 'halo-radial', hue, .94, 1.46)
      rays.forEach(entity => tint(entity, hue, 1.2))
    }
    const age = (now - shot.at) / 1000
    const tip = Vector3.lerp(shot.from, shot.to, saturate(age * 4))
    const last = Vector3.lerp(shot.from, shot.to, saturate(age * 4 - .17))
    const activeBeam = age < .34
    const intensity = 1 + (shot.damage - 1) * .55
    if (activeBeam) {
      segment(streak, shot.from, tip, .10 * intensity)
      segment(bolt, last, tip, .24 * intensity)
    } else {
      setScale(streak, 0)
      setScale(bolt, 0)
    }
    if (age >= .23 && shot.kind !== 'miss') {
      Transform.getMutable(spark).position = shot.to
      const life = saturate((age - .23) / .27)
      setScale(spark, (shot.kind === 'boss' ? 1.80 : .74) * intensity * (1 - life))
      rays.forEach((entity, i) => {
        const a = i * TAU / 4 + age * 10
        const size = .20+life * 1.40
        const tr = Transform.getMutable(entity)
        tr.position = point(shot.to.x + Math.cos(a)*size, shot.to.y + Math.sin(a)*size, shot.to.z - life * .53)
        tr.rotation = Quaternion.fromEulerDegrees(i * 59, 26, -a * 180 / Math.PI)
        tr.scale = point(.08, .098, (1-life)*.63)
      })
    } else {
      [spark, ...rays].forEach(entity => setScale(entity, 0))
    }
  }
}

function buildBarrage() {
  const rockets = Array.from({ length: 5 }, () => ({
    hull: box(ZERO, ZERO, steel, undefined, .55),
    thruster: box(ZERO, ZERO, white, undefined, 3.2),
    trail: Array.from({ length: 3 }, (_, i) => box(ZERO, ZERO, i === 0 ? gold : amber, undefined, 1.65, .76 - i * .17)),
  }))
  const flare = glowPlane('halo-radial', gold, .95, 3.2)
  const shieldFlash = glowPlane('halo-radial', violet, .92, 2.6)
  Billboard.create(flare)
  Billboard.create(shieldFlash)
  const debris = Array.from({ length: 12 }, (_, i) => box(ZERO, ZERO, i % 3 ? gold : white, undefined, 2))
  const burst = model('foundry/impact-ring')
  setScale(burst, 0)
  return (shot: Frame['shots'][number] | undefined, now: number, effects: SceneEffects) => {
    const age = shot ? (now - shot.at) / 1000 : -1
    const impact = BARRAGE_TRAVEL / 1000
    for (const [index, rocket] of rockets.entries()) {
      const delay = index * .064
      if (!shot || age < delay || age >= impact) {
        setScale(rocket.hull, 0)
        setScale(rocket.thruster, 0)
        rocket.trail.forEach(entity => setScale(entity, 0))
        continue
      }
      const p = saturate((age - delay) / (impact - delay))
      const eased = p ** 1.23
      const flat = Vector3.normalize(point(shot.to.z - shot.from.z, 0, shot.from.x - shot.to.x))
      const offset = index - 2
      const positionAt = (t: number) => Vector3.add(Vector3.lerp(shot.from, shot.to, t),
        Vector3.add(Vector3.scale(flat, Math.sin(t * Math.PI) * offset * 1.75),
          point(0, Math.sin(t * Math.PI) * (2.1 + Math.abs(offset) * .65), 0)))
      const head = positionAt(eased)
      const tail = positionAt(Math.max(0, eased - .055))
      const flight = Vector3.subtract(head, tail)
      const nose = Vector3.lengthSquared(flight) > .0001 ? Vector3.normalize(flight) : Vector3.Forward()
      const back = Vector3.subtract(head, Vector3.scale(nose, .56))
      segment(rocket.hull, back, head, .24)
      segment(rocket.thruster, Vector3.subtract(back, Vector3.scale(nose, .34)), back, .21)
      rocket.trail.forEach((entity, i) => {
        const end = i === 0 ? back : positionAt(Math.max(0, eased - i * .077))
        const start = positionAt(Math.max(0, eased - (i + 1) * .077))
        segment(entity, start, end, .155 - i * .033)
      })
    }
    const elapsed = age - impact
    const flash = shot?.settled ? 1 - saturate(elapsed / .49) : 0
    const flashSize = effects.softFlashes ? .33 : 1
    setScale(flare, shot?.kind === 'boss' ? flash ** 2 * 8.2 * flashSize : 0)
    setScale(shieldFlash, shot?.kind === 'shield' ? flash ** 2 * 7.0 * flashSize : 0)
    setScale(burst, shot && flash > .10 ? (.5 + elapsed * 11) * flash : 0)
    if (shot && flash > 0) {
      Transform.getMutable(flare).position = shot.to
      Transform.getMutable(shieldFlash).position = shot.to
      Transform.getMutable(burst).position = shot.to
    }
    for (const [index, spark] of debris.entries()) {
      const angle = index * 2.39996
      if (shot && flash > 0 && (!effects.performance || index < 5)) {
        const distance = (1 - flash) * (3.6 + index * .20)
        const transform = Transform.getMutable(spark)
        transform.position = Vector3.add(shot.to, point(Math.cos(angle) * distance,
          Math.sin(angle) * distance - elapsed * elapsed * 4.6, Math.sin(angle * 1.7) * distance * .55))
        transform.rotation = Quaternion.fromEulerDegrees(12 + index * 27, 19, angle * 180 / Math.PI)
        transform.scale = point(.12 * flash, .075 * flash, .9 * flash)
      } else setScale(spark, 0)
    }
  }
}

function buildPressRails() {
  const rails = group(ZERO, undefined, 'Press guide rails')
  for (const x of [7.25, 18.4, 29.6, 40.75]) {
    box(point(x, PRESS_RAIL_Y, 24), point(.29, .47, 38.4), slate, rails)
    box(point(x, PRESS_RAIL_Y - .29, 24), point(.13, .074, 38.35), amber, rails, .86)
  }
  for (const z of [11.3, 22.9, 34.8]) box(point(CENTER, PRESS_RAIL_Y + .31, z), point(40, .31, .47), ink, rails)
  return rails
}

function buildPress() {
  const head = model('foundry/press', ZERO, undefined, 'Foundry press')
  Transform.getMutable(head).rotation = Quaternion.fromEulerDegrees(0, 180, 0)
  const collider = collisionBox(point(PRESS.width, PRESS.height, PRESS.depth), 'Seated press collider')
  const pistons = [-1, 1].map(() => model('foundry/press-actuator', ZERO, undefined, 'Press actuator'))
  const shadow = glowPlane('foundry/danger', white, .91, 1.12)
  Transform.getMutable(shadow).rotation = horizontalPlane
  const heat = glowPlane('halo-radial', amber, .53, 1.62)
  Transform.getMutable(heat).rotation = horizontalPlane
  const roofHeat = glowPlane('foundry/hot-metal', [1, .56, .34], .48, .77)
  Transform.getMutable(roofHeat).rotation = horizontalPlane
  const fire = flame('press')
  const smoke = [-1, 1].map(() => plume(.55))
  const sparks = model('foundry/sparks')
  const visuals = [head, ...pistons, shadow, heat, roofHeat, ...smoke, sparks]
  visuals.forEach(id => setScale(id, 0))
  let visible = false
  let seated = false
  let seatedId: number | undefined
  return (press: Frame['presses'][number] | undefined, time: number, effects: SceneEffects, feet?: Vec) => {
    if (press?.id !== seatedId || press?.stage !== 'seated') seated = false
    seatedId = press?.id
    if (!press) {
      placeCollider(collider)
      if (visible) {
        visuals.forEach(id => setScale(id, 0))
        fire.hide()
      }
      visible = false
      return
    }
    visible = true
    const { x, z } = press.support
    const bottom = pressBottom(press, Y)
    const y = bottom + PRESS.height / 2
    // The moving press deals damage through its hit zone. Seat the solid box
    // only after the impact stops and the player's capsule has cleared it.
    seated ||= pressCanSeatCollider(press, Y, feet)
    placeCollider(collider, seated ? point(x, y, z) : undefined)
    const t = Transform.getMutable(head)
    t.position = point(x, y, z)
    t.scale = ONE
    const top = bottom + PRESS.height
    const coupler = Math.min(PRESS_RAIL_Y, top - .052)
    const reach = PRESS_RAIL_Y - coupler
    pistons.forEach((piston, i) => {
      const actuator = Transform.getMutable(piston)
      actuator.position = point(x + (i === 0 ? -1.89 : 1.89), coupler + reach / 2, z)
      actuator.scale = reach > .01 ? point(1, reach, 1) : ZERO
    })
    const danger = Transform.getMutable(shadow)
    danger.position = point(x, Y + .111, z)
    danger.scale = press.stage === 'warning' ? point(PRESS.width, PRESS.depth, 1) : ZERO
    const glow = Transform.getMutable(heat)
    glow.position = point(x, Math.max(Y + .116, bottom - .19), z)
    const heatSize = (5.2 + (effects.softFlashes ? 0 : .24 * Math.sin(time * 11))) * (press.stage === 'impact' ? 1.22 : 1)
    glow.scale = point(heatSize, heatSize * .91, 1)
    const surface = Transform.getMutable(roofHeat)
    surface.position = point(x, top + .019, z)
    surface.scale = point(4.96, 4.14, 1)
    if (effects.performance) fire.hide()
    else {
      const descent = press.stage === 'warning' ? smooth(press.descentProgress) :
        press.stage === 'retracting' ? 1 - smooth(press.progress) : 1
      const flare = press.stage === 'impact' ? (1 - press.progress) * (effects.softFlashes ? .17 : .57) : 0
      const flicker = effects.softFlashes ? 0 : Math.sin(time * 7 + press.slot * 3.03) * .08
      const height = .76 + descent * .27 + flare + flicker
      fire.draw(point(x, top - .033, z), point(.94, height, .94), time, press.slot * 2, false, effects.clockRate)
    }
    const ember = (time * 1.32 + press.slot * .28) % 1
    const chips = Transform.getMutable(sparks)
    chips.position = point(x + Math.sin(ember * TAU) * .51, bottom + .55 + 1.71 * ember, z - 2.35)
    chips.rotation = Quaternion.fromEulerDegrees(8, ember * 95 + press.slot * 63, 0)
    const stream = Math.sin(ember * Math.PI)
    chips.scale = point(2.64 * stream, 1.02 * stream, .77 * stream)
    smoke.forEach((id, i) => {
      const age = (time * .82 + i * .53 + press.slot * .29) % 1
      const t = Transform.getMutable(id)
      t.position = point(x + (i ? 1 : -1) * (1.52 + age * 1.20), bottom + PRESS.height + .44 + age * 2.12, z - .71 + age * .92)
      const size = (1.42 + age * 3.82) * Math.sin(age * Math.PI)
      t.scale = effects.performance ? ZERO : point(size, size * 1.27, 1)
    })
  }
}

function buildWallImpact() {
  const flare = glowPlane('halo-radial', amber, .87, 2.20)
  Billboard.create(flare)
  const shock = glowPlane('foundry/alignment', gold, .64, 1.08)
  const chips = Array.from({ length: 12 }, (_, i) => box(ZERO, ZERO, i % 3 ? steel : amber, undefined, i % 3 ? .28 : 1.85))
  const all = [flare, shock, ...chips]
  all.forEach(id => setScale(id, 0))
  return (roof: Frame['roof'], effects: SceneEffects) => {
    if (!roof || roof.age < 0) {
      all.forEach(id => setScale(id, 0))
      return
    }
    const { contact, age } = roof
    const side = Math.sign(CENTER - contact.x)
    const source = Transform.getMutable(flare)
    source.position = contact
    const flash = (effects.softFlashes ? 3.4 : 8.9) * Math.exp(-age * 10)
    source.scale = flash > .05 ? point(flash, flash, 1) : ZERO
    const pulse = Transform.getMutable(shock)
    pulse.position = point(contact.x + side * .18, contact.y, contact.z)
    pulse.rotation = Quaternion.fromEulerDegrees(0, side * 90, 0)
    const wave = (1.1 + age * 15) * (1 - smooth(age / .46))
    pulse.scale = effects.softFlashes || effects.performance ? ZERO : point(wave, wave, 1)
    chips.forEach((id, i) => {
      const a = i * 2.39996
      const spark = Transform.getMutable(id)
      spark.position = point(contact.x + side * age * (1.9 + (i % 5) * 1.12),
        contact.y + age * (2.55 + Math.sin(a) * 2.4) - age * age * 7.3, contact.z + Math.cos(a) * age * 4.2)
      spark.rotation = Quaternion.fromEulerDegrees(i * 41 + age * 215, a * 46, age * 153)
      const size = (.095 + i % 4 * .046) * (1 - saturate(age / .91))
      spark.scale = point(size, size, size * 2.6)
    })
  }
}

const reflectorFracture = [[.64, -.34], [.44, -.31], [.19, -.11], [-.03, .05]].map(([x, y]) =>
  point(x * GLASS_HALF_WIDTH, y * GLASS_HALF_HEIGHT, -GLASS_HALF_THICKNESS - .02))
const reflectorScale = point(GLASS_HALF_WIDTH, GLASS_HALF_HEIGHT, GLASS_HALF_THICKNESS)

function buildGlass() {
  const panel = model('foundry/reflector-panel', ZERO, undefined, 'Glass roof pane')
  const collider = collisionBox(point(1.91 * GLASS_HALF_WIDTH, 1.98 * GLASS_HALF_HEIGHT,
    1.98 * GLASS_HALF_THICKNESS), 'Glass collider')
  const chips = Array.from({ length: 7 }, () => model('reflector-glass'))
  const ring = glowPlane('foundry/alignment', cyan, .89, 1.25)
  const shadow = glowPlane('halo-radial', amber, .78, .86)
  const landing = glowPlane('halo-radial', cyan, .78, 1.45)
  const glint = glowPlane('halo-radial', white, .79, 1.78)
  const edgeGlow = [-1, 1].map(() => box(ZERO, ZERO, cyan, undefined, 2.65, .58))
  const trail = Array.from({ length: 3 }, () => box(ZERO, ZERO, cyan, undefined, 1.4))
  const fracture = Array.from({ length: 3 }, () => box(ZERO, ZERO, white, undefined, 1.82))
  for (const id of [ring, shadow, landing]) Transform.getMutable(id).rotation = horizontalPlane
  Billboard.create(glint)
  const all = [panel, ...chips, ring, shadow, landing, glint, ...edgeGlow, ...trail, ...fracture]
  all.forEach(id => setScale(id, 0))
  let showing = false
  return (glass: GlassView | undefined, frame: Frame, time: number, effects: SceneEffects) => {
    if (!glass || glass.stage === 'overhead') {
      placeCollider(collider)
      if (showing) all.forEach(entity => setScale(entity, 0))
      showing = false
      return
    }
    showing = true
    const { position, origin, stage, progress, age, yaw } = glass
    const falling = stage === 'falling'
    const exiting = stage === 'fallingOut'
    const broken = stage === 'broken'
    const ready = stage === 'ready' || stage === 'cracked'
    const floor = point(position.x, Y + .116, position.z)
    const pose = Transform.getMutable(panel)
    const fall = Vector3.lerp(origin, position, progress)
    fall.y = origin.y + (position.y - origin.y) * progress ** 1.68
    pose.position = exiting ? point(position.x + age * .8, position.y - age * 3 - age ** 2 * 7.1, position.z) :
      falling ? fall : position
    const fixed = Quaternion.fromEulerDegrees(0, yaw * 180 / Math.PI, 0)
    pose.rotation = falling ? Quaternion.multiply(fixed, Quaternion.fromEulerDegrees(360 * progress, 0, 360 * progress)) :
      exiting ? Quaternion.multiply(fixed, Quaternion.fromEulerDegrees(115 * progress, 29 * progress, 125 * progress)) : fixed
    pose.scale = broken ? ZERO : reflectorScale
    placeCollider(collider, ready ? position : undefined)
    if (ready && Transform.get(collider).rotation.y !== fixed.y) Transform.getMutable(collider).rotation = fixed
    const light = Transform.getMutable(glint)
    light.position = pose.position
    const confirm = effects.cover?.paneId === glass.id ? effects.cover.pulse : 0
    const notice = stage === 'ready' && frame.teachingGlass === glass.id ?
      .44 + (effects.softFlashes ? 0 : .20 * Math.sin(time * 9) ** 2) : 0
    const beam = frame.counter
    const proximity = beam?.stage === 'tracking' && stage === 'ready' ?
      saturate(1 - Math.hypot(position.x - beam.to.x, position.z - beam.to.z) / 7.0) : 0
    const shine = stage === 'cracked' ? .9 + .65 * Math.sin(time * 33) ** 2 : ready ? .72 + notice + proximity + confirm * .4 : .31
    light.scale = broken ? ZERO : point(shine, shine, 1)
    edgeGlow.forEach((id, i) => {
      const energy = notice + confirm * .8 + proximity * (1.1 + .22 * Math.sin(time * 23 + i))
      const side = i ? 1 : -1
      const a = Vector3.rotate(point(-GLASS_HALF_WIDTH * .88, -.83, side * GLASS_HALF_THICKNESS), fixed)
      const b = Vector3.rotate(point(GLASS_HALF_WIDTH * .88, -.83, side * GLASS_HALF_THICKNESS), fixed)
      if (energy > .02) segment(id, Vector3.add(position, a), Vector3.add(position, b), .065 + energy * .095, .11)
      else setScale(id, 0)
    })
    const decal = Transform.getMutable(ring)
    decal.position = floor
    decal.rotation = Quaternion.multiply(Quaternion.fromEulerDegrees(0, time * 30 % 360, 0), horizontalPlane)
    const live = stage === 'ready' && frame.counter?.stage !== 'rebound'
    decal.scale = ready ? point(5.45 + notice * .65, 5.45 + notice * .65, 1) : ZERO
    const warning = Transform.getMutable(shadow)
    warning.position = floor
    const area = falling ? 2.15 + progress * 3.41 : 0
    warning.scale = point(area, area, 1)
    const hit = Transform.getMutable(landing)
    hit.position = point(floor.x, floor.y + .01, floor.z)
    const wave = (ready || broken) ? (2.6 + age * 5.1) * Math.max(0, 1 - age * 3.1) : 0
    hit.scale = point(wave, wave, 1)
    fracture.forEach((id, i) => {
      if (stage !== 'cracked') {
        setScale(id, 0)
        return
      }
      const a = Vector3.rotate(reflectorFracture[i], fixed)
      const b = Vector3.rotate(reflectorFracture[i + 1], fixed)
      segment(id, Vector3.add(position, a), Vector3.add(position, b), .036)
    })
    const haloDir = Vector3.normalize(point(position.x - frame.boss.x, 0, position.z - frame.boss.z))
    trail.forEach((id, i) => {
      const a = Vector3.add(floor, Vector3.scale(haloDir, 2.13 + i * .44))
      const b = Vector3.add(a, Vector3.scale(haloDir, .29))
      if (live) segment(id, a, b, .077, .029)
      else setScale(id, 0)
    })
    chips.forEach((item, i) => {
      if (!broken && !falling) {
        setScale(item, 0)
        return
      }
      const t = Transform.getMutable(item)
      const a = i * 2.39996
      const center = falling ? fall : pose.position
      const distance = .36 + age * (3.2 + i * .52)
      t.position = point(center.x + Math.cos(a) * distance,
        center.y + age * (2.85 + i * .31) - age * age * 6.4, center.z + Math.sin(a) * distance)
      t.rotation = Quaternion.fromEulerDegrees(i * 37 + age * 440, i * 29 + age * 317, a * 61)
      setScale(item, (.16 + i * .021) * (1 - saturate(age / .78)))
    })
  }
}

export type KnockoutEffect = { point: Vec; rotation: Quaternion; fall: boolean }

export function buildKnockout() {
  const flash = glowPlane('halo-radial', gold, .89, 2.3)
  const smoke = glowPlane('halo-radial', steel, .28, .24)
  Billboard.create(flash)
  Billboard.create(smoke)
  const ring = glowPlane('foundry/alignment', amber, .82, 1.4)
  Transform.getMutable(ring).rotation = horizontalPlane
  const pieces = [
    { center: point(0, .94, 0), width: .51, height: .51, depth: .29, count: 12 },
    { center: point(0, 1.40, 0), width: .35, height: .32, depth: .30, count: 6 },
    { center: point(-.33, .88, 0), width: .18, height: .49, depth: .18, count: 5 },
    { center: point(.33, .88, 0), width: .18, height: .49, depth: .18, count: 5 },
    { center: point(-.13, .33, 0), width: .23, height: .64, depth: .20, count: 5 },
    { center: point(.13, .33, 0), width: .23, height: .64, depth: .20, count: 5 },
  ].flatMap(({ center, width, height, depth, count }, part) => Array.from({ length: count }, (_, i) => {
    const index = part * 13 + i
    return {
      entity: box(ZERO, ZERO, index % 4 === 0 ? white : index % 3 === 0 ? gold : cyan, undefined, 1.7),
      offset: point(center.x + Math.sin(index * 3.31) * width / 2,
        center.y + ((i + .5) / count - .5) * height, center.z + Math.cos(index * 3.31) * depth / 2),
      angle: index * 2.39996, speed: .65 + (index % 6) * .39, size: .057 + (index % 4) * .029,
    }
  }))
  const streaks = Array.from({ length: 8 }, (_, i) => box(ZERO, ZERO, i % 3 ? amber : white, undefined, 2.2))
  const visuals = [flash, smoke, ring, ...pieces.map(piece => piece.entity), ...streaks]
  visuals.forEach(entity => setScale(entity, 0))
  let visible = false

  return (effect: KnockoutEffect | undefined, age = 0) => {
    if (!effect || age > 1.85) {
      if (visible) visuals.forEach(entity => setScale(entity, 0))
      visible = false
      return
    }
    visible = true
    const { point: origin, rotation, fall } = effect
    const chest = point(origin.x, origin.y + (fall ? .42 : 1.06), origin.z)
    const split = Math.max(0, age - DISSOLVE_START)
    const burst = age < DISSOLVE_START ? 1.38 * Math.exp(-age * 7.3) :
      2.8 * Math.exp(-split * 9.2)
    const glow = Transform.getMutable(flash)
    glow.position = chest
    glow.scale = point(burst, burst, 1)
    const floor = Transform.getMutable(ring)
    floor.position = point(origin.x, origin.y + .07, origin.z)
    const wave = (1.2 + split * 8.1) * Math.max(0, 1 - split * 1.46)
    floor.scale = point(wave, wave, 1)
    const plume = Transform.getMutable(smoke)
    plume.position = point(origin.x, chest.y + split * (fall ? -.8 : .41), origin.z)
    const cloud = split > .11 ? (1.4 + split * 2.8) * Math.max(0, 1 - split / 1.57) : 0
    plume.scale = point(cloud, cloud * 1.18, 1)
    for (const { entity, offset, angle, speed, size } of pieces) {
      const time = split - (fall ? .075 * (1.6 - offset.y) : .12 * offset.y)
      const drift = Math.max(0, time)
      const spread = drift * speed
      const lift = fall ? -drift * (1 + speed) - drift ** 2 * 2.4 : drift * (1.5 + speed * .24) - drift ** 2 * 2.15
      const part = Transform.getMutable(entity)
      const start = Vector3.rotate(offset, rotation)
      part.position = point(origin.x + start.x + Math.cos(angle) * spread, origin.y + start.y + lift,
        origin.z + start.z + Math.sin(angle) * spread)
      part.rotation = Quaternion.fromEulerDegrees(angle * 24 + drift * 210, angle * 45 + drift * 170, drift * 135)
      const fade = age >= DISSOLVE_START ? Math.max(0, 1 - drift / 1.27) : 0
      part.scale = point(size * fade, size * (1.3 + spread * .52) * fade, size * fade)
    }
    streaks.forEach((entity, i) => {
      const angle = i * 2.39996
      const spread = .16 + split * (3.4 + i * .24)
      const tip = point(chest.x + Math.cos(angle) * spread, chest.y + (fall ? -2.8 : .5 + Math.sin(angle)) * spread * .30,
        chest.z + Math.sin(angle) * spread)
      const thickness = age >= DISSOLVE_START ? .065 * Math.max(0, 1 - split * 2) : 0
      if (thickness > .002) segment(entity, Vector3.lerp(chest, tip, .68), tip, thickness)
      else setScale(entity, 0)
    })
  }
}

function buildCoreRupture() {
  const flare = glowPlane('halo-radial', white, .93, 2.36)
  Billboard.create(flare)
  const secondary = glowPlane('halo-radial', amber, .83, 1.94)
  Billboard.create(secondary)
  const burstRing = glowPlane('foundry/alignment', amber, .92, 1.85)
  const shockwave = glowPlane('foundry/alignment', cyan, .82, 1.48)
  const ventFlashes = [-1, 1].map(() => {
    const id = glowPlane('halo-radial', gold, .86, 1.5)
    Billboard.create(id)
    return id
  })
  const debris = Array.from({ length: 22 }, (_, i) => box(ZERO, ZERO, i % 4 === 0 ? gold : i % 3 ? steel : cyan,
    undefined, i % 3 ? .25 : 1.70))
  const all = [flare, secondary, burstRing, shockwave, ...debris, ...ventFlashes]
  all.forEach(id => setScale(id, 0))
  let active = false
  let ruptureCenter: Vec | undefined
  return (frame: Frame, effects: SceneEffects) => {
    if (frame.stage !== 'won' || frame.resultAge === undefined || frame.resultAge > VICTORY_TIMING.surface) {
      if (active) all.forEach(id => setScale(id, 0))
      active = false
      ruptureCenter = undefined
      return
    }
    active = true
    const elapsed = frame.resultAge
    const flashLimit = effects.softFlashes ? .30 : 1
    if (!ruptureCenter || elapsed <= VICTORY_TIMING.failure) ruptureCenter = frame.boss
    const ring = CANNON_IMPACT
    const { failure, rupture, surface } = VICTORY_TIMING
    const ignition = Math.max(0, elapsed - rupture)
    const heat = ignition > 0 ? (1 - smooth((ignition - .65) / (surface - rupture - .80))) : 0
    const pulse = (at: number, duration: number) => Math.sin(Math.PI * saturate((elapsed - at) / duration))
    const t = Transform.getMutable(flare)
    t.position = elapsed < rupture ? frame.boss : ring
    const bloom = 4.7 * pulse(0, .40) + 3.8 * pulse(failure, .43) +
      20 * pulse(rupture, .90)
    t.scale = point((bloom) * flashLimit, (bloom) * flashLimit, 1)
    const sparks = Transform.getMutable(secondary)
    const leftBlast = pulse(rupture + .31, .61)
    const rightBlast = pulse(rupture + .65, .74)
    sparks.position = elapsed < rupture ? point(frame.boss.x - 2, frame.boss.y, frame.boss.z - .61) :
      point(ring.x, ring.y + .38 * heat, ring.z - .68)
    const cluster = pulse(failure, .36) * 4.8 + (leftBlast + rightBlast) * 6.1 +
      Math.min(1, Math.max(0, ignition / .5)) * 8.2 * heat
    const residualGlow = effects.softFlashes ? cluster * .57 : cluster
    sparks.scale = point(residualGlow, residualGlow, 1)
    const shock = Transform.getMutable(burstRing)
    shock.position = point(ring.x, ring.y, ring.z - ignition * 12.9)
    const spread = ignition > 0 ? (4 + ignition * 41) * (1 - smooth((ignition - .47) / .67)) : 0
    shock.scale = point((spread) * flashLimit, (spread) * flashLimit, 1)
    const second = Transform.getMutable(shockwave)
    second.position = point(ring.x, ring.y - .2, ring.z - ignition * 8.1)
    const aftershock = (13 + ignition * 22) * pulse(rupture + .36, 1.10)
    second.scale = point((aftershock) * flashLimit, (aftershock) * flashLimit, 1)
    ventFlashes.forEach((id, i) => {
      const direction = i === 0 ? -1 : 1
      const venting = pulse(rupture + .24 + i * .36, .81) + .28 * pulse(rupture + 1.1 + i * .38, .92)
      const size = 8.2 * venting * flashLimit
      const t = Transform.getMutable(id)
      t.position = point(ring.x + direction * (7.8 + Math.min(ignition, 1.4) * 1.25),
        ring.y + 1.9 - Math.min(ignition, 1.4) * 1.14, ring.z - 1.2)
      t.scale = point(size, size * .82, 1)
    })
    debris.forEach((entity, i) => {
      const shellPiece = i < 8
      const at = shellPiece ? failure + Math.floor(i / 4) * .52 + i % 4 * .06 : rupture + i % 3 * .14
      const drift = elapsed - at
      if (drift < 0 || drift > 1.68 || (effects.performance && i % 2 !== 0)) { setScale(entity, 0); return }
      const origin = shellPiece ? ruptureCenter ?? frame.boss : ring
      const angle = i * 2.39996
      const speed = 3.7 + i % 6 * 1.38
      const piece = Transform.getMutable(entity)
      piece.position = point(origin.x + Math.cos(angle) * drift * speed,
        origin.y + drift * ((shellPiece ? -.9 : 2.6) + i % 5 * .94) - drift ** 2 * 6.8,
        origin.z - Math.abs(Math.sin(angle)) * drift * speed)
      piece.rotation = Quaternion.fromEulerDegrees(120 * drift + i * 9, i * 51 + drift * 173, drift * 252)
      const size = (.19 + i % 4 * .103) * (1 - smooth((drift - .70) / .98))
      piece.scale = point(size, size * .9, size * 2.7)
    })
  }
}


export type CelebrationLook = {
  bodyShape: string
  skinColor?: Color3
  hairColor?: Color3
  eyeColor?: Color3
  wearables: string[]
}
export type CelebrationView = { looks: readonly (CelebrationLook | undefined)[]; age: number; seed: number }

type SceneEffects = { celebration?: CelebrationView; performance: boolean; softFlashes: boolean; clockRate?: number; hideOutro?: boolean; bossStaggered?: boolean;
  cameraPosition?: Vec; playerFeet?: Vec; cover?: { paneId: number; pulse: number } }

function buildOpeningIgnition() {
  const halo = glowPlane('halo-radial', amber, .89, 1.61)
  Billboard.create(halo)
  const pressure = glowPlane('foundry/alignment', amber, .83, 1.54)
  const ignitionTraces = [-1, 1].map(() => box(ZERO, ZERO, amber, undefined, 1.9, .36))
  const relayTraces = [-1, 1].map(side => ({
    id: box(ZERO, ZERO, gold, undefined, 2.07),
    from: point(CENTER + side * 17.25, 19.92, 43.62),
    to: point(CENTER + side * 12.96, 23.34, 43.82),
  }))
  const vents = [-1, 1].map(sign => ({
    sign, fire: flame('jet'), smoke: plume(.68),
    position: point(CENTER + sign * 15.5, Y - 1.15, 33.8),
  }))
  const sparks = Array.from({ length: 18 }, () => model('foundry/sparks'))
  const visuals = [halo, pressure, ...ignitionTraces, ...relayTraces.map(trace => trace.id),
    ...vents.map(vent => vent.smoke), ...sparks]
  visuals.forEach(id => setScale(id, 0))
  let visible = false
  return (frame: Frame, eye: Vec, effects: SceneEffects) => {
    const age = frame.openingAge
    if (age === undefined || age < OPENING_TIMING.foundry - .2) {
      if (visible) {
        visuals.forEach(id => setScale(id, 0))
        vents.forEach(vent => vent.fire.hide())
      }
      visible = false
      return
    }
    visible = true
    const { foundry, sentinel, chargeOrder, handoff, results } = OPENING_TIMING
    const windup = smooth((age - foundry - .30) / (sentinel - foundry - .30))
    const fade = 1 - smooth((age - handoff + .36) / (results - handoff + .36))
    const wake = Math.max(0, age - sentinel + .08)
    const reveal = Math.sin(Math.PI * saturate(wake / 1.06))
    const iris = Transform.getMutable(halo)
    iris.position = eye
    const bloom = (.30 * windup + reveal * (effects.softFlashes ? .72 : 1.88)) * fade
    iris.scale = point(bloom, bloom, 1)
    const ring = Transform.getMutable(pressure)
    ring.position = point(CENTER, 23.3, 43.62)
    ring.rotation = Quaternion.fromEulerDegrees(0, 0, age * -21)
    const relayPulse = Math.sin(Math.PI * saturate((age - foundry) / 1.76))
    const surge = relayPulse * 12 + (13 + Math.min(wake, 1.6) * 12) * Math.sin(Math.PI * saturate(wake / 1.72))
    const orderPulse = Math.sin(Math.PI * saturate((age - chargeOrder - .46) / 1.42))
    const radius = (surge + orderPulse * 17) * (effects.softFlashes ? .43 : .85)
    ring.scale = point(radius, radius, 1)
    relayTraces.forEach(({ id, from, to }, i) => {
      const travel = (age - foundry - .13 - i * .11) / 1.30
      const head = Vector3.lerp(from, to, saturate(travel))
      const tail = Vector3.lerp(from, to, saturate(travel - .34))
      segment(id, tail, head, effects.softFlashes ? .11 : .19)
    })
    ignitionTraces.forEach((id, i) => {
      const side = i === 0 ? -1 : 1
      const ignition = Math.sin(Math.PI * saturate((age - sentinel + .42 - i * .18) / .88))
      const charge = Math.sin(Math.PI * saturate((age - chargeOrder - i * .23) / 1.56))
      const arc = Math.max(ignition, charge)
      if (arc <= .02 || effects.performance) {
        setScale(id, 0)
        return
      }
      segment(id, point(CENTER + side * 8.3, 24.8, 43.3),
        point(frame.boss.x + side * 1.8, frame.boss.y + .38, frame.boss.z), arc * (effects.softFlashes ? .065 : .138))
    })
    for (const { sign, fire, smoke, position } of vents) {
      const stagger = smooth((age - foundry - (sign < 0 ? .36 : .92)) / (sentinel - foundry - .50))
      const lift = stagger * fade * (effects.softFlashes ? .80 : .78 + .16 * Math.sin(age * 2.8 + sign))
      fire.draw(position, point(lift * 3.0, lift * 6.8, lift * 2.6), age, sign + 1, effects.performance)
      const haze = Transform.getMutable(smoke)
      haze.position = point(position.x - sign * .60, position.y + 3.15 + windup * 3.5, position.z)
      haze.scale = effects.performance ? ZERO : point(4.2 * lift, 6.8 * lift, 1)
    }
    sparks.forEach((id, i) => {
      const side = i % 2 ? -1 : 1
      const progress = (age * (.18 + i % 4 * .021) + i * .618) % 1
      const t = Transform.getMutable(id)
      t.position = point(CENTER + side * (15.5 - progress * 6.3) + Math.sin(i * 2.4) * 1.8,
        Y + .45 + progress * (6 + i % 5 * .95), 33.8 - progress * (7.8 + i % 4 * 1.4))
      t.rotation = Quaternion.fromEulerDegrees(0, i * 47, 32 + progress * 98)
      const glow = effects.performance && i >= 6 ? 0 : Math.sin(progress * Math.PI) * windup * fade
      t.scale = point(glow * .64, glow * .74, glow * .52)
    })
  }
}

function buildCannonFeed() {
  const core = box(ZERO, ZERO, [1, .91, .67], undefined, 3.2)
  const sheath = box(ZERO, ZERO, amber, undefined, 1.75, .63)
  const intake = glowPlane('halo-radial', gold, .83, 1.40)
  const crown = glowPlane('foundry/alignment', amber, .85, 1.46)
  const flash = glowPlane('halo-radial', white, .67, 1.74)
  Billboard.create(flash)
  const conduits = Array.from({ length: 8 }, (_, i) => box(ZERO, ZERO,
    i % 2 ? gold : amber, undefined, 1.86, .75))
  for (const id of [intake, crown]) {
    Transform.getMutable(id).position = point(CANNON_RECEIVER.x, CANNON_RECEIVER.y, CANNON_RECEIVER.z - .18)
  }
  return (age: number, eye: Vec, effects: SceneEffects) => {
    const { aim, feed: fireAt, city } = DEFEAT_TIMING
    const feed = age - fireAt
    const travel = saturate(feed / .28)
    const gain = smooth((feed - .23) / (city - fireAt - .48))
    const tail = smooth((age - city + .31) / .31)
    const width = smooth(feed / .16) * (.78 + .22 * gain) * (1 - tail) * (effects.softFlashes ? .76 : 1)
    const head = Vector3.lerp(eye, CANNON_RECEIVER, travel)
    const base = Vector3.lerp(eye, CANNON_RECEIVER, tail * .86)
    segment(core, base, head, .16 * width)
    segment(sheath, base, head, .73 * width)
    const dim = effects.softFlashes ? .55 : 1
    const locks = smooth((age - aim) / (fireAt - aim))
    const flare = Transform.getMutable(flash)
    flare.position = travel < 1 ? eye : CANNON_RECEIVER
    const size = (travel < 1 ? locks * (1.40 + width) :
      (2.1 + 5.2 * gain) * smooth((feed - .17) / .22)) * dim
    flare.scale = point(size, size, 1)
    const glow = (2.8 * locks + 7.7 * gain) * dim
    Transform.getMutable(intake).scale = point(glow, glow, 1)
    const ring = Transform.getMutable(crown)
    ring.rotation = Quaternion.fromEulerDegrees(0, 0, age * 18 + Math.max(0, feed) * gain * 24)
    const radius = locks * 4.4 + gain * 6.7
    ring.scale = point(radius, radius, 1)
    conduits.forEach((id, i) => {
      if (effects.performance && i % 2) { setScale(id, 0); return }
      const angle = (i + .5) * TAU / conduits.length
      const progress = saturate((feed - .29 - i % 4 * .22) / 1.08)
      const near = 3.3 + progress * 4.7
      const far = near + 1.5 * Math.sin(progress * Math.PI)
      const contact = (r: number) => point(CANNON_RECEIVER.x + Math.cos(angle) * r,
        CANNON_RECEIVER.y + Math.sin(angle) * r, CANNON_RECEIVER.z + .18 + progress * .79)
      segment(id, contact(near), contact(far), .18 * dim)
    })
  }
}

const CANAL_STATION_SCALE = .68
const CANAL_CIVILIAN_SCALE = .84
const cityVehicles = ['taxi', 'patrol', 'cargo', 'ferry'].flatMap(name =>
  ['colony-cinematic-' + name, 'colony-cinematic-' + name + '-lights'])
const cityFragments = ['1', '2', '3'].map(index => 'colony-streetscape-fragment-' + index)
const meridianUrban = 'meridian-urban/'
const cityStrike = point(CENTER, COLONY_GROUND + .07, CENTER)
const cityOrigin = point(CENTER, COLONY_GROUND, CENTER)
const towerCrown = point(0, 6.74, 0)
const towerTarget = Vector3.add(cityOrigin, towerCrown)
const cannonMount = point(0, -1.88, .45)
const emitterExit = 2.34
const powerSectorOffsets = [0, 1.05, 2.10]
type ColonyShot = MeridianShot

function buildBoarding(city: Entity, invader: Entity) {
  const panel = model('foundry/warship-breach-panel', BOARDING_HATCH, invader, 'Warship access armor')
  const ship = model('foundry/boarding-skiff', ZERO, city, 'Meridian boarding skiff')
  const drone = group(ZERO, city, 'Boarding crew pulse drone')
  cylinder(ZERO, point(.66, .115, .66), steel, drone)
  cylinder(point(0, -.045, 0), point(.59, .046, .59), cyan, drone, 2.05)
  cylinder(point(0, .062, 0), point(.41, .038, .41), ink, drone)
  const exhaust = glowPlane('halo-radial', cyan, .66, 1.28)
  const impact = glowPlane('halo-radial', gold, .86, 1.86)
  const heatedEdge = glowPlane('halo-radial', amber, .60, 1.10)
  const smoke = glowPlane('foundry/smoke', [.32, .29, .34], .65, .17)
  for (const id of [exhaust, impact, heatedEdge, smoke]) {
    Transform.getMutable(id).parent = city
    Billboard.create(id)
  }
  const beam = box(ZERO, ZERO, cyan, city, 2.36)
  const core = box(ZERO, ZERO, white, city, 3.1)
  const scraps = Array.from({ length: 9 }, (_, i) => box(ZERO, ZERO, i % 3 ? steel : amber, city, i % 3 ? .48 : 1.72))
  setScale(ship, 0)
  setScale(drone, 0)

  return (age: number, effects: SceneEffects) => {
    const t = OPENING_TIMING
    if (age < t.boarding - .14) return
    const { skiff, drone: escort, breach, outbound } = openingBoarding(age)
    const elapsed = age - t.breach
    const shipPose = Transform.getMutable(ship)
    shipPose.position = Vector3.subtract(skiff, cityOrigin)
    shipPose.rotation = Quaternion.fromLookAt(skiff, outbound)
    setScale(ship, .98)
    Transform.getMutable(drone).position = Vector3.subtract(escort, cityOrigin)
    setScale(drone, 1 - smooth((elapsed - 1.20) / .59))

    const jet = Transform.getMutable(exhaust)
    jet.position = Vector3.add(shipPose.position, Vector3.rotate(point(0, -.04, -1.06), shipPose.rotation))
    const throttle = (.64 + .57 * smooth(elapsed / .72)) *
      (effects.softFlashes ? .92 : .92 + .08 * Math.sin(age * 29))
    jet.scale = point(1.38 * throttle, .68 * throttle, 1)

    const release = Math.max(0, elapsed)
    if (elapsed >= 0) {
      const knockedOut = Transform.getMutable(panel)
      knockedOut.position = Vector3.add(BOARDING_HATCH, point(-.36 * release, -2.85 * release - 1.25 * release ** 2, -.85 * release))
      knockedOut.rotation = Quaternion.fromEulerDegrees(release * 111, release * 22, release * -89)
    }
    const origin = Vector3.subtract(escort, cityOrigin)
    const hit = Vector3.subtract(breach, cityOrigin)
    const travel = saturate((elapsed + .24) / .24)
    const flash = Math.sin(Math.PI * saturate(release / .53))
    const lightLevel = effects.softFlashes ? .42 : 1
    const streak = elapsed < -.24 || elapsed > .15 ? 0 : (1 - smooth((elapsed + .01) / .16)) * lightLevel
    const head = Vector3.lerp(origin, hit, travel)
    const tail = Vector3.lerp(origin, hit, saturate(travel - .65))
    segment(beam, tail, head, streak * .16)
    segment(core, tail, head, streak * .059)
    const flare = Transform.getMutable(impact)
    flare.position = hit
    flare.scale = point(5.05 * flash * lightLevel, 4.45 * flash * lightLevel, 1)
    const heat = Transform.getMutable(heatedEdge)
    heat.position = Vector3.add(hit, point(0, .08, -.12))
    const ember = smooth(release / .12) * (1 - smooth((release - .53) / 1.14)) * 2.45
    heat.scale = point(ember, ember * .63, 1)
    const plume = Transform.getMutable(smoke)
    plume.position = Vector3.add(hit, point(-release * .64, -.35 - release * .79, -release * .87))
    const billow = smooth(release / .62) * (1 - smooth((release - .62) / 1.50))
    plume.scale = point(billow * (2.2 + release), billow * 1.7, 1)

    scraps.forEach((id, index) => {
      const time = elapsed - (index % 3) * .043
      if (time < 0 || time >= 1.72 || (effects.performance && index % 2 === 1)) {
        setScale(id, 0)
        return
      }
      const angle = index * 2.4
      const speed = 1.35 + index % 4 * .61
      const piece = Transform.getMutable(id)
      piece.position = Vector3.add(hit, point(Math.cos(angle) * time * speed,
        -(1.35 + index % 3 * .35) * time - time ** 2, Math.sin(angle) * time * speed))
      piece.rotation = Quaternion.fromEulerDegrees(124 * time, 86 * time + index * 19, -148 * time)
      const size = (.095 + index % 4 * .055) * (1 - smooth((time - .65) / 1.07))
      piece.scale = point(size * 2.6, size * .64, size)
    })
  }
}

function buildInvasion(city: Entity, shot: ColonyShot) {
  const invader = model('foundry/alien-warship', ZERO, city, 'Alien warship')
  const boarding = shot === 'arrival' ? buildBoarding(city, invader) : undefined
  const emitter = model(shot === 'relief' ? 'foundry/orbital-emitter-cold' : 'foundry/orbital-emitter', ZERO, city, 'Orbital cannon emitter')
  const muzzleGlow = glowPlane('halo-radial', amber, .70, 1.53)
  Transform.getMutable(muzzleGlow).parent = city
  Billboard.create(muzzleGlow)
  const escape = shot === 'relief' ? {
    skiff: model('foundry/boarding-skiff', ZERO, city, 'Meridian defenders’ escape skiff'),
    exhaust: glowPlane('halo-radial', cyan, .82, 1.65),
    flare: glowPlane('halo-radial', gold, .86, 2.14),
    smoke: [-1, 0, 1].map(() => glowPlane('foundry/smoke', [.37, .26, .30], .88, .24)),
    shock: glowPlane('foundry/alignment', amber, .76, 1.43),
    hullFire: [-1, 0, 1].map(() => glowPlane('halo-radial', amber, .78, 1.72)),
    fragments: Array.from({ length: 9 }, () =>
      model('foundry/warship-fragment', ZERO, city, 'Ruptured warship armor')),
  } : undefined
  if (escape) for (const entity of [escape.exhaust, escape.flare, escape.shock, ...escape.hullFire, ...escape.smoke]) {
    Transform.getMutable(entity).parent = city
    Billboard.create(entity)
  }
  const targeting = shot === 'arrival' ? {
    aim: box(ZERO, ZERO, red, city, 1.33, .35),
    contact: glowPlane('foundry/alignment', red, .77, 1.52),
  } : undefined
  if (targeting) {
    const contact = Transform.getMutable(targeting.contact)
    contact.parent = city
    contact.position = towerCrown
    Billboard.create(targeting.contact)
  }
  return (age: number, effects: SceneEffects) => {
    const arrival = boarding ? openingWarship(age) : undefined
    const advance = arrival?.advance ?? 1
    const flyby = escape ? victoryFlyby(age) : undefined
    const retreat = flyby?.retreat ?? 0
    const blastAge = age - VICTORY_TIMING.detonation
    const hull = Transform.getMutable(invader)
    const size = WARSHIP_SCALE
    const hullPosition = flyby?.warship ?? arrival?.position
    hull.position = hullPosition ? Vector3.subtract(hullPosition, cityOrigin) : point(-.6, 14.5, 8.7)
    hull.rotation = arrival?.rotation ?? Quaternion.fromEulerDegrees(-1.5 - retreat * 9,
      -19 + retreat * 46, -.9 + retreat * 18)
    hull.scale = escape && blastAge > .27 ? ZERO : point(size, size, size)

    const barrel = Transform.getMutable(emitter)
    barrel.position = Vector3.add(hull.position, Vector3.rotate(Vector3.scale(cannonMount, size), hull.rotation))
    const strikeAngle = Quaternion.fromLookAt(barrel.position, towerCrown)
    const restAngle = Quaternion.fromLookAt(ZERO, Vector3.rotate(point(.06, -.56, .82), hull.rotation))
    barrel.rotation = shot === 'strike' ? strikeAngle : Quaternion.slerp(restAngle, strikeAngle, advance * (1 - .95 * retreat))
    barrel.scale = hull.scale
    const muzzle = Vector3.add(barrel.position, Vector3.rotate(point(0, 0, emitterExit * size), barrel.rotation))
    const glow = Transform.getMutable(muzzleGlow)
    glow.position = muzzle
    const fire = shot === 'strike' ? smooth((age - DEFEAT_TIMING.city + .08) /
      (DEFEAT_TIMING.launch - DEFEAT_TIMING.city + .08)) *
      (1 - smooth((age - DEFEAT_TIMING.impact - .10) / .84)) : 0
    const charge = shot === 'relief' ? .85 * (1 - smooth((age - VICTORY_TIMING.surface) / 2.35)) :
      shot === 'arrival' ? .30 + advance * .86 : .83 + fire * (effects.softFlashes ? 1.03 : 2.75)
    glow.scale = escape && blastAge > 0 ? ZERO : point(charge * 3.22, charge * 2.55, 1)
    if (escape && flyby) {
      const departing = age - VICTORY_TIMING.escape
      const skiff = Transform.getMutable(escape.skiff)
      skiff.position = Vector3.subtract(flyby.skiff, cityOrigin)
      skiff.rotation = Quaternion.fromEulerDegrees(-8, 38, -12 * Math.sin(saturate(departing / 2) * Math.PI))
      const visible = departing >= 0 && age < VICTORY_TIMING.relief + .65
      setScale(escape.skiff, visible ? .84 : 0)
      const exhaust = Transform.getMutable(escape.exhaust)
      exhaust.position = Vector3.add(skiff.position, Vector3.rotate(point(0, .16, 1.16), skiff.rotation))
      const plume = visible ? .95 + Math.sin(departing * 17) * (effects.softFlashes ? .03 : .17) : 0
      exhaust.scale = point(plume * 2.35, plume * .58, 1)

      const origin = Vector3.subtract(victoryFlyby(VICTORY_TIMING.detonation).warship, cityOrigin)
      const flash = blastAge < 0 ? 0 : Math.sin(Math.PI * saturate(blastAge / .76))
      const lightLevel = effects.softFlashes ? .45 : 1
      const blast = Transform.getMutable(escape.flare)
      blast.position = origin
      blast.scale = point(flash * 12.8 * lightLevel, flash * 9.5 * lightLevel, 1)
      const shock = Transform.getMutable(escape.shock)
      shock.position = origin
      const spread = (10 + Math.max(0, blastAge) * 11) * Math.sin(Math.PI * saturate(blastAge / 1.5))
      shock.scale = point(spread * lightLevel, spread * .72 * lightLevel, 1)
      escape.hullFire.forEach((id, index) => {
        const t = Transform.getMutable(id)
        const offset = index - 1
        const burn = Math.sin(Math.PI * saturate((blastAge + .57 - index * .23) / 2.0))
        const expansion = Math.max(0, blastAge)
        t.position = Vector3.add(blastAge < 0 ? hull.position : origin,
          point(offset * (4.2 + expansion * 3.1), index * .51 + blastAge * 1.5, -2.25 - index * .55))
        t.scale = point(burn * (7.2 + expansion * 2.6) * lightLevel, burn * (4.4 + index * .87) * lightLevel, 1)
      })
      escape.smoke.forEach((id, index) => {
        const offset = index - 1
        const age = Math.max(0, blastAge - index * .095)
        const opacity = smooth(age / .33) * (1 - smooth((age - 1.04) / 1.42))
        const cloud = Transform.getMutable(id)
        cloud.position = Vector3.add(origin, point(offset * (3.3 + age * 2.6), age * 1.7 + index * .38, -.7 + age * 1.1))
        const range = opacity * (4.7 + age * 2.8)
        cloud.scale = point(range * 1.45, range, 1)
      })
      escape.fragments.forEach((id, i) => {
        const elapsed = blastAge - i * .032
        const t = Transform.getMutable(id)
        if (elapsed < 0 || elapsed >= 1.62) { setScale(id, 0); return }
        const angle = i * 2.39996
        const speed = 3.4 + (i % 4) * 2
        const ox = (i % 3 - 1) * 4.8
        t.position = Vector3.add(origin, point(ox + Math.cos(angle) * speed * elapsed,
          (1.8 + i % 4) * elapsed - 2.9 * elapsed ** 2, Math.sin(angle) * speed * elapsed))
        t.rotation = Quaternion.fromEulerDegrees(elapsed * 230 + i * 13, i * 75 + elapsed * 148, elapsed * 85)
        const debris = (i < 3 ? .92 + i * .16 : .28 + (i % 3) * .22) * (1 - smooth((elapsed - .95) / .67))
        t.scale = point(debris * 2.15, debris * (i % 3 ? .53 : .93), debris * 1.25)
      })
    }
    boarding?.(age, effects)
    if (targeting) {
      const lockAge = age - OPENING_TIMING.targetLock
      const lock = smooth(lockAge / .54)
      const head = Vector3.lerp(muzzle, towerCrown, lock)
      segment(targeting.aim, muzzle, head, lock * (effects.softFlashes ? .054 : .097))
      const contact = Transform.getMutable(targeting.contact)
      contact.rotation = Quaternion.fromEulerDegrees(0, 0, -29 * lockAge)
      const ring = smooth((lockAge - .49) / .31) * (2.15 - .92 * smooth((lockAge - .52) / .88))
      contact.scale = point(ring, ring, 1)
    }
    return Vector3.add(cityOrigin, muzzle)
  }
}

function buildMeridianTransit(city: Entity, shot: ColonyShot) {
  const station = group(point(-9.65, 0, -4.25), city, 'Canal 07 transit shelter')
  setScale(station, CANAL_STATION_SCALE)
  model('foundry/colony-station', ZERO, station, 'Canal 07 canopy and platforms')
  const practicals = model('foundry/colony-station-lights', ZERO, station, 'Canal 07 light circuit')
  const adult = model('foundry/colony-civil-adult', ZERO, station, 'Meridian adult civilian')
  const child = model('foundry/colony-civil-child', ZERO, station, 'Meridian child civilian')
  const ferry = model('foundry/colony-cinematic-ferry', ZERO, city, 'Civilian canal ferry')
  const ferryLights = model('foundry/colony-cinematic-ferry-lights', ZERO, ferry, 'Ferry running lights')
  const ferryReflection = glowPlane('halo-radial', [.39, .76, .92], .33, .36)
  const reflection = Transform.getMutable(ferryReflection)
  reflection.parent = city
  reflection.rotation = horizontalPlane
  const spray = shot === 'strike' ? [-1, 0, 1].map(side => {
    const foam = glowPlane('foundry/splashes', [.59, .83, .94], .48, .26)
    const vapor = glowPlane('foundry/smoke', [.54, .75, .86], .51, .12)
    const froth = Transform.getMutable(foam)
    froth.parent = city
    froth.rotation = horizontalPlane
    Transform.getMutable(vapor).parent = city
    Billboard.create(vapor)
    return { side, foam, vapor }
  }) : []
  const wake = [-1, 1].map(side => {
    const ribbon = glowPlane('halo-radial', [.28, .56, .68], .35, .28)
    const transform = Transform.getMutable(ribbon)
    transform.parent = city
    transform.rotation = Quaternion.fromEulerDegrees(90, side * 17, 0)
    transform.scale = ZERO
    return { side, ribbon }
  })
  const warmPool = glowPlane('halo-radial', gold, .37, .33)
  const radio = glowPlane('halo-radial', shot === 'strike' ? amber : cyan, .78, 1.19)
  const emergencyPosition = point(-.32, 2.035, -2.28)
  const emergencyLamp = shot === 'strike' ? box(emergencyPosition, ZERO, amber, station, 2.15) : undefined
  Transform.getMutable(warmPool).parent = station
  Billboard.create(radio)
  Transform.getMutable(radio).parent = station
  const warm = Transform.getMutable(warmPool)
  warm.position = point(-.55, .278, -.48)
  warm.rotation = horizontalPlane
  const beacon = Transform.getMutable(radio)
  beacon.position = shot === 'strike' ? point(emergencyPosition.x, emergencyPosition.y, emergencyPosition.z - .058) :
    point(-.32, 2.321, -2.182)

  const shade = shot === 'arrival' ? glowPlane('halo-radial', [.015, .023, .051], .68, 0) : undefined
  if (shade) {
    const cast = Transform.getMutable(shade)
    cast.parent = city
    cast.rotation = horizontalPlane
  }
  const spot = light(point(-.53, 2.25, -.76), [1, .68, .36], 1450, 3.3)
  Transform.getMutable(spot).parent = station
  let lastIntensity = -1

  return (age: number, effects: SceneEffects) => {
    const strike = age - DEFEAT_TIMING.impact
    const warning = age - OPENING_TIMING.threat
    const recovering = age - VICTORY_TIMING.relief
    const shelter = shot === 'arrival' ? smooth((warning - .2) / .85) :
      shot === 'strike' ? smooth((age - DEFEAT_TIMING.city - .3) / 1.30) :
        1 - smooth((recovering - .46) / 1.28)
    const cease = shot === 'strike' && strike > .70
    const powered = shot === 'arrival' || shot === 'relief' && recovering > .57 || shot === 'strike' && !cease
    const safeLamp = shot === 'strike' ? smooth((strike - 2.6) / .58) * .67 : powered ? 1 : .08
    setScale(practicals, powered ? 1 : 0)
    const activity = powered ? .66 + .34 * (1 - (shot === 'arrival' ? shelter : 0)) : 0
    warm.scale = point(2.84 * activity, 3.55 * activity, 1)
    const flare = safeLamp * (effects.softFlashes ? 1 : .93 + .07 * Math.sin(age * 3.45))
    beacon.scale = point(.57 * flare, .37 * flare, 1)
    if (emergencyLamp !== undefined) {
      const lampOn = safeLamp > .07
      if (lampOn !== (Transform.get(emergencyLamp).scale.x > 0))
        Transform.getMutable(emergencyLamp).scale = lampOn ? point(.176, .064, .06) : ZERO
    }
    const intensity = effects.performance ? 0 : Math.round(activity * 720 / 40) * 40
    if (lastIntensity !== intensity) {
      const fixture = LightSource.getMutable(spot)
      fixture.active = intensity > 0
      fixture.intensity = intensity
      lastIntensity = intensity
    }
    if (shade) {
      const cast = Transform.getMutable(shade)
      const passes = smooth((warning + .78) / 1.42)
      cast.position = point(-15.4 + 13.5 * passes, .272, -4.83 + 2.76 * passes)
      cast.scale = point(14.2 * passes, 9.8 * passes, 1)
    }

    const bodies = [adult, child]
    bodies.forEach((id, i) => {
      const height = CANAL_CIVILIAN_SCALE * (i ? .70 : 1)
      const response = i && shot === 'arrival' ? smooth((warning - .10) / .83) : shelter
      const t = Transform.getMutable(id)
      t.position = i ? point(.65 - .87 * response, .239, -.43 + .79 * response) :
        point(-.05 - .83 * response, .232, -.80 + 1.11 * response)
      t.rotation = Quaternion.fromEulerDegrees(-2 + (i ? -12 : -8) * response,
        (i ? 33 : 24) + (shot === 'arrival' ? 29 * response : -44 * response),
        shot === 'strike' ? -8 * response : (i ? -4.8 : 5.0) * response)
      const scale = shot === 'strike' && age >= DEFEAT_TIMING.impact - .25 ? 0 : height
      t.scale = point(scale, scale * (1 + (!effects.performance ? Math.sin(age * 4.25 + i * 1.22) * .005 : 0)), scale)
    })
    const sailor = meridianFerry(shot, age)
    const vehicle = Transform.getMutable(ferry)
    vehicle.position = sailor.position
    vehicle.rotation = Quaternion.fromEulerDegrees(sailor.pitch, sailor.yaw, sailor.roll)
    setScale(ferryLights, sailor.powered ? 1 : 0)
    reflection.position = point(sailor.position.x, .103, sailor.position.z + 2.0)
    reflection.scale = sailor.powered && !effects.performance ? point(.95, 1.62, 1) : ZERO
    for (const { side, ribbon } of wake) {
      const trail = Transform.getMutable(ribbon)
      const length = (1.25 + sailor.wake * 1.35) * sailor.wake
      trail.position = point(vehicle.position.x + side * (.41 + sailor.wake * .20), .103, vehicle.position.z - 1.63 - length * .39)
      trail.scale = sailor.powered && !effects.performance ? point(.26 * sailor.wake, length, 1) : ZERO
    }
    for (const { side, foam, vapor } of spray) {
      const moment = sailor.sprayAge - (side === 0 ? 1.22 : .12 + .08 * side)
      const splash = moment > 0 && moment < 1 ? Math.sin(Math.PI * moment) : 0
      const centerX = side === 0 ? -8.52 : -7.28 + side * (.52 + .17 * splash)
      const z = -2.65 + side * 1.15 + .17 * splash
      const froth = Transform.getMutable(foam)
      froth.position = point(centerX, .112, z)
      froth.scale = effects.performance && side !== 0 ? ZERO : point(.69 * splash, 1.33 * splash, 1)
      const mist = Transform.getMutable(vapor)
      mist.position = point(centerX, .20 + .44 * splash, z)
      mist.scale = effects.performance ? ZERO : point(.84 * splash, .70 * splash, 1)
    }
    const damage = shot === 'strike' ? smooth((strike - .35) / 1.32) : 0
    const dock = Transform.getMutable(station)
    dock.position = point(-9.65 - .14 * damage, -.10 * damage, -4.25 + .18 * damage)
    dock.rotation = Quaternion.fromEulerDegrees(-4.5 * damage, 3.1 * damage, 5.6 * damage)
  }
}

function buildColonySequence(shot: ColonyShot) {
  const city = group(cityOrigin, undefined, 'Meridian cinematic')
  model('foundry/' + meridianUrban + 'avenues', ZERO, city, 'Meridian boulevards and stonework')
  const streetLights = model('foundry/' + meridianUrban + 'avenues-lights', ZERO, city, 'Meridian avenue lamps')
  const avenueLightPools = group(ZERO, city, 'Avenue lamp pools')
  for (const [x, z] of [[-10.57, -7.71], [-4.19, -8.20], [-4.23, 1.86], [9.38, 7.83], [4.78, -7.86], [2.99, 5.13]]) {
    const pool = glowPlane('halo-radial', [1, .65, .33], .30, .44)
    const transform = Transform.getMutable(pool)
    transform.parent = avenueLightPools
    transform.position = point(x, .056, z)
    transform.rotation = horizontalPlane
    transform.scale = point(1.58, 1.22, 1)
  }
  model('foundry/colony-streetscape', ZERO, city, 'Meridian canal quays and crossings')
  const crossingLights = model('foundry/colony-streetscape-lights', ZERO, city, 'Meridian quay lights')
  // Reflections follow the same circuit as the quay fittings during the blackout.
  const quayReflections = group(ZERO, city, 'Canal reflections from the quay')
  for (const [x, z, warmth] of [[-8.12, -4.03, 1], [-7.73, -1.68, 0], [-6.34, 4.81, 1], [-6.71, 6.95, 0]]) {
    const glint = glowPlane('halo-radial', warmth ? [1, .53, .23] : [.35, .62, .88], .26, .26)
    const pose = Transform.getMutable(glint)
    pose.parent = quayReflections
    pose.position = point(x, .101, z)
    pose.rotation = horizontalPlane
    pose.scale = point(warmth ? .48 : .38, warmth ? 4.18 : 3.10, 1)
  }
  const streetDamage = shot === 'strike' ? model('foundry/colony-streetscape-damage', ZERO, city, 'Meridian strike rubble') : undefined
  if (streetDamage) setScale(streetDamage, 0)
  const invasion = buildInvasion(city, shot)
  const transit = buildMeridianTransit(city, shot)
  model('foundry/colony-night', ZERO, city, 'Meridian night vault')
  model('foundry/' + meridianUrban + 'skyline', ZERO, city, 'Distant Meridian skyline')
  const distanceHaze = model('foundry/colony-fog', ZERO, city, 'Meridian distant haze')
  const cityHaze = model('foundry/colony-fog', ZERO, city, 'Meridian drifting haze')
  function driftHaze(age: number, effects: SceneEffects, smoke = 0) {
    const far = Transform.getMutable(distanceHaze)
    far.position = point(0, -.18 + .46 * smoke, 0)
    far.scale = point(1.10, 1.06 + .22 * smoke, 1.10)
    far.rotation = Quaternion.fromEulerDegrees(0, 23 + age * .42, 0)
    const near = Transform.getMutable(cityHaze)
    near.position = point(0, -.39 + .32 * smoke + .16 * Math.sin(age * .31), 0)
    near.scale = effects.performance ? ZERO : point(.92, .66 + .29 * smoke, .92)
    near.rotation = Quaternion.fromEulerDegrees(0, 120 - age * .68, 0)
  }
  const districts = Array.from({ length: 9 }, (_, i) => {
    const x = (i % 3 - 1) * 13, z = (Math.floor(i / 3) - 1) * 13
    const id = group(point(x, 0, z), city, 'Meridian district ' + (i + 1))
    model('foundry/' + meridianUrban + 'block-' + i, ZERO, id, 'Meridian architecture ' + (i + 1))
    const lights = model('foundry/' + meridianUrban + 'block-' + i + '-lights', ZERO, id)
    const distance = Math.hypot(x, z)
    const sector = distance < 6.5 ? 0 : distance < 16 ? 1 : 2
    return { x, z, id, lights, sector }
  })
  const tower = group(ZERO, city, 'Colony signal tower')
  model('foundry/' + meridianUrban + 'relay', ZERO, tower)
  const towerLights = model('foundry/' + meridianUrban + 'relay-lights', ZERO, tower)
  function power(sectorOn: (sector: number) => boolean) {
    districts.forEach(({ lights, sector }) => setScale(lights, sectorOn(sector) ? 1 : 0))
    setScale(towerLights, sectorOn(0) ? 1 : 0)
    setScale(crossingLights, sectorOn(1) ? 1 : 0)
    setScale(quayReflections, sectorOn(1) ? 1 : 0)
    setScale(streetLights, sectorOn(1) ? 1 : 0)
    setScale(avenueLightPools, sectorOn(1) ? 1 : 0)
  }
  const traffic = MERIDIAN_ROADS.map(lane => {
    const asset = 'foundry/colony-cinematic-' + lane.vehicle
    const cab = model(asset, ZERO, city, 'Meridian road vehicle')
    const lamps = model(asset + '-lights', ZERO, cab, 'Vehicle light circuit')
    const headlight = glowPlane('halo-radial', [.55, .75, .92], .30, .40)
    const taillight = glowPlane('halo-radial', [.95, .25, .16], .44, .44)
    for (const glow of [headlight, taillight]) Transform.getMutable(glow).parent = city
    const contact = shot === 'strike' && lane.lift > 0 ? {
      dust: glowPlane('foundry/smoke', [.52, .41, .39], .58, .13),
      sparks: glowPlane('halo-radial', gold, .61, .72),
    } : undefined
    if (contact) for (const puff of Object.values(contact)) {
      Transform.getMutable(puff).parent = city
      Billboard.create(puff)
    }
    return { cab, lamps, headlight, taillight, contact }
  })
  function drawTraffic(age: number, effects: SceneEffects) {
    traffic.forEach(({ cab, lamps, headlight, taillight, contact }, i) => {
      const lane = MERIDIAN_ROADS[i]
      const pose = meridianCar(i, shot, age)
      const t = Transform.getMutable(cab)
      t.position = pose.position
      const heading = Quaternion.fromEulerDegrees(0, pose.yaw, 0)
      t.rotation = Quaternion.multiply(heading, Quaternion.fromEulerDegrees(pose.pitch, 0, pose.roll))
      const visible = !effects.performance || i < 3
      t.scale = visible ? ONE : ZERO
      setScale(lamps, pose.powered ? 1 : 0)

      const angle = pose.yaw * Math.PI / 180
      const forward = point(-Math.sin(angle), 0, -Math.cos(angle))
      const length = VEHICLE_BOUNDS[lane.vehicle].halfLength
      const floorGlow = Quaternion.multiply(heading, horizontalPlane)
      const beam = Transform.getMutable(headlight)
      beam.rotation = floorGlow
      beam.position = point(pose.position.x + forward.x * (length + .66), .051,
        pose.position.z + forward.z * (length + .66))
      beam.scale = pose.powered && visible && !effects.performance ? point(.96, 2.08, 1) : ZERO
      const stop = Transform.getMutable(taillight)
      stop.rotation = floorGlow
      stop.position = point(pose.position.x - forward.x * (length + .21), .052,
        pose.position.z - forward.z * (length + .21))
      const braking = pose.lift < .02 && pose.powered ? pose.brake : 0
      stop.scale = visible && !effects.performance ? point(braking * .95, braking * .68, 1) : ZERO
      if (contact) {
        const landing = pose.landingAge
        const impulse = landing >= 0 ? Math.sin(Math.PI * saturate(landing / .75)) : 0
        const dust = Transform.getMutable(contact.dust)
        dust.position = point(pose.position.x - forward.x * .37, .20 + impulse * .42, pose.position.z - forward.z * .37)
        dust.scale = point(impulse * 1.42, impulse * 1.16, 1)
        const spark = Transform.getMutable(contact.sparks)
        const flicker = !effects.softFlashes && landing >= 0 && landing <= .28 ? 1 - landing / .28 : 0
        spark.position = point(pose.position.x, .19, pose.position.z)
        spark.scale = effects.performance ? ZERO : point(flicker * 1.43, flicker * .87, 1)
      }
    })
  }
  const signals = [[-13.1, 8.2], [13.1, -6.55], [6.55, 14.6]].map(([x, z]) => {
    const id = glowPlane('halo-radial', [1, .36, .12], .70, 1.27)
    Billboard.create(id)
    return { id, x, z }
  })
  if (shot !== 'strike') {
    const beacon = glowPlane('halo-radial', cyan, .83, 1.45)
    Billboard.create(beacon)
    const receiver = glowPlane('foundry/alignment', cyan, .62, 1.28)
    Transform.getMutable(receiver).rotation = horizontalPlane
    const signalBreakthrough = glowPlane('halo-radial', cyan, .50, .88)
    Billboard.create(signalBreakthrough)
    const cityWon = shot === 'relief'
    return (frame: Frame, effects: SceneEffects) => {
      const age = cityWon ? frame.resultAge ?? 0 : frame.openingAge ?? 0
      driftHaze(age, effects)
      invasion(age, effects)
      transit(age, effects)
      const recovery = age - VICTORY_TIMING.relief
      const time = cityWon ? Math.max(0, age - VICTORY_TIMING.traffic) : age
      const live = cityWon ? smooth((recovery + .13) / .96) : .63
      power(i => !cityWon || recovery >= powerSectorOffsets[i])
      const broadcast = cityWon ? smooth((recovery + .18) / .46) : 0
      const flare = Transform.getMutable(signalBreakthrough)
      flare.position = point(CENTER, COLONY_GROUND + 6.90 + broadcast * .25, CENTER)
      const halo = Math.sin(Math.PI * saturate((recovery + .18) / 2.33)) *
        (effects.softFlashes ? .28 : .57) * broadcast
      flare.scale = point(2.50 * halo, 4.05 * halo, 1)
      drawTraffic(age, effects)
      const source = Transform.getMutable(beacon)
      source.position = point(CENTER, COLONY_GROUND + 6.76, CENTER)
      const blip = .82 + (effects.softFlashes ? 0 : .18 * Math.cos(age * 6))
      source.scale = point(1.04 * live * blip, 1.04 * live * blip, 1)
      const ping = Transform.getMutable(receiver)
      ping.position = point(CENTER, COLONY_GROUND + .07, CENTER)
      const expand = cityWon ? saturate((recovery + .08) / 2.67) : (time * .39 + .12) % 1
      const sweep = (2.4 + 23 * expand) * Math.sin(Math.PI * expand) * (cityWon ? live : .29)
      ping.scale = point(sweep, sweep, 1)
      signals.forEach(({ id, x, z }, i) => {
        const t = Transform.getMutable(id)
        const progress = (time * (.16 + i * .045) + i * .39) % 1
        t.position = point(CENTER + x + (i % 2 === 0 ? 1 : -1) * progress * 16,
          COLONY_GROUND + .35 + i * .11, CENTER + z)
        const lamp = .36 * Math.sin(progress * Math.PI) * live
        t.scale = point(lamp * 1.9, lamp, 1)
      })
    }
  }

  const beamLayers = [
    { id: cylinder(ZERO, ZERO, [1, .89, .64], undefined, 3.55), diameter: .59 },
    { id: cylinder(ZERO, ZERO, amber, undefined, 2.46, .79), diameter: 1.11 },
    { id: cylinder(ZERO, ZERO, red, undefined, 1.15, .34), diameter: 1.96 },
  ]
  const beamAxis = Quaternion.fromEulerDegrees(90, 0, 0)
  const beamSpan = glowPlane('halo-radial', amber, .36, .74)
  Billboard.create(beamSpan)
  const bloom = glowPlane('halo-radial', amber, .88, 1.48)
  Billboard.create(bloom)
  const wave = glowPlane('foundry/colony-streetscape-shock', amber, .91, 1.52)
  Transform.getMutable(wave).rotation = horizontalPlane
  const crest = glowPlane('foundry/colony-streetscape-shock', white, .64, 1.45)
  Transform.getMutable(crest).rotation = horizontalPlane
  const crater = glowPlane('foundry/colony-streetscape-burn', white, .92, .68)
  Transform.getMutable(crater).rotation = horizontalPlane
  const rubbleRim = model('foundry/colony-streetscape-rupture', ZERO, city, 'Fractured tower plaza')
  setScale(rubbleRim, 0)
  const dyingTower = glowPlane('halo-radial', cyan, .72, 1.35)
  Billboard.create(dyingTower)
  const clouds = districts.map(() => {
    const smoke = glowPlane('foundry/smoke', [.51, .42, .45], .94, .29)
    Billboard.create(smoke)
    return smoke
  })
  const pieces = Array.from({ length: 28 }, (_, i) => {
    const fragment = model('foundry/' + cityFragments[i % cityFragments.length], ZERO, undefined, 'Street and facade debris')
    setScale(fragment, 0)
    return fragment
  })
  const waveDust = Array.from({ length: 9 }, (_, i) => {
    const id = glowPlane('foundry/smoke', [.43, .39, .43], .42, .12)
    Billboard.create(id)
    return { id, angle: (.85 + i * .217) * Math.PI }
  })
  const toppledSignals = [[3.0, -5.77], [10.65, 5.86]].map(([x, z]) => ({
    id: model('foundry/colony-streetscape-signal', point(x, .043, z), city, 'Street crossing signal'), x, z,
  }))
  let ringBrightness = -1
  const fires = [[-4.6, 1.9], [8.2, 6.5], [-12.7, -1.8]].map(([x, z]) => ({
    base: point(CENTER + x, COLONY_GROUND + .04, CENTER + z),
    flame: flame('ground'),
    smoke: plume(.87),
  }))

  return (frame: Frame, effects: SceneEffects) => {
    const age = frame.resultAge ?? DEFEAT_TIMING.city
    const muzzle = invasion(age, effects)
    transit(age, effects)
    const impact = age - DEFEAT_TIMING.impact
    const after = Math.min(9.0, Math.max(0, impact))
    const strike = cityStrike
    const limit = effects.softFlashes ? .38 : 1
    const pulse = impact >= 0 ? Math.exp(-after * 4.9) : 0
    const travel = saturate((age - DEFEAT_TIMING.launch) / (DEFEAT_TIMING.impact - DEFEAT_TIMING.launch))
    const head = Vector3.lerp(muzzle, towerTarget, .57 * travel + .43 * travel ** 2)
    driftHaze(age, effects, smooth((impact - .18) / 3.1))
    const thickness = .63 + .41 * smooth(travel)
    const fade = 1 - smooth((impact - .35) / .59)
    const active = travel > 0 && fade > .006
    const beamRotation = active ? Quaternion.multiply(Quaternion.fromLookAt(muzzle, head), beamAxis) : IDENTITY
    const midpoint = Vector3.lerp(muzzle, head, .5)
    const span = Vector3.distance(muzzle, head)
    for (const { id, diameter } of beamLayers) {
      if (!active) { setScale(id, 0); continue }
      const tube = Transform.getMutable(id)
      const radius = diameter * thickness * fade * (effects.softFlashes ? .79 : 1)
      tube.position = midpoint
      tube.rotation = beamRotation
      tube.scale = point(radius, span, radius)
    }
    const scatter = Transform.getMutable(beamSpan)
    scatter.position = head
    const flareSize = active && !effects.performance ? fade * (2 + 1.22 * travel) * limit : 0
    scatter.scale = point(flareSize, flareSize, 1)
    const flash = Transform.getMutable(bloom)
    flash.position = head
    const glow = (pulse * 13 + (active ? (3.33 + travel * 1.5) * fade : 0)) * limit
    flash.scale = point(glow, glow, 1)
    const ring = Transform.getMutable(wave)
    ring.position = point(strike.x, strike.y + .024, strike.z)
    const radius = meridianShockRadius(impact)
    const glowStep = impact >= 0 ? Math.round(10 * (1 - smooth((impact - 1.28) / 1.40))) / 10 : 0
    if (glowStep !== ringBrightness) {
      ringBrightness = glowStep
      colorGlow(wave, 'foundry/colony-streetscape-shock', [.91, .56, .32], .78 * glowStep, .87 * glowStep)
      colorGlow(crest, 'foundry/colony-streetscape-shock', [.86, .82, .75], .34 * glowStep, .49 * glowStep)
    }
    const diameter = glowStep > 0 ? radius * 2 / .88 : 0
    ring.scale = point(diameter, diameter, 1)
    const waveFront = Transform.getMutable(crest)
    waveFront.position = point(strike.x, strike.y + .060, strike.z)
    const ripple = impact >= .20 && !effects.performance ? Math.max(0, diameter - 1.50) : 0
    waveFront.scale = point(ripple, ripple, 1)
    waveDust.forEach(({ id, angle }, i) => {
      const radial = Math.max(0, radius - 1.02 - (i % 3) * .23)
      const spread = smooth((impact - .10) / .46) * (1 - smooth((impact - 1.65) / 1.16))
      const t = Transform.getMutable(id)
      t.position = point(strike.x + Math.cos(angle) * radial, strike.y + .19 + spread * .36,
        strike.z + Math.sin(angle) * radial)
      t.scale = effects.performance && i > 2 ? ZERO : point(spread * (2.65 + i % 3), spread * 1.29, 1)
    })
    toppledSignals.forEach(({ id, x, z }, i) => {
      const touch = (Math.hypot(x, z) - 1) / 8.9
      const falling = smooth((impact - touch) / .56)
      const t = Transform.getMutable(id)
      t.rotation = Quaternion.fromEulerDegrees(-51 * falling, i * 53 + falling * 12, (i ? -37 : 46) * falling)
    })
    const scorch = Transform.getMutable(crater)
    scorch.position = point(strike.x, strike.y + .012, strike.z)
    const scar = impact >= 0 ? 3.15 + smooth(after / .52) * 9.15 : 0
    scorch.scale = point(scar, scar * .90, 1)
    setScale(rubbleRim, impact >= .49 ? 1 : 0)

    power(i => impact < .10 + powerSectorOffsets[i] * .66)
    if (streetDamage) setScale(streetDamage, impact >= .62 ? 1 : 0)
    drawTraffic(age, effects)
    districts.forEach(({ id, x, z }, i) => {
      const distance = Math.hypot(x, z)
      const delay = distance * .098 + (i % 3) * .095
      const collapse = smooth((impact - delay) / (.52 + i % 3 * .29))
      const severity = (.67 - distance * .014 + i % 3 * .08) * collapse
      const t = Transform.getMutable(id)
      t.position = point(x + Math.sign(x) * severity * .76, severity * -.42, z + Math.sign(z) * severity * .93)
      t.rotation = Quaternion.fromEulerDegrees(Math.sign(z) * severity * 30, severity * (i % 2 ? 19 : -12),
        -Math.sign(x || 1) * severity * 34)
      t.scale = point(1, 1 - severity, 1)
      const dust = Transform.getMutable(clouds[i])
      const rise = Math.min(8.2, Math.max(0, impact - delay))
      dust.position = point(CENTER + x + Math.sign(x || -1) * rise * .75, COLONY_GROUND + .90 + rise * .72,
        CENTER + z + Math.sign(z || 1) * rise * .68)
      const spread = (1.52 + 8.8 * smooth(rise / 1.03)) * smooth(rise / .17) * (1 - .29 * smooth((rise - 1.4) / 4.5))
      dust.scale = effects.performance && i % 2 ? ZERO : point(spread * 1.22, spread, 1)
    })
    const towerFall = smooth((impact - .16) / 2.33)
    const landmark = Transform.getMutable(tower)
    landmark.position = point(towerFall * 2.1, -towerFall * .19, -towerFall * 1.03)
    landmark.rotation = Quaternion.fromEulerDegrees(towerFall * -32, 0, towerFall * -62)
    const beacon = Transform.getMutable(dyingTower)
    beacon.position = Vector3.add(cityOrigin,
      Vector3.add(landmark.position, Vector3.rotate(point(0, 6.75, 0), landmark.rotation)))
    const signalStrength = .86 * (1 - smooth((impact - .10) / .58))
    beacon.scale = point(signalStrength, signalStrength, 1)
    fires.forEach(({ base, flame: fire, smoke }, i) => {
      const heat = smooth((impact - .30 - i * .39) / .74)
      const lift = heat * (effects.softFlashes ? .93 : .93 + .07 * Math.cos(age * 5 + i * 2))
      if (effects.performance && i >= 1) {
        fire.hide()
        setScale(smoke, 0)
        return
      }
      const smolder = 1 - smooth((impact - 3.1) / 2.4) * .58
      fire.draw(base, point(1.7 * heat * smolder, (2.5 + i * .29) * lift * smolder,
        1.4 * heat * smolder), age, i, effects.performance)
      const billow = Transform.getMutable(smoke)
      billow.position = point(base.x + after * .29, base.y + 1.65 + after * .37, base.z + after * .38)
      const rise = heat * smooth((impact - .54 - i * .24) / .95)
      billow.scale = point(rise * (3.1 + after * .37), rise * (5.6 + after * .46), 1)
    })
    signals.forEach(({ id, x, z }, i) => {
      const flare = smooth((impact - .85 - i * .29) / .55)
      const t = Transform.getMutable(id)
      t.position = point(CENTER + x, COLONY_GROUND + .76, CENTER + z)
      const ember = (effects.softFlashes ? 1 : .89 + .11 * Math.sin(age * 6 + i)) * flare
      t.scale = point(2.15 * ember, 1.25 * ember, 1)
    })
    pieces.forEach((id, i) => {
      const flight = impact - i % 5 * .055
      if (flight <= 0 || effects.performance && i >= 10) { setScale(id, 0); return }
      const angle = i * 2.39996
      const landedAt = .79 + (i % 4) * .23
      const progress = saturate(flight / landedAt)
      const speed = 4.0 + i % 7 * .99
      const distance = landedAt * speed * (1 - (1 - progress) ** 1.42)
      const origin = i % 3 === 0 ? 0 : towerCrown.y * .63 + (i % 3) * .38
      const size = .29 + i % 5 * .09
      const t = Transform.getMutable(id)
      t.position = point(strike.x + Math.cos(angle) * distance, strike.y + .081 + size * .07 +
        origin * (1 - progress) + Math.sin(Math.PI * progress) * (1.3 + i % 6 * .59),
        strike.z + Math.sin(angle) * distance)
      t.rotation = Quaternion.fromEulerDegrees((i * 57 + progress * 280) * (1 - smooth((progress - .60) / .4)),
        i * 86 + progress * 126, Math.sin(Math.PI * progress) * 193)
      t.scale = point(size, size * .91, size * 1.28)
    })
  }
}

const defaultEffects: SceneEffects = { performance: false, softFlashes: false }

function stageVisual<Value, Args extends unknown[]>(build: (...args: Args) => Value) {
  let mounted: { value: Value; dispose(): void } | undefined
  return {
    get(...args: Args) {
      mounted ??= entityGroup(() => build(...args))
      return mounted.value
    },
    dispose() {
      mounted?.dispose()
      mounted = undefined
    },
  }
}

function buildArena(tileSupports: readonly Entity[]) {
  const forge = buildForge()
  const foundryHeat = buildFoundryHeat()
  const drawScars = buildHeatMarks()
  const rails = buildPressRails()
  const presses = Array.from({ length: MAX_PRESSES }, buildPress)
  const roof = buildWallImpact()
  model('foundry/ironwork', ZERO, undefined, 'Chutes, braces and docks')
  const tiles = TILES.map((tile, i) => buildTile(tile, tileSupports[i]))
  const glass = Array.from({ length: 3 }, buildGlass)
  const fallingBraces = Array.from({ length: 12 }, buildCollapseImpact)
  const boss = buildBoss()
  const drawShield = buildShield()
  const reflection = buildReflection()
  const blasts = Array.from({ length: MAX_BLASTS }, buildBlast)
  const lasers = Array.from({ length: MAX_LASERS }, (_, i) => buildLaser(i))
  const guards = Array.from({ length: MAX_GUARD_MODELS }, (_, i) => buildAlienGuard(i))
  const guardIds: (number | undefined)[] = Array(MAX_GUARD_MODELS).fill(undefined)
  const shots = Array.from({ length: 8 }, buildShot)
  const barrages = Array.from({ length: MAX_PLAYERS }, buildBarrage)
  const collapseByTile = new Map<number, Collapse>()
  let previousCollapse: readonly Collapse[] | undefined
  let previousDropCount = 0
  let lastDrawAt: number | undefined

  return (frame: Frame, now: number, attackVisibility: number, gaze: Vec | undefined, effects: SceneEffects) => {
    const time = (now / 1000) % 4096
    const delta = lastDrawAt === undefined ? .016 : Math.max(.001, Math.min(.09, (now - lastDrawAt) / 1000))
    lastDrawAt = now
    forge(frame, time, effects)
    foundryHeat(time, effects)
    drawScars(frame, now, time, effects)
    // Keep the raised camera's view of the cannon clear after combat.
    setScale(rails, frame.resultAge === undefined ? 1 : 0)
    presses.forEach((render, i) => render(frame.presses.find(press => press.slot === i), time, effects, effects.playerFeet))
    roof(frame.roof, effects)
    if (frame.collapse !== previousCollapse || frame.collapse.length !== previousDropCount) {
      previousCollapse = frame.collapse
      previousDropCount = frame.collapse.length
      collapseByTile.clear()
      for (const drop of frame.collapse) collapseByTile.set(drop.tile, drop)
    }
    tiles.forEach((render, i) => render(collapseByTile.get(TILES[i].id), now))
    const impactsOnFloor = frame.resultAge === undefined ? frame.collapse.filter(event => now >= event.warnAt && now - event.at < 870) : []
    fallingBraces.forEach((render, i) => render(impactsOnFloor[i], now))
    glass.forEach((render, i) => render(frame.glass.find(piece => piece.id % 3 === i), frame, time, effects))
    const iris = boss(frame, now, time, delta, gaze, effects)
    drawShield(frame, now, time, delta)
    reflection(frame, iris, time, attackVisibility, effects)
    const hazards = attackVisibility > .08 ? frame.hazards : []
    const impacts = hazards.filter((hazard): hazard is Extract<Hazard, { kind: 'blast' }> => hazard.kind === 'blast')
    const beams = hazards.filter((hazard): hazard is Extract<Hazard, { kind: 'laser' }> => hazard.kind === 'laser')
    blasts.forEach((render, i) => render(impacts[i], now, time))
    lasers.forEach((render, i) => render(beams[i], time, effects))
    // Keep each guard in its slot through the entry and death animations.
    guardIds.forEach((id, i) => {
      if (id !== undefined && !frame.drones.some(guard => guard.id === id)) guardIds[i] = undefined
    })
    for (const guard of frame.drones) {
      if (guardIds.includes(guard.id)) continue
      const slot = guardIds.indexOf(undefined)
      if (slot !== -1) guardIds[slot] = guard.id
    }
    guards.forEach((render, i) => render(frame.drones.find(guard => guard.id === guardIds[i]), now, time, effects, delta))
    const pulses = frame.stage === 'lost' ? [] : frame.shots.filter(shot => shot.damage !== 6)
    const missiles = frame.stage === 'lost' ? [] : frame.shots.filter(shot => shot.damage === 6)
    shots.forEach((render, i) => render(pulses[i], now))
    barrages.forEach((render, i) => render(missiles[i], now, effects))
    return iris
  }
}

const ceremonyDeck = point(CENTER, COLONY_GROUND + .8, 24)
const guestLooks = [
  ['semi_afro', 'f_blue_jacket', 'hip_hop_joggers', 'sport_black_shoes'],
  ['hair_bun', 'Red_topcoat', 'distressed_black_Jeans', 'sport_blue_shoes'],
  ['relaxed_hair', 'green_tshirt', 'f_jeans', 'sport_blue_shoes'],
  ['double_bun', 'f_pride_t_shirt', 'hip_hop_joggers', 'sport_black_shoes'],
  ['shoulder_bob_hair', 'black_jacket', 'f_jeans', 'sport_blue_shoes'],
] as const
const guestSkin = [[.34, .22, .16], [.78, .49, .33], [.93, .72, .55], [.51, .31, .22], [.70, .52, .42]] as const
const guestHair = [[.07, .035, .021], [.26, .08, .06], [.70, .40, .11], [.09, .061, .053], [.18, .09, .055]] as const
// Scene-owned IDs keep the cast separate from Decentraland profiles and real avatars.
export const celebrationCastIds = guestLooks.map((_, i) => 'cannonfall-party-cast-' + i)

export function readCelebrationLook(player: ReturnType<typeof getPlayer>, outfit?: FoundryOutfit): CelebrationLook | undefined {
  const base = player?.avatar
  if (!player || !base || !AvatarEquippedData.has(player.entity)) return undefined
  return {
    bodyShape: base.bodyShapeUrn, skinColor: base.skinColor, hairColor: base.hairColor, eyeColor: base.eyesColor,
    wearables: outfit ? foundryWearables(base.bodyShapeUrn, player.wearables, outfit) : player.wearables.slice(0, 32),
  }
}
export const wardrobeAvatarId = 'cannonfall-wardrobe-preview'

function buildWardrobeStage() {
  const stage = group(point(24, FLOOR, 13.8), undefined, 'Cannonfall wardrobe studio')
  box(point(0, -1.32, 0), point(12, .30, 6.8), ink, stage)
  box(point(0, 1.4, -1.24), point(11, 5.6, .22), ink, stage)
  box(point(0, .70, -1.10), point(2.32, 2.75, .12), slate, stage)
  cylinder(point(0, -.12, 0), point(1.62, .24, 1.62), slate, stage)
  cylinder(point(0, .005, 0), point(1.65, .025, 1.65), cyan, stage, 1.2)
  cylinder(point(0, .025, 0), point(1.52, .026, 1.52), ink, stage)
  for (const side of [-1, 1]) {
    const color = side < 0 ? cyan : amber
    for (let i = 0; i < 3; i++) {
      box(point(side * (1.4 + i * .25), 1.08 - i * .12, -1.01), point(.025, 2.14 - i * .38, .07), color, stage, 2)
    }
    light(point(24 + side * 1.25, FLOOR + 2.21, 15), color, 1720, 5)
  }
  const avatar = group(point(24, FLOOR + .054, 13.8), undefined, 'Live wardrobe avatar')
  const hat = foundryPartyHat(wardrobeAvatarId)
  const pauldrons = foundryPauldrons(wardrobeAvatarId)
  setScale(hat, 0)
  pauldrons.forEach(plate => setScale(plate, 0))
  let lastOutfit: FoundryOutfit | 'avatar' | undefined
  let displayAngle = 0
  return (outfit: FoundryOutfit | 'avatar', angle: number, delta: number) => {
    if (angle !== displayAngle) {
      const difference = angle - displayAngle
      displayAngle = Math.abs(difference) < .1 ? angle : displayAngle + difference * (1 - Math.exp(-delta * 16))
      Transform.getMutable(avatar).rotation = Quaternion.fromEulerDegrees(0, displayAngle, 0)
    }
    if (lastOutfit === outfit) return
    const avatarProfile = AvatarBase.getOrNull(engine.PlayerEntity)
    const equipped = AvatarEquippedData.getOrNull(engine.PlayerEntity)
    if (!avatarProfile || !equipped) return
    lastOutfit = outfit
    AvatarShape.createOrReplace(avatar, {
      id: wardrobeAvatarId,
      name: '',
      bodyShape: avatarProfile.bodyShapeUrn,
      skinColor: avatarProfile.skinColor,
      hairColor: avatarProfile.hairColor,
      eyeColor: avatarProfile.eyesColor,
      wearables: outfit === 'avatar' ? equipped.wearableUrns : foundryWearables(avatarProfile.bodyShapeUrn, equipped.wearableUrns, outfit),
      emotes: [],
    })
    setScale(hat, outfit === 'party' ? 1 : 0)
    pauldrons.forEach(plate => setScale(plate, outfit === 'elite' ? 1 : 0))
  }
}


const wood: RGB = [.33, .17, .104]
const timber: RGB = [.19, .093, .057]
const plaster: RGB = [.53, .39, .30]
const tealFabric: RGB = [.07, .31, .30]
const linen: RGB = [.83, .73, .57]
const blush: RGB = [.77, .24, .29]

function buildPartyBuffet(stage: Entity, x: number, drinks: boolean) {
  const table = group(point(x, .2, 2.92), stage, drinks ? 'Soda table' : 'Snack table')
  Transform.getMutable(table).rotation = Quaternion.fromEulerDegrees(0, drinks ? -11 : 11, 0)
  const top = .86
  box(point(0, top, 0), point(2.55, .13, .98), wood, table)
  box(point(0, .73, 0), point(2.45, .14, .88), timber, table)
  for (const side of [-1, 1]) for (const depth of [-1, 1]) {
    box(point(side * 1.05, .37, depth * .36), point(.12, .75, .12), timber, table)
  }
  box(point(0, top + .073, 0), point(2.37, .024, .74), drinks ? tealFabric : blush, table)
  box(point(0, .74, -.43), point(2.37, .31, .02), drinks ? tealFabric : blush, table)
  box(point(0, .60, -.443), point(2.37, .024, .014), linen, table, .12)
  for (const side of [-1, 1]) {
    box(point(side * .91, top + .087, 0), point(.028, .012, .72), linen, table, .13)
    box(point(side * 1.02, .75, -.447), point(.044, .28, .013), linen, table, .14)
  }
  const tray = top + .09
  if (drinks) {
    const sodas: RGB[] = [[.61, .13, .16], [.13, .46, .25], [.92, .38, .083], [.23, .40, .71], [.48, .18, .48]]
    sodas.forEach((color, i) => {
      const px = -.88 + i * .34
      const z = i % 2 ? .12 : -.11
      cylinder(point(px, tray + .15, z), point(.24, .30, .24), color, table)
      cylinder(point(px, tray + .175, z), point(.245, .103, .245), linen, table, .13)
      cylinder(point(px, tray + .32, z), point(.12, .096, .12), color, table)
      cylinder(point(px, tray + .375, z), point(.133, .044, .133), i % 2 ? amber : white, table)
    })
    for (const [i, z] of [-.21, -.065, .16].entries()) {
      const px = .88 + (i === 1 ? .17 : 0)
      cylinder(point(px, tray + .065, z), point(.14, .13, .14), blush, table)
      cylinder(point(px, tray + .13, z), point(.151, .025, .151), linen, table)
      cylinder(point(px, tray + .145, z), point(.110, .012, .110), timber, table)
    }
  } else {
    cylinder(point(-.65, tray + .02, 0), point(.79, .04, .75), slate, table)
    cylinder(point(-.65, tray + .059, 0), point(.72, .056, .71), [.74, .35, .12], table)
    cylinder(point(-.65, tray + .094, 0), point(.65, .024, .64), [.95, .64, .24], table)
    for (let i = 0; i < 7; i++) {
      const angle = i * 2.399963
      const radius = .102 + i * .024
      cylinder(point(-.65 + Math.cos(angle) * radius, tray + .109, Math.sin(angle) * radius),
        point(.075, .013, .075), blush, table)
    }
    cylinder(point(.64, tray + .063, .04), point(.64, .126, .64), tealFabric, table)
    cylinder(point(.64, tray + .128, .04), point(.60, .019, .60), timber, table)
    for (let i = 0; i < 9; i++) {
      const angle = i * 2.399963
      const chip = box(point(.64 + Math.sin(angle) * .22, tray + .153 + i % 3 * .032, .04 + Math.cos(angle) * .20),
        point(.11, .025, .14), i % 2 ? [.93, .69, .31] : [.85, .49, .15], table)
      Transform.getMutable(chip).rotation = Quaternion.fromEulerDegrees(i * 31, i * 77, i * 18)
    }
  }
}

function buildPartyRoom(stage: Entity) {
  model('foundry/celebration-interior', ZERO, stage, 'Hard victory hardwood and upholstery')
  box(point(0, 2.53, 5.63), point(12.6, 4.64, .24), plaster, stage, .14)
  box(point(0, 2.53, -5.88), point(12.6, 4.64, .24), plaster, stage, .1)
  box(point(0, 4.87, -.12), point(12.62, .18, 11.75), linen, stage, .08)
  for (const side of [-1, 1]) {
    box(point(side * 6.23, 2.54, -.14), point(.22, 4.63, 11.74), plaster, stage, .12)
    box(point(side * 6.09, .34, -.12), point(.10, .26, 11.61), timber, stage)
    box(point(side * 6.08, 1.17, -.12), point(.09, .052, 11.57), wood, stage)
    box(point(side * 6.09, 4.60, -.14), point(.12, .20, 11.70), linen, stage, .13)
  }
  box(point(0, .34, 5.47), point(12.25, .26, .10), timber, stage)
  box(point(0, 1.17, 5.47), point(12.25, .052, .09), wood, stage)
  box(point(0, 4.60, 5.46), point(12.25, .20, .12), linen, stage, .13)
  for (let i = -5; i <= 5; i++) {
    box(point(i * 1.11, .76, 5.475), point(.81, .57, .105), [.41, .23, .16], stage, .07)
    box(point(i * 1.11, .76, 5.413), point(.68, .46, .03), [.52, .32, .22], stage, .09)
  }
  for (const z of [-2.55, 1.62, 4.39]) {
    box(point(0, 4.68, z), point(12.33, .25, .29), timber, stage)
  }
  for (const x of [-3.30, 0, 3.30]) {
    cylinder(point(x, 4.38, 1.62), point(.053, .38, .053), timber, stage)
    cylinder(point(x, 4.17, 1.62), point(.61, .17, .61), tealFabric, stage)
    cylinder(point(x, 4.075, 1.62), point(.48, .047, .48), linen, stage, .85)
    light(Vector3.add(ceremonyDeck, point(x, 3.93, 1.56)), [1, .72, .47], 950, 7.4)
  }

  box(point(0, .228, .48), point(8.14, .023, 4.22), tealFabric, stage, .08)
  for (const side of [-1, 1]) {
    box(point(side * 3.84, .247, .48), point(.033, .018, 3.93), linen, stage, .12)
    box(point(0, .248, .48 + side * 1.94), point(7.68, .018, .033), linen, stage, .12)
    for (let i = 0; i < 7; i++) {
      box(point(-3.15 + i * 1.05, .25, .48 + side * 1.77), point(.23, .016, .045), [.66, .49, .30], stage, .12)
    }
  }

  const pictureColors: RGB[] = [tealFabric, blush, [.67, .43, .17]]
  for (const [i, x] of [-4.58, 0, 4.58].entries()) {
    const y = i === 1 ? 2.62 : 2.72
    box(point(x, y, 5.46), point(i === 1 ? 2.00 : 1.48, 1.08, .12), timber, stage)
    box(point(x, y, 5.389), point(i === 1 ? 1.82 : 1.31, .91, .03), linen, stage, .22)
    for (let mark = 0; mark < 3; mark++) {
      const brush = box(point(x + (mark - 1) * .26, y + (mark === 1 ? .14 : -.12), 5.361),
        point(.23, .36 + mark * .08, .021), pictureColors[(i + mark) % 3], stage, .24)
      Transform.getMutable(brush).rotation = Quaternion.fromEulerDegrees(0, 0, 33 * (mark - 1))
    }
  }

  buildPartyBuffet(stage, -4.61, false)
  buildPartyBuffet(stage, 4.61, true)
  for (const side of [-1, 1]) {
    const x = side * 5.36
    cylinder(point(x, .40, 4.76), point(.45, .39, .45), blush, stage)
    for (let i = 0; i < 3; i++) {
      const knot = point(x + side * ((i - 1) * .41), 2.36 + i % 2 * .43, 4.75 - .10 * i)
      const balloon: RGB = [tealFabric, blush, gold][(i + (side > 0 ? 1 : 0)) % 3]
      sphere(Vector3.add(knot, point(0, .27, 0)), point(.43, .56, .43), balloon, stage, .32)
      box(knot, point(.047, .058, .047), balloon, stage, .22)
      segment(box(ZERO, ONE, linen, stage), point(x, 1.44, 4.73), knot, .012, .013)
    }
    for (let i = 0; i < 5; i++) {
      const angle = i * 2.399963
      const leaf = box(point(x + Math.cos(angle) * .22, 1.0 + (i % 3) * .18, 4.76 + Math.sin(angle) * .20),
        point(.11, .75 - i % 2 * .10, .07), i % 2 ? tealFabric : [.25, .49, .24], stage, .05)
      Transform.getMutable(leaf).rotation = Quaternion.fromEulerDegrees(Math.sin(angle) * 32, i * 28, Math.cos(angle) * 31)
    }
  }

  const cord = Array.from({ length: 12 }, (_, i) => {
    const x = -5.66 + i * 11.32 / 11
    return point(x, 3.91 - .48 * (1 - (x / 5.66) ** 2), 4.13)
  })
  cord.slice(1).forEach((to, i) => {
    const from = cord[i]
    segment(box(ZERO, ONE, timber, stage), from, to, .021, .024)
    const flag = box(point((from.x + to.x) / 2, (from.y + to.y) / 2 - .135, 4.13),
      point(.22, .24, .025), [blush, tealFabric, gold, linen][i % 4], stage, .27)
    Transform.getMutable(flag).rotation = Quaternion.fromEulerDegrees(0, 0, (i - 5) * 4)
    if (i % 2 === 0) sphere(point(to.x, to.y, to.z), point(.072, .074, .072), gold, stage, .9)
  })
}

function buildHardCelebration() {
  const stage = group(ceremonyDeck, undefined, 'Meridian house celebration')
  buildPartyRoom(stage)

  const cast = celebrationCastIds.map((_, i) => {
    const seat = hardCelebrationSlot(i)
    const actor = group(point(seat.x, ceremonyDeck.y + .208, seat.z), undefined, 'Celebration cast ' + (i + 1))
    Transform.getMutable(actor).rotation = Quaternion.fromEulerDegrees(0, 180 - (seat.x - 24) * 7, 0)
    return { actor, beat: -1, look: undefined as CelebrationLook | undefined }
  })
  const confetti = Array.from({ length: 32 }, (_, i) =>
    box(ZERO, ZERO, [cyan, gold, violet, white][i % 4], stage, .64))

  return (view: CelebrationView, effects: SceneEffects) => {
    const age = Math.max(0, view.age - HARD_CELEBRATION_START)
    for (const [index, guest] of cast.entries()) {
      const look = view.looks[index]
      const beat = celebrationBeat(age, index)
      if (guest.beat === beat.timestamp && guest.look === look) continue
      if (guest.beat < 0 || guest.look !== look) {
        const extra = ((view.seed >>> 0) + index) % guestLooks.length
        AvatarShape.createOrReplace(guest.actor, {
          ...(look ?? {
            bodyShape: stockAvatar + (extra % 2 ? 'BaseFemale' : 'BaseMale'),
            skinColor: Color3.create(...guestSkin[extra]),
            hairColor: Color3.create(...guestHair[extra]),
            wearables: guestLooks[extra].map(key => stockAvatar + key),
          }),
          id: celebrationCastIds[index],
          name: '',
          emotes: [],
          expressionTriggerId: beat.emote,
          expressionTriggerTimestamp: beat.timestamp,
        })
        guest.look = look
      } else {
        const shape = AvatarShape.getMutable(guest.actor)
        shape.expressionTriggerId = beat.emote
        shape.expressionTriggerTimestamp = beat.timestamp
      }
      guest.beat = beat.timestamp
    }
    confetti.forEach((entity, i) => {
      const pose = Transform.getMutable(entity)
      const show = !effects.performance || i < 16
      const spin = age * 125 + i * 79
      const travel = (.27 * age + i * .61803) % 1
      const scale = show && view.age < HARD_VICTORY_END ? .057 * Math.sin(travel * Math.PI) : 0
      pose.scale = point(scale * .8, scale * 1.4, scale * .53)
      pose.position = point(((i * .4131) % 1 - .5) * 9.10 + .49 * Math.sin(spin * .016),
        3.5 - travel * 3.24, ((i * .5581) % 1) * 3.2 - 1.25 + .20 * Math.sin(spin * .013))
      pose.rotation = Quaternion.fromEulerDegrees(spin * .68, spin, spin * .44)
    })
  }
}

const stageModels = [
  'celebration-interior', 'warship-fragment',
  'colony-night', 'colony-fog', ...cityVehicles,
  'colony-streetscape', 'colony-streetscape-lights', 'colony-streetscape-damage',
  'colony-streetscape-signal', 'colony-streetscape-rupture', ...cityFragments,
  'alien-warship', 'warship-breach-panel', 'orbital-emitter', 'orbital-emitter-cold', 'boarding-skiff',
  'colony-station', 'colony-station-lights', 'colony-civil-adult', 'colony-civil-child',
  ...['avenues', 'avenues-lights', 'skyline', 'relay', 'relay-lights',
    ...Array.from({ length: 9 }, (_, i) => ['block-' + i, 'block-' + i + '-lights']).flat(),
  ].map(name => meridianUrban + name),
  'frame', 'plate', 'accelerator', 'rotor', 'orbital-receiver', ...sentinelAssets, sentinelMissile, 'press',
  'ironwork', 'reflector-panel', 'guide', 'press-actuator', 'platen-flame', 'alien-guard',
  'aft-bulkhead', 'cannon-relay', 'security-hatch', 'coolant-turbine',
  'coolant-turbine-rotor', 'crucible-ribs',
]

export function buildWorld() {
  // The physical deck supports avatars through exterior shots, when its renderers are absent.
  const tileSupports = TILES.map(buildTileSupport)
  const wallThickness = .56
  const wallHeight = 8
  const wallY = FLOOR - 1 + wallHeight / 2
  const deckWidth = BOUNDS.max - BOUNDS.min
  for (const edge of [BOUNDS.min - wallThickness / 2, BOUNDS.max + wallThickness / 2]) {
    collisionBox(point(wallThickness, wallHeight, deckWidth + 2 * wallThickness), 'Deck side rail collision',
      point(edge, wallY, CENTER))
    collisionBox(point(deckWidth + 2 * wallThickness, wallHeight, wallThickness), 'Deck end rail collision',
      point(CENTER, wallY, edge))
  }
  // Keep menu players at the entry even on clients that still accept movement input.
  const entryHold: { collider: Entity; at: Vec }[] = []
  const holdWall = (x: number, y: number, z: number, width: number, height: number, depth: number) => {
    const at = point(SPAWN.x + x, FLOOR + y, SPAWN.z + z)
    entryHold.push({ collider: collisionBox(point(width, height, depth), 'Entry movement stop'), at })
  }
  for (const side of [-1, 1]) {
    holdWall(side * .82, 1.15, 0, .32, 2.60, 1.96)
    holdWall(0, 1.15, side * .82, 1.96, 2.60, .32)
  }
  holdWall(0, 2.25, 0, 1.96, .29, 1.96)
  let entryHeld = false
  function holdEntry(hold: boolean) {
    if (hold === entryHeld) return
    entryHeld = hold
    entryHold.forEach(({ collider, at }) => placeCollider(collider, hold ? at : undefined))
  }
  const preloads = [...stageModels.map(asset => 'assets/foundry/' + asset + '.glb'),
    'assets/foundry/colony-streetscape-shock.png', 'assets/foundry/colony-streetscape-burn.png',
    'assets/foundry/sentinel-ash/reactor.png', 'assets/foundry/sentinel-ash/foundry-patina.jpg',
    'assets/foundry/arena-surfaces.jpg', 'assets/foundry/arena-normals.jpg', 'assets/foundry/platen-flame.png']
  for (let start = 0; start < preloads.length; start += 40)
    AssetLoad.create(engine.addEntity(), { assets: preloads.slice(start, start + 40) })
  const arena = stageVisual(() => buildArena(tileSupports))
  const colony = stageVisual(buildColonySequence)
  const finish = stageVisual(buildCoreRupture)
  const ignition = stageVisual(buildOpeningIgnition)
  const feed = stageVisual(buildCannonFeed)
  const ceremony = stageVisual(buildHardCelebration)
  const wardrobe = stageVisual(buildWardrobeStage)
  let ceremonyMounted = false
  let arenaMounted = false
  let cityMounted = false
  let cityShot: ColonyShot | undefined
  let mountAfter = 0

  function closeArena() {
    if (!arenaMounted) return
    feed.dispose()
    finish.dispose()
    ignition.dispose()
    arena.dispose()
    tileSupports.forEach((collider, index) => placeCollider(collider, point(TILES[index].x, Y - .40, TILES[index].z)))
    arenaMounted = false
  }

  function clear() {
    holdEntry(false)
    closeArena()
    ceremony.dispose()
    wardrobe.dispose()
    ceremonyMounted = false
    colony.dispose()
    cityShot = undefined
    cityMounted = false
    mountAfter = Date.now() + 85
  }

  function draw(frame: Frame, now: number, attackVisibility = 1, gaze?: Vec, effects = defaultEffects) {
    const age = frame.resultAge ?? 0
    const openingAge = frame.openingAge
    const inMenu = frame.stage === 'idle' || effects.hideOutro
    const celebration = !inMenu && effects.celebration || undefined
    const party = celebration && celebration.age >= HARD_CELEBRATION_START - CINEMATIC_SET_LEAD
    // Swap the sets under the existing camera fades. Only one set has live renderers.
    const shot: ColonyShot | undefined = inMenu || party ? undefined :
      openingAge !== undefined && openingAge < OPENING_TIMING.foundry - CINEMATIC_SET_LEAD ? 'arrival' :
      frame.stage === 'won' && age >= VICTORY_TIMING.surface - CINEMATIC_SET_LEAD ? 'relief' :
      frame.stage === 'lost' && age >= DEFEAT_TIMING.city - CINEMATIC_SET_LEAD ? 'strike' : undefined
    // Give Explorer separate updates to retire and mount the large ECS trees.
    // A dark frame covers the gap if a skip or replay jumps past a scheduled fade.
    const wall = Date.now()
    if (cityMounted && shot !== cityShot) {
      colony.dispose()
      cityMounted = false
      mountAfter = wall + 85
    }
    if (ceremonyMounted && !party) {
      ceremony.dispose()
      ceremonyMounted = false
      mountAfter = wall + 85
    }
    if (arenaMounted && (inMenu || shot || party)) {
      closeArena()
      mountAfter = wall + 85
    }
    if (inMenu) return false
    if (wall < mountAfter) return true
    if (party && celebration) {
      ceremonyMounted = true
      ceremony.get()(celebration, effects)
      return false
    }
    if (shot) {
      cityShot = shot
      cityMounted = true
      colony.get(shot)(frame, effects)
      return false
    }

    arenaMounted = true
    const iris = arena.get()(frame, now, attackVisibility, gaze, effects)
    if (frame.stage === 'lost' && age >= DEFEAT_TIMING.aim) feed.get()(age, iris, effects)
    else feed.dispose()
    if (frame.stage === 'won') finish.get()(frame, effects)
    else finish.dispose()
    if (openingAge !== undefined) ignition.get()(frame, iris, effects)
    else ignition.dispose()
    return false
  }

  return { draw, clear, holdEntry, showWardrobe: (outfit?: FoundryOutfit | 'avatar', angle = 0, delta = 0) => {
    if (outfit === undefined) wardrobe.dispose()
    else wardrobe.get()(outfit, angle, delta)
  } }
}
