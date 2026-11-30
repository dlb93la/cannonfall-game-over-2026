import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { FLOOR, type Frame, type Hazard, type Vec } from './encounter'

export type EdgeWarning = {
  id: string
  kind: 'press' | 'laser'
  side: 'left' | 'right' | 'top' | 'bottom'
  along: number
  source: Vec
}

type View = { position: Vec; rotation: Quaternion; fov: number; aspect: number }

export function nearbyPress(press: Frame['presses'][number], player: Vec) {
  if (press.stage !== 'warning') return
  const { x, z, width, depth } = press.support
  const dx = Math.max(0, Math.abs(x - player.x) - width / 2)
  const dz = Math.max(0, Math.abs(z - player.z) - depth / 2)
  const distance = Math.hypot(dx, dz)
  if (distance > 7 || (distance > 2 && press.progress < .34)) return
  return { id: `press-${press.slot}-${press.id}`, source: { x, y: FLOOR + .14, z }, priority: 1 - press.progress + distance * .08 }
}

function incomingLaser(laser: Extract<Hazard, { kind: 'laser' }>, player: Vec, now: number) {
  const direction = Vector3.subtract(laser.to, laser.from)
  const p = Vector3.subtract(player, laser.from)
  const lengthSquared = Vector3.lengthSquared(direction)
  if (lengthSquared < .001) return undefined
  const along = Vector3.dot(p, direction) / lengthSquared
  if (along < 0 || along > 1) return undefined
  const source = Vector3.lerp(laser.from, laser.to, along)
  const crossing = Vector3.dot(Vector3.subtract(player, source), laser.velocity) / Vector3.lengthSquared(laser.velocity)
  return crossing >= 0 && crossing <= 1.35 && now + crossing * 1000 < laser.until ? { source, seconds: crossing } : undefined
}

export function edgeWarnings(frame: Frame, player: Vec, view: View): EdgeWarning[] {
  const candidates: (EdgeWarning & { priority: number })[] = []
  const { x, y, z, w } = view.rotation
  const inverse = Quaternion.create(-x, -y, -z, w)
  const vertical = Math.tan(view.fov * Math.PI / 360)

  function add(id: string, kind: EdgeWarning['kind'], source: Vec, priority: number) {
    const offset = Vector3.rotate(Vector3.subtract(source, view.position), inverse)
    // The arena can be wider than the viewport during a camera transition.
    const depth = Math.max(.1, offset.z)
    const nx = offset.x / (depth * vertical * view.aspect)
    const ny = -offset.y / (depth * vertical)
    if (offset.z > 0 && Math.abs(nx) < .98 && Math.abs(ny) < .98) return
    const horizontal = Math.abs(nx) > Math.abs(ny)
    const side = horizontal ? nx < 0 ? 'left' : 'right' : ny < 0 ? 'top' : 'bottom'
    const coordinate = horizontal ? ny / Math.max(1, Math.abs(nx)) : nx / Math.max(1, Math.abs(ny))
    const along = Math.round(Math.max(.22, Math.min(.78, .5 + coordinate * .5)) * 50) / 50
    candidates.push({ id, kind, side, along, source, priority })
  }

  for (const press of frame.presses) {
    const warning = nearbyPress(press, player)
    if (warning) add(warning.id, 'press', warning.source, warning.priority)
  }

  for (const hazard of frame.hazards) {
    if (hazard.kind !== 'laser') continue
    const incoming = incomingLaser(hazard, player, frame.at)
    if (incoming) add(hazard.id, 'laser', incoming.source, incoming.seconds)
  }

  candidates.sort((a, b) => a.priority - b.priority)
  const result: EdgeWarning[] = []
  for (const warning of candidates) {
    if (result.some(entry => entry.side === warning.side)) continue
    result.push(warning)
    if (result.length === 2) break
  }
  return result
}
