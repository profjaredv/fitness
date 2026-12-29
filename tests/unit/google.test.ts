import { expect, it } from 'vitest'
import { earnsPoints, rulesFor } from '@/lib/scoring'
import { toGoogleWorkout, wasMeasured } from '@/server/google'

const point = (e = {}, source: object = { recordingMethod: 'ACTIVELY_MEASURED' }) => ({
  name: 'users/me/dataTypes/exercise/dataPoints/run-1',
  dataSource: source,
  exercise: {
    exerciseType: 'RUNNING', displayName: 'Run',
    interval: { startTime: '2026-06-08T14:00:00Z', endTime: '2026-06-08T14:45:00Z' }, ...e,
  },
})

it.each([
  ['a manual entry, even with a heart rate', { recordingMethod: 'MANUAL' }, { metricsSummary: { averageHeartRateBeatsPerMinute: '140' } }, false],
  ['a measured workout', { recordingMethod: 'ACTIVELY_MEASURED' }, {}, true],
  ['an unknown method alone', { recordingMethod: 'UNKNOWN' }, {}, false],
  ['an unknown method with a heart rate', { recordingMethod: 'UNKNOWN' }, { metricsSummary: { averageHeartRateBeatsPerMinute: '140' } }, true],
  ['an unknown method with GPS', {}, { exerciseMetadata: { hasGps: true } }, true],
])('tells measured from typed: %s', (_, source, e, expected) => expect(wasMeasured(point(e, source))).toBe(expected))

it('uses active minutes and miles, and keeps short workouts and walks', () => {
  const run = toGoogleWorkout(point({ activeDuration: '2400.5s', metricsSummary: { distanceMillimeters: 8046720 } }))
  expect(run).toMatchObject({ externalId: 'run-1', kind: 'run', minutes: 40, distance: 5, verified: true, walk: false })
  expect(toGoogleWorkout(point({ activeDuration: '515s' }))).toMatchObject({ kind: 'run', minutes: 9 })
  expect(toGoogleWorkout(point({ activeDuration: '20s' })).minutes).toBe(1)
  expect(toGoogleWorkout(point({ activeDuration: '0s' }))).toMatchObject({ minutes: 45 })
  expect(toGoogleWorkout(point({ exerciseType: 'TREADMILL', activeDuration: '0s' })).kind).toBe('run')
  expect(toGoogleWorkout(point({ exerciseType: 'WALKING', activeDuration: '300s' }))).toMatchObject({ minutes: 5, walk: true })
  expect(toGoogleWorkout(point({ exerciseType: 'DOG_WALKING' }))).toMatchObject({ kind: 'other', walk: true })
  expect(toGoogleWorkout(point({ exerciseType: 'STRENGTH_TRAINING' }, { application: { packageName: 'com.tonal.app' } })).kind).toBe('tonal')
})

it('counts only verified or confirmed workouts from the chosen Monday on', () => {
  expect(rulesFor('2026-06-08', null)).toBe(1)
  expect(rulesFor('2026-06-01', '2026-06-08')).toBe(1)
  expect(rulesFor('2026-06-08', '2026-06-08')).toBe(2)
  const typed = { verified: false, confirmedBy: null }
  expect([earnsPoints(typed, 1), earnsPoints(typed, 2)]).toEqual([true, false])
  expect(earnsPoints({ ...typed, confirmedBy: 'someone' }, 2)).toBe(true)
  expect(earnsPoints({ ...typed, verified: true }, 2)).toBe(true)
})
