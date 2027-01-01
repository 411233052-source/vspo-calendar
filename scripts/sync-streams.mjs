import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { SaxesParser } from 'saxes'
import { canonical, dataDir, key, read, save, validDay } from './stream-data.mjs'

const roster = read(dataDir, 'vspo_members')
const clean = text => text.normalize('NFKC').toLowerCase().replaceAll('兔', '兎')
const any = (...parts) => parts.filter(Boolean).join('|')
const r = String.raw

// Event words, matched on NFKC lower-case titles.
const nth = r`(?:\d+(?:st|nd|rd|th)?|[一二三四五六七八九十]+|one|two|three|four|five|six|seven|eight|nine|ten)\s*(?:years?\s*)?`
const remake = r`(?:リメイク|リニューアル)衣装|(?:衣装|服)[のがを]?(?:リメイク|リニューアル|復活)`
const words = {
  new_outfit: r`新衣[装裝]|` + remake,
  anniversary: r`(?:${nth})?[周週]年`,
  birthday: r`お?誕生[日祭]|生誕(?:祭|記念|ライブ|live)|(?<!爆)誕20\d\d|バースデ[ーイ]?|ばーすで[ーい]?`,
  '3d_debut': r`3d\s*(?:初?お披露目|初披露|化(?!し)|debut)(?!が|は|どう|の|まで|後|けって)`,
  // Not "新年初配信", the first stream of a year.
  debut: r`(?<![年月日週後帰\d]の?)初配信(?!で(?!す)|から|を?振り返|見て|ありがと|お?疲れ)`,
}
// Too loose to count on their own: they need the member's name or a heading.
const english = { new_outfit: r`new\s*outfit`, anniversary: r`(?:${nth})?anniversary`, birthday: r`b(?:irth)?day`,
  '3d_debut': r`3d\s*(?:model\s*)?(?:reveal|showcase|debut)`, debut: 'debut' }
// Only meaningful right after the member's own name, such as "#銀城サイネ3D" or "#夜乃くろむ爆誕".
const personal = { new_outfit: r`${nth}[周週]年記念衣装`, anniversary: r`デビュー${nth}[周週]年`, birthday: '爆誕', '3d_debut': r`3d(?![\p{L}\p{N}])` }
const types = Object.keys(words)
const remade = new RegExp(remake, 'u')
const byType = pattern => Object.fromEntries(types.map(type => [type, new RegExp(pattern(type), 'iu')]))

// Never a main event, whatever else the title says.
const never = new RegExp(any(
  r`#shorts?\b|短片|翻唱剪輯|歌わせていただきました|cover(?:ed)?\s*by|【\s*cover\s*】|coverメドレー|/.*\bcover\s*(?:$|【)|3d/歌ってみた|【[^】]*切り抜き[^】]*】`,
  r`(?:ぶいすぽ(?:っ)?!?|vspo!?)[がはもの]?\s*${nth}(?:[周週]年|anniversary)|${nth}[周週]年大感謝祭`,
  r`postcard|\bsigning\b|サイン会|カウントダウン|countdown|前夜|まであと|あと\s*\d+\s*日|明日.{0,8}(?:ライブ|live|周年|誕生日|お披露目)`,
  r`記念杯|競馬|(?:^|】)\s*お礼配信(?!も)|ありがとうございました会|(?:ライブ|live)ありがと|3d\s*振り返り|(?:誕生日|誕生祭|[周週]年)(?:配信)?まで`,
  r`(?:^|【[^】]*)\s*(?:メン限|メンバー限定)|\bonly】|watch\s*along|teaser|ティザー|予告`,
), 'iu')
// These only overrule a title without the member's name or a heading.
const side = /グッズ|merch|雑談|雜談|ざつだん|zatsu|お礼|御礼|切り抜き|歌ってみた|asmr|サイン|メンバーシップ|メンシ|めんし|同時視聴|振り返|開封|誕生日(?:プレゼント|イラスト|ボイス|ケーキ|が近|に変わ)|衣装(?:で|着て|の話)|迎える|迎えたい|迎えられるか|もうすぐ|ございました|スパチャ/iu
const game = /鳴潮|雀魂|dbd|dead by daylight|ポケコロ|風燕伝|where winds meet|dota\s*2|valorant|apex|minecraft|league of legends|原神|スターレイル|ブルアカ|nikke|[周週]年(?:イベ|おめでと|ガチャ|コラボ|アプデ)/iu

