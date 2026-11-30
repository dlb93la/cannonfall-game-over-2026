
import ReactEcs, { Input, Label, ReactEcsRenderer, ScreenInsetArea, UiEntity } from '@dcl/sdk/react-ecs'
import { AssetLoad, LoadingState, UiCanvasInformation, assetLoadLoadingStateSystem, engine } from '@dcl/sdk/ecs'
import { engine as sceneEngine, onDispose } from './mode'
import { Color4 } from '@dcl/sdk/math'
import { isMobile } from '@dcl/sdk/platform'
import { canvasInsets, mobileViewport, type Inset } from './mobile-layout'
import menuConsole from './menu-console.json'
import { CINEMATIC_SET_LEAD, DEFEAT_TIMING, MATCH_DURATION, MAX_PLAYERS, KNOCKOUT_CINEMATIC, OPENING_TIMING, PHASES, RESULT_REVEAL, VICTORY_REVEAL, VICTORY_TIMING, type Frame, type JudgeDestination } from './encounter'
import type { EdgeWarning } from './warnings'

import { DIFFICULTIES, type Difficulty } from './difficulty'
import { HARD_CELEBRATION_DURATION } from './film'
import { controlGuideSize, controlIllustrationUvs, controlsLessons, keyboardGuide, lessonShortcuts } from './control-guide'

import { isOutfitUnlocked, keyboardLayouts, type KeyboardLayout, type RewardOutfit, type SavedOption } from './profile'
import type { DefeatAdvice, PlayMode, ReviewPhase } from './presentation'
export type Option = SavedOption
export type BriefingAction = 'next' | 'back' | 'skip' | 'close' | 'start'
export type FilmAction = 'request' | 'replay' | 'confirm' | 'cancel'
export type BriefingState = { page: 0 | 1 | 'confirm'; guidePage: number; mode?: PlayMode }
export type Hud = {
  activeScene: boolean
  difficulty: Difficulty
  hardUnlocked: boolean
  hardReward: boolean
  wardrobeOpen: boolean
  wardrobePreview?: RewardOutfit
  rewardOutfit: RewardOutfit
  hardNoticeUntil: number
  unlockedThisRound: boolean
  unlockedRewardThisRound?: boolean
  completedDifficulty?: Difficulty
  guide: string
  clock: string
  elapsed: string
  phase: number
  health: number
  maxHealth: number
  open: boolean
  blocked?: boolean
  bossStaggered?: boolean
  hasReflector?: boolean
  beamCovered?: boolean
  counter?: Frame['counter']
  reboundCinematic?: number
  counterRole?: 'bait' | 'support'
  finale?: boolean
  transition?: number
  coreClosing?: boolean
  briefing?: BriefingState
  completedRound: boolean
  judgeRound: boolean
  judgePanel: boolean
  judgeDock: boolean
  judgePaused: boolean
  judgeImmune: boolean
  judgeAuto: boolean
  judgeHardPreview: boolean
  launching: boolean
  launchError?: string
  judgePhase: ReviewPhase
  judgeClock?: string
  optionsOpen: boolean
  optionsTab: OptionsTab
  options: Record<Option, boolean>
  keyboardDraft?: KeyboardLayout
  keyboardLayout: KeyboardLayout
  profileCode: string
  status: 'ready' | 'waiting' | 'opening' | 'running' | 'won' | 'lost'
  damage: number
  hidden: boolean
  warnings: readonly EdgeWarning[]
  endedAge: number
  skipFilm?: 'opening' | 'outro'
  skipNeedsConfirmation?: boolean
  skipConfirm?: 'skip' | 'replay'
  earlyReplay?: boolean
  resultReveal?: number
  celebration?: { age: number }
  defeat?: DefeatAdvice
  knockoutAge?: number
  spectating?: boolean
  opening?: number
  openingCutFade?: number
  setChangeFade?: boolean
  choreography?: string
  teamCount: number
}

export function isKeyboardDialogOpen(view: Hud) {
  return view.keyboardDraft !== undefined
}

const paper = Color4.create(.97, .96, .92, 1)
const muted = Color4.create(.74, .80, .82, 1)
const cyan = Color4.create(.43, .90, .99, 1)
const amber = Color4.create(1, .64, .28, 1)
const hoverCyan = Color4.create(.56, .99, 1, 1)
const hoverAmber = Color4.create(1, .75, .30, 1)
const red = Color4.create(1, .40, .31, 1)
const edge = Color4.create(.28, .38, .43, .79)
const panel = Color4.create(.028, .051, .069, .86)
const deep = Color4.create(.012, .025, .038, 1)
const dim = Color4.create(.13, .17, .21, .96)
const shield = Color4.create(.77, .68, 1, 1)
const healthTone = Color4.create(.96, .46, .23, 1)
const phaseTone = [cyan, Color4.create(.52, .78, .99, 1), Color4.create(.73, .62, .97, 1), amber, red]
const menuArtwork = 'assets/foundry/menu-console.png'
const logoArtwork = 'assets/foundry/cannonfall-wordmark.png'
const logoAspect = 1024 / 176
const crewPreview = 'assets/foundry/menu-cannonfall-preview.jpg'
const storyPreview = 'assets/foundry/briefing-story-preview.jpg'
const readyArtwork = new Set<string>()
const artworkPreloadGraceMs = 1500
let artworkPreloadStartedAt = 0

function canRequestArtwork(asset: string) {
  return readyArtwork.has(asset) || Date.now() - artworkPreloadStartedAt >= artworkPreloadGraceMs
}

export function preloadHudArtwork() {
  readyArtwork.clear()
  artworkPreloadStartedAt = Date.now()
  const loader = sceneEngine.addEntity()
  assetLoadLoadingStateSystem.registerAssetLoadLoadingStateEntity(loader, ({ asset, currentState }) => {
    if (currentState === LoadingState.FINISHED) readyArtwork.add(asset)
    if (currentState === LoadingState.NOT_FOUND || currentState === LoadingState.FINISHED_WITH_ERROR) {
      console.error('[Cannonfall] UI artwork could not be loaded: ' + asset)
    }
  })
  onDispose(() => assetLoadLoadingStateSystem.removeAssetLoadLoadingStateEntity(loader))
  AssetLoad.create(loader, { assets: [logoArtwork, crewPreview, storyPreview, ...crewArtwork, ...briefingArtwork.story,
    briefingArtwork.controls, menuArtwork, 'assets/halo-radial.png'] })
}

function artworkTexture(src: string) {
  return { texture: { src, wrapMode: 'clamp' as const, filterMode: 'bi-linear' as const }, textureMode: 'stretch' as const }
}

function menuTexture(rect: readonly number[], color = Color4.White()) {
  if (!readyArtwork.has(menuArtwork)) return { color }
  const [x, y, width, height] = rect
  const left = (x + .5) / 1024
  const right = (x + width - .5) / 1024
  const top = 1 - (y + .5) / 1024
  const bottom = 1 - (y + height - .5) / 1024
  return { color, texture: { src: menuArtwork, wrapMode: 'clamp' as const, filterMode: 'bi-linear' as const },
    textureMode: 'stretch' as const, uvs: [left, bottom, left, top, right, top, right, bottom] }
}

function ConsoleBanner({ width, height }: { width: number; height: number }) {
  const [x, y, sourceWidth, sourceHeight] = menuConsole.art
  const croppedHeight = Math.min(sourceHeight, sourceWidth * height / width)
  const croppedWidth = Math.min(sourceWidth, sourceHeight * width / height)
  const region = [x + sourceWidth - croppedWidth, y + (sourceHeight - croppedHeight) * .5, croppedWidth, croppedHeight]
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 },
    width: '100%', height: '100%', pointerFilter: 'none' }}
    uiBackground={readyArtwork.has(menuArtwork) ? menuTexture(region, Color4.create(1, 1, 1, .78)) : { color: panel }} />
}

function DisplayText({ value, size, color = paper, maxWidth = Infinity, px }: {
  value: string; size: number; color?: Color4; maxWidth?: number; px?: CanvasUnit
}) {
  const region = (menuConsole.labels as Record<string, number[]>)[value]
  if (!region || !readyArtwork.has(menuArtwork)) return <Label value={value} fontSize={px?.(size + 3) ?? size + 3} textWrap="nowrap" color={color}
    uiTransform={{ pointerFilter: 'none' }} />
  const width = Math.min(maxWidth, size * region[2] / region[3])
  const height = width * region[3] / region[2]
  return <UiEntity uiTransform={{ width: px?.(width) ?? width, height: px?.(height) ?? height, pointerFilter: 'none' }}
    uiBackground={menuTexture(region, color)} />
}

type CanvasUnit = (value: number) => `${number}vh`

function canvasPixels(height: number): CanvasUnit {
  // React ECS scales numeric sizes against a virtual screen. These sizes already use canvas pixels.
  return value => `${value / Math.max(1, height) * 100}vh`
}

function usePointerHover() {
  const [hovered, setHovered] = ReactEcs.useState(false)
  return { hovered, enter: () => setHovered(true), leave: () => setHovered(false) }
}

function MenuButton({ caption, keycap, width, height = 39, onClick, primary, locked, color = cyan, px }: {
  caption: string; keycap?: string; width: number; height?: number
  onClick: () => void; primary?: boolean; locked?: boolean; color?: Color4; px?: CanvasUnit
}) {
  const { hovered, enter, leave } = usePointerHover()
  const accent = locked || color === amber ? hoverAmber : hoverCyan
  const resting = primary ? color : locked ? Color4.create(.31, .38, .42, 1) : Color4.create(.34, .61, .69, 1)
  const fill = hovered ? primary ? accent : Color4.lerp(resting, accent, locked ? .24 : .55) : resting
  const textWidth = width - 20 - (keycap ? keycap.length * 6 + 6 : 0) - (locked ? 17 : 0)
  const captionSize = Math.min(14, Math.max(10, textWidth / Math.max(1, caption.length * .66)))
  return (
    <UiEntity uiTransform={{ width: px?.(width) ?? width, height: px?.(height) ?? height,
      margin: { right: px?.(8) ?? 8 }, padding: { left: px?.(10) ?? 10, right: px?.(10) ?? 10 },
      flexDirection: 'row', alignItems: 'center', justifyContent: keycap ? 'space-between' : 'center',
      pointerFilter: 'block' }}
      uiBackground={menuTexture(primary ? menuConsole.skins.primary : menuConsole.skins.dark, fill)}
      onMouseDown={onClick} onMouseEnter={enter} onMouseLeave={leave}>
      <Label value={caption} fontSize={px?.(captionSize) ?? captionSize} textWrap="nowrap"
        color={primary ? deep : locked ? muted : paper} uiTransform={{ pointerFilter: 'none' }} />
      {locked && <UiEntity uiTransform={{ width: 14, height: 15, margin: { left: 5 }, positionType: 'relative',
        pointerFilter: 'none' }}>
        <UiEntity uiTransform={{ width: 8, height: 10, positionType: 'absolute', position: { left: 3, top: 0 },
          borderWidth: 2, borderRadius: 4, borderColor: amber, pointerFilter: 'none' }} />
        <UiEntity uiTransform={{ width: 12, height: 8, positionType: 'absolute', position: { left: 1, bottom: 0 },
          borderRadius: 1, pointerFilter: 'none' }} uiBackground={{ color: amber }} />
      </UiEntity>}
      {keycap && <Label value={keycap} font="monospace" fontSize={px?.(11) ?? 11}
        textWrap="nowrap" color={primary ? deep : muted} uiTransform={{ pointerFilter: 'none' }} />}
    </UiEntity>
  )
}

function Readout({ label, value }: { label: string; value: string }) {
  return (
    <UiEntity uiTransform={{ flexBasis: 0, flexGrow: 1, flexDirection: 'column', alignItems: 'flex-start', padding: { left: 9 } }}>
      <Label value={value} fontSize={23} color={paper} font="monospace" />
      <Label value={label} fontSize={10} color={muted} font="monospace" />
    </UiEntity>
  )
}

function Bars({ percent }: { percent: number }) {
  const height = `${percent}%` as const
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', pointerFilter: 'none' }}>
      <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 0 }, width: '100%', height }}
        uiBackground={{ color: deep }} />
      <UiEntity uiTransform={{ positionType: 'absolute', position: { bottom: 0 }, width: '100%', height }}
        uiBackground={{ color: deep }} />
    </UiEntity>
  )
}

function SentinelTitle({ alpha, compact, bottom }: { alpha: number; compact: boolean; bottom?: number }) {
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { bottom: bottom ?? '15%' }, width: '100%',
    flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>
    <Label value="WARSHIP COMMAND AI" font="monospace" fontSize={compact ? 10 : 13}
      color={Color4.create(amber.r, amber.g, amber.b, alpha)} />
    <Label value="Vector Sentinel" fontSize={compact ? 29 : 56} color={Color4.create(paper.r, paper.g, paper.b, alpha)} />
    <UiEntity uiTransform={{ width: compact ? 45 : 69, height: 2, margin: { top: 4 } }}
      uiBackground={{ color: Color4.create(amber.r, amber.g, amber.b, alpha) }} />
  </UiEntity>
}

