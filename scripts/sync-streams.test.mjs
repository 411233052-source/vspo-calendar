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
  const request = async url => {
    const { pathname, searchParams } = new URL(url)
    if (pathname.endsWith('/channels')) return Response.json({ items: [
      { contentDetails: { relatedPlaylists: { uploads: 'uploads' } } },
    ] })
    assert(pathname.endsWith('/playlistItems'))
    const next = searchParams.get('pageToken')
    return Response.json({ nextPageToken: next ? undefined : 'second', items: [{
      snippet: { title: '3D Debut 初配信', videoOwnerChannelId: id },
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