// 花芽すみれ, 花芽, すみれ, "Riko Solari", "Solari Riko", Riko, Solari.
function aliases({ name_jp = '', name_en = '', id }) {
  const full = clean(name_jp), latin = clean(name_en).split(' ')
  return [full, ...(full.match(/^(.*\p{sc=Han})(.+)$/u)?.slice(1) ?? []),
    latin.join(r`\s*`), latin.toReversed().join(r`\s*`), ...latin, id].filter(name => name.length > 1)
}

// Strongest evidence: a name directly followed by the event, "#名字3周年" or "#RikoBday2026".
const named = new Map(roster.map(member => [member.id, byType(type =>
  r`(?<![\p{L}\p{N}])(?:${any(...aliases(member))})(?:さん)?(?:の|'s)?\s*(?:${any(words[type], english[type], personal[type])})`)]))
// Next: the event fills a bracket or opens a sentence, "【2ND ANNIVERSARY】" or "】誕生日だ".
const filler = r`(?:${any(...Object.values(words), ...Object.values(english))}|記念|配信|ライブ|live|3d|日|会|枠|公開|お披露目|凸待ち|歌枠|karaoke|to me|party|stream|reveal|20\d\d|[^\p{L}\p{N}【】〖〗◤◢&+])*`
const heading = byType(type => r`(?:^|[【】〖〗◤◢&+:]|\bmy\b)\s*(?:20\d\d|first|happy)?\s*(?:${any(words[type], english[type])})${filler}` +
  r`(?:$|[】〗◢&+!]|だ|です|なの|(?<=配信|ライブ|live)\s)`)
const mentioned = byType(type => words[type])

// "【鳴潮】2周年" is about whatever the leading bracket names, unless that is a celebration, a chat or the member.
const neutral = new RegExp(any(...Object.values(words), ...Object.values(english), r`雑談|zatsu|お知らせ|告知|発表|記念|祝|めでた|歌|karaoke|凸待ち|3d|live|ライブ|news|ぶいすぽ|vspo`,
  ...roster.map(member => clean(member.name_jp || member.id))), 'iu')
function activity(text) {
  const label = text.match(/^\s*[【〖◤]([^】〗◢]*)/u)?.[1]
  return game.test(text) || (label?.trim() && !neutral.test(label))
}

// "#雀魂5周年記念" and "#わとめと2周年" name someone or something else, unlike the nickname in "#ひなーの6周年".
const tagged = new RegExp(r`#(?!デビュー|活動|祝)([^\s#【】]*?[^\s#【】\d])${nth}[周週]年`, 'u')
const starts = new Map(roster.map(member => [member.id, aliases(member).map(name => name.slice(0, 2))]))