function FilmCaption({ line, age, from, until, compact, tone, safe, bottom }: {
  line: string; age: number; from: number; until: number; compact: boolean; tone: Color4; safe?: Inset; bottom?: number
}) {
  const alpha = Math.max(0, Math.min(1, (age - from) * 2.2, (until - age) * 1.7))
  if (alpha <= 0) return null
  return <UiEntity uiTransform={{ positionType: 'absolute', position: safe ? { bottom: bottom ?? safe.bottom + 22, left: safe.left, right: safe.right } :
    { bottom: compact ? '21%' : '16%', left: 0, right: 0 },
    alignItems: 'center', flexDirection: 'column', pointerFilter: 'none' }}>
    <UiEntity uiTransform={{ maxWidth: '70%', padding: { top: 6, bottom: 7, left: 12, right: 12 },
      borderWidth: { bottom: 1 }, borderColor: Color4.create(tone.r, tone.g, tone.b, alpha), pointerFilter: 'none' }}
      uiBackground={{ color: Color4.create(.015, .024, .041, alpha * .86) }}>
      <Label value={line} fontSize={safe ? 15 : compact ? 13 : 19} textWrap="wrap"
        color={Color4.create(paper.r, paper.g, paper.b, alpha)} />
    </UiEntity>
  </UiEntity>
}

function ShotFade({ alpha }: { alpha: number }) {
  if (alpha <= 0) return null
  return <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', pointerFilter: 'none' }}
    uiBackground={{ color: Color4.create(.008, .014, .022, alpha) }} />
}

function cutAt(age: number, point: number, setChange = false) {
  const closed = setChange ? CINEMATIC_SET_LEAD + .03 : 0
  return Math.max(0, 1 - Math.max(0, Math.abs(age - point) - closed) / .23)
}

function warningMarker(warning: EdgeWarning, width: number, height: number, large: boolean) {
  const { side, along } = warning
  const arrow = { left: '←', right: '→', top: '↑', bottom: '↓' }[side]
  const accent = warning.kind === 'press' ? amber : red
  const label = warning.kind === 'press' ? 'PRESS' : 'LASER'
  const w = large ? 102 : 85
  const h = large ? 36 : 30
  const inset = Math.min(62, Math.round(width * .08))
  const left = side === 'left' ? inset : side === 'right' ? width - inset - w : Math.round(width * along - w / 2)
  const top = side === 'top' ? Math.max(151, height * .17) :
    side === 'bottom' ? Math.round(height * .88) - h : Math.round(height * along - h / 2)
  return <UiEntity key={warning.id} uiTransform={{ positionType: 'absolute', position: { left, top }, width: w, height: h,
    flexDirection: 'row', justifyContent: 'center', alignItems: 'center', pointerFilter: 'none',
    borderWidth: { [side]: 3 }, borderColor: accent }} uiBackground={{ color: deep }}>
    <Label value={arrow} fontSize={large ? 23 : 19} color={accent} uiTransform={{ margin: { right: 6 } }} />
    <Label value={label} font="monospace" fontSize={large ? 15 : 12} color={paper} />
  </UiEntity>
}

function DifficultySelector({ view, width, select, wide = false, height = 39, showNotice = true }: {
  view: Hud; width: number; select: (mode: Difficulty) => void; wide?: boolean; height?: number; showNotice?: boolean
}) {
  const modes: Difficulty[] = ['easy', 'normal', 'hard']
  return <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'flex-start', margin: { top: 12 } }}>
    <UiEntity uiTransform={{ flexDirection: 'row' }}>
      {modes.map(difficulty => <UiEntity key={difficulty} uiTransform={{ pointerFilter: 'none' }}><MenuButton
        caption={DIFFICULTIES[difficulty].name.toUpperCase()} width={Math.min(wide ? 200 : 104, (width - 24) / 3)}
        height={height} color={wide ? amber : cyan} onClick={() => select(difficulty)} primary={view.difficulty === difficulty}
        locked={difficulty === 'hard' && !view.hardUnlocked} /></UiEntity>)}
    </UiEntity>
    {showNotice && !view.hardUnlocked && view.hardNoticeUntil > Date.now() &&
      <UiEntity uiTransform={{ margin: { top: 7 }, padding: { top: 6, bottom: 6, left: 9, right: 9 },
        borderWidth: { left: 2 }, borderColor: amber }} uiBackground={{ color: dim }}>
        <Label value="Win on Normal to unlock Hard." fontSize={13} color={amber} />
      </UiEntity>}
  </UiEntity>
}

function combatHint(view: Hud) {
  if (view.choreography) return view.choreography
  if (view.open) {
    if (view.phase > 1) return view.coreClosing ? 'Shield returning.' : 'Core exposed. Fire now.'
    if (view.health < view.maxHealth) return undefined
    if (isMobile()) return view.options.autoCharge ? 'Tap fire. Wait between shots for more power.' : 'Tap fire or hold to charge.'
    const key = keyboardGuide[view.keyboardLayout].fire
    if (view.options.autoCharge) return `Left Click or ${key} to fire. Wait between shots to charge.`
    if (view.keyboardLayout === 'oneHand') return 'Left Click or E to fire. E charges between shots.'
    return `Left Click or ${key} to fire. Hold to charge.`
  }
  const stage = view.counter?.stage
  if (stage === 'rebound' || view.bossStaggered) return 'Get ready to fire.'
  if (stage === 'tracking' || stage === 'charging') {
    if (view.counterRole === 'support') return 'Your teammate has the beam. Charge a shot.'
    if (view.beamCovered) return 'Let the beam hit the glass.'
    return view.hasReflector ? 'Get behind fallen glass.' : 'Keep moving until a pane falls.'
  }
  return view.blocked ? 'Reflect its beam to drop the shield.' : undefined
}

const fill = (fraction: number) => `${Math.max(0, Math.min(100, fraction * 100))}%` as const

function CombatHud({ view, width, compact, healthTrail, hit, safe }: {
  view: Hud; width: number; compact: boolean; healthTrail: number; hit: number; safe?: Inset
}) {
  const boost = view.options.largeText ? 4 : 0
  const usable = safe ? width - safe.left - safe.right : width
  const panelWidth = Math.min(498 + boost * 10, usable * (compact ? .94 : .58))
  const inset = compact ? 9 : 13
  const help = combatHint(view)
  const health = view.maxHealth > 0 ? view.health / view.maxHealth : 0
  const glow = hit * (view.options.softFlashes ? .16 : .53)
  const rail = view.open ? view.coreClosing ? amber : cyan : view.finale ? red : shield
  const clockTone = view.clock.startsWith('00:') ? red : paper
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: (safe?.top ?? 0) + (compact ? 11 : 23),
      left: (safe?.left ?? 0) + (usable - panelWidth) / 2 },
      width: panelWidth, flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>
      <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', alignItems: 'center',
        padding: { top: 7, left: inset, right: inset, bottom: 7 }, borderWidth: 1,
        borderColor: edge, pointerFilter: 'none' }} uiBackground={{ color: Color4.create(.028, .035, .053, .93) }}>
        <UiEntity uiTransform={{ flexGrow: 1, flexDirection: 'column', minWidth: 0, pointerFilter: 'none' }}>
          <Label value="Vector Sentinel" fontSize={(compact ? 11 : 14) + boost} color={paper} textAlign="middle-left"
            uiTransform={{ margin: { bottom: 3 } }} />
          <UiEntity uiTransform={{ width: '100%', height: compact ? 10 : 13, borderWidth: 1,
            borderColor: rail, pointerFilter: 'none' }} uiBackground={{ color: deep }}>
            <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 },
              width: fill(healthTrail), height: '100%', pointerFilter: 'none' }}
              uiBackground={{ color: Color4.create(1, .76, .48, hit * .9) }} />
            <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 },
              width: fill(health), height: '100%', pointerFilter: 'none' }}
              uiBackground={{ color: Color4.create(healthTone.r + glow * .06, healthTone.g + glow * .75, healthTone.b + glow * .72, 1) }} />
          </UiEntity>
        </UiEntity>
        <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'center', flexShrink: 0,
          margin: { left: compact ? 10 : 15 }, pointerFilter: 'none' }}>
          <Label value="CANNON" font="monospace" fontSize={(compact ? 8 : 9) + boost} color={muted} />
          <Label value={view.clock} font="monospace" fontSize={(compact ? 18 : 23) + boost} color={clockTone} />
        </UiEntity>
      </UiEntity>
      {help && <UiEntity uiTransform={{ margin: { top: 6 }, maxWidth: '100%', padding: { top: 3, bottom: 4, left: 8, right: 8 },
        pointerFilter: 'none' }} uiBackground={{ color: Color4.create(.015, .024, .041, .80) }}>
        <Label value={help} fontSize={(compact ? 11 : 14) + boost} color={view.choreography ? amber : paper} textWrap="wrap" />
      </UiEntity>}
    </UiEntity>
  )
}

function ReboundCard({ staggered, width, compact }: { staggered: boolean; width: number; compact: boolean }) {
  const cardWidth = Math.min(width * .82, 332)
  const tone = staggered ? amber : cyan
  return <UiEntity uiTransform={{ positionType: 'absolute', width: cardWidth, position: { top: '11%', left: (width - cardWidth) / 2 },
    justifyContent: 'center', alignItems: 'center', padding: { top: 7, bottom: 7 },
    borderWidth: { left: 3, bottom: 1 }, borderColor: tone, pointerFilter: 'none' }}
    uiBackground={{ color: deep }}>
    <Label value={staggered ? 'SENTINEL STUNNED' : 'BEAM REFLECTED'} font="monospace"
      fontSize={compact ? 13 : 17} color={tone} />
  </UiEntity>
}

type ArtBounds = { x: number; y: number; width: number; height: number }

type ArtworkTiles = readonly [string, string, string, string]
const crewArtwork: ArtworkTiles = [
  'assets/foundry/menu-cannonfall.jpg', 'assets/foundry/menu-cannonfall-right.jpg',
  'assets/foundry/menu-cannonfall-bottom.jpg', 'assets/foundry/menu-cannonfall-bottom-right.jpg',
]
const briefingArtwork = {
  story: [
    'assets/foundry/briefing-story.jpg', 'assets/foundry/briefing-story-right.jpg',
    'assets/foundry/briefing-story-bottom.jpg', 'assets/foundry/briefing-story-bottom-right.jpg',
  ] as ArtworkTiles,
  controls: 'assets/foundry/briefing-controls.jpg',
}

// Each tile holds 960×512 pixels with right-edge padding to reach 1024×512.
const fullWidthArtworkUvs = [0, 0, 0, 1, 960 / 1024, 1, 960 / 1024, 0]

function FullWidthArtwork({ files, preview, x = 0, y = 0, width, height, px }: {
  files: ArtworkTiles; preview: string; x?: number; y?: number; width: number; height: number; px?: CanvasUnit
}) {
  const xEdges = [Math.round(x), Math.round(x + width / 2), Math.round(x + width)]
  const yEdges = [Math.round(y), Math.round(y + height / 2), Math.round(y + height)]
  const units = (value: number) => px?.(value) ?? value
  // Published Explorers can render UI textures even when the preload never reports completion.
  const full = files.every(file => readyArtwork.has(file))
  const previewReady = canRequestArtwork(preview)
  const showTiles = full || files.every(canRequestArtwork)
  return <UiEntity uiTransform={{ pointerFilter: 'none', positionType: 'absolute',
    position: { left: units(xEdges[0]), top: units(yEdges[0]) },
    width: units(xEdges[2] - xEdges[0]), height: units(yEdges[2] - yEdges[0]) }}
    uiBackground={full ? undefined : previewReady ? artworkTexture(preview) : { color: deep }}>
    {showTiles && files.map((file, index) => {
      const column = index % 2
      const row = Math.floor(index / 2)
      return <UiEntity key={file} uiTransform={{ pointerFilter: 'none', positionType: 'absolute',
        position: { left: units(xEdges[column] - xEdges[0]), top: units(yEdges[row] - yEdges[0]) },
        width: units(xEdges[column + 1] - xEdges[column]), height: units(yEdges[row + 1] - yEdges[row]) }}
        uiBackground={{ ...artworkTexture(file), uvs: fullWidthArtworkUvs }} />
    })}
  </UiEntity>
}

function CrewBackdrop({ art, px, embers, performance }: {
  art: ArtBounds; px?: CanvasUnit; embers?: boolean; performance?: boolean
}) {
  return <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', overflow: 'hidden',
    pointerFilter: 'none' }} uiBackground={{ color: deep }}>
    <FullWidthArtwork files={crewArtwork} preview={crewPreview} {...art} px={px} />
    {embers && <FoundryEmbers art={art} lowDetail={!!performance} />}
  </UiEntity>
}
const glassImpact = { x: .456, y: .609 }

