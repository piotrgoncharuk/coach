import { describe, it, expect } from 'vitest'
import { classifyLoad, loadHints, loadMultiplier } from './load'
import { tonnage } from './volume'
import type { PerformedSet } from './types'

describe('как записывается вес', () => {
  it('упражнения программы классифицируются верно', () => {
    expect(classifyLoad('One-Arm_Dumbbell_Row', 'dumbbell').loadMode).toBe('side')
    expect(classifyLoad('Split_Squat_with_Dumbbells', 'dumbbell').loadMode).toBe('pair_side')
    expect(classifyLoad('Incline_Dumbbell_Press', 'dumbbell').loadMode).toBe('pair')
    expect(classifyLoad('Hammer_Curls', 'dumbbell').loadMode).toBe('pair')
    expect(classifyLoad('Alternate_Hammer_Curl', 'dumbbell').loadMode).toBe('side')
    expect(classifyLoad('Goblet_Squat', 'kettlebells').loadMode).toBe('total')
    expect(classifyLoad('Barbell_Squat', 'barbell').loadMode).toBe('total')
    expect(classifyLoad('Barbell_Lunge', 'barbell').loadMode).toBe('side')
    expect(classifyLoad('Pallof_Press', 'cable').loadMode).toBe('side')
    expect(classifyLoad('Side_Bridge', 'body only')).toEqual({ loadMode: 'side', repsUnit: 'sec' })
    expect(classifyLoad('Plank', 'body only')).toEqual({ loadMode: 'total', repsUnit: 'sec' })
  })

  it('подсказки под степперами', () => {
    expect(loadHints('side', 'dumbbell', 'back')).toEqual({ weight: 'гантель', reps: 'на каждую руку', suffix: '/рука' })
    expect(loadHints('pair', 'dumbbell', 'chest')).toEqual({ weight: 'одна гантель', reps: null, suffix: '' })
    expect(loadHints('pair_side', 'dumbbell', 'legs')).toEqual({ weight: 'одна гантель', reps: 'на каждую ногу', suffix: '/нога' })
    expect(loadHints('side', 'barbell', 'legs').weight).toBe('вся штанга')
    expect(loadHints('side', 'body only', 'core', 'sec')).toEqual({ weight: null, reps: 'секунд на каждую сторону', suffix: ' с/сторона' })
    expect(loadHints('total', 'barbell', 'legs')).toEqual({ weight: null, reps: null, suffix: '' })
  })

  it('тоннаж — реально поднятый вес', () => {
    expect(loadMultiplier('total')).toBe(1)
    expect(loadMultiplier('side')).toBe(2)
    expect(loadMultiplier('pair_side')).toBe(4)
    const set = (exerciseId: string, weightKg: number, reps: number): PerformedSet => ({ id: exerciseId, exerciseId, setIndex: 1, weightKg, reps, rir: 2, type: 'work', performedAt: '' })
    // тяга одной рукой 30 кг × 10 на руку = 600 кг; жим гантелей 2×25 × 8 = 400; присед 80 × 5 = 400
    const modes: Record<string, 'side' | 'pair' | 'total'> = { row: 'side', db: 'pair', squat: 'total' }
    expect(tonnage([set('row', 30, 10), set('db', 25, 8), set('squat', 80, 5)], (id) => loadMultiplier(modes[id]))).toBe(1400)
    expect(tonnage([set('row', 30, 10)])).toBe(300) // без карты — как раньше
  })
})
