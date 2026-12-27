/** 系統是否要求減少動態效果；每次呼叫都重新讀取，使用中途變更也會生效 */
export function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

/** 程式觸發的捲動不受 CSS 限制，需自行配合減少動態效果 */
export function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'auto' : 'smooth'
}