function FoundryEmbers({ art, lowDetail }: { art: ArtBounds; lowDetail: boolean }) {
  if (!readyArtwork.has('assets/halo-radial.png') || !readyArtwork.has(crewPreview)) return null
  const time = Math.floor(Date.now() / 48) * .048
  const glint = 1 + .12 * Math.sin(time * 2.7)
  return <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', pointerFilter: 'none' }}>
    <UiEntity uiTransform={{ positionType: 'absolute', pointerFilter: 'none',
      position: { left: art.x + art.width * (glassImpact.x - .033 * glint),
        top: art.y + art.height * (glassImpact.y - .055 * glint) },
      width: art.width * .066 * glint, height: art.height * .11 * glint }}
      uiBackground={{ color: Color4.create(.54, .86, 1, .26),
        texture: { src: 'assets/halo-radial.png', wrapMode: 'clamp' }, textureMode: 'stretch' }} />
    {Array.from({ length: lowDetail ? 5 : 17 }, (_, i) => {
      const age = (time * (.32 + i % 4 * .065) + i * .617) % 1
      const alpha = Math.sin(age * Math.PI) * (.48 + i % 3 * .14)
      const atRightVent = i % 3 === 1
      const origin = atRightVent ? .76 + i % 4 * .052 : i % 4 === 0 ? .48 : .05 + i % 9 * .042
      const x = art.x + art.width * (origin + age * (.049 + i % 5 * .013))
      const y = art.y + art.height * ((atRightVent ? .69 : .86) - age * .41 - i % 3 * .044)
      return <UiEntity key={i} uiTransform={{ positionType: 'absolute', pointerFilter: 'none',
        position: { left: Math.round(x), top: Math.round(y) }, width: 2 + i % 3, height: 3 + i % 5 }}
        uiBackground={{ color: Color4.create(1, .34 + i % 4 * .11, .13, alpha) }} />
    })}
    {Array.from({ length: lowDetail ? 3 : 8 }, (_, i) => {
      // The sparks travel away from the impact along the Sentinel's side of the slab.
      const age = (time * (1.14 + i % 3 * .22) + i * .381) % 1
      const dx = age * (.018 + i % 4 * .007)
      const dy = age * ((i % 5) - 2) * .014 + age * age * .017
      const alpha = Math.sin(age * Math.PI) * (1 - age) * .95
      return <UiEntity key={i} uiTransform={{ positionType: 'absolute', pointerFilter: 'none',
        position: { left: Math.round(art.x + art.width * (glassImpact.x + dx)),
          top: Math.round(art.y + art.height * (glassImpact.y + dy)) },
        width: 3 + i % 4, height: 1 + i % 2 }}
        uiBackground={{ color: Color4.create(.61 + .12 * (i % 4), .86, 1, alpha) }} />
    })}
  </UiEntity>
}

function WordmarkEmbers({ width, lowDetail }: { width: number; lowDetail: boolean }) {
  const height = width / logoAspect
  const time = Math.floor(Date.now() / 48) * .048
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width, height, pointerFilter: 'none' }}>
    {Array.from({ length: lowDetail ? 3 : 7 }, (_, index) => {
      const age = (time * (.54 + index % 3 * .16) + index * .38) % 1
      const x = width * (.095 + index * .133 + age * (index % 2 ? -.034 : .025))
      const y = height * (.91 - age * (.44 + index % 3 * .13))
      return <UiEntity key={index} uiTransform={{ positionType: 'absolute', pointerFilter: 'none',
        position: { left: Math.round(x), top: Math.round(y) }, width: 2 + index % 2, height: 2 + index % 3 }}
        uiBackground={{ color: Color4.create(1, .30 + index % 3 * .09, .06, Math.sin(age * Math.PI) * .83) }} />
    })}
  </UiEntity>
}

function FightButton({ title, hint, compact, secondary = false, width = '100%', height, onClick, touch = false }: {
  title: string; hint: string; compact: boolean; secondary?: boolean; width?: number | '100%'; height?: number
  onClick: () => void; touch?: boolean
}) {
  const { hovered, enter, leave } = usePointerHover()
  const accent = secondary ? hoverCyan : hoverAmber
  const resting = secondary ? Color4.create(.28, .63, .74, 1) : Color4.create(1, .66, .29, 1)
  const fill = hovered ? secondary ? Color4.lerp(resting, accent, .48) : accent : resting
  const titleColor = secondary ? paper : deep
  const short = typeof width === 'number' && width < 180
  const keys = hint.replace(/\s*→$/, '').trim()
  const showKeys = !touch && keys.length > 0
  const showArrow = !short || touch || !showKeys
  const left = short ? 9 : 16
  const right = short ? 9 : 14
  const keyWidth = showKeys ? short ? 43 : 54 : 0
  const arrowWidth = showArrow ? 22 : 0
  const titleWidth = typeof width === 'number' ? width - left - right - keyWidth - arrowWidth - 5 : Infinity
  return <UiEntity uiTransform={{ width, height: height ?? (touch ? 48 : secondary || short ? 45 : compact ? 54 : 68),
    flexDirection: 'row',
    padding: { left, right }, alignItems: 'center', justifyContent: 'space-between',
    pointerFilter: 'block' }}
    uiBackground={menuTexture(secondary ? menuConsole.skins.dark : menuConsole.skins.primary, fill)}
    onMouseDown={onClick} onMouseEnter={enter} onMouseLeave={leave}>
    <DisplayText value={title} size={short ? 15 : secondary ? 19 : compact ? 22 : 26} color={titleColor}
      maxWidth={titleWidth} />
    <UiEntity uiTransform={{ width: keyWidth + arrowWidth, flexShrink: 0, flexDirection: 'row', alignItems: 'center',
      justifyContent: 'flex-end', pointerFilter: 'none' }}>
      {showKeys && <Label value={keys} fontSize={short ? 10 : 12} color={secondary ? muted : deep}
        font="monospace" textWrap="nowrap" textAlign="middle-center"
        uiTransform={{ width: keyWidth, pointerFilter: 'none' }} />}
      {showArrow && <Label value="→" fontSize={compact ? 20 : 23} color={secondary ? cyan : deep}
        textAlign="middle-right" uiTransform={{ width: arrowWidth, pointerFilter: 'none' }} />}
    </UiEntity>
  </UiEntity>
}

function JudgeClock({ time, paused, compact, safe }: { time: string; paused: boolean; compact: boolean; safe?: Inset }) {
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { bottom: (safe?.bottom ?? 0) + (compact ? 8 : 18),
    right: (safe?.right ?? 0) + (compact ? 12 : 24) },
    height: 26, padding: { left: 9, right: 9 }, flexDirection: 'row', alignItems: 'center',
    pointerFilter: 'none', borderWidth: 1, borderColor: edge }}
    uiBackground={{ color: Color4.create(.035, .061, .079, .87) }}>
    <Label value={paused ? 'JUDGE · PAUSED' : 'JUDGE TIMER'} fontSize={9} font="monospace" color={muted} uiTransform={{ margin: { right: 7 } }} />
    <Label value={time} fontSize={13} font="monospace" color={paused || time === '00:00' ? amber : paper} />
  </UiEntity>
}

type JudgeActions = {
  open: () => void
  dock: () => void
  pause: () => void
  destination: (destination: JudgeDestination) => void
  close: () => void
  exit: () => void
  immunity: () => void
  demo: () => void
  difficulty: (difficulty: 'normal' | 'hard') => void
  phase: (phase: ReviewPhase) => void
  start: () => void
}

function JudgePanel({ view, actions, width, height, touch, safe }: { view: Hud; actions: JudgeActions; width: number; height: number; touch: boolean; safe?: Inset }) {
  const [hovered, hover] = ReactEcs.useState<string | undefined>(undefined)
  const panelWidth = Math.min(700, (width - (safe?.left ?? 0) - (safe?.right ?? 0)) * .92)
  const narrow = panelWidth < 460
  const short = height - (safe?.top ?? 0) - (safe?.bottom ?? 0) < 540
  const pad = short || narrow ? 12 : 22
  const inner = panelWidth - pad * 2 - 2
  const gap = short ? 5 : 9
  const phases = [
    { id: 1, caption: 'Boarding' }, { id: 2, caption: 'Shield' }, { id: 3, caption: 'Sweeps' },
    { id: 4, caption: 'Collapse' }, { id: 5, caption: 'Last Stand' },
  ] as const
  const toggleRows = [
    { title: 'Hit immunity', detail: 'Blocks hits and heart loss from falls.', enabled: view.judgeImmune, change: actions.immunity },
    { title: 'Auto Demo', detail: 'Finds glass cover and fires at the core.', enabled: view.judgeAuto, change: actions.demo },
  ]
  const panelWidthWithGap = narrow && !short ? inner : (inner - gap) / 2
  return <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', zIndex: 12, pointerFilter: 'block' }}
    uiBackground={{ color: Color4.create(.012, .018, .026, .77) }}>
    <UiEntity uiTransform={{ positionType: 'absolute', position: safe ?? { top: 0, right: 0, bottom: 0, left: 0 },
      alignItems: 'center', justifyContent: 'center', pointerFilter: 'none' }}>
      <UiEntity uiTransform={{ width: panelWidth, flexDirection: 'column', alignItems: 'stretch', pointerFilter: 'block',
        borderWidth: 1, borderColor: Color4.create(.33, .48, .56, .95) }} uiBackground={{ color: deep }}>
        <UiEntity uiTransform={{ positionType: 'relative', height: short ? 72 : 109, flexDirection: 'column',
          justifyContent: 'center', alignItems: 'flex-start', padding: { left: pad + 3 }, overflow: 'hidden' }}>
          <ConsoleBanner width={panelWidth} height={short ? 72 : 109} />
          <DisplayText value="JUDGE MODE" size={short ? 26 : 40} maxWidth={inner * .73} />
          <Label value="Solo review session" fontSize={short ? 14 : 18} color={cyan}
            textWrap="nowrap" uiTransform={{ margin: { top: 5 }, pointerFilter: 'none' }} />
        </UiEntity>
        <UiEntity uiTransform={{ padding: pad, flexDirection: 'column', alignItems: 'stretch' }}>
          <UiEntity uiTransform={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
            margin: { bottom: gap } }}>
            <Label value="STARTING PHASE" font="monospace"
              fontSize={short ? 12 : 14} color={amber} />
            {!narrow && <Label value={PHASES[view.judgePhase - 1].name} font="monospace" fontSize={12} color={muted} />}
          </UiEntity>
          <UiEntity uiTransform={{ flexDirection: 'row', margin: { bottom: gap + 7 } }}>
            {phases.map(({ id, caption }, index) => {
              const selected = view.judgePhase === id
              const idle = selected ? amber : Color4.create(.36, .58, .67, 1)
              const tone = hovered === caption ? Color4.lerp(idle, selected ? hoverAmber : hoverCyan, .57) : idle
              return <UiEntity key={caption} uiTransform={{ width: (inner - 4 * gap) / 5, height: short ? 42 : 57,
                margin: { left: index ? gap : 0 }, alignItems: 'center', justifyContent: 'center', flexDirection: 'column',
                pointerFilter: 'block' }} uiBackground={menuTexture(selected ? menuConsole.skins.primary : menuConsole.skins.dark,
                tone)} onMouseDown={() => actions.phase(id)} onMouseEnter={() => hover(caption)}
                onMouseLeave={() => hover(current => current === caption ? undefined : current)}>
                <Label value={'0' + (index + 1)} fontSize={short ? 16 : 20} color={selected ? deep : cyan}
                  uiTransform={{ pointerFilter: 'none' }} />
                {!narrow && <Label value={caption} fontSize={short ? 11 : 13} color={selected ? deep : paper}
                  textWrap="nowrap" uiTransform={{ pointerFilter: 'none' }} />}
              </UiEntity>
            })}
          </UiEntity>
          {narrow && <Label value={PHASES[view.judgePhase - 1].name} font="monospace" fontSize={11} color={muted}
            uiTransform={{ margin: { bottom: gap } }} />}
          <UiEntity uiTransform={{ flexDirection: narrow && !short ? 'column' : 'row', margin: { bottom: gap } }}>
            {toggleRows.map(({ title, detail, enabled, change }, index) => (
              <UiEntity key={title} uiTransform={{ width: panelWidthWithGap, height: short ? 45 : 64,
                margin: index ? narrow && !short ? { top: gap } : { left: gap } : undefined, flexDirection: 'row',
                alignItems: 'center', justifyContent: 'space-between', padding: { left: 12, right: 10 },
                pointerFilter: 'block', borderWidth: { left: 3, top: 1, right: 1, bottom: 1 },
                borderColor: hovered === title ? hoverCyan : enabled ? cyan : edge }}
                uiBackground={{ color: hovered === title ? Color4.create(.08, .18, .23, 1) :
                  enabled ? Color4.create(.06, .19, .23, 1) : Color4.create(.04, .075, .10, 1) }}
                onMouseDown={change} onMouseEnter={() => hover(title)}
                onMouseLeave={() => hover(current => current === title ? undefined : current)}>
                <UiEntity uiTransform={{ flexDirection: 'column', pointerFilter: 'none' }}>
                  <Label value={title} fontSize={short ? 15 : 19} color={enabled ? cyan : paper} />
                  {(!narrow || !short) && <Label value={detail} fontSize={short ? 10 : 12} textWrap="nowrap" color={muted} />}
                </UiEntity>
                <Label value={enabled ? 'ON' : 'OFF'} font="monospace" fontSize={12} color={enabled ? cyan : muted}
                  uiTransform={{ pointerFilter: 'none' }} />
              </UiEntity>
            ))}
          </UiEntity>
          <Label value="REVIEW DIFFICULTY" font="monospace" fontSize={short ? 12 : 14} color={amber}
            uiTransform={{ margin: { bottom: gap } }} />
          <UiEntity uiTransform={{ width: inner, flexDirection: 'row', justifyContent: 'space-between',
            margin: { bottom: gap + 5 } }}>
            <MenuButton caption="NORMAL" width={(inner - gap) / 2} height={short ? 34 : 42}
              primary={!view.judgeHardPreview} onClick={() => actions.difficulty('normal')} />
            <MenuButton caption="HARD PREVIEW" width={(inner - gap) / 2} height={short ? 34 : 42}
              primary={view.judgeHardPreview} color={amber} onClick={() => actions.difficulty('hard')} />
          </UiEntity>
          {view.launchError && <Label value={view.launchError} textWrap="wrap" color={amber} fontSize={13}
            uiTransform={{ width: '100%', margin: { bottom: gap } }} />}
          <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <MenuButton caption="BACK" keycap={!touch && !narrow ? 'F / 3' : undefined} width={short ? 82 : 104}
              height={short ? 37 : 43} onClick={actions.close} />
            <FightButton title={view.launching ? 'BOARDING…' : 'START REVIEW'} hint="E / 2"
              width={Math.min(278, inner - (short ? 94 : 116))} touch={touch || narrow} compact={short} onClick={actions.start} />
          </UiEntity>
        </UiEntity>
      </UiEntity>
    </UiEntity>
  </UiEntity>
}

