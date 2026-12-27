import type { CSSProperties } from 'react'
import { motion } from 'framer-motion'
import { Modal } from './Modal'
import { members as quizMembers } from '../utils/dateUtils'
import { useQuizGame, GAME_TIME_SECONDS } from '../hooks/useQuizGame'
import type { UiLang } from '../utils/i18n'
import { interpolate, t } from '../utils/i18n'

type QuizModalProps = {
  isOpen: boolean
  onClose: () => void
  uiLang: UiLang
}

function normalizeImageUrl(url: string): string {
  return url.trim().replace(/^http:\/\//i, 'https://')
}

function questionTypeBadge(type: string): string {
  switch (type) {
    case 'quote':
      return 'Quote'
    case 'silhouette':
      return 'Blur'
    case 'fan_mark':
      return 'Fan mark'
    case 'unit':
      return 'Unit'
    default:
      return 'Trivia'
  }
}

function correctAnswerGlowStyle(color: string): CSSProperties {
  const c = color.trim()
  const isVeryDark = /^#?0{3,6}$/i.test(c.replace('#', '')) || c === '#000000'
  const glow = isVeryDark ? 'rgba(34,211,238,0.65)' : `${c}99`
  return {
    borderColor: c,
    boxShadow: `0 0 0 2px ${c}, 0 0 20px ${glow}, 0 0 40px ${glow}`,
  }
}

export function QuizModal({ isOpen, onClose, uiLang }: QuizModalProps) {
  const tr = (key: string) => t(uiLang, key)
  const game = useQuizGame(isOpen)
  const {
    gameState, timeLeft, score, combo, maxCombo, record, questionError,
    currentQuestion, options, selectedOption, isAnswered, questionCount,
    isNewRecord, startGame, handlePickMember, resetGame,
  } = game
  const handleClose = () => { if (game.stop()) onClose() }

  const silhouetteMember =
    currentQuestion?.question_type === 'silhouette'
      ? quizMembers.find((m) => m.id === currentQuestion.correct_member_id) ??
      null
      : null

  return (
    <Modal isOpen={isOpen} onClose={handleClose} label={tr('quiz.title')}>
      <div className="pointer-events-none fixed inset-0 z-[100] flex items-center justify-center p-4">
        <motion.div
          className="pointer-events-auto flex max-h-[85vh] w-11/12 max-w-4xl flex-col overflow-hidden rounded-xl bg-slate-800 text-white shadow-2xl transform transition-all duration-300"
          onClick={(e) => e.stopPropagation()}
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
        >
          <div className="sticky top-0 z-20 flex shrink-0 items-center justify-between rounded-t-xl border-b border-slate-700/50 bg-slate-800/95 px-6 py-4 backdrop-blur-sm">
            <h2 className="text-2xl font-bold">{tr('quiz.title')}</h2>
            <button
              type="button"
              onClick={handleClose}
              className="relative z-30 -mr-2 p-2 text-white/70 transition-transform transition-colors hover:text-white active:scale-95 disabled:opacity-50"
              aria-label={tr('quiz.close')}
            >
              <svg
                className="h-6 w-6"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
            {gameState === 'idle' && (
              <div className="flex min-h-[400px] flex-col items-center justify-center gap-8">
                <div className="text-center">
                  <h3 className="mb-4 text-3xl font-bold">
                    {tr('quiz.titleIdle')}
                  </h3>
                  <p className="mb-8 text-white/70">
                    {interpolate(tr('quiz.desc'), {
                      seconds: GAME_TIME_SECONDS,
                    })}
                  </p>
                </div>

                <div className="grid w-full max-w-md grid-cols-2 gap-6">
                  <div className="rounded-lg bg-slate-700/50 p-4 text-center">
                    <div className="mb-2 text-sm text-white/60">
                      {tr('quiz.highScore')}
                    </div>
                    <div className="text-3xl font-bold text-yellow-400">
                      {record.highScore}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-700/50 p-4 text-center">
                    <div className="mb-2 text-sm text-white/60">
                      {tr('quiz.lastScore')}
                    </div>
                    <div className="text-3xl font-bold text-blue-400">
                      {record.lastScore}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-700/50 p-4 text-center">
                    <div className="mb-2 text-sm text-white/60">
                      {tr('quiz.maxComboLabel')}
                    </div>
                    <div className="text-3xl font-bold text-purple-400">
                      {record.maxCombo}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-700/50 p-4 text-center">
                    <div className="mb-2 text-sm text-white/60">
                      {tr('quiz.lastMaxCombo')}
                    </div>
                    <div className="text-3xl font-bold text-green-400">
                      {record.lastMaxCombo}
                    </div>
                  </div>
                </div>

                {questionError && <p role="alert" className="text-sm text-red-300">{tr('quiz.unavailable')}</p>}
                <button
                  type="button"
                  onClick={startGame}
                  className="rounded-lg bg-blue-600 px-8 py-4 text-lg font-semibold text-white shadow-lg transition-all duration-200 hover:bg-blue-700 hover:shadow-xl active:scale-95"
                >
                  {tr('quiz.start')}
                </button>
              </div>
            )}

            {gameState === 'playing' && currentQuestion && (
              <div className="flex flex-col gap-4 sm:gap-6">
                <div className="flex items-start justify-between gap-4 sm:items-center">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 sm:gap-6">
                    <div>
                      <div className="text-sm text-white/60">
                        {tr('quiz.score')}
                      </div>
                      <div className="text-2xl font-bold">{score}</div>
                    </div>
                    <div>
                      <div className="text-sm text-white/60">
                        {tr('quiz.combo')}
                      </div>
                      <div className="text-2xl font-bold text-yellow-400">
                        {combo}
                      </div>
                    </div>
                    <div>
                      <div className="text-sm text-white/60">
                        {tr('quiz.maxComboPlay')}
                      </div>
                      <div className="text-2xl font-bold text-purple-400">
                        {maxCombo}
                      </div>
                    </div>
                    <div>
                      <div className="text-sm text-white/60">
                        {interpolate(tr('quiz.progress'), { n: questionCount })}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-sm text-white/60">
                      {tr('quiz.timeLeft')}
                    </div>
                    <div
                      className={`text-3xl font-bold tabular-nums ${timeLeft <= 10 ? 'animate-pulse text-red-400' : ''
                        }`}
                    >
                      {String(Math.floor(timeLeft / 60)).padStart(2, '0')}:
                      {String(timeLeft % 60).padStart(2, '0')}
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-indigo-500/40 bg-gradient-to-br from-slate-700/80 via-slate-800/90 to-indigo-950/50 p-4 sm:p-6 shadow-[0_0_40px_rgba(99,102,241,0.12)]">
                  <div className="mb-1 text-center text-[10px] font-bold uppercase tracking-[0.35em] text-indigo-300/80">
                    {questionTypeBadge(currentQuestion.question_type)}
                  </div>
                  <p className="text-center text-lg font-semibold leading-relaxed text-white/95 md:text-xl">
                    {currentQuestion.question}
                  </p>
                  {silhouetteMember ? (
                    <div className="mt-5 flex justify-center">
                      <div className="h-32 w-32 overflow-hidden rounded-full">
                        <img
                          src={normalizeImageUrl(silhouetteMember.image_url)}
                          alt=""
                          className="h-full w-full scale-110 object-cover blur-xl select-none pointer-events-none"
                          referrerPolicy="no-referrer"
                          draggable={false}
                        />
                      </div>
                    </div>
                  ) : null}
                </div>

                <div
                  className={`grid grid-cols-2 gap-3 sm:gap-4 ${isAnswered ? 'pointer-events-none' : ''
                    }`}
                >
                  {options.map((m) => {
                    const isSelected = selectedOption === m.id
                    const isCorrectId = m.id === currentQuestion.correct_member_id
                    const showCorrectHighlight = isAnswered && isCorrectId
                    const showWrongDim =
                      isAnswered && isSelected && !isCorrectId

                    return (
                      <button
                        key={m.id}
                        type="button"
                        disabled={isAnswered}
                        onClick={() => handlePickMember(m.id)}
                        className={`flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-slate-600/50 bg-slate-700/40 p-3 sm:flex-row sm:gap-3 sm:p-4 transition-all duration-200 hover:border-slate-500 hover:bg-slate-700/70 active:scale-95 ${showWrongDim ? 'opacity-50' : ''
                          } ${showCorrectHighlight ? 'opacity-100' : ''}`}
                        style={
                          showCorrectHighlight
                            ? correctAnswerGlowStyle(m.color)
                            : undefined
                        }
                      >
                        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-full border border-white/10 bg-slate-800 shadow-lg ring-2 ring-black/20">
                          <img
                            src={normalizeImageUrl(m.image_url)}
                            alt=""
                            className="h-full w-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        </div>
                        <span className="text-center text-sm font-bold text-white/95">
                          {m.name_jp}
                        </span>
                      </button>
                    )
                  })}
                </div>

                {isAnswered && currentQuestion ? (
                  <div className="rounded-xl border border-cyan-500/25 bg-slate-900/60 p-4">
                    <p className="text-sm leading-relaxed text-white/85">
                      {currentQuestion.explanation}
                    </p>
                  </div>
                ) : null}
              </div>
            )}

            {gameState === 'finished' && (
              <div className="flex min-h-[400px] flex-col items-center justify-center gap-8">
                <div className="text-center">
                  <h3 className="mb-4 text-3xl font-bold">
                    {tr('quiz.gameOver')}
                  </h3>
                  <div className="space-y-4">
                    <div>
                      <div className="mb-1 text-sm text-white/60">
                        {tr('quiz.finalScore')}
                      </div>
                      <div className="text-4xl font-bold text-yellow-400">
                        {score}
                      </div>
                    </div>
                    <div>
                      <div className="mb-1 text-sm text-white/60">
                        {tr('quiz.maxComboPlay')}
                      </div>
                      <div className="text-3xl font-bold text-purple-400">
                        {maxCombo}
                      </div>
                    </div>
                    {isNewRecord ? (
                      <div className="animate-pulse font-semibold text-green-400">
                        {tr('quiz.newRecord')}
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="flex gap-4">
                  <button
                    type="button"
                    onClick={resetGame}
                    className="rounded-lg bg-blue-600 px-6 py-3 font-semibold text-white transition-all duration-200 hover:bg-blue-700 active:scale-95"
                  >
                    {tr('quiz.again')}
                  </button>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="rounded-lg bg-slate-600 px-6 py-3 font-semibold text-white transition-all duration-200 hover:bg-slate-700 active:scale-95"
                  >
                    {tr('quiz.close')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </Modal>
  )
}
