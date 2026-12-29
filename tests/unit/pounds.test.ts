import { expect, it } from 'vitest'
import { comparePounds } from '@/lib/pounds'

it.each([
  [0, null],
  [49, null],
  [1_000, 'about as much as a grand piano'],
  [11_900, 'about as much as 3 cars'],
  [62_000, 'about as much as 2 school buses'],
  [1_500_000, 'about as much as 5 blue whales'],
])('compares %i pounds', (pounds, expected) => expect(comparePounds(pounds)).toBe(expected))
