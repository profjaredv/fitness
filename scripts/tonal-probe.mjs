// Read-only Tonal test. Usage: node scripts/tonal-probe.mjs login | check
import { readFile, writeFile, chmod } from 'node:fs/promises'
import { createInterface } from 'node:readline'

const FILE = '.tonal-probe.json' // must be in .gitignore
const AUTH = 'https://tonal.auth0.com/oauth/token'
const API = 'https://api.tonal.com/v6'
const CLIENT_ID = 'ERCyexW-xoVG_Yy3RDe-eV4xsOnRHP6L'

function ask(label, hidden = false) {
  return new Promise(resolve => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    rl.question(label, answer => { rl.close(); if (hidden) console.log(); resolve(answer) })
    if (hidden) rl._writeToOutput = () => {}
  })
}

async function token(body) {
  const res = await fetch(AUTH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: CLIENT_ID, ...body }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`Tonal sign-in returned ${res.status}: ${data.error ?? 'unknown'}`)
  return data
}

async function save(refreshToken, firstLogin) {
  await writeFile(FILE, JSON.stringify({ refreshToken, firstLogin }), { mode: 0o600 })
  await chmod(FILE, 0o600)
}

async function get(path, idToken) {
  const res = await fetch(API + path, { headers: { Authorization: `Bearer ${idToken}` } })
  console.log(`${res.status}  ${path.replace(/[0-9a-f-]{36}/g, '{id}')}`)
  return res.ok ? res.json() : null
}

const mode = process.argv[2]
if (mode === 'login') {
  const username = await ask('Tonal email: ')
  const password = await ask('Tonal password (hidden): ', true)
  const t = await token({ grant_type: 'password', username, password, scope: 'offline_access' })
  if (!t.refresh_token) throw new Error('Tonal returned no refresh token. Stop and report this.')
  await save(t.refresh_token, new Date().toISOString())
  console.log('Signed in. The refresh token is saved and the password is not.')
} else if (mode === 'check') {
  const saved = JSON.parse(await readFile(FILE, 'utf8'))
  const t = await token({ grant_type: 'refresh_token', refresh_token: saved.refreshToken })
  const next = t.refresh_token ?? saved.refreshToken
  await save(next, saved.firstLogin)
  console.log(`First login: ${saved.firstLogin}. Token rotated: ${next !== saved.refreshToken}`)

  const me = await get('/users/userinfo', t.id_token)
  if (!me) throw new Error('Could not read the profile, so the test stops here.')
  const list = (await get(`/users/${me.id}/activity-summaries`, t.id_token)) ?? []
  const recent = [...list].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
  console.table(recent.slice(0, 10).map(a => ({
    when: a.localTimestamp, name: a.name ?? a.externalWorkoutType, type: a.activityType,
    source: a.source, minutes: Math.round((a.duration ?? 0) / 60), volume: a.totalVolume,
    done: a.completed, inProgram: a.isInProgram,
  })))

  const inProgram = recent.find(a => a.isInProgram && a.activityType === 'Internal')
  if (inProgram) {
    const s = (await get(`/users/${me.id}/workout-summaries/${inProgram.id}`, t.id_token))
      ?? (await get(`/formatted/users/${me.id}/workout-summaries/${inProgram.id}`, t.id_token))
    if (s) console.log({ program: s.programName, week: s.programWeek, ofWeeks: s.programWeeks,
      day: s.programDay, perWeek: s.programWorkoutsPerWeek, repGoal: s.repGoalPercentage })
  } else console.log('No program workout found.')

  const outside = recent.find(a => a.activityType !== 'Internal')
  console.log(outside ? { importedFields: Object.keys(outside) } : 'No imported activity found.')
} else console.log('Usage: node scripts/tonal-probe.mjs login | check')
