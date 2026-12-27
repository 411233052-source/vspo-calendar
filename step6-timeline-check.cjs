// Run: node step6-timeline-check.cjs. No new dependencies or browser required.
const assert = require('node:assert/strict')
const { createLoader } = require('./step1-2-check.cjs')
const load = createLoader()
const { getHistoryRecords } = load('src/utils/historyTimeline.ts')
const { members } = load('src/utils/dateUtils.ts')
const raw = require('./src/data/vspo_streams.json')

const LATE = Date.parse('2100-01-01T00:00:00Z')
const run = (filters = {}, at = LATE) => getHistoryRecords({ memberIds: [], types: [], ...filters }, at)
const all = run()

// 筆數與正式資料一致，識別碼不重複
assert.equal(all.length, raw.length)
assert.equal(new Set(all.map(r => r.id)).size, all.length)
const types = [...new Set(raw.map(s => s.type))]
assert.equal(types.length, 5)
for (const type of types) {
  const records = run({ types: [type] })
  assert.equal(records.length, raw.filter(s => s.type === type).length, type)
  assert(records.every(r => r.event.type === type && r.stream.type === type))
}
assert(all.every(r => r.event.memberId === r.stream.member_id && r.event.member.id === r.event.memberId))
assert(all.every(r => members.includes(r.event.member)))
assert(all.every((r, i) => i === 0 || all[i - 1].event.date <= r.event.date), 'oldest first')
// 日期一律為日本時間零點
assert(all.every(r => r.event.date.getTime() === Date.parse(`${r.stream.date}T00:00:00+09:00`)))
assert(all.every(r => r.event.years === undefined || (r.event.type === 'anniversary' && r.event.years >= 1)))

// 篩選：成員、類型、兩者同時；空結果
const met = run({ memberIds: ['met'] })
assert(met.length > 0 && met.every(r => r.event.memberId === 'met'))
assert.equal(met.length, raw.filter(s => ['met', 'meto'].includes(s.member_id)).length)
const two = run({ memberIds: ['met', 'yuuhi'], types: ['birthday', 'debut'] })
assert(two.length > 0 && two.every(r =>
  ['met', 'yuuhi'].includes(r.event.memberId) && ['birthday', 'debut'].includes(r.event.type)))
assert.equal(run({ memberIds: ['nobody'] }).length, 0)

// 日本時間零點前一毫秒還不列入
for (const date of [raw[0].date, raw.at(-1).date]) {
  const midnight = Date.parse(`${date}T00:00:00+09:00`)
  const has = at => run({}, at).some(r => r.stream.date === date)
  assert.equal(has(midnight - 1), false, date)
  assert.equal(has(midnight), true, date)
}
assert.equal(run({}, 0).length, 0)
console.log(`PASS: ${all.length} history records, per-type counts, unique ids, filters, JST midnight cut-off.`)
