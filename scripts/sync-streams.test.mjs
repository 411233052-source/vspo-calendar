import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { classify, exitCode, run as sync } from './sync-streams.mjs'
import { uploads } from './backfill-streams.mjs'
import { review } from './approve-pending.mjs'
import { key, read, save } from './stream-data.mjs'

// No waiting, and never the real key of the machine that runs the tests.
const quick = { interval: 0, backoff: 0 }
const run = (args, options) => sync(args, { apiKey: '', pacing: quick, ...options })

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
  assert.deepEqual([result.skipped, result.failed, result.added, result.retries], [1, 3, 2, 6])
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

test('auto-apply retries, ignores pending, sorts and remains idempotent', async t => {
  const { dir, file, entry } = fixture(t)
  let calls = 0
  const request = async url => url.includes('/watch?') ? new Response('', { status: 429 }) :
    ++calls === 1 ? new Response('', { status: 503 }) : new Response('<feed>' + entry.repeat(2) + '</feed>')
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

test('backfill paginates metadata only and starts on 2026-05-01 in JST', async t => {
  const { dir, id, file } = fixture(t)
  const bytes = readFileSync(file)
  const request = async (url, options) => {
    if (url.includes('/watch?')) return new Response('')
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
        videoPublishedAt: next ? '2026-04-30T15:00:00Z' : '2026-04-30T14:59:59Z' },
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
    if (url.includes('/watch?')) return new Response('')
    attempts++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, 500)
      signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason) })
    })
  }
  const report = await run(['--auto-apply'], { dir, request, timeout: 20 })
  assert.equal(attempts, 4)
  assert.equal(report.failed, 1)
  assert.equal(report.retries, 3)
  assert.equal(report.written, 3)
  assert.match(report.failures[0].reason, /timeout/i)
  assert.equal(read(dir, 'vspo_streams')[0].member_id, 'yuuhi')
})

