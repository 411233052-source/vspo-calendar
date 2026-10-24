import streamsData from '../data/vspo_streams.json'
import { isVspoEventType, type VspoEventType } from './dateUtils'

export type StreamRecord = {
  member_id: string
  type: VspoEventType
  date: string
  video_id: string
  title: string
  live_thumbnail?: string
}

/** Use the canonical IDs from vspo_members.json across every stream consumer. */
export function normalizeMemberId(rawId: string): string {
  const id = rawId.trim().toLowerCase()
  if (id === 'meto') return 'met'
  if (id === 'yuhi') return 'yuuhi'
  return id
}

export const streams: StreamRecord[] = streamsData.map((stream) => {
  if (!isVspoEventType(stream.type)) throw new Error(`Invalid stream type: ${stream.type}`)
  return { ...stream, type: stream.type, member_id: normalizeMemberId(stream.member_id) }
})
