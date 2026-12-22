import { validate } from './sync-streams.mjs'
import { canonical, dataDir, key, read, save, validDay } from './stream-data.mjs'

// Review the title and correct the JST event date in pending_streams.json first.
export function review(args, dir = dataDir) {
  const queue = read(dir, 'pending_streams')
  const pending = queue.filter(row => row.status === 'pending')
  if (!args.length || (args.length === 1 && args[0] === '--list')) {
    console.table(pending.map(row => ({
      key: key(row), date: row.date, title: row.title, url: row.source_url,
    })))
    return
  }
  if (args[0] !== '--approve' || args.length < 2) {
    throw Error('Usage: --list or --approve member_id:type:video_id [...]')
  }
  const selected = new Set(args.slice(1))
  const members = new Set(read(dir, 'vspo_members').map(row => row.id))
  const streams = read(dir, 'vspo_streams')
  const seen = new Set(streams.map(key))
  let added = 0
  for (const id of selected) {
    const matches = pending.filter(row => key(row) === id)
    if (matches.length !== 1) throw Error('Missing or ambiguous selection: ' + id)
    const { member_id, type, video_id, title, date } = matches[0]
    if (!members.has(canonical(member_id)) || !validDay(date) ||
      !['birthday', 'anniversary', 'new_outfit', '3d_debut', 'debut'].includes(type) ||
      !/^[\w-]{11}$/.test(video_id) || !title.trim()) throw Error('Invalid candidate: ' + id)
    if (seen.has(id)) continue
    streams.push({ member_id: canonical(member_id), type, date, video_id, title })
    seen.add(id)
    added++
  }
  // Write official data first so retrying after an interruption is safe.
  if (added) {
    streams.sort((a, b) => b.date.localeCompare(a.date) || key(a).localeCompare(key(b), 'en'))
    validate(streams, members)
    save(dir, 'vspo_streams', streams)
  }
  save(dir, 'pending_streams', queue.filter(row => row.status !== 'pending' || !selected.has(key(row))))
  console.log('Approved:', selected.size, 'Added:', added)
}

if (import.meta.main) review(process.argv.slice(2))