const judgeDockBottom = 15

function judgeDockLayout(available: number, expanded: boolean) {
  const dockWidth = Math.min(expanded ? 578 : 315, available - 20)
  const inner = dockWidth - 18
  const compact = inner < 478
  const height = 18 + 32 + (expanded ? (compact ? 2 * (29 + 5) : 33 + 5) + 29 + 6 : 0)
  return { dockWidth, inner, compact, height }
}

function JudgeDock({ view, actions, width, safe }: { view: Hud; actions: JudgeActions; width: number; safe?: Inset }) {
  const available = width - (safe?.left ?? 0) - (safe?.right ?? 0)
  const { dockWidth, inner, compact } = judgeDockLayout(available, view.judgeDock)
  const place = (safe?.left ?? 0) + (available - dockWidth) / 2
  const activeKey = view.status === 'opening' ? 'opening' : view.status === 'won' ? 'victory' :
    view.status === 'lost' ? 'defeat' : view.phase
  const locations: ReadonlyArray<readonly [JudgeDestination, string]> = [
    ['opening', 'INTRO'], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5'], ['victory', 'WIN'], ['defeat', 'LOSS'],
  ]
  const renderLocations = (items: typeof locations) => <UiEntity uiTransform={{ width: '100%', flexDirection: 'row',
    margin: { top: 5 }, pointerFilter: 'none' }}>
    {items.map(([id, label]) => <UiEntity key={id} uiTransform={{ pointerFilter: 'none' }}>
      <MenuButton caption={label} width={Math.floor(inner / items.length) - 8} height={compact ? 29 : 33}
        primary={id === activeKey} onClick={() => actions.destination(id)} />
    </UiEntity>)}
  </UiEntity>
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: place, bottom: (safe?.bottom ?? 0) + judgeDockBottom },
    width: dockWidth, flexDirection: 'column', padding: 8, zIndex: 11, pointerFilter: 'block',
    borderWidth: { top: 2, right: 1, bottom: 1, left: 1 }, borderColor: edge }}
    uiBackground={{ color: Color4.create(.018, .035, .049, .97) }} onMouseDown={() => {}}>
    <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
      pointerFilter: 'none' }}>
      {view.judgeDock && <Label value={view.judgePaused ? 'JUDGE MODE  /  PAUSED' : 'JUDGE MODE'}
        font="monospace" fontSize={compact ? 11 : 13} color={view.judgePaused ? amber : paper}
        textWrap="nowrap" uiTransform={{ pointerFilter: 'none' }} />}
      <UiEntity uiTransform={{ flexDirection: 'row', pointerFilter: 'none' }}>
        <MenuButton caption={view.judgePaused ? 'RESUME' : 'PAUSE'} width={compact ? 72 : 94} height={32}
          primary color={amber} onClick={actions.pause} />
        <MenuButton caption={view.judgeDock ? 'HIDE' : 'JUDGE TOOLS'} width={view.judgeDock ? 58 : 117} height={32}
          onClick={actions.dock} />
        <MenuButton caption="EXIT REVIEW" width={compact ? 89 : 104} height={32} onClick={actions.exit} />
      </UiEntity>
    </UiEntity>
    {view.judgeDock && <UiEntity uiTransform={{ width: '100%', flexDirection: 'column', pointerFilter: 'none' }}>
      {renderLocations(compact ? locations.slice(1, 6) : locations)}
      {compact && renderLocations([locations[0], ...locations.slice(6)])}
      <UiEntity uiTransform={{ flexDirection: 'row', margin: { top: 6 }, pointerFilter: 'none' }}>
        <MenuButton caption={view.judgeImmune ? 'IMMUNITY ON' : 'IMMUNITY OFF'} width={Math.min(131, inner * .49 - 8)}
          height={29} primary={view.judgeImmune} onClick={actions.immunity} />
        <MenuButton caption={view.judgeAuto ? 'AUTO DEMO ON' : 'AUTO DEMO OFF'} width={Math.min(135, inner * .49 - 8)}
          height={29} primary={view.judgeAuto} onClick={actions.demo} />
      </UiEntity>
    </UiEntity>}
  </UiEntity>
}

type KeyboardDialogActions = {
  open: () => void
  select: (layout: KeyboardLayout) => void
  confirm: () => void
  back: () => void
}

function Keycap({ value, size, px, pressed = false }: { value: string; size: number; px: CanvasUnit; pressed?: boolean }) {
  const fontSize = Math.round(size * .63)
  const width = Math.max(size + 4, Math.ceil(value.length * fontSize * .64) + 12)
  return <UiEntity uiTransform={{ width: px(width), height: px(size + 4), alignItems: 'stretch', justifyContent: 'flex-end',
    borderRadius: 4, padding: { bottom: px(pressed ? 1 : 4) }, pointerFilter: 'none' }}
    uiBackground={{ color: deep }}>
    <UiEntity uiTransform={{ width: '100%', height: px(size), alignItems: 'center', justifyContent: 'center',
      borderWidth: 1, borderRadius: 4, borderColor: pressed ? cyan : muted, pointerFilter: 'none' }}
      uiBackground={{ color: pressed ? Color4.create(.24, .70, .82, 1) : dim }}>
      <Label value={value} font="monospace" fontSize={px(fontSize)} color={pressed ? deep : paper} />
    </UiEntity>
  </UiEntity>
}

function DirectionKeys({ keys, size, px }: { keys: readonly string[]; size: number; px: CanvasUnit }) {
  return <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>
    <Keycap value={keys[0]} size={size} px={px} />
    <UiEntity uiTransform={{ flexDirection: 'row', margin: { top: px(2) }, pointerFilter: 'none' }}>
      {keys.slice(1).map((value, index) => <UiEntity key={value}
        uiTransform={{ margin: { left: px(index === 0 ? 0 : 2) }, pointerFilter: 'none' }}>
        <Keycap value={value} size={size} px={px} />
      </UiEntity>)}
    </UiEntity>
  </UiEntity>
}

function KeyboardDialog({ layout, width, height, actions, touch }: {
  layout: KeyboardLayout; width: number; height: number; actions: KeyboardDialogActions; touch: boolean
}) {
  const [hoveredLayout, setHoveredLayout] = ReactEcs.useState<KeyboardLayout | undefined>(undefined)
  const px = canvasPixels(height)
  const compact = width < 540 || height < 520
  const panelWidth = Math.min(480, width * .92)
  const padding = compact ? 12 : 20
  const actionWidth = Math.min(190, (panelWidth - 2 * padding - 20) / 2)
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 },
    width: '100%', height: '100%', overflow: 'hidden', alignItems: 'center', justifyContent: 'center',
    pointerFilter: 'block', zIndex: 10 }} uiBackground={{ color: Color4.create(.008, .016, .025, .56) }}
    onMouseDown={() => {}}>
    <UiEntity uiTransform={{ width: px(panelWidth), positionType: 'relative',
      padding: { left: px(padding), right: px(padding), top: px(padding), bottom: px(padding) }, flexDirection: 'column',
      borderWidth: { left: 1, right: 1, top: 3, bottom: 1 }, borderColor: amber, pointerFilter: 'block' }}
      uiBackground={{ color: Color4.create(.026, .039, .055, 1) }}>
      <DisplayText value="CHOOSE YOUR CONTROLS" size={compact ? 23 : 30} maxWidth={panelWidth - 2 * padding} px={px} />
      <Label value={touch ? "Choose a keyboard layout." : "Pick the layout shown in your guides."} fontSize={px(compact ? 12 : 15)} color={muted}
        textAlign="middle-left" uiTransform={{ width: '100%', height: px(23), margin: { bottom: px(9) } }} />
      {keyboardLayouts.map(key => {
        const active = key === layout
        const hovered = key === hoveredLayout
        const resting = active ? Color4.create(.073, .174, .207, 1) : dim
        const guide = keyboardGuide[key]
        const actionKeys = key === 'arrows' ? ['1', guide.fire, guide.barrage] : [guide.fire, guide.barrage]
        return <UiEntity key={key} uiTransform={{ width: '100%', height: px(compact ? 52 : 61),
          margin: { bottom: px(6) }, padding: { left: px(8), right: px(12) }, alignItems: 'center', flexDirection: 'row',
          borderWidth: { left: 3, right: 1, top: 1, bottom: 1 }, borderColor: hovered ? hoverCyan : active ? cyan : edge,
          pointerFilter: 'block' }} uiBackground={{ color: hovered ? Color4.lerp(resting, hoverCyan, .23) : resting }}
          onMouseDown={() => actions.select(key)} onMouseEnter={() => setHoveredLayout(key)}
          onMouseLeave={() => setHoveredLayout(current => current === key ? undefined : current)}>
          <UiEntity uiTransform={{ width: px(78), alignItems: 'center', pointerFilter: 'none' }}>
            <DirectionKeys keys={guide.movement} size={compact ? 14 : 16} px={px} />
          </UiEntity>
          <UiEntity uiTransform={{ flexBasis: 0, flexGrow: 1, margin: { left: px(6) },
            flexDirection: 'column', alignItems: 'flex-start', pointerFilter: 'none' }}>
            <Label value={guide.title} fontSize={px(compact ? 16 : 20)} color={active ? cyan : paper}
              textAlign="middle-left" uiTransform={{ width: '100%', height: px(compact ? 19 : 25) }} />
            <Label value={guide.hand} fontSize={px(compact ? 11 : 13)} color={muted}
              textAlign="middle-left" uiTransform={{ width: '100%', height: px(17) }} />
          </UiEntity>
          {panelWidth >= 380 && <UiEntity uiTransform={{ flexDirection: 'row', margin: { right: px(12) }, pointerFilter: 'none' }}>
            {actionKeys.map(value => <UiEntity key={value} uiTransform={{ margin: { left: px(3) }, pointerFilter: 'none' }}>
              <Keycap value={value} size={16} px={px} />
            </UiEntity>)}
          </UiEntity>}
          <UiEntity uiTransform={{ width: px(19), height: px(19), borderWidth: 1, borderRadius: 3,
            borderColor: active ? cyan : muted, alignItems: 'center', justifyContent: 'center', pointerFilter: 'none' }}
            uiBackground={{ color: active ? cyan : deep }}>
            {active && <Label value="✓" fontSize={px(14)} color={deep} />}
          </UiEntity>
        </UiEntity>
      }, { screenInset: 'none' })}
      <Label value={touch ? 'Touch controls stay active' : compact ? '4 switches layout' : '4 switches guides · All combat inputs stay active'}
        fontSize={px(compact ? 11 : 12)} color={muted} textAlign="middle-left"
        uiTransform={{ width: '100%', height: px(22) }} />
      <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', justifyContent: 'space-between', margin: { top: px(8) } }}>
        <MenuButton caption="APPLY" keycap={touch ? undefined : compact ? '2' : 'E / 2'} width={actionWidth}
          color={amber} primary px={px} onClick={actions.confirm} />
        <MenuButton caption="BACK" keycap={touch ? undefined : compact ? '3' : 'F / 3'}
          width={actionWidth} px={px} onClick={actions.back} />
      </UiEntity>
    </UiEntity>
  </UiEntity>
}