export function classify(title, { member_id = '', section = '' } = {}) {
  const text = clean(title)
  if (section === 'shorts' || never.test(text)) return []
  const own = named.get(canonical(member_id))
  const found = types.filter(type => {
    if (/^3d|outfit/.test(type) && /(?:お披露目|3d化?|新衣[装裝]).{0,6}(?:決定|決ま)/.test(text)) return false // announcement
    if (own?.[type].test(text)) return true
    if ([...named.values()].some(other => other[type].test(text))) return false
    const tag = type === 'anniversary' && text.match(tagged)?.[1]
    if (tag && !starts.get(canonical(member_id))?.some(start => tag.startsWith(start))) return false
    if (type === 'debut' && text.includes('エイプリルフール')) return false
    if (type === 'new_outfit' && remade.test(text) && /歌枠|雑談|ざつだん/.test(text)) return false // an ordinary stream
    if (type !== '3d_debut' && activity(text)) return false
    if (type === 'birthday' && /誕生日おめでとう|(?:ちゃん|さん|くん|君|先輩|様)の?お?誕生日/.test(text) &&
      !/自分|私|わたし|俺/.test(text)) return false
    return heading[type].test(text) || (!side.test(text) && !game.test(text) && mentioned[type].test(text))
  })
  // "今日で初配信から3年" and the "debut" of "3D debut" are not a first stream.
  const first = !found.includes('anniversary') && /初配信|debut/.test(text.replace(/3d\s*(?:chibi\s*)?debut/g, ''))
  return first ? found : found.filter(type => type !== 'debut')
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
    // A scheduled stream has no views yet and carries the day its waiting room was created.
    if (row && name === 'media:statistics' && attributes.views === '0') row.waiting = true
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
        !types.includes(row.type) ||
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
  return entries(xml).filter(row => !row.waiting).map(row => {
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

// Archives are published after the stream ends, often past midnight. Prefer the real start.
// Covers, highlights and other uploads under ten minutes are never a main event.
async function startOf(id, request, timeout, report) {
  try {
    const response = await request('https://www.youtube.com/watch?v=' + id, { signal: AbortSignal.timeout(timeout) })
    if (!response.ok) throw Error('HTTP ' + response.status)
    const page = await response.text()
    const start = page.match(/"startTimestamp":"([^"]+)"/)?.[1]
    if (!start && !page.includes('"videoDetails"')) throw Error('No video details') // consent or robot check
    const seconds = Number(page.match(/"lengthSeconds":"(\d+)"/)?.[1] ?? 0) // 0 while live or scheduled
    return { date: start && japanDay(start), skip: Date.parse(start) > Date.now() || (seconds > 0 && seconds < 600) }
  } catch (error) {
    report.unverified_dates.push({ video_id: id, reason: error.message })
  }
}

// YouTube limits shared datacentre addresses, so stay slow and back off: about 1, 2, then 4 seconds.
const limits = { concurrency: 2, interval: 500, retries: 3, backoff: 1000 }

async function download(request, url, timeout, stats, headers, { retries, backoff }) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await request(url, { signal: AbortSignal.timeout(timeout), headers })
      if (response.ok) return await response.text()
      // Data API errors name their cause, such as quotaExceeded.
      const reason = headers && (await response.json().catch(() => {}))?.error?.errors?.[0]?.reason
      const error = Error('HTTP ' + response.status + (reason ? ' ' + reason : ''))
      error.status = response.status
      error.permanent = ![408, 429].includes(response.status) && response.status < 500
      throw error
    } catch (error) {
      if (attempt >= retries || error.permanent) throw error
      stats.retries++
      await pause(backoff * 2 ** attempt * (1 + Math.random() / 4))
    }
  }
}

// Space out the starts of requests to youtube.com across all workers. The Data API has a quota instead.
function paced(request, interval) {
  let next = 0
  return async (url, options) => {
    if (url.startsWith('https://www.youtube.com/')) {
      const wait = next - Date.now()
      next = Math.max(next, Date.now()) + interval
      if (wait > 0) await pause(wait)
    }
    return request(url, options)
  }
}

async function pool(items, size, work) {
  const results = []
  let next = 0
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < items.length) {
      const i = next++
      results[i] = await work(items[i])
    }
  }))
  return results
}

// The key travels in a header, so it never appears in a URL or a log.
export async function list(get, apiKey, resource, params) {
  const url = 'https://www.googleapis.com/youtube/v3/' + resource + '?' + new URLSearchParams(params)
  const page = JSON.parse(await get(url, { 'X-Goog-Api-Key': apiKey }))
  if (!Array.isArray(page.items)) throw Error('Missing YouTube items')
  return page
}

