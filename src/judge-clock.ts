export function createJudgeClock() {
  let heldAt: number | undefined
  let pausedFor = 0
  let startedAt: number | undefined
  let finishedAt: number | undefined

  function now(wall: number) {
    return (heldAt ?? wall) - pausedFor
  }

  function begin(wall: number) {
    startedAt = now(wall)
    finishedAt = undefined
  }

  return {
    get paused() { return heldAt !== undefined },
    get finished() { return finishedAt !== undefined },
    now, begin,
    ensureStarted(wall: number) { if (startedAt === undefined) begin(wall) },
    finish(wall: number) {
      if (startedAt !== undefined) finishedAt ??= now(wall)
    },
    elapsed(wall: number) {
      return startedAt === undefined ? 0 : Math.max(0, (finishedAt ?? now(wall)) - startedAt)
    },
    pause(wall: number) { heldAt ??= wall },
    resume(wall: number) {
      if (heldAt === undefined) return
      pausedFor += Math.max(0, wall - heldAt)
      heldAt = undefined
    },
    reset() {
      heldAt = undefined
      pausedFor = 0
      startedAt = undefined
      finishedAt = undefined
    },
  }
}
