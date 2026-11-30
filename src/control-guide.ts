import type { Inset } from './mobile-layout'
import { chargesAutomatically, type KeyboardLayout } from './profile'

export const keyboardGuide = {
  wasd: {
    title: 'WASD', hand: 'Left hand moves',
    movement: ['W', 'A', 'S', 'D'], fire: 'Right Ctrl', barrage: 'F',
  },
  arrows: {
    title: 'Arrows', hand: 'Right hand moves',
    movement: ['↑', '←', '↓', '→'], fire: '2', barrage: '3',
  },
  oneHand: {
    title: 'One Hand', hand: 'Left hand moves and acts',
    movement: ['W', 'A', 'S', 'D'], fire: 'E', barrage: 'F',
  },
} satisfies Record<KeyboardLayout, {
  title: string; hand: string; movement: string[]; fire: string; barrage: string
}>

export const controlsLessons = [
  { id: 'move', title: 'Move & Jump' },
  { id: 'dash', title: 'Dash' },
  { id: 'fire', title: 'Charged Shot' },
  { id: 'barrage', title: 'Missile Barrage' },
  { id: 'reflect', title: 'Reflect the Beam' },
  { id: 'press', title: 'Avoid the Press' },
] as const

export type ControlLesson = typeof controlsLessons[number]['id']

// Layouts prioritize different keys in the guide. Every listed desktop binding stays active.
export function lessonBindings(layout: KeyboardLayout, doubleTapDash: boolean, autoCharge: boolean) {
  const { fire, barrage } = keyboardGuide[layout]
  const fireKeys = [fire, 'Left Click', ...['E', '2', 'Right Ctrl'].filter(key => key !== fire)]
  const dashKeys = layout === 'arrows' ? ['1', 'Left Shift'] : ['Left Shift', '1']
  const barrageKeys = [barrage, barrage === 'F' ? '3' : 'F']
  return {
    fireKeys,
    dashKeys,
    barrageKeys,
    hints: {
      move: 'WASD or arrow keys. Tap Space again in the air.',
      dash: doubleTapDash ? 'You can also double-tap a direction to dash.' : 'Tap either key to dash.',
      fire: autoCharge ? 'Tap to fire. Wait between shots for more power.' :
        layout === 'oneHand' ? 'E charges between shots. Other keys charge on hold.' :
          'Tap to fire. Hold to charge, then release.',
      barrage: 'Tap F or 3 to launch missiles.',
      reflect: 'Get behind fallen glass. Fire when the core opens.',
      press: 'Dash out of the striped zone before the press lands.',
    } satisfies Record<ControlLesson, string>,
  }
}

export function lessonShortcuts(layout: KeyboardLayout, doubleTapDash: boolean, autoCharge: boolean) {
  const { movement, fire } = keyboardGuide[layout]
  const passive = chargesAutomatically(layout, autoCharge)
  return {
    ...lessonBindings(layout, doubleTapDash, autoCharge),
    movement,
    dashKey: doubleTapDash && layout !== 'arrows' ? undefined : '1',
    fire,
    fireInstruction: passive ? 'Wait to charge. Tap to fire.' : 'Hold to charge. Release to fire.',
  }
}

export const controlAtlas = { width: 1024, height: 1024, columns: 2, cellWidth: 496, cellHeight: 279, gutter: 8 }

export function controlIllustrationUvs(index: number) {
  const { width, height, columns, cellWidth, cellHeight, gutter } = controlAtlas
  const left = gutter + index % columns * (cellWidth + gutter)
  const top = gutter + Math.floor(index / columns) * (cellHeight + gutter)
  // Sample inside the cell so linear filtering leaves the atlas gutter outside the picture.
  const x0 = (left + .5) / width
  const x1 = (left + cellWidth - .5) / width
  const y0 = 1 - (top + cellHeight - .5) / height
  const y1 = 1 - (top + .5) / height
  return [x0, y0, x0, y1, x1, y1, x1, y0]
}

export function controlGuideSize(width = 1080, height = 680, safe?: Inset) {
  const top = safe?.top ?? (width < 1400 ? Math.min(120, height * .19) : 96)
  const bottom = safe?.bottom ?? Math.min(65, height * .10)
  const left = safe?.left ?? 0
  const contentWidth = Math.max(1, width - left - (safe?.right ?? 0))
  const gap = 10
  const padding = width >= 1000 ? 18 : 12
  const header = 46
  const footer = 40
  const frame = 2 * padding + 2
  const safeHeight = Math.max(1, height - top - bottom)
  const fittingWidth = Math.min(1530, contentWidth - 2 * Math.min(32, contentWidth * .04)) - frame
  const fittingHeight = safeHeight - frame - header - footer - 2 * gap
  const grids = [[3, 2], [2, 2], [2, 1], [1, 1]] as const
  for (const [columns, rows] of grids) {
    const maxWidth = Math.min(496, (fittingWidth - (columns - 1) * gap) / columns,
      (fittingHeight - (rows - 1) * gap) / rows * 16 / 9)
    const unit = Math.max(1, Math.floor(maxWidth / 16))
    const tileWidth = unit * 16
    if (tileWidth < 256 && columns > 1) continue
    const perPage = columns * rows
    return {
      top, left, contentWidth, safeHeight, gap, padding, header, footer, columns, rows, perPage,
      tileWidth, tileHeight: unit * 9,
      panelWidth: columns * tileWidth + (columns - 1) * gap + frame,
      pageCount: Math.ceil(controlsLessons.length / perPage),
    }
  }
  throw new Error('Control guide grid has no single-card layout')
}
