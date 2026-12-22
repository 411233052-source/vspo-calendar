import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { classify, run } from './sync-streams.mjs'
import { uploads } from './backfill-streams.mjs'
import { review } from './approve-pending.mjs'
import { key, read, save } from './stream-data.mjs'

test('keyword variants and independent tags', () => {
  for (const [type, titles] of Object.entries({
    new_outfit: ['新衣裝', '新衣装', 'New Outfit'],
    anniversary: ['周年', '週年', 'Anniversary'],
    birthday: ['誕生日', '生誕祭', 'Birthday'],
    '3d_debut': ['3Dお披露目', '3D 初披露', '3D Debut'],
    debut: ['初配信', 'Debut'],
  })) for (const title of titles) assert.deepEqual(classify(title), [type])
  assert.deepEqual(classify('３Ｄ Debut 初配信'), ['3d_debut', 'debut'])
  assert.deepEqual(classify('雑談'), [])
})

test('isolated Atom sync, timeout, deduplication, review and retry', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'vspo-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const video_id = 'abcdefghijk'
  const channel = x => 'UC' + x.repeat(22)
  save(dir, 'vspo_members', [{ id: 'met' }, { id: 'yuuhi' }])
  save(dir, 'vspo_channels', ['','a','b','c','d','e'].map(x => ({
    member_id: x === 'e' ? 'yuhi' : 'meto', youtube_channel_id: x && channel(x),
  })))
  const base = { video_id, date: '2025-01-01', title: 'test' }
  const original = [{ ...base, member_id: 'meto', type: 'birthday' }]
  save(dir, 'vspo_streams', original)
  save(dir, 'pending_streams', [{ ...base, member_id: 'yuhi', type: 'new_outfit', status: 'pending' }])
  const entry = '<entry><yt:videoId>abcdefghijk</yt:videoId><title>Birthday &amp; 新衣装</title>' +
    '<published>2026-05-18T15:00:00Z</published></entry>'
  const request = async (url, { signal }) => {
    if (url.endsWith(channel('a'))) return new Response('', { status: 503 })
    if (url.endsWith(channel('b'))) return new Response('<feed>')
    if (url.endsWith(channel('c'))) return new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, 500)
      signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason) })
    })
    return new Response('<feed xmlns:yt="urn:youtube">' + entry.replace('<entry>', '<entry><yt:channelId>' + url.slice(-24) + '</yt:channelId>').repeat(2) + '</feed>')
  }
  const result = await run([], { dir, request, timeout: 20 })
  assert.deepEqual([result.skipped, result.failed, result.added, result.retries], [1, 3, 2, 2])
  assert.equal((await run([], { dir, request, timeout: 20 })).added, 0)
  const queue = read(dir, 'pending_streams')
  assert.equal(queue.length, 3)
  assert.deepEqual(queue.slice(1).map(key), ['met:new_outfit:abcdefghijk', 'yuuhi:birthday:abcdefghijk'])
  for (const row of queue.slice(1)) {
    assert.equal(row.title, 'Birthday & 新衣装')
    assert.equal(row.date, '2026-05-19')
    assert.equal(row.status, 'pending')
    assert.equal(row.source_url, 'https://www.youtube.com/watch?v=' + video_id)
    assert(Number.isFinite(Date.parse(row.detected_at)))
  }
  assert.throws(() => review(['--approve', key(queue[1]), 'missing'], dir))
  assert.deepEqual(read(dir, 'vspo_streams'), original)
  review(['--approve', key(queue[1])], dir)
  const approved = read(dir, 'vspo_streams')
  assert.equal(approved.length, 2)
  assert.equal(key(approved[0]), key(queue[1]))
  assert(!('status' in approved[0]))
  assert.equal(read(dir, 'pending_streams').length, 2)
  save(dir, 'pending_streams', queue)
  review(['--approve', key(queue[1])], dir)
  assert.deepEqual(read(dir, 'vspo_streams'), approved)
})

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'vspo-auto-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const id = 'UC' + 'x'.repeat(22)
  save(dir, 'vspo_members', [{ id: 'met' }, { id: 'yuuhi' }])
  save(dir, 'vspo_channels', [{ member_id: 'meto', youtube_channel_id: id }])
  const old = { member_id: 'meto', type: 'birthday', video_id: 'abcdefghijk', title: 'Birthday', date: '2020-01-01' }
  save(dir, 'vspo_streams', [old])
  const file = join(dir, 'vspo_streams.json')
  const entry = '<entry><yt:channelId>' + id + '</yt:channelId><yt:videoId>abcdefghijk</yt:videoId>' +
    '<title>Birthday 週年 新衣裝</title><published>2026-05-18T15:00:00Z</published></entry>'
  return { dir, id, old, file, entry }
}

