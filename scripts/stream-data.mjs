import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const dataDir = fileURLToPath(new URL('../src/data/', import.meta.url))

export function canonical(raw) {
  const id = raw.trim().toLowerCase()
  return id === 'meto' ? 'met' : id === 'yuhi' ? 'yuuhi' : id
}

export function key(row) {
  return [canonical(row.member_id), row.type, row.video_id].join(':')
}

export function read(dir, name) {
  let rows
  try {
    rows = JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'))
  } catch (error) {
    if (name === 'pending_streams' && error.code === 'ENOENT') return []
    throw error
  }
  if (!Array.isArray(rows)) throw Error('Expected array in ' + name)
  return rows
}

export function save(dir, name, rows) {
  const path = join(dir, name + '.json')
  const tmp = path + '.' + process.pid + '.tmp'
  writeFileSync(tmp, JSON.stringify(rows, null, 2) + '\n')
  renameSync(tmp, path)
}

export function validDay(day) {
  return /^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(Date.parse(day))
    && new Date(day).toISOString().slice(0, 10) === day
}