function secondsOf(duration = '') {
  const [, d = 0, h = 0, m = 0, s = 0] = duration.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/) ?? []
  return d * 86400 + h * 3600 + m * 60 + Number(s)
}

// Fallback for a channel whose feed is limited. Costs two quota units. It carries the live status and start
// time, so nothing else is read from youtube.com. Reads 50 uploads because a waiting room can be older than
// the 15 entries of a feed, but ignores streams older than a month, which backfill-streams.mjs covers.
const recent = 30 * 86400_000
async function api(id, get, apiKey) {
  const uploads = await list(get, apiKey, 'playlistItems', {
    part: 'contentDetails', playlistId: 'UU' + id.slice(2), maxResults: 50, fields: 'items(contentDetails(videoId))',
  })
  const ids = uploads.items.map(item => item.contentDetails.videoId)
  if (!ids.length) return []
  const { items } = await list(get, apiKey, 'videos', {
    part: 'snippet,contentDetails,liveStreamingDetails', id: ids.join(','),
    fields: 'items(id,snippet(title,channelId,publishedAt,liveBroadcastContent),contentDetails(duration),' +
      'liveStreamingDetails(actualStartTime,scheduledStartTime))',
  })
  if (!items.length) throw Error('No video details')
  return items.map(({ id: video_id, snippet, contentDetails, liveStreamingDetails: live = {} }) => {
    if (snippet.channelId !== id) throw Error('Unexpected video owner')
    const start = live.actualStartTime ?? live.scheduledStartTime ?? snippet.publishedAt
    const date = japanDay(start)
    const seconds = secondsOf(contentDetails?.duration) // 0 while live or scheduled
    const age = Date.now() - Date.parse(start)
    return {
      video_id, title: snippet.title, date, details: {
        live_status: snippet.liveBroadcastContent, scheduled_start_time: live.scheduledStartTime ?? null,
        // The ten minute rule of startOf also drops Shorts, which last three minutes at most.
        skip: snippet.liveBroadcastContent === 'upcoming' || age < 0 || age > recent || (seconds > 0 && seconds < 600),
      },
    }
  })
}

