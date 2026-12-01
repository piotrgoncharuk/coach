/**
 * Как записывается вес в упражнении:
 *  • total     — вес всего снаряда: штанга, тренажёр, блок, одна гантель двумя руками;
 *  • pair      — две гантели или гири, записывается вес одной;
 *  • side      — по одной стороне за раз: вес одного снаряда, повторы на каждую сторону;
 *  • pair_side — две гантели и по одной ноге (болгарские выпады с гантелями).
 *
 * Из этого — подсказки под степперами и множитель тоннажа: тоннаж — это
 * реально поднятый вес, а не цифра в поле.
 */
export type LoadMode = 'total' | 'pair' | 'side' | 'pair_side'
export type RepsUnit = 'reps' | 'sec'

export function loadMultiplier(mode: LoadMode | null | undefined): number {
  switch (mode) {
    case 'pair':
    case 'side':
      return 2
    case 'pair_side':
      return 4
    default:
      return 1
  }
}

const IMPLEMENT: Record<string, [string, string]> = {
  dumbbell: ['одна гантель', 'гантель'],
  kettlebells: ['одна гиря', 'гиря'],
}

export interface LoadHints {
  /** Подпись под весом: «одна гантель», «вся штанга». Пусто — подпись не нужна. */
  weight: string | null
  /** Подпись под повторами: «на каждую руку», «секунд». */
  reps: string | null
  /** Короткий суффикс к записи подхода: «/рука», «с/нога». */
  suffix: string
}

/**
 * Подсказки для экрана. side — рука, нога или сторона — по группе основных мышц.
 */
export function loadHints(mode: LoadMode | null | undefined, equipment: string | null, primaryGroup: string | null, unit: RepsUnit = 'reps'): LoadHints {
  const m = mode ?? 'total'
  const two = m === 'pair' || m === 'pair_side'
  const perSide = m === 'side' || m === 'pair_side'
  const [one, single] = IMPLEMENT[equipment ?? ''] ?? ['один снаряд', '']
  let weight: string | null = null
  if (two) weight = one
  else if (perSide && single) weight = single
  else if (perSide && equipment === 'barbell') weight = 'вся штанга'

  const side = primaryGroup === 'legs' ? ['каждую ногу', 'нога'] : primaryGroup === 'core' ? ['каждую сторону', 'сторона'] : ['каждую руку', 'рука']
  const what = unit === 'sec' ? 'секунд' : ''
  const reps = perSide ? [what, `на ${side[0]}`].filter(Boolean).join(' ') : unit === 'sec' ? 'секунд' : null
  const suffix = `${unit === 'sec' ? ' с' : ''}${perSide ? `/${side[1]}` : ''}`
  return { weight, reps, suffix }
}

// ─── классификация упражнений открытой базы ─────────────────────────────────
const SIDE = /(One-Arm|One_Arm|Single-Arm|Single-Leg|Single_Leg|One-Leg|One_Leg|Alternat|Split_Squat|Lunge|Step_Ups|Step-up|Concentration|Side_Bridge|Pallof|Kickback|External_Rotation|Internal_Rotation|Windmill|Bent_Press|Leg-Over_Floor_Press|Lying_Pronation|Lying_Supination|Pistol|See-Saw|Seesaw|Bottoms-Up|Open_Palm|Dead_Clean|Single_Leg_Balance)/i

/** Один снаряд двумя руками: гоблет, пуловер, гиря над головой. */
const SINGLE_IMPLEMENT = new Set([
  'Goblet_Squat', 'Bent-Arm_Dumbbell_Pullover', 'Straight-Arm_Dumbbell_Pullover', 'Single_Dumbbell_Raise', 'Calf_Raise_On_A_Dumbbell',
  'Plie_Dumbbell_Squat', 'Kettlebell_Figure_8', 'Kettlebell_Halo', 'Kettlebell_Halo_With_Overhead_Extension', 'Kettlebell_Pass_Between_The_Legs',
  'Kettlebell_Pirate_Ships', 'Kettlebell_Overhead_Triceps_Extension', 'Kettlebell_Hang_Clean', 'Kettlebell_Sumo_High_Pull',
  'Kettlebell_Seated_Press', 'Dumbbell_Side_Bend', 'Seated_Triceps_Press', 'Standing_Dumbbell_Triceps_Extension', 'Around_The_Worlds',
  'Two-Arm_Kettlebell_Clean', 'Two-Arm_Kettlebell_Jerk', 'Two-Arm_Kettlebell_Military_Press', 'Two-Arm_Kettlebell_Row',
  'Kettlebell_Turkish_Get-Up_Squat_style', 'Plyo_Kettlebell_Pushups', 'Spell_Caster',
])

/** Две гантели и по одной ноге за раз. */
const PAIR_SIDE = /(Split_Squat_with_Dumbbells|Dumbbell_Lunges|Dumbbell_Rear_Lunge|Dumbbell_Step_Ups)/

const SECONDS = new Set(['Plank', 'Side_Bridge', 'Isometric_Wipers', 'Coach_Single_Leg_Balance'])

export function classifyLoad(slug: string, equipment: string | null): { loadMode: LoadMode; repsUnit: RepsUnit } {
  const repsUnit: RepsUnit = SECONDS.has(slug) ? 'sec' : 'reps'
  if (PAIR_SIDE.test(slug)) return { loadMode: 'pair_side', repsUnit }
  if (SIDE.test(slug)) return { loadMode: 'side', repsUnit }
  if ((equipment === 'dumbbell' || equipment === 'kettlebells') && !SINGLE_IMPLEMENT.has(slug)) return { loadMode: 'pair', repsUnit }
  return { loadMode: 'total', repsUnit }
}
