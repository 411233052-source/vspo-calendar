import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { SaxesParser } from 'saxes'
import { canonical, dataDir, key, read, save, validDay } from './stream-data.mjs'

const rules = [
  ['new_outfit', /新衣[裝装]|new\s*outfit/i],
  ['anniversary', /[周週]年|anniversary/i],
  ['birthday', /誕生日|生誕祭|生誕記念|birthday/i],
  ['3d_debut', /3d\s*(?:お披露目|初披露|debut)/i],
  ['debut', /初配信|debut/i],
]

const game = /鳴潮|DBD|Dead by Daylight|ポケコロ|風燕伝|Where Winds Meet|Dota\s*2|Valorant|Apex Legends|Minecraft|League of Legends/i
const clip = /#shorts?\b|短片|切り抜き|歌わせていただきました|歌ってみた|coverメドレー|翻唱剪輯/i
const group = /(?:ぶいすぽ(?:っ)?[!！]?|vspo[!！]?)\s*\d+\s*[周週]年|\d+[周週]年大感謝祭|ぶいすぽに入って.*周年/i
const sideEvent = /postcard|signing|サイン|post[- ]anniversary chat|カウントダウン|countdown|迎える配信|迎えたい|ASMR\s*サンプル|メンバーシップ開設|誕生日配信を.*迎え/i
const roster = read(dataDir, 'vspo_members')

function namesOf(member) {
  return [member?.name_jp, member?.name_en, member?.name_zh, member?.id]
    .filter(Boolean).map(name => name.toLowerCase().replace(/\s/g, '').replaceAll('兔', '兎'))
}

export function classify(title, { member_id = '', section = '' } = {}) {
  const text = title.normalize('NFKC')
  if (section === 'shorts' || clip.test(text) || group.test(text) || sideEvent.test(text)) return []

  const member = roster.find(m => m.id === canonical(member_id))
  const names = namesOf(member)
  const compact = text.toLowerCase().replace(/\s/g, '').replaceAll('兔', '兎')
  const tags = compact.match(/#[\p{L}\p{N}_]+/gu) ?? []
  const ownTag = tags.some(tag => names.some(name => tag.includes(name)) &&
    /周年|週年|anniversary|誕生日|生誕|birthday|爆誕|新衣装/.test(tag))
  // A main event may include a merchandise announcement or a chat segment.
  const main = /周年記念配信|記念(?:3d)?ライブ|誕生日配信|birthday party|凸待ち|お披露目/i.test(text)
  if (/グッズ|merch(?:andise)?\b/i.test(text) && !main &&
      !(ownTag && /本日|今日|誕生日だし|年目|デビューして|お誕生日|ありがとう/.test(text))) return []
  if (/雑談|雜談|zatsudan/i.test(text) && (!main || /明日|前夜|ありがとう|だしたよ|振り返/.test(text))) return []

  const anniversary = /周年|週年|anniversary/i.test(text)
  const birthdayContext = /生まれた|うまれた|生まれました|誕生祝い|歳にな|🎂/.test(text)
  const ownBirth = /爆誕/.test(text) && !/(ギャング|メテオ|チーム|新キャラ)爆誕/.test(text) &&
    (birthdayContext || names.some(name => compact.includes(name + '爆誕')) ||
      tags.some(tag => /^#爆誕(?:祭|\d*)$/.test(tag)))
  const otherBirthday = /(?:杯|大会|カップ).*誕生日|(?:お)?誕生日おめでとう/.test(text) &&
    !/自分|わたし|私の|自分の/.test(text) && !ownTag
  const debutText = text.replace(/3d\s*(?:chibi\s*)?debut/ig, '')

  return rules.filter(([type, pattern]) => {
    if (type === 'debut') return !anniversary && !game.test(text) && pattern.test(debutText)
    if (type === 'anniversary' && game.test(text) && !ownTag) return false
    if (type === 'birthday') return !otherBirthday && (pattern.test(text) || ownBirth)
    return pattern.test(text)
  }).map(([type]) => type)
}

function entries(xml) {
  const parser = new SaxesParser()
  const rows = []
  const path = []
  let row
  parser.on('doctype', () => { throw Error('Unexpected DOCTYPE') })
  parser.on('opentag', ({ name, attributes }) => {
    path.push(name)
    if (path.length === 1 && name !== 'feed') throw Error('Expected Atom feed')
    if (path.length === 2 && name === 'entry') row = {}
    if (row && name === 'link' && attributes.href?.includes('/shorts/')) row.section = 'shorts'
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
    return { section: row.section, video_id: row['yt:videoId']?.trim(), title: row.title?.trim(), date: japanDay(row.published?.trim()) }
  })
}

// Uploads playlists omit the Shorts tab. Check only matching IDs, without a body or API key.
async function isShort(id, request, timeout) {
  const response = await request('https://www.youtube.com/shorts/' + id, {
    method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(timeout),
  })
  if (response.status === 200) return true
  const target = new URL(response.headers.get('location') || '/', 'https://www.youtube.com')
  if ([301, 302, 303, 307, 308].includes(response.status) &&
      target.pathname === '/watch' && target.searchParams.get('v') === id) return false
  throw Error('Unknown Shorts status for ' + id + ': HTTP ' + response.status)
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
        for (const { video_id, title, date, section } of videos) {
          const item = { member_id, date, video_id, title }
          if (!validVideo(item)) throw Error('Invalid video metadata')
          const types = classify(title, { member_id, section })
          if (backfill && types.length && await isShort(video_id, request, timeout)) continue
          for (const type of types) {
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
