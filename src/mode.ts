import { type Entity, engine as sdkEngine } from '@dcl/sdk/ecs'

type System = Parameters<typeof sdkEngine.addSystem>[0]
type Mode = { entities: Set<Entity>; systems: System[]; cleanup: (() => void)[] }
let active: Mode | undefined
let collecting: Entity[] | undefined

// Only the currently mounted mode contributes an arena, collision and game loop.
export const engine = {
  get RootEntity() { return sdkEngine.RootEntity },
  get PlayerEntity() { return sdkEngine.PlayerEntity },
  get CameraEntity() { return sdkEngine.CameraEntity },
  addEntity() {
    const entity = sdkEngine.addEntity()
    active?.entities.add(entity)
    collecting?.push(entity)
    return entity
  },
  addSystem(system: System) {
    const owner = active
    const run: System = delta => { if (active === owner) return system(delta) }
    sdkEngine.addSystem(run)
    owner?.systems.push(run)
  },
}

export function onDispose(cleanup: () => void) {
  active?.cleanup.push(cleanup)
}

export function entityGroup<T>(build: () => T) {
  const owner = active
  const previous = collecting
  const entities: Entity[] = []
  const dispose = () => {
    for (let i = entities.length - 1; i >= 0; i--) {
      const entity = entities[i]
      if (!owner || owner.entities.delete(entity)) sdkEngine.removeEntity(entity)
    }
    entities.length = 0
  }
  collecting = entities
  try {
    return { value: build(), dispose }
  } catch (error) {
    dispose()
    throw error
  } finally {
    collecting = previous
  }
}

export function mount(start: () => void) {
  if (active) {
    for (const system of active.systems) sdkEngine.removeSystem(system)
    for (const cleanup of active.cleanup) cleanup()
    for (const entity of Array.from(active.entities).reverse()) sdkEngine.removeEntity(entity)
    active.entities.clear()
  }
  active = { entities: new Set(), systems: [], cleanup: [] }
  start()
}
