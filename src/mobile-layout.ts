export type Inset = { top: number; right: number; bottom: number; left: number }

export function canvasInsets(safe: Inset, scale: number): Inset {
  return { top: safe.top * scale, right: safe.right * scale, bottom: safe.bottom * scale, left: safe.left * scale }
}

const emptyInset: Inset = { top: 0, right: 0, bottom: 0, left: 0 }
export const mobileScreen = { virtualWidth: 1600, virtualHeight: 720 }

export function mobileViewport(canvasWidth: number, canvasHeight: number, device = emptyInset, explorer = emptyInset) {
  // Match React ECS's contain scale for its native mobile virtual screen.
  const scale = Math.min(canvasWidth / mobileScreen.virtualWidth, canvasHeight / mobileScreen.virtualHeight)
  const width = canvasWidth / scale
  const height = canvasHeight / scale
  const edge = (side: keyof Inset, margin: number, max: number) =>
    Math.max(device[side] / scale + margin, Math.min(max, explorer[side] / scale + margin))
  const safe = {
    top: edge('top', 18, height * .15), bottom: edge('bottom', 18, height * .17),
    left: edge('left', 18, width * .19), right: edge('right', 18, width * .19),
  }
  return { width, height, safe, scale, contentWidth: Math.max(0, width - safe.left - safe.right) }
}
