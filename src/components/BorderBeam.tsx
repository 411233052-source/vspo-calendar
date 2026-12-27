import type { CSSProperties } from 'react'

type BorderBeamProps = {
  color: string
  /** false 時只留靜態柔光邊框（VFX 關閉）；系統「減少動態效果」由 CSS 處理 */
  animated?: boolean
}

/** 沿著父層圓角邊框流動的低亮度微光；父層需為 relative 並設定圓角。 */
export function BorderBeam({ color, animated = true }: BorderBeamProps) {
  return (
    <span
      className={`border-beam ${animated ? '' : 'border-beam-static'}`}
      style={{ '--beam-color': color } as CSSProperties}
      aria-hidden
    />
  )
}
