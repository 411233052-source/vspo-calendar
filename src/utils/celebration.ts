import confetti from 'canvas-confetti'
import { prefersReducedMotion } from './motion'

const EMIT_MS = 3000
const CANVAS_STYLE =
  'position:fixed;inset:0;width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;pointer-events:none;z-index:2147483647'

/**
 * 視窗使用原生 <dialog>，位於瀏覽器的 top layer，任何 z-index 都蓋不過它。
 * 畫布因此以 popover 進入同一層；重新開啟一次就會移到最上面。
 */
function raise(canvas: HTMLCanvasElement) {
  if (typeof canvas.showPopover !== 'function') return
  if (canvas.matches(':popover-open')) canvas.hidePopover()
  canvas.showPopover()
}

/** 從畫面兩側放三秒彩帶；回傳的函式會停止噴發，已在空中的彩帶自然落下。 */
export function fireCelebration(memberColor: string): () => void {
  if (prefersReducedMotion()) return () => {}

  const canvas = document.createElement('canvas')
  canvas.setAttribute('popover', 'manual')
  canvas.setAttribute('aria-hidden', 'true')
  canvas.style.cssText = CANVAS_STYLE
  document.body.appendChild(canvas)
  raise(canvas)

  const fire = confetti.create(canvas, { resize: true, useWorker: true })
  const colors = ['#ba55d3', '#ff69b4', '#87cefa', memberColor]
  const burst = (angle: number, x: number) =>
    fire({ particleCount: 5, angle, spread: 55, origin: { x, y: 0.7 }, colors })

  const end = Date.now() + EMIT_MS
  let seenDialogs = new Set(document.querySelectorAll('dialog[open]'))
  let frameId = 0
  let emitting = true
  let landed: ReturnType<typeof burst> = null

  const stopEmitting = () => {
    if (!emitting) return
    emitting = false
    void Promise.resolve(landed).then(() => {
      window.cancelAnimationFrame(frameId)
      canvas.remove()
    })
  }

  const frame = () => {
    // 彩帶還在飄時才打開的視窗會蓋住畫布，把畫布再移到最上面
    const dialogs = new Set(document.querySelectorAll('dialog[open]'))
    if ([...dialogs].some((dialog) => !seenDialogs.has(dialog))) raise(canvas)
    seenDialogs = dialogs

    if (emitting) {
      burst(60, 0)
      landed = burst(120, 1)
      if (Date.now() >= end) stopEmitting()
    }
    frameId = window.requestAnimationFrame(frame)
  }
  frame()

  return () => {
    stopEmitting()
    window.cancelAnimationFrame(frameId)
  }
}
