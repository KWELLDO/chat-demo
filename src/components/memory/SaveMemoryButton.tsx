import { useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { IconButton } from '../base/IconButton.js'
import { MemoryEditor } from './MemoryEditor.js'

const IconBookmarkOutline16 = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.5}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M5.5 5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v16L12 17l-6.5 4Z" />
    <path d="M9 9.5h6M12 6.5v6" />
  </svg>
)

export const SaveMemoryButton = ({ text }: { text: string }) => {
  const t = useTranslate()
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null)
  return (
    <>
      <IconButton
        icon={<IconBookmarkOutline16 />}
        tooltip={t('memorySaveFromMessage')}
        tooltipPlacement="bottom"
        aria-haspopup="dialog"
        onClick={(event) => setTrigger(event.currentTarget)}
      />
      {trigger ? (
        <MemoryEditor
          message={text}
          onClose={() => {
            setTrigger(null)
            trigger.focus({ preventScroll: true })
          }}
        />
      ) : null}
    </>
  )
}
