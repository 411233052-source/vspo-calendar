import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'

type ModalProps = {
  isOpen: boolean
  onClose: () => void
  label: string
  children: ReactNode
}

function ModalSurface({ onClose, label, children }: Omit<ModalProps, 'isOpen'>) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    // Native modal dialogs make the background inert and contain keyboard focus.
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <motion.dialog
      ref={dialogRef}
      aria-label={label}
      aria-modal="true"
      className="fixed inset-0 m-0 h-[100dvh] max-h-none w-screen max-w-none overflow-hidden border-0 bg-transparent p-0 text-white backdrop:bg-black/60 backdrop:backdrop-blur-md"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      {children}
    </motion.dialog>
  )
}

/** Keep the shell mounted through exit; close() restores the opener's focus. */
export function Modal({ isOpen, ...props }: ModalProps) {
  return createPortal(
    <AnimatePresence>{isOpen && <ModalSurface {...props} />}</AnimatePresence>,
    document.body,
  )
}
