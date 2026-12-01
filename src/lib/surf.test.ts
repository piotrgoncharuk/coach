import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { db } from './db'
import { setCurrentUserId } from './repo'
import { createStarterProgram, loadSnapshot, activeProgram } from './program'
import { acceptProposal, createManualProposal, previewProposal } from './coach'
import { planWeek, detectConflicts, type PlannedDay } from '../domain'
import { alive } from './workout'

/**
 * Программа «Всё тело + серф» от Grok — проверяем ровно тот JSON, который
 * вставляется в приложение, на программе Петра (стартовая с ограничениями
 * «спина» и «бедро»).
 */
const SURF = readFileSync(new URL('./__fixtures__/surf-v2.json', import.meta.url), 'utf8')
const LIBRARY = JSON.parse(readFileSync(new URL('../../public/data/exercises.json', import.meta.url), 'utf8')).rows

beforeEach(async () => {
  if (!db.isOpen()) await db.open()
  await Promise.all(db.tables.map((t) => t.clear()))
  await setCurrentUserId('11111111-1111-1111-1111-111111111111')
  await db.exercises.bulkPut(LIBRARY.map((r: Record<string, unknown>) => ({ ...r, ownerId: null, isCustom: false, youtubeUrl: null, updatedAt: '1970-01-01T00:00:00Z', deletedAt: null })))
  await createStarterProgram(['back', 'hamstring'])
})

describe('программа «Всё тело + серф»', () => {
  it('все упражнения есть в справочнике, правка применяется без ошибок', async () => {
    const { row, errors } = await createManualProposal(SURF)
    expect(errors).toEqual([])
    const view = await previewProposal(row!)
    expect(view.errors).toEqual([])
    expect(view.diff.length).toBeGreaterThan(10)
  })

  it('после принятия: три дня, тяжёлые ноги только во втором, 6 / 6 / 9 упражнений', async () => {
    const { row } = await createManualProposal(SURF)
    await acceptProposal(row!)
    const p = (await activeProgram())!
    expect(p.version).toBe(2)
    const snap = (await loadSnapshot(p.id))!
    expect(snap.name).toBe('Всё тело + серф')
    expect(snap.days.map((d) => [d.name, d.heavyLegs, d.exercises.length])).toEqual([
      ['День 1', false, 6], ['День 2', true, 6], ['День 3', false, 9],
    ])
    const days = alive(await db.programDays.where('programId').equals(p.id).toArray())
    expect(days.map((d) => d.focus).sort()).toEqual(['Верх + баланс, лёгкие ноги', 'Верх + серф, без тяжёлых ног', 'Тяжёлые ноги'].sort())
    const rdl = snap.days[1].exercises.find((e) => e.exercise === LIBRARY.find((r: { slug: string }) => r.slug === 'Romanian_Deadlift').id)!
    expect(rdl).toMatchObject({ cautious: true, rir: 2 })
  })

  it('неделя пн/чт/сб с футболом в вс: тяжёлые ноги встают на четверг, конфликтов нет', () => {
    const plan = planWeek('2026-12-02', { gymWeekdays: [1, 4, 6], footballWeekdays: [0] },
      [{ id: 'd1', heavyLegs: false }, { id: 'd2', heavyLegs: true }, { id: 'd3', heavyLegs: false }], { football: true })
    expect(plan.filter((p) => p.type === 'gym').map((p) => [p.date, p.programDayId])).toEqual([
      ['2026-11-30', 'd1'], ['2026-12-03', 'd2'], ['2026-12-05', 'd3'],
    ])
    const week: PlannedDay[] = [
      { date: '2026-11-29', type: 'football' },
      ...plan.map((p) => ({ date: p.date, type: p.type, heavyLegs: p.programDayId === 'd2' })),
    ]
    expect(detectConflicts(week, { from: '2026-11-30', to: '2026-12-06' })).toEqual([])
  })
})