function LessonPrompt({ lesson, shortcuts, tileWidth, px }: {
  lesson: typeof controlsLessons[number]['id']; shortcuts: ReturnType<typeof lessonShortcuts>; tileWidth: number; px: CanvasUnit
}) {
  const compact = tileWidth < 326
  const size = tileWidth < 245 ? 12 : compact ? 15 : 17
  const keys = lesson === 'fire' ? shortcuts.fireKeys : lesson === 'dash' ? shortcuts.dashKeys :
    lesson === 'barrage' ? shortcuts.barrageKeys : []
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { bottom: 0, left: 0 },
    width: '100%', flexDirection: 'column', alignItems: 'flex-start',
    padding: { left: px(compact ? 6 : 9), right: px(compact ? 6 : 9), top: px(5), bottom: px(5) },
    borderWidth: { top: 1 }, borderColor: edge, pointerFilter: 'none' }}
    uiBackground={{ color: Color4.create(.016, .027, .043, .95) }}>
    {(lesson === 'move' || keys.length > 0) && <UiEntity uiTransform={{
      flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', pointerFilter: 'none' }}>
      {lesson === 'move' && <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
        <DirectionKeys keys={shortcuts.movement} size={size - 3} px={px} />
        <UiEntity uiTransform={{ margin: { left: px(9) }, pointerFilter: 'none' }}>
          <Keycap value="Space" size={size} px={px} />
        </UiEntity>
      </UiEntity>}
      {keys.map((key, index) =>
        <UiEntity key={key} uiTransform={{ margin: { right: px(4) }, pointerFilter: 'none' }}>
          <Keycap value={key} size={size} px={px} pressed={index === 0 || key === 'Left Click'} />
        </UiEntity>)}
    </UiEntity>}
    <Label value={shortcuts.hints[lesson]} fontSize={px(compact ? 12 : 14)} color={paper} textAlign="middle-left"
      textWrap="wrap" uiTransform={{ width: '100%', height: px(compact ? 30 : 21),
        margin: { top: px(2) }, pointerFilter: 'none' }} />
  </UiEntity>
}

function IllustratedGuide({ briefing, width, height, layout, doubleTap, autoCharge, openLayout, navigate, touch, safe }: {
  briefing: BriefingState; width: number; height: number
  layout: KeyboardLayout; doubleTap: boolean; autoCharge: boolean
  openLayout: () => void; navigate: (action: BriefingAction) => void
  touch?: boolean; safe?: Inset
}) {
  const px = canvasPixels(height)
  const guide = controlGuideSize(width, height, safe)
  const page = Math.min(briefing.guidePage, guide.pageCount - 1)
  const start = page * guide.perPage
  const lessons = controlsLessons.slice(start, start + guide.perPage)
  const shortcuts = lessonShortcuts(layout, doubleTap, autoCharge)
  const navWidth = Math.min(116, (guide.panelWidth - 2 * guide.padding - 52) / 2)
  const tight = guide.panelWidth < 350
  const touchHelp = {
    move: 'Move with the joystick. Tap Jump again in the air.',
    dash: 'Tap 1 to dash in your movement direction.',
    fire: autoCharge ? 'Tap E to fire. Wait between shots for more power.' : 'Tap E to fire. Hold E to charge, then release.',
    barrage: 'Tap F to launch a missile barrage.',
    reflect: 'Get behind fallen glass to reflect the beam.',
    press: 'Move out of the marked area before impact.',
  }
  return <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', pointerFilter: 'block' }}
    uiBackground={{ color: deep }} onMouseDown={() => { if (!briefing.mode) navigate('close') }}>
    <UiEntity uiTransform={{ positionType: 'absolute', position: { left: px(guide.left), top: px(guide.top) },
      width: safe ? (guide.contentWidth / width * 100 + '%') as `${number}%` : '100%', height: px(guide.safeHeight), justifyContent: 'center', alignItems: 'center', pointerFilter: 'none' }}>
      <UiEntity uiTransform={{ width: px(guide.panelWidth), padding: { left: px(guide.padding), right: px(guide.padding),
        top: px(guide.padding), bottom: px(guide.padding) }, flexDirection: 'column',
        borderWidth: 1, borderColor: edge, pointerFilter: 'none' }} uiBackground={{ color: panel }}>
        <UiEntity uiTransform={{ height: px(guide.header), width: '100%', margin: { bottom: px(guide.gap) },
          flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', pointerFilter: 'none' }}>
          <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'flex-start', pointerFilter: 'none' }}>
            <DisplayText value="CONTROLS" size={tight ? 23 : 28} px={px} />
            <Label value={touch ? 'Touch controls' : keyboardGuide[layout].title + ' · 1–4 are top row'} fontSize={px(12)} font="monospace" color={cyan}
              uiTransform={{ height: px(16) }} />
          </UiEntity>
          {!touch && <MenuButton caption="CHANGE KEYS" keycap="4" width={122} height={34} px={px} onClick={openLayout} />}
        </UiEntity>
        <UiEntity uiTransform={{ height: px(guide.rows * guide.tileHeight + (guide.rows - 1) * guide.gap),
          flexDirection: 'column', pointerFilter: 'none' }}>
          {Array.from({ length: Math.ceil(lessons.length / guide.columns) }, (_, row) =>
            <UiEntity key={row} uiTransform={{ flexDirection: 'row', height: px(guide.tileHeight), justifyContent: 'center',
              margin: { top: px(row === 0 ? 0 : guide.gap) }, pointerFilter: 'none' }}>
              {lessons.slice(row * guide.columns, (row + 1) * guide.columns).map((lesson, column) =>
                <UiEntity key={lesson.id} uiTransform={{ width: px(guide.tileWidth), height: px(guide.tileHeight), overflow: 'hidden',
                  margin: { left: px(column === 0 ? 0 : guide.gap) }, pointerFilter: 'none' }}
                  uiBackground={canRequestArtwork(briefingArtwork.controls) ?
                    { ...artworkTexture(briefingArtwork.controls), uvs: controlIllustrationUvs(start + row * guide.columns + column) } :
                    { color: deep }}>
                  <UiEntity uiTransform={{ positionType: 'absolute', position: { top: px(7), left: px(7) },
                    padding: { left: px(8), right: px(8) }, height: px(guide.tileWidth < 285 ? 22 : 27),
                    alignItems: 'center', justifyContent: 'center', borderRadius: 4, pointerFilter: 'none' }}
                    uiBackground={{ color: Color4.create(.014, .024, .041, .93) }}>
                    <Label value={lesson.title} fontSize={px(guide.tileWidth < 285 ? 14 : 17)} color={paper} />
                  </UiEntity>
                  {touch ? <UiEntity uiTransform={{ positionType: 'absolute', position: { bottom: 0, left: 0 },
                    width: '100%', padding: { left: px(8), right: px(8), top: px(4), bottom: px(4) }, pointerFilter: 'none' }}
                    uiBackground={{ color: deep }}>
                    <Label value={touchHelp[lesson.id]} textWrap="wrap" color={paper} fontSize={px(13)} />
                  </UiEntity> : <LessonPrompt lesson={lesson.id} shortcuts={shortcuts} tileWidth={guide.tileWidth} px={px} />}
                </UiEntity>)}
            </UiEntity>)}
        </UiEntity>
        <UiEntity uiTransform={{ height: px(guide.footer), margin: { top: px(guide.gap) }, flexDirection: 'row',
          alignItems: 'center', justifyContent: 'space-between', pointerFilter: 'none' }}>
          <MenuButton caption={briefing.mode || page > 0 ? 'BACK' : 'CLOSE'}
            keycap={touch ? undefined : tight ? '3' : 'F / 3'} width={navWidth} height={34} px={px}
            onClick={() => navigate('back')} />
          {guide.pageCount > 1 && <Label value={(page + 1) + ' / ' + guide.pageCount} font="monospace" fontSize={px(12)} color={muted} />}
          <MenuButton caption={briefing.mode || page < guide.pageCount - 1 ? 'NEXT' : 'DONE'}
            keycap={touch ? undefined : tight ? '2' : 'E / 2'} width={navWidth} height={34} primary px={px} onClick={() => navigate('next')} />
        </UiEntity>
      </UiEntity>
    </UiEntity>
  </UiEntity>
}

function Briefing({ briefing, canSkip, launching, launchError, width, height, softFlashes, performance, layout, doubleTap, autoCharge,
  openLayout, navigate, mobile }: {
  briefing: BriefingState; canSkip: boolean; launching: boolean; launchError?: string; width: number; height: number
  softFlashes: boolean; performance: boolean; layout: KeyboardLayout; doubleTap: boolean; autoCharge: boolean
  openLayout: () => void
  navigate: (action: BriefingAction) => void
  mobile?: { width: number; height: number; safe: Inset; scale: number }
}) {
  const { page, mode } = briefing
  if (page === 1) return <IllustratedGuide briefing={briefing} width={mobile?.width ?? width} height={mobile?.height ?? height} layout={layout}
    doubleTap={doubleTap} autoCharge={autoCharge} openLayout={openLayout} navigate={navigate} touch={!!mobile} safe={mobile && canvasInsets(mobile.safe, mobile.scale)} />
  const contentWidth = width - (mobile?.safe.left ?? 0) - (mobile?.safe.right ?? 0)
  const contentHeight = height - (mobile?.safe.top ?? 0) - (mobile?.safe.bottom ?? 0)
  const artWidth = Math.min(contentWidth * .96, Math.max(1, contentHeight - 101) * 16 / 9, 1760)
  const compact = !!mobile || width < 760 || height < 520
  const panelWidth = Math.min(contentWidth * .92, compact ? 500 : 568)
  const backdropWidth = Math.max(width, height * 16 / 9)
  const backdropHeight = backdropWidth * 9 / 16
  const backdropX = (width - backdropWidth) / 2
  const backdropY = (height - backdropHeight) / 2
  const close = () => navigate('close')
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', alignItems: 'center',
      justifyContent: 'center', flexDirection: 'column', pointerFilter: 'none' }}>
      <UiEntity key={page === 'confirm' ? 'confirm-backdrop' : 'briefing-backdrop'}
        uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 },
        width: '100%', height: '100%', overflow: 'hidden', pointerFilter: 'block' }}
        uiBackground={{ color: deep }} onMouseDown={!mode && page !== 'confirm' ? close : undefined}>
        {page === 'confirm' && <FullWidthArtwork files={crewArtwork} preview={crewPreview} x={backdropX} y={backdropY}
          width={backdropWidth} height={backdropHeight} />}
      </UiEntity>
      {page === 'confirm' ? (
        <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', pointerFilter: 'none', overflow: 'hidden' }}>
          {!softFlashes && <FoundryEmbers art={{ x: backdropX, y: backdropY, width: backdropWidth, height: backdropHeight }}
            lowDetail={performance} />}
          <UiEntity uiTransform={{ positionType: 'absolute', position: mobile ?
            { left: mobile.safe.left + (width - mobile.safe.left - mobile.safe.right - panelWidth) / 2,
              top: mobile.safe.top + Math.max(0, (contentHeight - 214) * .48) } :
            { right: compact ? '4%' : '6%', bottom: compact ? '7%' : '13%' }, width: panelWidth, flexDirection: 'column',
            alignItems: 'flex-start', pointerFilter: 'block', borderWidth: { top: 1, right: 1, bottom: 1, left: 5 },
            borderColor: amber, padding: { top: compact ? 16 : 26, bottom: 16, left: 23, right: 23 } }}
            uiBackground={{ color: Color4.create(.015, .024, .036, .98) }}>
            <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', alignItems: 'center',
              justifyContent: 'space-between', margin: { bottom: 7 } }}>
              <Label value={mode === 'team' ? 'BOARDING CREW  /  TEAM' : 'BOARDING CREW  /  SOLO'}
                font="monospace" fontSize={compact ? 10 : 13} color={amber} />
              {!mobile && <MenuButton caption="LAYOUT" keycap="4" width={103} height={32} onClick={openLayout} />}
            </UiEntity>
            <DisplayText value="STOP THE CANNON" size={compact ? 30 : 42} maxWidth={panelWidth - 50} />
            <Label value="Take down the Sentinel before the cannon fires on the city." fontSize={compact ? 15 : 21} color={muted}
              uiTransform={{ margin: { top: 7 } }} />
            <UiEntity uiTransform={{ width: '100%', margin: { top: compact ? 15 : 23 } }}>
              <FightButton title={launching ? 'BOARDING…' : mode === 'team' ? 'JOIN TEAM' : 'START FIGHT'} hint="E / 2  →" compact={compact} touch={!!mobile}
                onClick={() => navigate('start')} />
            </UiEntity>
            {launchError && <Label value={launchError} color={amber} fontSize={13} textWrap="wrap"
              uiTransform={{ width: '100%', margin: { top: 8 }, pointerFilter: 'none' }} />}
            <UiEntity uiTransform={{ flexDirection: 'row', flexWrap: 'wrap', margin: { top: 14 } }}>
              <MenuButton caption="BACK" keycap={!mobile ? 'F / 3' : undefined} width={118} onClick={() => navigate('back')} height={34} />
              <MenuButton caption="CANCEL" width={82} onClick={close} height={34} />
            </UiEntity>
          </UiEntity>
        </UiEntity>
      ) : (
        <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'center' }}>
          <Label value="OPERATION CANNONFALL" font="monospace" fontSize={compact ? 14 : 17} color={amber}
            uiTransform={{ margin: { bottom: 7 }, pointerFilter: 'none' }} />
          <UiEntity uiTransform={{ width: artWidth, height: artWidth * 9 / 16,
            borderWidth: 2, borderColor: edge, margin: { bottom: 12 }, pointerFilter: 'block' }}
            onMouseDown={() => navigate(mode ? 'next' : 'close')}>
            <FullWidthArtwork files={briefingArtwork.story} preview={storyPreview} width={artWidth} height={artWidth * 9 / 16} />
          </UiEntity>
          <UiEntity uiTransform={{ flexDirection: 'row', pointerFilter: 'block' }}>
            {mode && <MenuButton caption="BACK" keycap={mobile || width < 400 ? undefined : 'F / 3'}
              width={width < 400 ? 74 : 118} onClick={() => navigate('back')} />}
            <MenuButton caption={mode ? 'NEXT' : 'CLOSE'} keycap={mobile || width < 400 ? undefined : 'E / 2'}
              width={width < 400 ? 91 : 109} onClick={() => navigate(mode ? 'next' : 'close')} primary />
            {mode && canSkip && <MenuButton caption="SKIP BRIEFING" width={124} onClick={() => navigate('skip')} />}
          </UiEntity>
        </UiEntity>
      )}
    </UiEntity>
  )
}

type WardrobeActions = {
  open: () => void; close: () => void; preview: (outfit: RewardOutfit) => void; select: (outfit: RewardOutfit) => void
  toggleSuit: () => void; turn: (degrees: number) => void
}

const wardrobeOutfits: ReadonlyArray<{ id: RewardOutfit; title: string; description: string; requirement?: string; swatch: Color4 }> = [
  { id: 'default', title: 'Breach Suit', description: 'Standard gear for the boarding crew.', swatch: cyan },
  { id: 'elite', title: 'Vanguard Armor', description: 'Steel plates and gold insignia.', requirement: 'Win on Normal.', swatch: amber },
  { id: 'party', title: 'Off-Duty', description: 'A colorful jacket and party hat.', requirement: 'Win on Hard.', swatch: Color4.create(.86, .55, 1, 1) },
]