test('auto-apply retries once, ignores pending, sorts and remains idempotent', async t => {
  const { dir, file, entry } = fixture(t)
  let calls = 0
  const request = async () => ++calls === 1 ? new Response('', { status: 503 }) :
    new Response('<feed>' + entry.repeat(2) + '</feed>')
  const result = await run(['--auto-apply'], { dir, request })
  assert.equal(calls, 2)
  assert.equal(result.retries, 1)
  assert.equal(result.written, 2)
  const rows = read(dir, 'vspo_streams')
  assert.deepEqual(rows.map(key), ['met:anniversary:abcdefghijk', 'met:new_outfit:abcdefghijk', 'met:birthday:abcdefghijk'])
  assert.equal(rows[0].date, '2026-05-19')
  assert.equal(rows[0].member_id, 'met')
  const bytes = readFileSync(file)
  assert.equal((await run(['--auto-apply'], { dir, request })).written, 0)
  assert.deepEqual(readFileSync(file), bytes)
})

test('malformed XML, metadata, existing JSON and duplicate keys preserve original bytes', async t => {
  const { dir, file, entry, old } = fixture(t)
  const bytes = readFileSync(file)
  for (const xml of ['<feed>', '<feed>' + entry + entry.replace('abcdefghijk', 'bad') + '</feed>']) {
    const request = async () => new Response(xml)
    const report = await run(['--auto-apply'], { dir, request })
    assert.equal(report.failed, 1)
    assert(JSON.parse(readFileSync(join(dir, 'logs/sync-report.json'))).failures[0].reason)
    assert.deepEqual(readFileSync(file), bytes)
  }
  for (const content of ['[', '{}', JSON.stringify([{ ...old, date: '2026-02-30' }]),
    JSON.stringify([old, { ...old, member_id: 'met' }])]) {
    writeFileSync(file, content)
    await assert.rejects(run(['--auto-apply'], { dir, request: async () => assert.fail() }))
    assert.equal(readFileSync(file, 'utf8'), content)
  }
})

test('backfill paginates metadata only and excludes cutoff day in JST', async t => {
  const { dir, id, file } = fixture(t)
  const bytes = readFileSync(file)
  const request = async (url, options) => {
    if (url.includes('/shorts/')) {
      assert.equal(options.method, 'HEAD')
      assert.equal(options.headers, undefined)
      return Response.redirect('https://www.youtube.com/watch?v=12345678901', 303)
    }
    const { pathname, searchParams } = new URL(url)
    if (pathname.endsWith('/channels')) return Response.json({ items: [
      { contentDetails: { relatedPlaylists: { uploads: 'uploads' } } },
    ] })
    assert(pathname.endsWith('/playlistItems'))
    const next = searchParams.get('pageToken')
    return Response.json({ nextPageToken: next ? undefined : 'second', items: [{
      snippet: { title: '3D Debut', videoOwnerChannelId: id },
      contentDetails: { videoId: next ? '12345678901' : 'ABCDEFGHIJK',
        videoPublishedAt: next ? '2026-05-18T15:00:00Z' : '2026-05-18T14:59:59Z' },
    }] })
  }
  const options = { dir, request, source: uploads }
  const result = await run([], options)
  assert.deepEqual(result.preview.map(key), ['met:3d_debut:12345678901'])
  assert.deepEqual(readFileSync(file), bytes)
  assert.equal((await run(['--auto-apply'], options)).written, 1)
})

