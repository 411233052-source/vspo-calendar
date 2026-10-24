import { useCallback, useEffect, useRef, useState } from 'react'
import {
  createQuizQuestion, loadQuizRecord, saveQuizRecord,
  type QuizDataRow, type QuizRecord,
} from '../utils/quizGame'
import type { VspoMember } from '../utils/dateUtils'

export const GAME_TIME_SECONDS = 60
const AUTO_ADVANCE_MS = 1500

type QuizSession = {
  gameState: 'idle' | 'playing' | 'finished'
  timeLeft: number
  score: number
  combo: number
  maxCombo: number
  record: QuizRecord
  questionError: boolean
  currentQuestion: QuizDataRow | null
  options: VspoMember[]
  selectedOption: string | null
  questionCount: number
  isNewRecord: boolean
}

function idleSession(): QuizSession {
  return {
    gameState: 'idle', timeLeft: GAME_TIME_SECONDS, score: 0, combo: 0, maxCombo: 0,
    record: loadQuizRecord(), questionError: false, currentQuestion: null,
    options: [], selectedOption: null, questionCount: 0, isNewRecord: false,
  }
}

/** A keyed QuizModal owns one session; a new opening mounts a fresh session. */
export function useQuizGame(isOpen: boolean) {
  const [session, setSession] = useState(idleSession)
  // One synchronous session snapshot prevents double input before React commits.
  const current = useRef(session)
  const runtime = useRef({ active: isOpen, deadline: 0, timer: null as number | null, next: null as number | null })

  const publish = useCallback((next: QuizSession) => {
    current.current = next
    setSession(next)
  }, [])

  const clearTimers = useCallback(() => {
    if (runtime.current.timer !== null) window.clearInterval(runtime.current.timer)
    if (runtime.current.next !== null) window.clearTimeout(runtime.current.next)
    runtime.current.timer = null
    runtime.current.next = null
  }, [])

  const finish = useCallback(() => {
    const state = current.current
    if (state.gameState !== 'playing') return
    clearTimers()
    const previous = loadQuizRecord()
    publish({
      ...state, gameState: 'finished',
      timeLeft: Math.max(0, Math.ceil((runtime.current.deadline - performance.now()) / 1000)),
      record: saveQuizRecord(state.score, state.maxCombo),
      isNewRecord: state.score > previous.highScore,
    })
  }, [clearTimers, publish])

  const startGame = useCallback(() => {
    if (!runtime.current.active || current.current.gameState !== 'idle') return
    const question = createQuizQuestion()
    if (!question) {
      publish({ ...current.current, questionError: true })
      return
    }
    clearTimers()
    runtime.current.deadline = performance.now() + GAME_TIME_SECONDS * 1000
    publish({
      ...idleSession(), gameState: 'playing', currentQuestion: question.row,
      options: question.options, questionCount: 1,
    })
    runtime.current.timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((runtime.current.deadline - performance.now()) / 1000))
      if (remaining === 0) finish()
      else if (remaining !== current.current.timeLeft) publish({ ...current.current, timeLeft: remaining })
    }, 250)
  }, [clearTimers, finish, publish])

  const handlePickMember = useCallback((memberId: string) => {
    const state = current.current
    if (!runtime.current.active || state.gameState !== 'playing' ||
      !state.currentQuestion || state.selectedOption !== null) return
    if (performance.now() >= runtime.current.deadline) { finish(); return }
    if (!state.options.some((member) => member.id === memberId)) return
    const correct = memberId === state.currentQuestion.correct_member_id
    const combo = correct ? state.combo + 1 : 0
    publish({
      ...state, selectedOption: memberId, combo,
      score: state.score + (correct ? 10 + state.combo * 2 : 0),
      maxCombo: Math.max(state.maxCombo, combo),
    })
    runtime.current.next = window.setTimeout(() => {
      runtime.current.next = null
      if (!runtime.current.active || current.current.gameState !== 'playing') return
      if (performance.now() >= runtime.current.deadline) { finish(); return }
      const question = createQuizQuestion()
      if (!question) { publish({ ...current.current, questionError: true }); finish(); return }
      publish({
        ...current.current, currentQuestion: question.row, options: question.options,
        selectedOption: null, questionCount: current.current.questionCount + 1,
      })
    }, AUTO_ADVANCE_MS)
  }, [finish, publish])

  const stop = useCallback(() => {
    if (!runtime.current.active) return false
    runtime.current.active = false
    clearTimers()
    const state = current.current
    if (state.gameState === 'playing') saveQuizRecord(state.score, state.maxCombo)
    return true
  }, [clearTimers])

  const resetGame = useCallback(() => {
    clearTimers()
    publish(idleSession())
  }, [clearTimers, publish])

  useEffect(() => {
    runtime.current.active = isOpen
    return () => { stop() }
  }, [isOpen, stop])

  return { ...session, isAnswered: session.selectedOption !== null, startGame, handlePickMember, resetGame, stop }
}