function Wardrobe({ view, width, height, safe, actions }: {
  view: Hud; width: number; height: number; safe?: Inset; actions: WardrobeActions
}) {
  const available = width - (safe?.left ?? 0) - (safe?.right ?? 0)
  const stacked = width < 640 || width < height * 1.23
  const panelWidth = Math.min(470, available * (stacked ? .94 : .44))
  const compact = panelWidth < 370 || height < 600 || stacked
  const padding = compact ? 12 : 19
  const rowHeight = compact ? 42 : 57
  const selected = view.wardrobePreview ?? view.rewardOutfit
  const buttonHeight = compact ? 34 : 39
  const toggleHeight = compact ? 34 : 42
  const titleHeight = compact ? 25 : 34
  const panelHeight = 2 * padding + 2 + titleHeight + toggleHeight + 9 + 3 * (rowHeight + 6) + 8 + buttonHeight
  const left = (safe?.left ?? 0) + (stacked ? (available - panelWidth) / 2 : available - panelWidth - available * .085)
  const topInset = safe?.top ?? 0
  const bottomInset = safe?.bottom ?? 0
  const top = stacked ? Math.max(topInset, height - bottomInset - panelHeight - 10) :
    topInset + Math.max(0, (height - topInset - bottomInset - panelHeight) / 2)
  const previewLeft = safe?.left ?? 0
  const previewWidth = stacked ? available : left - previewLeft
  const turnBottom = stacked ? Math.max(8, height - top + 8) : (safe?.bottom ?? 0) + (compact ? 30 : 62)
  const showTurnButtons = !stacked || top > (safe?.top ?? 0) + 55
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, height: '100%', width: '100%',
    zIndex: 12, pointerFilter: 'none' }}>
      <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%',
        pointerFilter: 'block' }} onMouseDown={() => {}} />
      <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 0, left: previewLeft },
        width: previewWidth, height: stacked ? top : '100%', pointerFilter: 'block' }}
        onMouseDown={() => actions.turn(45)} />
      {showTurnButtons && <UiEntity uiTransform={{ positionType: 'absolute', position: { left: previewLeft, bottom: turnBottom },
        width: previewWidth, flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>
        {!stacked && <Label value="Click avatar to rotate" fontSize={13} color={paper}
          uiTransform={{ margin: { bottom: 6 }, pointerFilter: 'none' }} />}
        <UiEntity uiTransform={{ width: 208, flexDirection: 'row', justifyContent: 'space-between', pointerFilter: 'none' }}>
          <MenuButton caption="TURN LEFT" width={98} height={32} onClick={() => actions.turn(-45)} />
          <MenuButton caption="TURN RIGHT" width={102} height={32} onClick={() => actions.turn(45)} />
        </UiEntity>
      </UiEntity>}
      <UiEntity uiTransform={{ positionType: 'absolute', position: { left: Math.round(left), top: Math.round(top) },
        width: panelWidth, padding, flexDirection: 'column', pointerFilter: 'block',
        borderWidth: { left: 3, right: 1, top: 1, bottom: 1 }, borderColor: amber }} uiBackground={{ color: deep }}
        onMouseDown={() => {}}>
        <Label value="SKINS" font="monospace" fontSize={compact ? 20 : 25} color={amber}
          uiTransform={{ pointerFilter: 'none', height: titleHeight }} />
        <UiEntity uiTransform={{ width: '100%', height: toggleHeight, margin: { bottom: 9 }, flexDirection: 'row',
          alignItems: 'center', justifyContent: 'space-between', pointerFilter: 'none' }}>
          <Label value="Use game outfit" fontSize={compact ? 13 : 16} color={paper}
            uiTransform={{ pointerFilter: 'none' }} />
          <MenuButton caption={view.options.suit ? 'ON' : 'OFF'} width={74} height={toggleHeight}
            primary={view.options.suit} onClick={actions.toggleSuit} />
        </UiEntity>
        {wardrobeOutfits.map(({ id, title, description, requirement, swatch }) => {
          const unlocked = isOutfitUnlocked(id, view.hardUnlocked, view.hardReward)
          return <WardrobeChoice id={id} title={title} description={unlocked ? description : requirement ?? description}
            swatch={swatch} selected={selected === id} equipped={view.options.suit && view.rewardOutfit === id}
            rowHeight={rowHeight} compact={compact} locked={!unlocked} select={() => actions.preview(id)} />
        })}
        <UiEntity uiTransform={{ flexDirection: 'row', justifyContent: 'space-between', margin: { top: 8 }, pointerFilter: 'none' }}>
          <MenuButton caption="BACK" width={86} height={buttonHeight} onClick={actions.close} />
          <MenuButton caption={view.options.suit ? 'EQUIP OUTFIT' : 'SAVE OUTFIT'} color={amber} primary width={132}
            height={buttonHeight} onClick={() => actions.select(selected)} />
        </UiEntity>
      </UiEntity>
  </UiEntity>
}

function WardrobeChoice({ id, title, description, swatch, selected, equipped, rowHeight, compact, locked, select }: {
  id: RewardOutfit; title: string; description: string; swatch: Color4; selected: boolean; equipped: boolean
  rowHeight: number; compact: boolean; locked: boolean; select: () => void
}) {
  const { hovered, enter, leave } = usePointerHover()
  const tint = locked ? edge : swatch
  const highlighted = !locked && (selected || hovered)
  const status = locked ? 'LOCKED' : equipped ? 'EQUIPPED' : selected ? 'SELECTED' : undefined
  return <UiEntity key={id} uiTransform={{ width: '100%', height: rowHeight, margin: { bottom: 6 }, padding: { left: 8, right: 8 },
    flexDirection: 'row', alignItems: 'center', pointerFilter: locked ? 'none' : 'block', borderWidth: { bottom: 1, left: 3 },
    borderColor: highlighted ? tint : edge }} uiBackground={{ color: highlighted ?
      Color4.lerp(dim, tint, selected ? .20 : .12) : dim }}
    onMouseDown={locked ? undefined : select} onMouseEnter={locked ? undefined : enter} onMouseLeave={locked ? undefined : leave}>
    <UiEntity uiTransform={{ width: compact ? 19 : 26, height: compact ? 19 : 26, margin: { right: 9 },
      pointerFilter: 'none' }} uiBackground={{ color: tint }} />
    <UiEntity uiTransform={{ flexDirection: 'column', flexGrow: 1, minWidth: 0, pointerFilter: 'none' }}>
      <Label value={title} fontSize={compact ? 13 : 16} color={locked ? muted : paper} textAlign="middle-left" />
      <Label value={description} fontSize={compact ? 10 : 12} color={muted} textAlign="middle-left" />
    </UiEntity>
    {status && <Label value={status} font="monospace" fontSize={compact ? 9 : 11}
      color={locked ? muted : tint} uiTransform={{ pointerFilter: 'none' }} />}
  </UiEntity>
}

type OptionsTab = 'general' | 'accessibility' | 'save'

function Options({ view, width, height, safe, tab, changeTab, toggle, close, draft, edit, restore, feedback, openLayout, openGuide }: {
  view: Hud; width: number; height: number; safe?: Inset; tab: OptionsTab; changeTab: (tab: OptionsTab) => void
  toggle: (option: Option) => void; close: () => void; draft: string; edit: (draft: string) => void
  restore: (value: string) => void; feedback?: boolean
  openLayout: () => void; openGuide: (page: 0 | 1) => void
}) {
  const available = width - (safe?.left ?? 0) - (safe?.right ?? 0)
  const availableHeight = height - (safe?.top ?? 0) - (safe?.bottom ?? 0)
  const compact = availableHeight < 525 || available < 550
  const panelWidth = Math.min(safe ? 520 : 602, available * .94)
  const tabWidth = Math.min(122, (panelWidth - 54) / 3)
  const actionWidth = Math.min(172, (panelWidth - 44) / 2)
  const options: readonly (readonly [Option, string, string, string, string?])[] = tab === 'accessibility' ? [
    ['autoAim', 'Mouse aim assist', 'OFF', 'ON', 'Helps the mouse lock onto an enemy in view.'],
    ['doubleTapDash', 'Double-tap dash', 'OFF', 'ON', 'Tap the same movement key twice to dash.'],
    ['autoCharge', 'Automatic charge', 'HOLD', 'AUTO', view.options.autoCharge ? 'The drone charges between shots. Tap to fire.' : 'Hold fire to charge. Release to shoot.'],
    ['directionalWarnings', 'Directional warnings', 'OFF', 'ON', 'Edge arrows and spatial audio for off-screen presses and lasers.'],
    ['steadyCamera', 'Camera motion', 'CINEMATIC', 'STEADY'],
    ['softFlashes', 'Flashes', 'STANDARD', 'REDUCED'],
    ['largeText', 'Combat text', 'STANDARD', 'LARGE'],
  ] : [
    ['performance', 'Scene graphics', 'STANDARD', 'PERFORMANCE'],
    ['muted', 'Game audio', 'ON', 'MUTED'],
    ...(view.completedRound ? [['skipBriefing', 'Replay briefing', 'SHOW', 'SKIP'] as const] : []),
  ]
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', pointerFilter: 'block' }}
      uiBackground={{ color: deep }}>
      <UiEntity uiTransform={{ positionType: 'absolute', position: { top: safe?.top ?? 0, left: safe?.left ?? 0 }, width: available, height: availableHeight,
        alignItems: 'center', justifyContent: 'center', pointerFilter: 'none' }}>
        <UiEntity uiTransform={{ width: panelWidth, positionType: 'relative', flexDirection: 'column', alignItems: 'stretch',
          padding: { top: 13, bottom: 12, left: 17, right: 10 }, pointerFilter: 'block',
          borderWidth: 1, borderColor: edge }} uiBackground={{ color: panel }}>
          <DisplayText value="OPTIONS" size={compact ? 24 : 34} color={paper} />
          <UiEntity uiTransform={{ flexDirection: 'row', margin: { top: 11, bottom: 9 } }}>
            <MenuButton caption="GENERAL" width={tabWidth} height={36} onClick={() => changeTab('general')} primary={tab === 'general'} />
            <MenuButton caption={tabWidth < 94 ? 'ACCESS' : 'ACCESSIBILITY'} width={tabWidth} height={36}
              onClick={() => changeTab('accessibility')} primary={tab === 'accessibility'} />
            <MenuButton caption={tabWidth < 86 ? 'SAVE' : 'SAVE CODE'} width={tabWidth} height={36}
              onClick={() => changeTab('save')} primary={tab === 'save'} />
          </UiEntity>
          {tab === 'accessibility' && <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', alignItems: 'center',
            justifyContent: 'space-between', padding: { top: compact ? 4 : 8, bottom: compact ? 4 : 8, left: 9 },
            borderWidth: { left: 2 }, borderColor: cyan, margin: { bottom: 5 } }} uiBackground={{ color: dim }}>
            <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'flex-start' }}>
              <Label value="Keyboard layout" fontSize={compact ? 13 : 16} color={paper} />
              <Label value={keyboardGuide[view.keyboardLayout].title} fontSize={12} font="monospace" color={cyan} />
            </UiEntity>
            <MenuButton caption="LAYOUT" keycap={safe ? undefined : "4"} width={103} height={32} onClick={openLayout} />
          </UiEntity>}
          {tab === 'save' ? <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'flex-start', width: '100%', margin: { bottom: 8 } }}>
            <Label value={view.profileCode} font="monospace" fontSize={compact ? 21 : 28} color={cyan} />
            <Label value="Keep this code to restore settings and Hard access." fontSize={compact ? 12 : 14}
              textAlign="middle-left" color={paper} uiTransform={{ width: '100%', height: compact ? 30 : 24, margin: { top: 3, bottom: 7 } }} />
            <Label value="RESTORE A CODE" font="monospace" fontSize={11} color={muted}
              textAlign="middle-left" uiTransform={{ width: '100%', height: 16, margin: { bottom: 4 } }} />
            <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', alignItems: 'center' }}>
              <Input uiTransform={{ width: '55%', height: 36, margin: { right: 6 } }} uiBackground={{ color: deep }}
                font="monospace" fontSize={14} color={paper} value={draft} placeholder="Enter save code" onChange={edit} onSubmit={restore} />
              <MenuButton caption="RESTORE" width={compact ? 76 : 112} height={36} onClick={() => restore(draft)} />
            </UiEntity>
            {feedback !== undefined && <Label value={feedback ? 'Settings restored.' : 'Check the save code and try again.'}
              fontSize={13} color={feedback ? cyan : amber} textAlign="middle-left"
              uiTransform={{ width: '100%', height: 20, margin: { top: 6 } }} />}
          </UiEntity> : options.map(([id, name, normal, enabled, description]) =>
            <UiEntity key={id} uiTransform={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
              borderWidth: { top: 1 }, borderColor: edge, padding: { top: compact ? 1 : 4, bottom: compact ? 1 : 4 } }}>
              <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <Label value={name} fontSize={compact ? 12 : 16} color={paper} textWrap="nowrap" />
                {description && !compact && <Label value={description} fontSize={11} color={muted} />}
              </UiEntity>
              <MenuButton caption={view.options[id] ? enabled : normal} height={compact ? 26 : 39}
                width={Math.min(128, panelWidth * .40)}
                primary={view.options[id]} onClick={() => toggle(id)} />
            </UiEntity>)}
          {tab === 'general' && <UiEntity uiTransform={{ width: '100%', flexDirection: 'column', margin: { top: 8 },
            padding: { top: 7 }, borderWidth: { top: 1 }, borderColor: edge }}>
            <UiEntity uiTransform={{ flexDirection: 'row', margin: { bottom: 6 } }}>
              <MenuButton caption="STORY" width={actionWidth} height={35} onClick={() => openGuide(0)} />
              <MenuButton caption="CONTROLS" width={actionWidth} height={35} onClick={() => openGuide(1)} />
            </UiEntity>
          </UiEntity>}
          <UiEntity uiTransform={{ flexDirection: 'row', margin: { top: 9 } }}>
            <MenuButton caption="BACK" keycap={safe ? undefined : "F / 3"} width={118} onClick={close} />
          </UiEntity>
        </UiEntity>
      </UiEntity>
    </UiEntity>
  )
}

