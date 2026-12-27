import { motion } from 'framer-motion'
import { Modal } from './Modal'
import type { VspoEvent } from '../utils/dateUtils'
import { getJSTWallClockParts } from '../utils/dateUtils'
import { t, type UiLang } from '../utils/i18n'
import { buildEventModalDateLabel, buildEventTitlePair, getEventTypeLabel, getEventVisualMeta } from '../utils/eventVisuals'

export type EventPreview = {
  event: VspoEvent
  video?: { id: string; title: string }
}

type EventActionModalProps = {
  preview: EventPreview | null
  onClose: () => void
  uiLang: UiLang
}

function previewTitle(preview: EventPreview, uiLang: UiLang): string {
  return preview.video?.title ?? buildEventTitlePair(preview.event, uiLang).fullTitle
}

function PreviewContent({ preview, onClose, uiLang }: EventActionModalProps & { preview: EventPreview }) {
  const { event, video } = preview
  const { icon } = getEventVisualMeta(event.type)
  const typeLabel = getEventTypeLabel(event.type, uiLang)
  const safeImageUrl = event.member.image_url.trim().replace(/^http:\/\//i, 'https://')
  const title = previewTitle(preview, uiLang)
  const videoId = video?.id
  const p = getJSTWallClockParts(event.date)
  const dateLabel = video
    ? `${p.year}/${String(p.monthIndex + 1).padStart(2, '0')}/${String(p.day).padStart(2, '0')}`
    : buildEventModalDateLabel(event, uiLang)
  return (
    <div className="pointer-events-none fixed inset-0 z-[121] flex items-center justify-center p-4">
      <motion.div
        className="pointer-events-auto relative w-full max-w-md rounded-2xl border border-white/10 bg-slate-900/95 p-6 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 20, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.98 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-3 top-3 rounded-md p-1.5 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
          aria-label={t(uiLang, 'eventModal.close')}
        >
          ✕
        </button>

        <div className="mb-4 flex items-center gap-3">
          {safeImageUrl ? (
            <img
              src={safeImageUrl}
              alt=""
              className="h-14 w-14 rounded-full object-cover object-center ring-2 ring-white/20"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white/10 text-3xl">
              {icon}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-[0.18em] text-white/50">{typeLabel}</p>
            <p className="text-sm text-cyan-200">{dateLabel}</p>
          </div>
        </div>

        <h3 className="text-center text-lg font-semibold leading-relaxed text-white/95">
          {title}
        </h3>
        {videoId?.trim() && (
          <a
            href={`https://www.youtube.com/watch?v=${encodeURIComponent(videoId.trim())}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-5 block rounded-lg bg-red-600 px-4 py-3 text-center font-semibold text-white hover:bg-red-500"
          >
            {t(uiLang, 'video.watchYouTube')}
          </a>
        )}
      </motion.div>
    </div>
  )
}

export function EventActionModal({ preview, onClose, uiLang }: EventActionModalProps) {
  return (
    <Modal isOpen={preview !== null} onClose={onClose}
      label={preview ? previewTitle(preview, uiLang) : t(uiLang, 'eventModal.title')}>
      {preview && <PreviewContent preview={preview} onClose={onClose} uiLang={uiLang} />}
    </Modal>
  )
}
