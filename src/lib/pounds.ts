// Turns a number of pounds into something easy to picture. The weights are rounded.
const things = [
  { one: 'a big bag of dog food', many: 'big bags of dog food', pounds: 50 },
  { one: 'a refrigerator', many: 'refrigerators', pounds: 250 },
  { one: 'a grand piano', many: 'grand pianos', pounds: 1_000 },
  { one: 'a car', many: 'cars', pounds: 4_000 },
  { one: 'an elephant', many: 'elephants', pounds: 12_000 },
  { one: 'a school bus', many: 'school buses', pounds: 25_000 },
  { one: 'a blue whale', many: 'blue whales', pounds: 300_000 },
]

/** Such as "about 3 grand pianos", or null when there is too little to compare. */
export function comparePounds(pounds: number) {
  const thing = things.findLast(t => pounds >= t.pounds)
  if (!thing) return null
  const n = Math.round(pounds / thing.pounds)
  return n === 1 ? `about as much as ${thing.one}` : `about as much as ${n.toLocaleString('en-US')} ${thing.many}`
}

export const formatPounds = (pounds: number) => Math.round(pounds).toLocaleString('en-US')
