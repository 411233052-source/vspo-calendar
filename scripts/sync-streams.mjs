import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { SaxesParser } from 'saxes'
import { canonical, dataDir, key, read, save, validDay } from './stream-data.mjs'

const rules = [
  ['new_outfit', /新衣[裝装]|new\s+outfit/i],
  ['anniversary', /[周週]年|anniversary/i],
  ['birthday', /誕生日|生誕祭|birthday/i],
  ['3d_debut', /3d\s*(?:お披露目|初披露|debut)/i],
  ['debut', /初配信|debut/i],
]

export function classify(title) {
  const text = title.normalize('NFKC')
  // Only an independent debut keyword counts as a second debut tag.
  return rules.filter(([type, pattern]) => pattern.test(
    type === 'debut' ? text.replace(/3d\s*debut/ig, '') : text
  )).map(([type]) => type)
}

function entries(xml) {
  const parser = new SaxesParser()
  const rows = []
  const path = []
  let row
  parser.on('doctype', () => { throw Error('Unexpected DOCTYPE') })
  parser.on('opentag', ({ name }) => {
    path.push(name)
    if (path.length === 1 && name !== 'feed') throw Error('Expected Atom feed')
    if (path.length === 2 && name === 'entry') row = {}
  })
  function append(text) {
    const name = path[2]
    if (row && path.length === 3 && ['title', 'published', 'yt:videoId', 'yt:channelId'].includes(name)) {
      row[name] = (row[name] ?? '') + text
    }
  }
  parser.on('text', append)
  parser.on('cdata', append)
  parser.on('closetag', () => {
    if (path.length === 2 && row) {
      rows.push(row)
      row = undefined
    }
    path.pop()
  })
  parser.write(xml).close()
  return rows
}

const tokyo = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' })

export function japanDay(value) {
  if (typeof value !== 'string' || !validDay(value.slice(0, 10)) ||
      !/T\d\d:\d\d:\d\d(?:\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(value) ||
      !Number.isFinite(Date.parse(value))) throw Error('Invalid publication timestamp')
  return tokyo.format(new Date(value))
}

function validVideo(row) {
  return typeof row.date === 'string' && validDay(row.date) &&
    typeof row.video_id === 'string' && /^[\w-]{11}$/.test(row.video_id) &&
    typeof row.title === 'string' && row.title.trim().length > 0
}

export function validate(rows, members) {
  if (!Array.isArray(rows)) throw Error('Invalid streams array')
  const seen = new Set()
  for (const [i, row] of rows.entries()) {
    if (!row || typeof row.member_id !== 'string' || !members.has(canonical(row.member_id)) ||
        !rules.some(([type]) => type === row.type) ||
        !validVideo(row) || ('live_thumbnail' in row && typeof row.live_thumbnail !== 'string')) {
      throw Error('Invalid stream at index ' + i)
    }
    if (seen.has(key(row))) throw Error('Duplicate stream: ' + key(row))
    seen.add(key(row))
  }
  return seen
}

async function rss(id, get) {
  const xml = await get('https://www.youtube.com/feeds/videos.xml?channel_id=' + id)
  return entries(xml).map(row => {
    const owner = row['yt:channelId']?.trim()
    if (owner !== id) throw Error('Missing or mismatched channel ID')
    return { video_id: row['yt:videoId']?.trim(), title: row.title?.trim(), date: japanDay(row.published?.trim()) }
  })
}

async function download(request, url, timeout, stats, headers) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await request(url, { signal: AbortSignal.timeout(timeout), headers })
      if (response.ok) return await response.text()
      const error = Error('HTTP ' + response.status)
      error.permanent = ![408, 429].includes(response.status) && response.status < 500
      throw error
    } catch (error) {
      if (attempt || error.permanent) throw error
      stats.retries++
      await pause(300)
    }
  }
}

export async function run(args, {
  dir = dataDir, request = fetch, timeout = 10000, source = rss,
  logDir = dir === dataDir ? resolve(dataDir, '../../logs') : resolve(dir, 'logs'),
} = {}) {
  const backfill = source !== rss
  const auto = args.includes('--auto-apply')
  const dry = args.includes('--dry-run') || (backfill && !auto)
  const report = {
    started_at: new Date().toISOString(), source: backfill ? 'backfill' : 'rss',
    mode: dry ? 'dry-run' : auto ? 'auto-apply' : 'pending',
    skipped: 0, failed: 0, retries: 0, added: 0, written: 0, failures: [],
  }
  mkdirSync(logDir, { recursive: true })
  try {
    if (args.length > 1 || args.some(x => !['--auto-apply', '--dry-run'].includes(x))) {
      throw Error('Use --auto-apply or --dry-run')
    }
    const members = new Set(read(dir, 'vspo_members').map(m => m.id))
    const streams = read(dir, 'vspo_streams')
    const seen = validate(streams, members)
    const queue = auto || dry ? [] : read(dir, 'pending_streams')
    for (const item of queue) seen.add(key(item))
    const channels = read(dir, 'vspo_channels')
    report.channels = channels.length
    report.before = streams.length
    const fresh = []
    const get = (url, headers) => download(request, url, timeout, report, headers)
    for (const { member_id: raw, youtube_channel_id: id } of channels) {
      if (!id) {
        report.skipped++
        continue
      }
      try {
        const member_id = canonical(raw)
        if (!members.has(member_id) || !/^UC[\w-]{22}$/.test(id) ||
            channels.filter(c => c.youtube_channel_id === id).length !== 1) throw Error('Invalid mapping')
        const videos = await source(id, get)
        // Stage a complete channel before accepting any of its entries.
        const batch = []
        for (const { video_id, title, date } of videos) {
          const item = { member_id, date, video_id, title }
          if (!validVideo(item)) throw Error('Invalid video metadata')
          for (const type of classify(title)) {
            if (backfill && type === 'debut') continue
            batch.push({ ...item, type })
          }
        }
        for (const item of batch) {
          if (seen.has(key(item))) continue
          seen.add(key(item))
          fresh.push(item)
        }
      } catch (error) {
        report.failed++
        report.failures.push({ member_id: raw, youtube_channel_id: id, reason: error.message })
      }
    }
    report.added = fresh.length
    if (dry) report.preview = fresh
    if (fresh.length && !dry) {
      if (auto) {
        const merged = [...streams, ...fresh].sort((a, b) =>
          b.date.localeCompare(a.date) || key(a).localeCompare(key(b), 'en'))
        validate(merged, members)
        save(dir, 'vspo_streams', merged)
      } else {
        save(dir, 'pending_streams', [...queue, ...fresh.map(item => ({
          ...item, source_url: 'https://www.youtube.com/watch?v=' + item.video_id,
          detected_at: new Date().toISOString(), status: 'pending',
        }))])
      }
      report.written = fresh.length
    }
    return report
  } catch (error) {
    report.error = error.message
    throw error
  } finally {
    report.finished_at = new Date().toISOString()
    save(logDir, backfill ? 'backfill-report' : 'sync-report', report)
  }
}

if (import.meta.main) {
  const report = await run(process.argv.slice(2))
  console.log(report)
  if (report.failed && report.failed + report.skipped === report.channels) process.exitCode = 1
}
