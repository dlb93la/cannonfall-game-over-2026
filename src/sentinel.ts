import { Quaternion } from '@dcl/sdk/math'
import sentinelRig from './sentinel-motion.json'

export { sentinelRig }
export const sentinelAssets = [sentinelRig.body, ...sentinelRig.arms.flatMap(arm => arm.assets)]

function rotation(sample: number[], offset: number, mirror: boolean) {
  const sign = mirror ? -1 : 1
  return Quaternion.create(sample[offset], sign * sample[offset + 1], sign * sample[offset + 2], sample[offset + 3])
}

export function sentinelPose(frame: number) {
  const frames = sentinelRig.frames
  const rotations = sentinelRig.rotations
  let low = 0
  let high = frames.length - 1
  while (high - low > 1) {
    const middle = (low + high) >> 1
    if (frames[middle] <= frame) low = middle
    else high = middle
  }
  const blend = (frame - frames[low]) / (frames[high] - frames[low])
  return (arm: number, joint: number, mirror = false) => {
    const start = (arm * 6 + joint) * 4
    return Quaternion.slerp(rotation(rotations[low], start, mirror), rotation(rotations[high], start, mirror), blend)
  }
}
