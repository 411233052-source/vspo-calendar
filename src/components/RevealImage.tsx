import { useState, type ComponentPropsWithoutRef } from 'react'

type RevealImageProps = Omit<ComponentPropsWithoutRef<'img'>, 'onLoad'> & {
  wrapperClassName?: string
  /** 縮圖載入前顯示微光底；背景立繪不需要 */
  placeholder?: boolean
}

/**
 * 圖片載入完成後由下往上柔和揭露（純 CSS，無額外依賴）。
 * 更換圖片時請由外層以 key 重新掛載。
 */
export function RevealImage({
  wrapperClassName = '',
  placeholder = false,
  onError,
  alt = '',
  ...imgProps
}: RevealImageProps) {
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading')

  return (
    <div
      className={`${wrapperClassName} ${
        placeholder && status === 'loading' ? 'reveal-placeholder' : ''
      }`}
    >
      <div className="reveal-media absolute inset-0" data-status={status}>
        <img
          {...imgProps}
          alt={alt}
          onLoad={() => setStatus('loaded')}
          onError={(event) => {
            setStatus('error')
            onError?.(event)
          }}
        />
      </div>
    </div>
  )
}
