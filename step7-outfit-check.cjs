// Run: node step7-outfit-check.cjs. No new dependencies or browser required.
const assert = require('node:assert/strict')
const { createLoader } = require('./step1-2-check.cjs')
const { getOutfitRecords, OUTFIT_YEARS } = createLoader()('src/utils/outfitWall.ts')
const raw = require('./src/data/vspo_streams.json').filter(s => s.type === 'new_outfit')

const LATE = Date.parse('2100-01-01T00:00:00Z')
const run = (filters = {}, at = LATE) => getOutfitRecords({ memberIds: [], years: [], ...filters }, at)
const videos = records => Array.from(records, r => r.stream.video_id).sort()
const canonical = id => ({ meto: 'met', yuhi: 'yuuhi' })[id] ?? id

assert.deepEqual(videos(run()), raw.map(s => s.video_id).sort())
const dates = Array.from(run(), r => r.stream.date)
assert.deepEqual(dates, [...dates].sort().reverse(), 'Newest first')
assert.deepEqual([...OUTFIT_YEARS], [...new Set(raw.map(s => s.date.slice(0, 4)))].sort().reverse())
for (const year of OUTFIT_YEARS) {
  assert.deepEqual(videos(run({ years: [year] })), raw.filter(s => s.date.startsWith(year)).map(s => s.video_id).sort(), year)
}
for (const id of new Set(raw.map(s => canonical(s.member_id)))) {
  assert.deepEqual(videos(run({ memberIds: [id] })), raw.filter(s => canonical(s.member_id) === id).map(s => s.video_id).sort(), id)
}
const pair = run({ memberIds: ['mimi'], years: ['2025', '2026'] })
assert(pair.length > 0 && pair.every(r => r.event.memberId === 'mimi' && /^202[56]/.test(r.stream.date)))
assert.equal(run({ years: ['2018'] }).length, 0)
// 日本時間當天零點前不顯示
const day = Date.parse('2026-12-11T15:00:00Z')
assert.equal(run({}, day).length - run({}, day - 1).length, 1)
console.log(`PASS: ${raw.length} outfit records, newest first, every member and year filter, JST cut-off.`)
