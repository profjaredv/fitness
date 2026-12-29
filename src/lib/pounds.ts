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

const routes = [
  { name: 'a 5K', miles: 3.1 },
  { name: 'a 10K', miles: 6.2 },
  { name: 'a half marathon', miles: 13.1 },
  { name: 'a marathon', miles: 26.2 },
  { name: 'two marathons', miles: 52.4 },
  { name: 'four marathons', miles: 104.8 },
]

/** The longest race that the miles cover, or null when there are too few. */
export function compareMiles(miles: number) {
  const route = routes.findLast(r => miles >= r.miles)
  return route ? `more than ${route.name}` : null
}

export const formatPounds = (pounds: number) => Math.round(pounds).toLocaleString('en-US')