test('auto-apply isolates persistent timeout and processes the next member', async t => {
  const { dir, id, entry } = fixture(t)
  const other = 'UC' + 'y'.repeat(22)
  save(dir, 'vspo_channels', [
    { member_id: 'meto', youtube_channel_id: id },
    { member_id: 'yuhi', youtube_channel_id: other },
  ])
  let attempts = 0
  const request = async (url, { signal }) => {
    if (url.endsWith(other)) return new Response('<feed>' + entry.replace(id, other) + '</feed>')
    attempts++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, 500)
      signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason) })
    })
  }
  const report = await run(['--auto-apply'], { dir, request, timeout: 20 })
  assert.equal(attempts, 2)
  assert.equal(report.failed, 1)
  assert.equal(report.retries, 1)
  assert.equal(report.written, 3)
  assert.match(report.failures[0].reason, /timeout/i)
  assert.equal(read(dir, 'vspo_streams')[0].member_id, 'yuuhi')
})

test('reject clips, side events, group campaigns, games and third-party birthdays', () => {
  for (const title of [
    '新衣装 #shorts', '新衣装 歌わせていただきました', '誕生日記念ライブで歌ってみた',
    'Key coverメドレー #空澄セナ6周年記念LIVE', 'Birthday postcard', 'Anniversary signing',
    '誕生日サイン会', '誕生日グッズ紹介', 'Birthday Merch 誕生日グッズ',
    '#ぶいすぽ７周年 秋葉原で探せ', '７周年大感謝祭の七夕企画', 'ぶいすぽに入って３周年記念',
    '鳴潮２周年', 'DBD 周年イベ', 'ポケコロ１５周年', '風燕伝 1周年記念',
    'post anniversary chat', '雑談 新衣装お披露目ありがとうございました',
    '夜ふかし雑談 新衣装だしたよ', '深夜雑談 明日6周年3Dライブ',
    '2周年をみんなで迎えたい 明日はライブ', '2周年迎える配信',
    'お誕生日カウントダウン', '4周年カウントダウン 逆凸', 'ASMRサンプル 5周年',
    'メンバーシップ開設5周年記念', 'VALORANT 誕生日配信を気分良く迎えられるか',
    'キズナアイ杯 アイちゃんお誕生日おめでとう', '花芽なずなさんお誕生日おめでとう',
    'Dota 2 DEBUT', '3d Chibi debut', '#ギャング爆誕', 'メテオ爆誕したい', '爆誕',
  ]) assert.deepEqual(classify(title, { member_id: 'sena' }), [], title)
  assert.deepEqual(classify('新衣装', { section: 'shorts' }), [])
})

test('keep personal celebrations, including mixed titles, without false debut tags', () => {
  for (const [member_id, title, expected] of [
    ['meto', '#小森めと爆誕2026', ['birthday']],
    ['kuromu', '夜乃くろむ爆誕', ['birthday']],
    ['toto', '#小雀とと生誕記念3Dライブ', ['birthday']],
    ['yuhi', 'お誕生日おめでとう！自分！', ['birthday']],
    ['sumire', '#花芽すみれ新衣装 ８周年だ！', ['new_outfit', 'anniversary']],
    ['kuromu', '#夜乃くろむ3周年 今日で初配信から3年', ['anniversary']],
    ['remia', '2nd Anniversary + 3d Chibi debut', ['anniversary']],
    ['nazuna', '８周年記念配信 今年は飲酒雑談', ['anniversary']],
    ['beni', '#八雲べに生誕記念2026 お誕生日 グッズ告知や凸待ち', ['birthday']],
    ['ema', '#藍沢エマ5周年 デビューして5年 グッズ告知あり', ['anniversary']],
    ['tsuna', '鳴潮 #猫汰つな4周年', ['anniversary']],
  ]) assert.deepEqual(classify(title, { member_id }), expected, title)
})

test('RSS alternate link and upload metadata both exclude unmarked Shorts', async t => {
  const { dir, entry, file } = fixture(t)
  const bytes = readFileSync(file)
  const xml = '<feed>' + entry.replace('<entry>', '<entry><link rel="alternate" href="https://www.youtube.com/shorts/abcdefghijk"/>') + '</feed>'
  const rss = await run(['--auto-apply'], { dir, request: async () => new Response(xml) })
  assert.equal(rss.failed, 0)
  assert.equal(rss.written, 0)
  const result = await run(['--auto-apply'], { dir,
    source: async () => [{ title: '新衣装', date: '2026-06-01', video_id: 'abcdefghijk' }],
    request: async (_, options) => {
      assert.equal(options.method, 'HEAD')
      return new Response(null, { status: 200 })
    },
  })
  assert.equal(result.failed, 0)
  assert.equal(result.written, 0)
  assert.deepEqual(readFileSync(file), bytes)
})
