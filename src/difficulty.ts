export const DIFFICULTIES = {
  easy: { name: 'Easy', health: .86, finaleHealth: 15, flight: .88, pressEvery: 5200, pressLead: 1540, maxPresses: 1,
    waveEvery: 1.42, laserSpeed: .90, window: 1.26, beamLag: 820,
    guards: [{ count: 1, alive: 1, interval: 6900 }, { count: 2, alive: 1, interval: 6300 }] },
  normal: { name: 'Normal', health: 1, finaleHealth: 18, flight: 1, pressEvery: 4310, pressLead: 1210, maxPresses: 2,
    waveEvery: .94, laserSpeed: 1.06, window: 1, beamLag: 720,
    guards: [{ count: 2, alive: 2, interval: 4600 }, { count: 4, alive: 2, interval: 4300 }] },
  hard: { name: 'Hard', health: 1.23, finaleHealth: 25, flight: 1.17, pressEvery: 3820, pressLead: 890, maxPresses: 3,
    waveEvery: .85, laserSpeed: 1.13, window: .87, beamLag: 550,
    guards: [{ count: 3, alive: 3, interval: 3300 }, { count: 6, alive: 2, interval: 3300 }] },
} as const
export type Difficulty = keyof typeof DIFFICULTIES

export function isDifficulty(value: unknown): value is Difficulty {
  return value === 'easy' || value === 'normal' || value === 'hard'
}
