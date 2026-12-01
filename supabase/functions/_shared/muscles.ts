/** Мышца → группа. Копия src/domain/types.ts: тест сверяет, что они не разошлись. */
export const MUSCLE_GROUP: Record<string, string> = {
  chest: 'chest', lats: 'back', 'middle back': 'back', 'lower back': 'back', traps: 'back',
  shoulders: 'shoulders', biceps: 'arms', triceps: 'arms', forearms: 'arms',
  quadriceps: 'legs', hamstrings: 'legs', glutes: 'legs', calves: 'legs', abductors: 'legs', adductors: 'legs',
  abdominals: 'core', neck: 'core',
}

export function epley(weightKg: number, reps: number, rir: number | null): number {
  if (weightKg <= 0 || reps <= 0) return 0
  const eff = reps + (rir ?? 0)
  return eff <= 1 ? Math.round(weightKg * 10) / 10 : Math.round(weightKg * (1 + eff / 30) * 10) / 10
}

export const WEEKDAY = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']

/** Множитель тоннажа — копия loadMultiplier из src/domain/load.ts (тест сверяет). */
export function loadFactor(mode: string | null | undefined): number {
  return mode === 'pair' || mode === 'side' ? 2 : mode === 'pair_side' ? 4 : 1
}

/** Пояснение для тренера, как читать вес и повторы. null — обычное упражнение. */
export function loadNote(mode: string | null | undefined, equipment: string | null): string | null {
  const one = equipment === 'kettlebells' ? 'одной гири' : 'одной гантели'
  if (mode === 'pair') return `weight_kg — вес ${one}`
  if (mode === 'side') return `weight_kg — вес снаряда, reps — на каждую сторону`
  if (mode === 'pair_side') return `weight_kg — вес ${one}, reps — на каждую ногу`
  return null
}