export async function run(args, {
  dir = dataDir, request: send = fetch, timeout = 10000, source = rss,
  apiKey = process.env.YOUTUBE_API_KEY, pacing = {},
  logDir = dir === dataDir ? resolve(dataDir, '../../logs') : resolve(dir, 'logs'),
} = {}) {
  const backfill = source !== rss
  const limit = { ...limits, ...pacing }
  const request = paced(send, limit.interval)
  apiKey = apiKey?.trim()
  const hide = text => apiKey ? text.replaceAll(apiKey, '***') : text
  const auto = args.includes('--auto-apply')
  const dry = args.includes('--dry-run') || (backfill && !auto)
  const report = {
    started_at: new Date().toISOString(), source: backfill ? 'backfill' : 'rss',
    mode: dry ? 'dry-run' : auto ? 'auto-apply' : 'pending',
    skipped: 0, failed: 0, rss: 0, api_fallback: 0, retries: 0, added: 0, written: 0,
    failures: [], unverified_dates: [], channel_sources: [], api_matches: [],
  }
  mkdirSync(logDir, { recursive: true })
  try {
    if (args.length > 1 || args.some(x => !['--auto-apply', '--dry-run'].includes(x))) {
      throw Error('Use --auto-apply or --dry-run')
    }
    const members = new Set(read(dir, 'vspo_members').map(m => m.id))
    const streams = read(dir, 'vspo_streams')
    const seen = validate(streams, members)
    // A member has one first stream and one 3D reveal, so a later look-alike title is never a second one.
    const once = new Set(streams.map(row => canonical(row.member_id) + ':' + row.type).filter(tag => tag.endsWith('debut')))
    const queue = auto || dry ? [] : read(dir, 'pending_streams')
    for (const item of queue) seen.add(key(item))
    const channels = read(dir, 'vspo_channels')
    report.channels = channels.length
    report.before = streams.length
    const fresh = []
    const get = (url, headers) => download(request, url, timeout, report, headers, limit)
    // Returns the channel's videos and the path that delivered them.
    async function load(id) {
      if (backfill) return { via: 'backfill', videos: await source(id, get) }
      try {
        return { via: 'rss', videos: await source(id, get) }
      } catch (error) {
        if (![429, 503].includes(error.status)) throw error
        const rss_error = 'RSS ' + error.message
        if (!apiKey) throw Error(rss_error + '; no API fallback, YOUTUBE_API_KEY is not set')
        try {
          return { via: 'api_fallback', rss_error, videos: await api(id, get, apiKey) }
        } catch (cause) {
          throw Error(rss_error + '; API ' + cause.message)
        }
      }
    }
    // Only reads shared state. Everything is merged below, in roster order.
    const loaded = await pool(channels, limit.concurrency, async ({ member_id: raw, youtube_channel_id: id }) => {
      if (!id) return { via: 'skipped' }
      try {
        const member_id = canonical(raw)
        if (!members.has(member_id) || !/^UC[\w-]{22}$/.test(id) ||
            channels.filter(c => c.youtube_channel_id === id).length !== 1) throw Error('Invalid mapping')
        const { videos, ...origin } = await load(id)
        // Stage a complete channel before accepting any of its entries.
        const batch = []
        const matches = []
        for (const { video_id, title, date, section, details } of videos) {
          const item = { member_id, date, video_id, title }
          if (!validVideo(item)) throw Error('Invalid video metadata')
          const types = classify(title, { member_id, section })
            .filter(type => !seen.has(key({ ...item, type })) && !once.has(member_id + ':' + type))
          if (!types.length || (backfill && await isShort(video_id, request, timeout))) continue
          if (details) {
            const { skip, ...status } = details
            matches.push({ member_id, video_id, types, title, date, ...status, accepted: !skip })
          }
          const start = details ?? await startOf(video_id, request, timeout, report)
          if (start?.skip) continue
          if (start?.date) item.date = start.date
          for (const type of types) {
            batch.push({ ...item, type })
          }
        }
        return { ...origin, matches, batch: batch.sort((a, b) => a.date.localeCompare(b.date)) }
      } catch (error) {
        return { via: 'failed', reason: hide(error.message) }
      }
    })
    for (const [i, { via, rss_error, reason, batch = [], matches = [] }] of loaded.entries()) {
      const { member_id: raw, youtube_channel_id: id } = channels[i]
      if (via in report) report[via]++
      report.channel_sources.push({ member_id: raw, source: via, ...(rss_error && { rss_error }) })
      if (via === 'failed') report.failures.push({ member_id: raw, youtube_channel_id: id, reason })
      report.api_matches.push(...matches)
      for (const item of batch) {
        const tag = item.member_id + ':' + item.type
        if (seen.has(key(item)) || once.has(tag)) continue
        seen.add(key(item))
        if (item.type.endsWith('debut')) once.add(tag)
        fresh.push(item)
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

// Fails only when no channel could be read by any path, in which case nothing was written either.
export function exitCode({ failed, skipped, channels }) {
  return failed && failed + skipped === channels ? 1 : 0
}

if (import.meta.main) {
  const report = await run(process.argv.slice(2))
  console.dir(report, { maxArrayLength: null, depth: null })
  // GitHub shows ten warnings per step at most, so lead with the totals.
  const level = report.failed ? '::warning::' : '::notice::'
  console.log(level + 'Channels: ' + report.rss + ' rss, ' + report.api_fallback + ' api_fallback, ' +
    report.failed + ' failed, ' + report.skipped + ' skipped')
  for (const { member_id, reason } of report.failures) console.log('::warning::' + member_id + ': ' + reason)
  for (const { video_id, reason } of report.unverified_dates) console.log('::warning::Check the date of ' + video_id + ': ' + reason)
  process.exitCode = exitCode(report)
}