export function installHud(view: Hud, start: (mode: PlayMode) => void,
  selectDifficulty: (mode: Difficulty) => void, navigateBriefing: (action: BriefingAction) => void,
  showBriefing: (page: 0 | 1) => void, openOptions: (open: boolean, tab?: OptionsTab) => void,
  toggleOption: (option: Option) => void, mainMenu: () => void,
  skipFilm: (action: FilmAction) => void, restoreProfile: (code: string) => boolean,
  keyboard: KeyboardDialogActions, judge: JudgeActions, wardrobe: WardrobeActions) {
  let profileDraft = ''
  let profileFeedback: boolean | undefined
  let sampledHealth: number | undefined
  let trailHealth = 0
  let hitAt = -Infinity
  ReactEcsRenderer.setUiRenderer(() => {
    if (!view.activeScene) return null
    const size = UiCanvasInformation.getOrNull(engine.RootEntity)
    const rawWidth = size?.width || 1080
    const rawHeight = size?.height || 680
    const touch = isMobile()
    const fit = (hud: ReactEcs.JSX.Element) => touch ? hud : <ScreenInsetArea>{hud}</ScreenInsetArea>
    const viewport = touch ? mobileViewport(rawWidth, rawHeight, size?.screenInsetArea, size?.interactableArea) : undefined
    const safe = viewport?.safe
    const width = viewport?.width ?? rawWidth
    const height = viewport?.height ?? rawHeight
    const compact = touch || width < 760 || height < 460
    const artWidth = Math.max(width, height * (16 / 9))
    const artHeight = artWidth * (9 / 16)
    const art = { x: (width - artWidth) * .39, y: (height - artHeight) * .72, width: artWidth, height: artHeight }
    const pixel = canvasPixels(rawHeight)
    const mobileArtUnits: CanvasUnit | undefined = viewport && (value => pixel(value * viewport.scale))
    const briefing = view.briefing && <Briefing briefing={view.briefing}
      canSkip={view.completedRound} launching={view.launching} launchError={view.launchError} width={width} height={height} softFlashes={view.options.softFlashes}
      performance={view.options.performance} layout={view.keyboardLayout}
      doubleTap={view.options.doubleTapDash} autoCharge={view.options.autoCharge}
      openLayout={keyboard.open} navigate={navigateBriefing} mobile={viewport && { width: rawWidth, height: rawHeight, safe: viewport.safe, scale: viewport.scale }} />
    const options = view.optionsOpen && <Options view={view} width={width} height={height} safe={safe} toggle={toggleOption}
      tab={view.optionsTab} changeTab={next => { view.optionsTab = next }}
      draft={profileDraft} edit={next => { profileDraft = next }}
      feedback={profileFeedback} restore={code => {
        profileFeedback = restoreProfile(code)
        if (profileFeedback) profileDraft = ''
      }}
      close={() => openOptions(false)} openLayout={keyboard.open} openGuide={showBriefing} />
    if (!view.optionsOpen) {
      profileDraft = ''
      profileFeedback = undefined
    }
    const dialog = isKeyboardDialogOpen(view) && <KeyboardDialog layout={view.keyboardDraft ?? view.keyboardLayout}
      width={width} height={height} actions={keyboard} touch={touch} />
    if (view.wardrobeOpen) return fit(<Wardrobe view={view} width={width} height={height} safe={safe} actions={wardrobe} />)
    const modal = dialog || briefing || options
    if (modal) return fit(<UiEntity uiTransform={{ positionType: 'absolute',
      width: '100%', height: '100%', pointerFilter: 'none' }}>
      {dialog && <CrewBackdrop art={art} px={mobileArtUnits} />}
      {modal}
      {view.judgeClock && <JudgeClock time={view.judgeClock} paused={view.judgePaused} compact={compact} safe={safe} />}
    </UiEntity>)
    const lobby = view.status === 'ready' || view.status === 'waiting'
    const knockoutAge = view.knockoutAge
    const deathBeat = knockoutAge !== undefined && knockoutAge < KNOCKOUT_CINEMATIC
    const cinematic = view.reboundCinematic
    const running = view.status === 'running' && !deathBeat && cinematic === undefined
    const won = view.status === 'won'
    const ended = won || view.status === 'lost'
    const reveal = won ? view.resultReveal ?? VICTORY_REVEAL / 1000 : RESULT_REVEAL / 1000
    const canRetry = view.endedAge >= reveal
    const earlyReplay = ended && !canRetry && view.earlyReplay
    const filmActions = (view.skipFilm || earlyReplay) && !view.celebration && !view.judgePanel && !view.judgePaused
    const showJudgeDock = view.judgeRound && !view.judgePanel && !view.celebration && !lobby
    const dockClearance = showJudgeDock && viewport ?
      judgeDockBottom + judgeDockLayout(viewport.contentWidth, view.judgeDock).height + 12 : 0
    const filmActionsBottom = Math.max(18, dockClearance)
    const filmCaptionBottom = safe ? safe.bottom + (filmActions ? filmActionsBottom + (view.skipConfirm ? 112 : 60) :
      Math.max(24, dockClearance)) : undefined
    const filmActionsWidth = view.skipConfirm ? Math.min(350, viewport?.contentWidth ?? 350) : earlyReplay ? 310 : 166
    const skipButtonWidth = Math.floor((filmActionsWidth - 40) / 2)
    const defeatFilm = view.status === 'lost' && !canRetry
    const victoryFilm = won && !canRetry && !view.celebration
    const hurt = Math.max(0, 1 - view.damage / .55) * (view.options.softFlashes ? .28 : 1)
    const accent = phaseTone[view.phase - 1]
    const outcomeTone = won ? cyan : red
    const left = Math.round(width * (compact ? .05 : .081))
    const lobbyCompact = compact || height < 850
    const lobbyWidth = viewport ? Math.min(448, viewport.contentWidth * .90) : Math.min(448, width * (compact ? .92 : .43))
    const lobbyPadding = lobbyCompact ? 14 : 20
    const brandWidth = lobbyWidth - lobbyPadding * 2 - 2
    const centeredLeft = (panelWidth: number) => safe && viewport ? safe.left + (viewport.contentWidth - panelWidth) / 2 : (width - panelWidth) / 2
    const lobbyPosition = safe ? { left: centeredLeft(lobbyWidth),
      bottom: safe.bottom + Math.max(10, (height - safe.top - safe.bottom - 330) * .34) } :
      { right: compact ? '3%' as const : '5.7%' as const, bottom: height * (lobbyCompact ? .06 : .085) }
    const lobbyNotice = view.launchError ?? (!view.hardUnlocked && view.hardNoticeUntil > Date.now() ? 'Win on Normal to unlock Hard.' : undefined)
    const teamButtonWidth = Math.floor((brandWidth - 16) * .60)
    const footerButtonWidth = (brandWidth - 16) / 2
    const resultWidth = Math.min(550, viewport ? viewport.contentWidth * .93 : width - left * 2)
    const buttonWidth = Math.min(207, (resultWidth - 35) / 2)
    const resultTitle = (won ? 'VICTORY' : 'DEFEAT') +
      (view.completedDifficulty ? '  /  ' + DIFFICULTIES[view.completedDifficulty].name.toUpperCase() : '') +
      (view.teamCount > 1 ? '  /  ' + view.teamCount + ' PLAYERS' : '')
    const challenge = view.judgeRound ? undefined : view.completedDifficulty === 'easy' ? 'Want a bigger challenge? Try Normal.' :
      view.completedDifficulty === 'normal' ? (view.hardUnlocked ? 'Want a bigger challenge? Try Hard.' :
        'Want a bigger challenge? Win on Normal to unlock Hard.') :
        view.completedDifficulty === 'hard' && !won ? 'Win on Hard to see the crew celebrate.' : undefined
    const opening = view.opening
    const sampledAt = Date.now()
    if (view.status !== 'running' || sampledHealth === undefined || view.health > sampledHealth) {
      hitAt = -Infinity
      trailHealth = view.health
    } else if (view.health < sampledHealth) {
      const active = sampledAt - hitAt < 550
      trailHealth = active ? Math.max(trailHealth, sampledHealth) : sampledHealth
      hitAt = sampledAt
    }
    sampledHealth = view.health
    const sinceHit = sampledAt - hitAt
    const hit = Math.max(0, 1 - sinceHit / 850)
    const healthTrail = view.maxHealth > 0 ? (view.health + (trailHealth - view.health) *
      Math.max(0, 1 - Math.max(0, sinceHit - 160) / 550)) / view.maxHealth : 0
    const phaseFade = view.transition === undefined ? 0 : Math.min(1, view.transition * 6, (1 - view.transition) * 5)

    return fit(
      <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', pointerFilter: 'none' }}>
        {lobby && <CrewBackdrop art={art} px={mobileArtUnits} embers={!view.options.softFlashes}
          performance={view.options.performance} />}
        {lobby && !view.judgePanel && <UiEntity uiTransform={{ positionType: 'absolute', position: lobbyPosition,
          width: lobbyWidth, flexDirection: 'column', alignItems: 'flex-start',
          padding: { top: lobbyPadding, bottom: lobbyPadding, left: lobbyPadding, right: lobbyPadding },
          borderWidth: { top: 2, left: 1, right: 1, bottom: 1 }, borderColor: Color4.create(.58, .35, .22, .95) }}
          uiBackground={{ color: Color4.create(.024, .032, .048, 1) }}>
          <UiEntity uiTransform={{ positionType: 'relative', width: brandWidth, height: brandWidth / logoAspect, margin: { bottom: 7 },
            pointerFilter: 'none' }}
            uiBackground={canRequestArtwork(logoArtwork) ? artworkTexture(logoArtwork) : undefined}>
            {!canRequestArtwork(logoArtwork) && <Label value="CANNONFALL" fontSize={lobbyCompact ? 26 : 38}
              color={paper} textWrap="nowrap" />}
            {readyArtwork.has(logoArtwork) && !view.options.softFlashes && <WordmarkEmbers width={brandWidth} lowDetail={view.options.performance} />}
          </UiEntity>
          <Label value={lobbyNotice ?? (view.status === 'waiting' ? `Assembling team  ${view.teamCount} / ${MAX_PLAYERS}  ·  ${DIFFICULTIES[view.difficulty].name}` :
            'Breach the warship. Stop the cannon.')} fontSize={lobbyCompact ? 13 : 15} color={lobbyNotice ? amber : muted}
            textAlign="middle-left" textWrap="wrap" uiTransform={{ width: '100%', height: 26, pointerFilter: 'none' }} />
          {view.status === 'ready' && <DifficultySelector view={view} width={brandWidth} select={selectDifficulty}
            wide height={touch ? 40 : 34} showNotice={false} />}
          <UiEntity uiTransform={{ width: '100%', margin: { top: 10 } }}>
            <FightButton title={view.launching ? 'BOARDING…' : 'PLAY SOLO'}
              hint="E / 2  →" touch={touch} compact={lobbyCompact} height={touch ? 50 : 54} onClick={() => start('solo')} />
          </UiEntity>
          {view.status === 'ready' && <UiEntity uiTransform={{ width: '100%', margin: { top: 8 }, flexDirection: 'column',
            pointerFilter: 'none' }}>
            <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', pointerFilter: 'none' }}>
              <MenuButton caption="TEAM (2–4)" keycap={touch ? undefined : 'F / 3'} width={teamButtonWidth}
                height={touch ? 40 : 35} onClick={() => start('team')} />
              <MenuButton caption="OPTIONS" keycap={touch ? undefined : '4'} width={brandWidth - 16 - teamButtonWidth}
                height={touch ? 40 : 35} onClick={() => openOptions(true)} />
            </UiEntity>
            <UiEntity uiTransform={{ width: '100%', margin: { top: 8 }, padding: { top: 7 }, flexDirection: 'row',
              borderWidth: { top: 1 }, borderColor: edge, pointerFilter: 'none' }}>
              <MenuButton caption="SKINS" width={footerButtonWidth} height={touch ? 40 : 34} onClick={wardrobe.open} />
              <MenuButton caption="JUDGE MODE" width={footerButtonWidth} height={touch ? 40 : 34}
                color={amber} primary onClick={judge.open} />
            </UiEntity>
          </UiEntity>}
        </UiEntity>}
        {opening !== undefined &&
          <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', pointerFilter: 'none' }}>
            {!touch && <Bars percent={9 * Math.min(1, opening * 3, (OPENING_TIMING.results - opening) * 2.2)} />}
            {opening >= OPENING_TIMING.sentinel && opening < OPENING_TIMING.chargeOrder &&
              <SentinelTitle compact={compact} bottom={filmCaptionBottom} alpha={Math.min(1, (opening - OPENING_TIMING.sentinel) * 3.4,
                  (OPENING_TIMING.chargeOrder - opening) * 2.2)} />}
            <FilmCaption age={opening} from={OPENING_TIMING.boarding + .42} until={OPENING_TIMING.breach - .28}
              compact={compact} safe={safe} bottom={filmCaptionBottom} tone={cyan} line="Drone, cut us a way in." />
            <FilmCaption age={opening} from={OPENING_TIMING.breach + .26} until={OPENING_TIMING.foundry - .12}
              compact={compact} safe={safe} bottom={filmCaptionBottom} tone={cyan} line="Breach open. Go!" />
            <FilmCaption age={opening} from={OPENING_TIMING.chargeOrder + .45} until={OPENING_TIMING.results - .4}
              compact={compact} safe={safe} bottom={filmCaptionBottom} tone={amber}
              line={`The city is in its sights. We have ${MATCH_DURATION / 60_000} minutes.`} />
            <ShotFade alpha={Math.max(1 - Math.max(0, opening - .22) * 2.9, cutAt(opening, OPENING_TIMING.targetLock),
              cutAt(opening, OPENING_TIMING.boarding), cutAt(opening, OPENING_TIMING.foundry, true), cutAt(opening, OPENING_TIMING.deck),
              cutAt(opening, OPENING_TIMING.sentinel), view.openingCutFade ?? 0)} />
          </UiEntity>}
        {!touch && cinematic !== undefined && <Bars percent={8 * Math.min(1, cinematic * 7, (1 - cinematic) * 6)} />}
        {cinematic !== undefined && cinematic >= .12 && cinematic < .97 && !view.hidden &&
          <ReboundCard staggered={!!view.bossStaggered} width={width} compact={compact} />}
        {running && !view.hidden && view.warnings.map(warning => warningMarker(warning, width, height, view.options.largeText))}
        {running && !view.hidden && <CombatHud view={view} width={width} compact={compact} safe={safe}
          healthTrail={healthTrail} hit={hit} />}
        {running && phaseFade > 0 && !view.hidden && <UiEntity uiTransform={{
          positionType: 'absolute', width: '100%', position: { top: Math.max(174, height * .28) }, flexDirection: 'column', alignItems: 'center' }}>
          <Label value={'PHASE ' + view.phase + ' / ' + PHASES.length} color={Color4.create(accent.r, accent.g, accent.b, phaseFade)} font="monospace" fontSize={12} />
          <Label value={PHASES[view.phase - 1].name} color={Color4.create(paper.r, paper.g, paper.b, phaseFade)} fontSize={compact ? 23 : 31} />
        </UiEntity>}
        {deathBeat && <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', pointerFilter: 'none' }}
          uiBackground={{ color: Color4.create(.20, .026, .015, .13 + (view.options.softFlashes ? .05 : .23) * Math.exp(-knockoutAge * 8)) }}>
          {!touch && <Bars percent={Math.min(9, knockoutAge * 42)} />}
          {knockoutAge > .55 && <UiEntity uiTransform={{ positionType: 'absolute', position: { bottom: '15%' },
            width: '100%', alignItems: 'center', flexDirection: 'column' }}>
            <Label value="ELIMINATED" font="monospace" fontSize={compact ? 18 : 24}
              color={Color4.create(1, .74, .60, Math.min(1, (knockoutAge - .55) * 9))} />
          </UiEntity>}
        </UiEntity>}
        {view.spectating && <UiEntity uiTransform={{ positionType: 'absolute', position: { bottom: '10%' },
          width: '100%', alignItems: 'center', flexDirection: 'column', pointerFilter: 'none' }}>
          <Label value="ELIMINATED · SPECTATING" font="monospace" fontSize={compact ? 12 : 17} color={red} />
        </UiEntity>}
        {defeatFilm && !deathBeat && <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', pointerFilter: 'none' }}>
          {!touch && <Bars percent={9} />}
          <ShotFade alpha={Math.max(cutAt(view.endedAge, DEFEAT_TIMING.city, true),
            cutAt(view.endedAge, DEFEAT_TIMING.wreck))} />
          <FilmCaption age={view.endedAge} from={DEFEAT_TIMING.signalLost + .4} until={DEFEAT_TIMING.results - .65}
            compact={compact} safe={safe} bottom={filmCaptionBottom} tone={red} line="Emergency broadcast. Is anyone receiving?" />
        </UiEntity>}
        {victoryFilm && <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', pointerFilter: 'none' }}>
          {!touch && <Bars percent={Math.min(9, view.endedAge * 23)} />}
          <ShotFade alpha={cutAt(view.endedAge, VICTORY_TIMING.surface, true)} />
          <FilmCaption age={view.endedAge} from={VICTORY_TIMING.signal + .45} until={VICTORY_TIMING.results - .65}
            compact={compact} safe={safe} bottom={filmCaptionBottom} tone={cyan} line="Cannon down. The city is safe." />
        </UiEntity>}
        {view.setChangeFade && <ShotFade alpha={1} />}
        {view.celebration && !canRetry && <UiEntity uiTransform={{ positionType: 'absolute', width: '100%',
          height: '100%', pointerFilter: 'none' }}>
          <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%',
            pointerFilter: 'block' }} onMouseDown={() => {}} />
          <ShotFade alpha={Math.max(0, 1 - view.celebration.age * 4.5)} />
          <FilmCaption line="You saved our city. Thank you, defenders." age={view.celebration.age}
            from={.32} until={4.05} compact={compact} safe={safe} bottom={filmCaptionBottom} tone={amber} />
          <FilmCaption line="Thanks for playing Cannonfall!" age={view.celebration.age}
            from={5.0} until={HARD_CELEBRATION_DURATION - .24} compact={compact} safe={safe} bottom={filmCaptionBottom} tone={cyan} />
        </UiEntity>}
        {filmActions && <UiEntity uiTransform={{
          positionType: 'absolute', position: safe ? {
            left: centeredLeft(Math.min(filmActionsWidth, viewport?.contentWidth ?? filmActionsWidth)),
            bottom: safe.bottom + filmActionsBottom,
          } : { right: '6%', bottom: '13%' },
          flexDirection: safe && (viewport?.contentWidth ?? 310) < filmActionsWidth ? 'column' : 'row',
          pointerFilter: 'none' }}>
          {view.skipFilm && view.skipConfirm && <UiEntity uiTransform={{ width: filmActionsWidth,
            padding: { left: 12, top: 9, right: 12, bottom: 10 }, flexDirection: 'column',
            borderWidth: { left: 2 }, borderColor: amber, pointerFilter: 'block' }} uiBackground={{ color: deep }}>
            <Label value={view.skipConfirm === 'replay' ? 'Skip the ending and play again?' :
              view.skipFilm === 'opening' && view.teamCount > 1 ? 'Skip the intro for everyone?' : 'Skip this cinematic?'}
              fontSize={compact ? 16 : 18} color={paper} uiTransform={{ margin: { bottom: 7 } }} />
            <UiEntity uiTransform={{ flexDirection: 'row' }}>
              <MenuButton caption="KEEP WATCHING" width={skipButtonWidth} height={36} onClick={() => skipFilm('cancel')} />
              <MenuButton caption={view.skipConfirm === 'replay' ? 'PLAY AGAIN' : 'CONFIRM SKIP'}
                keycap={touch ? undefined : 'E / 2'} width={skipButtonWidth} height={36}
                primary color={amber} onClick={() => skipFilm('confirm')} />
            </UiEntity>
          </UiEntity>}
          {view.skipFilm && !view.skipConfirm && <MenuButton caption={view.skipFilm === 'opening' ?
            view.teamCount > 1 ? 'SKIP FOR TEAM' : 'SKIP INTRO' : 'SKIP CINEMATIC'}
            keycap={touch ? undefined : 'E / 2'} width={166} height={34} onClick={() => skipFilm('request')} />}
          {earlyReplay && !view.skipConfirm && <MenuButton caption="PLAY AGAIN" keycap={touch ? undefined : 'F / 3'}
            width={128} height={34} primary color={amber} onClick={() => skipFilm('replay')} />}
        </UiEntity>}
        {ended && canRetry && !deathBeat && <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', pointerFilter: 'none' }}
          uiBackground={{ color: won ? Color4.create(.020, .052, .065, Math.min(.6, Math.max(0, view.endedAge - VICTORY_TIMING.results) * .48)) :
            Color4.create(.09, .021, .022, Math.min(.52, Math.max(0, view.endedAge - DEFEAT_TIMING.results) * .52)) }}>
          {!touch && <Bars percent={Math.min(11, view.endedAge * 12)} />}
          <UiEntity uiTransform={{ positionType: 'absolute',
            position: safe ? { left: centeredLeft(resultWidth), top: Math.max(safe.top, height * .48 - 169) } :
              { right: compact ? '4%' : '7%', top: compact ? '24%' : '31%' }, width: resultWidth,
            padding: { left: 14, right: 10, top: 10, bottom: 14 }, borderWidth: { left: 3 }, borderColor: outcomeTone,
            flexDirection: 'column', alignItems: 'flex-start' }} uiBackground={{ color: deep }}>
            <Label value={resultTitle + (view.judgeRound ? '  /  JUDGE MODE' : '')}
              font="monospace" fontSize={13} color={outcomeTone} />
            <UiEntity uiTransform={{ margin: { top: 5, bottom: 6 }, pointerFilter: 'none' }}>
              <DisplayText value={won ? 'CANNON DOWN' : 'CITY LOST'} size={compact ? 24 : 36} maxWidth={resultWidth - 36} />
            </UiEntity>
            <Label value={view.guide} fontSize={compact ? 12 : 16} color={muted} textAlign="middle-left" />
            {won && view.unlockedThisRound && <Label value="HARD + VANGUARD ARMOR UNLOCKED" font="monospace" fontSize={12}
              color={amber} uiTransform={{ margin: { top: 8 } }} />}
            {won && view.unlockedRewardThisRound && <Label value="OFF-DUTY OUTFIT UNLOCKED" font="monospace" fontSize={12}
              color={amber} uiTransform={{ margin: { top: 8 } }} />}
            {!won && view.defeat && <UiEntity uiTransform={{ width: '100%', flexDirection: 'column',
              margin: { top: 9 }, borderWidth: { left: 2 }, borderColor: amber, padding: { left: 8, top: 3, bottom: 3 } }}>
              <Label value={view.teamCount > 1 && view.defeat.source === 'hit' ?
                'YOUR LAST HIT  ·  ' + view.defeat.cause.toUpperCase() : view.defeat.cause.toUpperCase()}
                font="monospace" fontSize={compact ? 10 : 12} color={amber} textAlign="middle-left" />
              <Label value={view.defeat.tip} fontSize={compact ? 12 : 14} color={paper} textAlign="middle-left"
                uiTransform={{ width: '100%' }} />
            </UiEntity>}
            <UiEntity uiTransform={{ width: '100%', flexDirection: 'column', margin: { top: compact ? 7 : 12 } }}>
              <Label value="Thanks for playing Cannonfall!" fontSize={compact ? 12 : 15} color={paper}
                textAlign="middle-left" uiTransform={{ width: '100%', height: compact ? 15 : 20 }} />
              {challenge && <Label value={challenge} fontSize={compact ? 11 : 13} color={muted}
                textWrap="wrap" textAlign="middle-left"
                uiTransform={{ width: '100%', height: resultWidth < 365 ? 28 : compact ? 16 : 19, margin: { top: 2 } }} />}
            </UiEntity>
            {canRetry && <UiEntity uiTransform={{ width: '100%', flexDirection: 'column', margin: { top: compact ? 8 : 13 } }}>
              <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', padding: { top: 8, bottom: 10 },
                borderWidth: { top: 1 }, borderColor: edge }}>
                <Readout label="PHASE" value={String(view.phase) + '/' + PHASES.length} />
                <Readout label="TIME" value={view.elapsed} />
                <Readout label="DAMAGE" value={String(view.maxHealth - view.health) + '/' + view.maxHealth} />
              </UiEntity>
              {view.judgeRound ? <MenuButton caption="REVIEW SETUP" keycap={touch ? undefined : 'E / 2'}
                width={148} height={42} primary color={amber} onClick={judge.open} /> :
                <UiEntity uiTransform={{ width: '100%', flexDirection: 'column' }}>
                <UiEntity uiTransform={{ flexDirection: 'row' }}>
                  <FightButton title={won ? 'REPLAY SOLO' : 'PLAY AGAIN'} hint="E / 2" width={buttonWidth} height={48} compact={true} touch={touch}
                    onClick={() => start('solo')} />
                  <UiEntity uiTransform={{ margin: { left: 6 } }}>
                    <FightButton title="TEAM (2–4)" hint="F / 3" width={buttonWidth} height={48} compact={true} secondary touch={touch}
                      onClick={() => start('team')} />
                  </UiEntity>
                </UiEntity>
                <DifficultySelector view={view} width={resultWidth - 24} select={selectDifficulty} />
                </UiEntity>}
              <UiEntity uiTransform={{ margin: { top: 10 } }}>
                <MenuButton caption="MAIN MENU" keycap={!touch && view.judgeRound ? 'F / 3' : undefined} width={122} onClick={mainMenu} />
              </UiEntity>
            </UiEntity>}
          </UiEntity>

        </UiEntity>}
        {view.judgeClock && <JudgeClock time={view.judgeClock} paused={view.judgePaused} compact={compact} safe={safe} />}
        {showJudgeDock &&
          <JudgeDock view={view} actions={judge} width={width} safe={safe} />}
        {view.judgePanel && <JudgePanel view={view} actions={judge} width={width} height={height} touch={touch} safe={safe} />}
        {hurt > 0 && running && <UiEntity uiTransform={{
          positionType: 'absolute', width: '100%', height: '100%', pointerFilter: 'none',
          borderWidth: Math.ceil(4 + hurt * 11), borderColor: Color4.create(.96, .19, .13, hurt * .79),
        }} />}
      </UiEntity>
    )
  }, { screenInset: 'none' })
}