test('reject clips, side events, group campaigns, games and third-party birthdays', () => {
  for (const title of [
    '新衣装 #shorts', '新衣装 歌わせていただきました', '誕生日記念ライブで歌ってみた',
    'Key coverメドレー #空澄セナ6周年記念LIVE', 'Birthday postcard', 'Anniversary signing',
    '誕生日サイン会', '誕生日グッズ紹介', 'Birthday Merch 誕生日グッズ',
    '#ぶいすぽ７周年 秋葉原で探せ', '７周年大感謝祭の七夕企画',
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

test('scheduled streams and short clips wait or drop, and archived streams use the JST day they started', async t => {
  const { dir, id, entry, old } = fixture(t)
  const make = (video, views) => entry.replace('abcdefghijk', video).replace('</entry>',
    '<media:group><media:community><media:statistics views="' + views + '"/></media:community></media:group></entry>')
  const pages = {
    waitingroom: '', // no views yet, so its watch page must never be requested
    futurestart: '{"startTimestamp":"2999-01-01T11:00:00+00:00"}',
    aftermidnig: '{"startTimestamp":"2026-05-18T14:59:00+00:00"}',
    shortupload: '"videoDetails":{"lengthSeconds":"67"}',
    ratelimited: null,
  }
  const request = async url => {
    if (url.endsWith(id)) return new Response('<feed>' + Object.keys(pages).map((video, i) => make(video, i)).join('') + '</feed>')
    const video = url.slice(-11)
    assert.notEqual(video, 'waitingroom')
    return pages[video] === null ? new Response('', { status: 429 }) : new Response(pages[video])
  }
  const report = await run(['--auto-apply'], { dir, request })
  assert.equal(report.failed, 0)
  assert.deepEqual(report.unverified_dates, [{ video_id: 'ratelimited', reason: 'HTTP 429' }])
  assert.deepEqual([...new Set(read(dir, 'vspo_streams').map(row => row.video_id + ' ' + row.date))], [
    'ratelimited 2026-05-19', 'aftermidnig 2026-05-18', old.video_id + ' ' + old.date,
  ])
})

test('real main events are recognised', () => {
  for (const [member_id, title, expected] of [
    ['saine', '【#銀城サイネ3D】おまたせ...！見ててくだサイネ。', ['3d_debut']],
    ['chise', '◤ #龍巻ちせ3D◢ ちょこまか動きます！！！！', ['3d_debut']],
    ['toto', '【 #小雀とと3D】ついにあのこがらさんが3Dに！？', ['3d_debut']],
    ['kokage', '〖#紡木こかげ3D〗こかげんぬ、ちゃんと動けるのか？', ['3d_debut']],
    ['kuromu', '〖＃夜乃くろむ３Ｄ 〗これがOTONAの魅力', ['3d_debut']],
    ['ren', '【 #如月れん誕生祭2026】お誕生日おめでとう私', ['birthday']],
    ['riko', '🎉 BDAY TIME!!! 🎂 #RikoBday2026', ['birthday']],
    ['uruha', 'ついに！初代リメイク衣装きたぞ～～', ['new_outfit']],
    ['yuuhi', '【#ぶいすぽ新メンバー】初配信です！！よろしくお願いします', ['debut']],
    ['yuuhi', '【千燈ゆうひ】初配信！はじめまして！', ['debut']],
    ['moka', '【凸待ち】誕生日だから祝ってくれ！！', ['birthday']],
    ['juno', "【KARAOKE】it's my birthday!!", ['birthday']],
    ['hinano', '【#ひなーの6周年】ありがとう！', ['anniversary']],
    ['sumire', '【#花芽すみれ生誕祭2027】エイプリルフールじゃないよ！誕生日だよ！', ['birthday']],
    ['kokage', '【#紡木こかげ生誕祭2027】新衣装まで！？ぜんぶ見せます', ['new_outfit', 'birthday']],
    ['ema', '【#藍沢エマ誕生祭2027】お礼配信もこのあとあるよ！', ['birthday']],
    ['yuuhi', '【 #うひ誕2024 】祝【 ぶいすぽっ！ / 千燈ゆうひ 】', ['birthday']],
    ['met', '【 #小森めと5周年記念ライブ 】小森めと5周年記念LIVE！', ['anniversary']],
    ['sumire', '【初配信】はじめまして！いつもありがとう！#花芽すみれ6周年', ['anniversary']],
    ['nazuna', '【３周年記念配信】３年間のぶいすぽ＆なずなの歴史について話そうか', ['anniversary']],
    ['beni', '【#八雲べに新衣装】約１年ぶりの新衣装お披露目・・・！！✨', ['new_outfit']],
    ['ramune', '【#白波らむね生誕祭2026】２日遅れの誕生日配信！SHOWDOWNの振り返りしつつ', ['birthday']],
    ['toto', '【 #小雀ととリニューアル衣装 】おっと今回の衣装は…？！', ['new_outfit']],
    ['remia', '【4.0 #RemiaNewOutfit】 Your lady has arrived', ['new_outfit']],
    ['akari', 'ぶいすぽに入って３周年記念 こんばんわ', ['anniversary']],
    ['hanabi', '【#蝶屋はなび生誕祭2026 】誕生日だ！グッズ紹介あります', ['birthday']],
    ['kokage', '【#紡木こかげ2周年】デビューから2年経ったらしい・・・※グッズ紹介もあるよ', ['anniversary']],
    ['saine', '【#銀城サイネ生誕祭2026】デビューしてはじめての誕生日です！', ['birthday']],
    ['juno', '【DEBUT STREAM】JUNO.EXE', ['debut']],
    ['juno', '【3D REVEAL】finally', ['3d_debut']],
    ['narin', '3D化！', ['3d_debut']],
    ['narin', '【HAPPY BIRTHDAY TO ME】', ['birthday']],
    ['eris', '【BIRTHDAY KARAOKE】', ['birthday']],
    ['juno', '【ONE YEAR ANNIVERSARY】', ['anniversary']],
    ['tsuna', '【#猫汰つな誕生日】このあとメン限あり', ['birthday']],
    ['tsuna', '【生誕ライブ】#猫汰つな生誕2027', ['birthday']],
  ]) assert.deepEqual(classify(title, { member_id }), expected, title)
})

test('look-alikes seen in the December 2026 rescan stay out', () => {
  for (const [member_id, title] of [
    ['kuromu', '空色デイズ / covered by 夜乃くろむ【 #夜乃くろむ3D 】'],
    ['kokage', '【3Dお披露目切り抜き】ここがロドスだ、ここで跳べ！ ／ 紡木こかげ【Cover】'],
    ['kokage', '【Vampire Survivors】3Dお披露目が決まったよ'],
    ['kokage', '〖雑談〗3Dお披露目どうだったーーー？！'],
    ['saine', '【3Dおつかれさま】色々ふり返ったり'],
    ['chise', '◤ 雑談 ◢  3Dの振り返りとか色々話そう～'],
    ['ema', '【おうち３D】ついにか！！！'],
    ['ren', '【雑談】衣装がリニューアルして帰ってきたぞ【ぶいすぽ/如月れん】'],
    ['nazuna', '【リメイク衣装あります】少し合間ができたので雑談でも【ぶいすぽ/花芽なずな】'],
    ['beni', '【#ぶいすぽスポーツテスト】第一回✨3Dスポーツテスト！'],
    ['riko', '【AMONG US 3D】JP×EN #WachaAmongUs!!!'],
    ['ema', 'メン限開設5周年 壁紙配布中！'],
    ['ema', '5周年記念グッズ発売中！★受注生産10/2まで！★'],
    ['eris', '【歌枠 / KARAOKE】 happy 6 months anniversary !!!'],
    ['jira', '【2ND ANNIVERSARY】POSTCARD SIGNING WAHOOOO'],
    ['arya', '【PEAK】VSPO 1ST ANNIVERSARY COLLAB !'],
    ['hanabi', '【前夜祭雑談】　誕生日前夜祭させてください！！！！！！'],
    ['kokage', '【Puzzle Together】誕生日イラストで1000ピース#1'],
    ['remia', "【PARTY ANIMALS】  Celebrating Ryoji's Birthday!!"],
    ['nazuna', '【#花芽すみれ生誕祭2026】お祝いに来たよ'],
    ['juno', '【DEBUT 2.0】lets get to know eachother !'],
    ['jira', '【DEBUT WATCHALONG】 BARK BARK ARF AWOOO'],
    ['sumire', '【ゼルダの伝説 時のオカリナ リメイク】はじめてゼルダするだ'],
    ['nazuna', '【50万人記念配信】私の好きなFPS全部勝つまで終わりません'],
    ['juno', '3Dお披露目決定！！'],
    ['juno', '【#梅園ジュノ3D】ヒバナ / 梅園ジュノ cover'],
    ['juno', '【#梅園ジュノ3D/歌ってみた】花の塔/さユり'],
    ['juno', '【#梅園ジュノ3D 振り返り】みかえしてみよ~'],
    ['kuromu', '〖 アカペラ歌枠 〗デビュー10ヶ月＆3D化けっていきねん。の巻'],
    ['nazuna', '【歌枠】おやおやこの衣装は…？リメイク衣装ダッ！'],
    ['nazuna', '【#雀魂5周年記念】最弱決定戦ですよ。'],
    ['met', '【#わとめと2周年】伝説を呼ぶ！歌え！踊れ！'],
    ['hinano', 'おれあぽ一周年大感謝祭り'],
    ['hinano', '【#葛葉爆誕2027】みんなで祝う'],
    ['ema', 'めんしぷ2周年ありがとう～～！'],
    ['ema', '【雑談】お礼配信🎈#藍沢エマ生誕祭2023'],
    ['beni', '新衣装のお礼＆ざつだん'],
    ['met', '【雑談】#小森めと生誕祭 ソロイベントありがとうございました会'],
    ['met', '【誕生日カウントダウン】生命に感謝、乾杯'],
    ['hinano', '二周年のお礼を申し上げます'],
    ['hinano', '４周年ライブありがとう～～いろいろ話すか'],
    ['uruha', '誕生日の御礼をしつつまったりと'],
    ['beni', '誕生日ケーキつくった'],
    ['ren', 'ぶいすぽ如月れん生誕記念杯（ばんえい競馬）をみるだけ'],
    ['moka', '【スト６】誕生日も修行　ハイタニさんが対戦してくれます！'],
    ['moka', '【スト6】誕生日配信まで耐え🎂'],
    ['qpi', '【DQ8 PS2】ドラゴンクエストVIII初配信いくじょ～！！'],
    ['qpi', '【EFT/タルコフ】このペースで42歳の誕生日迎えられるんか・・？？'],
    ['uruha', '誕生日が近いナオン'],
    ['sena', '【あしゅエイプリルフール】#初配信 男の子だけど優しくしてあげてください。'],
    ['ren', '初配信で話しきれなかったこととか'],
    ['juno', '【#梅園ジュノ3D化】決定しました'],
    ['nazuna', '【新年初配信】あけおめ！'],
    ['qpi', '【 今年初配信 】'],
    ['mimi', '新衣装お披露目まであと3日'],
    ['mimi', '【PUBG】もうすぐ誕生日'],
    ['mimi', '【ウマ娘】6周年！！'],
    ['mimi', '【スト6】新衣装きた！！'],
    ['mimi', 'ぶいすぽが8周年らしい'],
    ['mimi', '6周年ありがとうございました！スパチャ読み'],
  ]) assert.deepEqual(classify(title, { member_id }), [], title)
})

test('a member never gets a second first stream or 3D reveal', async t => {
  const { dir, id, entry, old } = fixture(t)
  save(dir, 'vspo_streams', [{ ...old, type: '3d_debut' }])
  const make = (video, day) => entry.replace('abcdefghijk', video).replace('2026-05-18', day)
    .replace(/<title>.*<\/title>/, '<title>#小森めと3D 初配信</title>')
  const request = async url => new Response(url.endsWith(id) ? '<feed>' +
    make('laterstream', '2026-05-20') + make('ABCDEFGHIJK', '2026-05-18') + '</feed>' : '')
  await run(['--auto-apply'], { dir, request })
  assert.deepEqual(read(dir, 'vspo_streams').map(key), ['met:debut:ABCDEFGHIJK', 'met:3d_debut:abcdefghijk'])
})

// A Data API double for one channel. Each video is [id, title, details].
function dataApi(id, videos, calls = []) {
  return async (url, { headers }) => {
    const { hostname, pathname, searchParams } = new URL(url)
    assert.equal(hostname, 'www.googleapis.com')
    assert.equal(headers['X-Goog-Api-Key'], 'test-key')
    assert(!url.includes('test-key'))
    calls.push(pathname.split('/').at(-1))
    if (pathname.endsWith('/playlistItems')) {
      assert.equal(searchParams.get('playlistId'), 'UU' + id.slice(2))
      return Response.json({ items: videos.map(([videoId]) => ({ contentDetails: { videoId } })) })
    }
    const ids = searchParams.get('id').split(',')
    assert(pathname.endsWith('/videos') && ids.length <= 50)
    return Response.json({ items: videos.filter(([video]) => ids.includes(video)).map(([video, title, more = {}]) => ({
      id: video,
      snippet: { title, channelId: more.owner ?? id, publishedAt: daysAgo(1), liveBroadcastContent: more.status ?? 'none' },
      contentDetails: { duration: more.duration ?? 'PT2H3M4S' },
      ...(more.live && { liveStreamingDetails: more.live }),
    })) })
  }
}
const daysAgo = days => new Date(Date.now() - days * 86400_000).toISOString()

for (const status of [503, 429]) test('RSS HTTP ' + status + ' switches that channel to the Data API', async t => {
  const { dir, id, entry, file } = fixture(t)
  const other = 'UC' + 'y'.repeat(22)
  save(dir, 'vspo_channels', [
    { member_id: 'meto', youtube_channel_id: id },
    { member_id: 'yuhi', youtube_channel_id: other },
  ])
  const late = daysAgo(3).slice(0, 10) + 'T14:59:00Z' // 23:59 JST, published the next day
  const scheduled = daysAgo(-5)
  const calls = []
  const api = dataApi(id, [
    ['abcdefghijk', 'Birthday 新衣裝', { live: { actualStartTime: late, scheduledStartTime: late } }], // birthday is known
    ['livestream1', '【3周年】', { status: 'live', duration: 'P0D', live: { actualStartTime: daysAgo(0) } }],
    ['waitingroom', '【誕生日】', { status: 'upcoming', duration: 'P0D', live: { scheduledStartTime: scheduled } }],
    ['shortupload', '【新衣装】', { duration: 'PT59S' }],
    ['ancientone1', '【新衣装】', { live: { actualStartTime: daysAgo(90) } }],
    ['justchattin', '雑談'],
  ], calls)
  let feeds = 0
  const request = async (url, options) => {
    if (url.startsWith('https://www.googleapis.com/')) return api(url, options)
    if (url.endsWith(id)) { feeds++; return new Response('', { status }) }
    if (url.endsWith(other)) return new Response('<feed>' + entry.replace(id, other) + '</feed>')
    assert(url.endsWith('/watch?v=abcdefghijk')) // only for the RSS channel
    return new Response('')
  }
  const options = { dir, request, apiKey: ' test-key\n' }
  const report = await run(['--auto-apply'], options)
  assert.equal(feeds, 4)
  assert.deepEqual(calls, ['playlistItems', 'videos'])
  assert.deepEqual([report.rss, report.api_fallback, report.failed, exitCode(report)], [1, 1, 0, 0])
  assert.deepEqual(report.channel_sources, [
    { member_id: 'meto', source: 'api_fallback', rss_error: 'RSS HTTP ' + status },
    { member_id: 'yuhi', source: 'rss' },
  ])
  const rows = read(dir, 'vspo_streams')
  assert.deepEqual(rows.filter(row => row.member_id === 'met').map(key).sort(),
    ['met:anniversary:livestream1', 'met:new_outfit:abcdefghijk'])
  const added = rows.find(row => key(row) === 'met:new_outfit:abcdefghijk')
  assert.equal(added.date, late.slice(0, 10))
  assert.deepEqual(Object.keys(added).sort(), ['date', 'member_id', 'title', 'type', 'video_id'])
  const match = video => report.api_matches.find(row => row.video_id === video)
  assert.deepEqual([match('waitingroom').live_status, match('waitingroom').scheduled_start_time, match('waitingroom').accepted],
    ['upcoming', scheduled, false])
  assert.equal(match('livestream1').live_status, 'live')
  const bytes = readFileSync(file)
  assert.equal((await run(['--auto-apply'], options)).written, 0)
  assert.deepEqual(readFileSync(file), bytes)
})

test('without a key, or with both paths failing, the run fails and the file is untouched', async t => {
  const { dir, id, file } = fixture(t)
  const bytes = readFileSync(file)
  const refused = Response.json({ error: { errors: [{ reason: 'quotaExceeded' }] } }, { status: 403 })
  for (const [apiKey, answer, reason] of [
    ['', () => assert.fail('no key, no API call'), 'RSS HTTP 503; no API fallback, YOUTUBE_API_KEY is not set'],
    ['test-key', () => refused.clone(), 'RSS HTTP 503; API HTTP 403 quotaExceeded'],
    ['test-key', () => { throw Error('bad header test-key') }, 'RSS HTTP 503; API bad header ***'],
    ['test-key', dataApi(id, [['abcdefghijk', '【新衣装】', { owner: 'UCother' }]]), 'RSS HTTP 503; API Unexpected video owner'],
  ]) {
    const request = async (url, options) => url.startsWith('https://www.googleapis.com/') ?
      answer(url, options) : new Response('', { status: 503 })
    const report = await run(['--auto-apply'], { dir, request, apiKey })
    assert.equal(report.failures[0].reason, reason)
    assert.equal(report.channel_sources[0].source, 'failed')
    assert.equal(exitCode(report), 1)
    assert.deepEqual(readFileSync(file), bytes)
    assert(!readFileSync(join(dir, 'logs/sync-report.json'), 'utf8').includes('test-key'))
  }
})

test('errors other than 429 and 503 never spend API quota', async t => {
  const { dir } = fixture(t)
  const request = async url => {
    assert(url.startsWith('https://www.youtube.com/feeds/'))
    return new Response('', { status: 404 })
  }
  const report = await run(['--auto-apply'], { dir, request, apiKey: 'test-key' })
  assert.deepEqual([report.failures[0].reason, report.retries], ['HTTP 404', 0])
})

test('feeds run at most two at a time, spaced out, with growing retry waits', async t => {
  const { dir } = fixture(t)
  const ids = [...'abcdef'].map(x => 'UC' + x.repeat(22))
  save(dir, 'vspo_channels', ids.map(id => ({ member_id: 'met', youtube_channel_id: id })))
  let active = 0, peak = 0
  const starts = []
  const request = async () => {
    starts.push(performance.now())
    peak = Math.max(peak, ++active)
    await new Promise(resolve => setTimeout(resolve, 70))
    active--
    return new Response('<feed/>')
  }
  const report = await run(['--auto-apply'], { dir, request, pacing: { interval: 30, backoff: 0 } })
  assert.equal(report.rss, 6)
  assert.equal(peak, 2)
  // Timers may fire a few milliseconds early.
  for (let i = 1; i < starts.length; i++) assert(starts[i] - starts[i - 1] >= 20, 'gap ' + i)

  save(dir, 'vspo_channels', [{ member_id: 'met', youtube_channel_id: ids[0] }])
  const tries = []
  await run(['--auto-apply'], { dir, pacing: { interval: 0, backoff: 40 }, request: async () => {
    tries.push(performance.now())
    return new Response('', { status: 503 })
  } })
  const waits = tries.slice(1).map((time, i) => time - tries[i])
  assert.equal(waits.length, 3)
  waits.forEach((wait, i) => assert(wait >= 40 * 2 ** i - 5, 'wait ' + i))
})
