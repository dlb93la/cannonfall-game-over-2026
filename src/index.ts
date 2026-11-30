import { PointerLock, engine } from '@dcl/sdk/ecs'
import { startFight } from './fight'
import { mount } from './mode'

export function main() {
  mount(startFight)
  PointerLock.onChange(engine.CameraEntity, state => {
    if (state?.isPointerLocked) PointerLock.getMutable(engine.CameraEntity).isPointerLocked = false
  })
}
