// Run: node step5-search-check.cjs (also runs the step 1/2 regression suite).
const assert = require('node:assert/strict')
const { createLoader } = require('./step1-2-check.cjs')
const load = createLoader()
const { members } = load('src/utils/dateUtils.ts')
const { normalizeSearchText, memberSearchTerms, searchMembers } = load('src/utils/memberSearch.ts')

// Expected readings are written out here on purpose, separately from the source aliases.
const READINGS = {
  sumire: 'かが すみれ', nazuna: 'かが なずな', uruha: 'いちのせ うるは', toto: 'こがら とと',
  noa: 'くるみ のあ', hinano: 'たちばな ひなの', ren: 'きさらぎ れん', mimi: 'とさき みみ',
  sena: 'あすみ せな', lisa: 'はなぶさ りさ', qpi: 'かみなり きゅぴ', beni: 'やくも べに',
  ema: 'あいざわ えま', runa: 'しのみや るな', tsuna: 'ねこた つな', ramune: 'しらなみ らむね',
  met: 'こもり めと', akari: 'ゆめの あかり', kuromu: 'やの くろむ', kokage: 'つむぎ こかげ',
  yuuhi: 'せんどう ゆうひ', hanabi: 'ちょうや はなび', moka: 'あまゆい もか', saine: 'ぎんじょう さいね',
  chise: 'たつまき ちせ', remia: 'あおつき れみあ', arya: 'くろは ありあ', jira: 'じさき じら',
  narin: 'みくれ なりん', riko: 'そらり りこ', eris: 'すずかみ えりす', juno: 'うめぞの じゅの',
}
const toKatakana = s => s.replace(/[ぁ-ゖ]/g, ch => String.fromCharCode(ch.charCodeAt(0) + 0x60))
const toFullWidth = s => s.replace(/[!-~]/g, ch => String.fromCharCode(ch.charCodeAt(0) + 0xfee0)).replace(/ /g, '\u3000')
// Half-width map is built by inverting NFKC over the half-width katakana block.
const half = new Map()
for (let code = 0xff66; code <= 0xff9f; code++) half.set(String.fromCharCode(code).normalize('NFKC'), String.fromCharCode(code))
const toHalfWidth = s => [...toKatakana(s).normalize('NFD')].map(ch => half.get(ch) ?? ch).join('')
const ids = query => Array.from(searchMembers(query), member => member.id)
const finds = (query, id) => assert(ids(query).includes(id), `"${query}" should find ${id}, got [${ids(query)}]`)

assert.equal(members.length, 32)
assert.deepEqual(Object.keys(READINGS).sort(), Array.from(members, m => m.id).sort())
assert.equal(toHalfWidth('かが'), 'ｶｶﾞ')
for (const member of members) {
  const reading = READINGS[member.id]
  const [surname, given] = reading.split(' ')
  const words = member.name_en.split(' ')
  const givenEn = words.find(word => normalizeSearchText(word).startsWith(member.id.slice(0, 2)))
  assert(givenEn, member.id)
  const queries = [
    member.name_jp, member.name_en, [...words].reverse().join(' '), givenEn, member.id,
    member.name_en.toUpperCase(), toFullWidth(member.name_en), toFullWidth(givenEn),
  ]
  for (const kana of [reading, surname, given]) {
    queries.push(kana, toKatakana(kana), toHalfWidth(kana), kana.normalize('NFD'),
      kana.normalize('NFD').replace(/\u3099/g, '\u309b').replace(/\u309a/g, '\u309c'))
  }
  for (const query of queries) finds(query, member.id)
  // Full names and readings identify exactly one member.
  for (const query of [member.name_jp, member.name_en, reading]) assert.deepEqual(ids(query), [member.id], query)
  assert(memberSearchTerms(member).every(Boolean))
}

