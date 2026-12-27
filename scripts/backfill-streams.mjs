import { japanDay, run } from './sync-streams.mjs'

const since = '2026-05-01'

export async function uploads(id, get) {
  const headers = { 'X-Goog-Api-Key': process.env.YOUTUBE_API_KEY }
  async function list(resource, params) {
    const url = 'https://www.googleapis.com/youtube/v3/' + resource + '?' + new URLSearchParams(params)
    const page = JSON.parse(await get(url, headers))
    if (!Array.isArray(page.items)) throw Error('Missing YouTube items')
    return page
  }
  const channel = await list('channels', { part: 'contentDetails', id })
  const playlistId = channel.items[0]?.contentDetails?.relatedPlaylists?.uploads
  if (!playlistId) throw Error('Missing uploads playlist')
  const videos = []
  const visited = new Set()
  let pageToken = ''
  do {
    if (visited.has(pageToken)) throw Error('Repeated page token')
    visited.add(pageToken)
    const page = await list('playlistItems', {
      part: 'snippet,contentDetails', playlistId, maxResults: 50,
      fields: 'nextPageToken,items(snippet(title,videoOwnerChannelId),contentDetails(videoId,videoPublishedAt))',
      ...(pageToken ? { pageToken } : {}),
    })
    for (const { snippet, contentDetails } of page.items) {
      if (!contentDetails?.videoPublishedAt) continue // unavailable or private
      if (snippet.videoOwnerChannelId !== id) throw Error('Unexpected video owner')
      const date = japanDay(contentDetails.videoPublishedAt)
      if (date >= since) videos.push({ date, title: snippet.title, video_id: contentDetails.videoId })
    }
    pageToken = page.nextPageToken
  } while (pageToken)
  return videos
}

if (import.meta.main) {
  if (!process.env.YOUTUBE_API_KEY) throw Error('Set YOUTUBE_API_KEY in the current shell for metadata backfill')
  console.log(await run(process.argv.slice(2), { source: uploads }))
}
