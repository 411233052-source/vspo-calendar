import quizDataRaw from '../data/quizData.json'
import { members, type VspoMember } from './dateUtils'

export type QuizDataRow = (typeof quizDataRaw)[number]
export type QuizRecord = {
  maxCombo: number
  highScore: number
  lastScore: number
  lastMaxCombo: number
}

const QUIZ_STORAGE_KEY = 'vspo_quiz_record'

export function loadQuizRecord(): QuizRecord {
  const empty: QuizRecord = {
    maxCombo: 0, highScore: 0, lastScore: 0, lastMaxCombo: 0,
  }
  try {
    const value: unknown = JSON.parse(localStorage.getItem(QUIZ_STORAGE_KEY) ?? 'null')
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return empty
    const row = value as Record<string, unknown>
    const readNumber = (key: keyof QuizRecord): number => {
      const n = row[key]
      return typeof n === 'number' && Number.isFinite(n) && n >= 0
        ? Math.floor(n)
        : 0
    }
    return {
      maxCombo: readNumber('maxCombo'),
      highScore: readNumber('highScore'),
      lastScore: readNumber('lastScore'),
      lastMaxCombo: readNumber('lastMaxCombo'),
    }
  } catch {
    return empty
  }
}

export function saveQuizRecord(score: number, maxCombo: number): QuizRecord {
  const current = loadQuizRecord()
  const record: QuizRecord = {
    maxCombo: Math.max(current.maxCombo, maxCombo),
    highScore: Math.max(current.highScore, score),
    lastScore: score,
    lastMaxCombo: maxCombo,
  }
  try {
    localStorage.setItem(QUIZ_STORAGE_KEY, JSON.stringify(record))
  } catch {
    // Keep this session's result visible even if browser storage is unavailable.
  }
  return record
}

function shuffleArray<T>(array: T[], random: () => number): T[] {
  const result = [...array]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j]!, result[i]!]
  }
  return result
}

/** Return null instead of starting a game with an incomplete question. */
export function createQuizQuestion(random = Math.random): {
  row: QuizDataRow
  options: VspoMember[]
} | null {
  if (members.length < 4 || quizDataRaw.length === 0) return null
  // Try each row at most once so invalid references cannot trap question generation.
  for (const row of shuffleArray(quizDataRaw, random)) {
    const correct = members.find((m) => m.id === row.correct_member_id)
    if (!correct) continue
    const wrongPool = members.filter((m) =>
      m.id !== correct.id &&
      (row.question_type !== 'unit' || m.generation !== correct.generation),
    )
    if (wrongPool.length < 3) continue
    const wrongOptions = shuffleArray(wrongPool, random).slice(0, 3)
    return { row, options: shuffleArray([correct, ...wrongOptions], random) }
  }
  return null
}