for (const [query, id] of [
  ['meto', 'met'], ['METO', 'met'], ['Komori Meto', 'met'], ['Meto Komori', 'met'],
  ['yuhi', 'yuuhi'], ['ＹｕＨｉ', 'yuuhi'], ['Sendo Yuhi', 'yuuhi'], ['Yuhi Sendo', 'yuuhi'],
  ['Kurumi Noa', 'noa'], ['Hanabusa Risa', 'lisa'], ['兎咲ミミ', 'mimi'], ['兔咲ミミ', 'mimi'],
]) assert.deepEqual(ids(query), [id], query)
assert.deepEqual(ids('chrome'), [])
assert.deepEqual(ids('zzzz'), [])

assert.equal(normalizeSearchText('ヴ'), 'ゔ')
assert.equal(normalizeSearchText('ｳﾞ'), 'ゔ')
assert.equal(normalizeSearchText('う\u3099'), 'ゔ')
assert.equal(normalizeSearchText('う゛'), 'ゔ')
assert.equal(normalizeSearchText('ﾗｰﾒﾝ'), 'らーめん')
assert.equal(normalizeSearchText('　Ａ・b-C '), 'abc')

// Blank input keeps data order; otherwise prefix matches come before partial ones.
for (const query of ['', ' 　']) assert.deepEqual(ids(query), Array.from(members, m => m.id))
let mixed = 0
for (const query of ['a', 'r', 'ka', 'mi', 'na', 'か', 'み', 'り', 'れ']) {
  const ranks = searchMembers(query).map(member =>
    memberSearchTerms(member).some(term => normalizeSearchText(term).startsWith(query)) ? 0 : 1)
  assert.deepEqual([...ranks], [...ranks].sort(), query)
  if (new Set(ranks).size === 2) mixed++
  assert.equal(new Set(ids(query)).size, ids(query).length)
}
assert(mixed >= 3, 'Ordering check needs queries with both kinds of match')
console.log('PASS: 32 members by kanji, romaji (both orders), hiragana, katakana, half/full width; aliases; prefix-first order.')

// 活動類型篩選：未來活動與過去紀錄的分流
{
  const { createLoader: makeLoader } = require('./step1-2-check.cjs')
  const loadModule = makeLoader()
  const modal = loadModule('src/utils/eventModalUtils.ts')
  const dates = loadModule('src/utils/dateUtils.ts')
  const records = require('./src/data/vspo_streams.json')
  const ok = require('node:assert/strict')
  const now = Date.parse('2026-12-27T00:00:00Z')
  const upcoming = dates.getAllUpcomingEvents(new Date(now))
  const run = (filters, at = now) => modal.filterEventItems(
    upcoming, { query: '', memberIds: [], types: [], generations: [], ...filters }, at, 'jp')

  ok.equal(run({}).upcoming.length, upcoming.length)
  ok.equal(run({}).archive.length, 0, 'default list keeps showing upcoming events only')
  for (const type of ['new_outfit', '3d_debut', 'debut']) {
    const result = run({ types: [type] })
    ok.equal(result.upcoming.length, 0, type)
    ok.equal(result.archive.length, records.filter(s => s.type === type).length, type)
  }
  const mixed = run({ types: ['birthday', 'new_outfit'], memberIds: ['met'] })
  ok(mixed.upcoming.every(e => e.type === 'birthday' && e.memberId === 'met'))
  ok(mixed.archive.length > 0 && mixed.archive.every(i => i.event.type === 'new_outfit' && i.event.memberId === 'met'))
  ok(run({ query: 'meto' }).upcoming.every(e => e.memberId === 'met'))
  // 日本時間 2026-12-12 零點前不顯示當天的紀錄
  const day = Date.parse('2026-12-11T15:00:00Z')
  const has = at => run({ types: ['new_outfit'], memberIds: ['mimi'] }, at).archive.some(i => i.stream.date === '2026-12-12')
  ok.equal(has(day - 1), false)
  ok.equal(has(day), true)
  const years = years => modal.isMilestoneEvent({ ...upcoming[0], type: 'anniversary', years })
  ok.deepEqual([1, 2, 5, 6, 10].map(years), [true, false, true, false, true])
  console.log('PASS: event type filters, member filters, JST archive cut-off, milestone rule.')
}
