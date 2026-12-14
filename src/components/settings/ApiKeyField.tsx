import { IconEditOutline16 } from '../base/icons.js'
import { useSettings } from '../../services/settings.js'
import { useIsMobile } from '../../app/viewport.js'
import { IconButton } from '../base/IconButton.js'
import { useSkin } from '../base/useSkin.js'
import {
  setApiKeyEditing,
  useApiKeyEditing,
  useApiKeyForm,
} from './useApiKeyForm.js'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import { InfoTip } from './SettingCell.js'
import official from './Settings.module.css'
import obsidian from './Settings.ob.module.css'

/** API Key 的展示状态；输入内容由 `useApiKeyForm` 的 store 单独维护 */
export const useApiKeyEditor = () => {
  const apiKey = useSettings((state) => state.apiKey)
  const editing = useApiKeyEditing()
  return { apiKey, editing, setEditing: setApiKeyEditing, showInput: !apiKey || editing }
}

export type ApiKeyEditor = ReturnType<typeof useApiKeyEditor>

/** API Key：保存后只显示掩码，点编辑按钮才能重新输入 */
export const ApiKeyField = ({
  editor,
  labelKey,
  tip,
}: {
  editor: ApiKeyEditor
  labelKey?: TranslationKey
  tip?: string
}) => {
  const t = useTranslate()
  const styles = useSkin(official, obsidian)
  const isMobile = useIsMobile()
  const form = useApiKeyForm()
  const { apiKey, editing, setEditing, showInput } = editor

  return (
    <div className={styles.cell}>
      <div className={styles.apiKey}>
        <div className={styles.label}>
          {t(labelKey ?? 'apiKeyStart')}
          {tip ? <InfoTip text={tip} /> : null}
        </div>
        {apiKey && !editing ? (
          <div className={styles.apiKeySaved}>
            <span className={styles.apiKeyMask}>{'*'.repeat(apiKey.length)}</span>
            <IconButton
              tone="primary"
              icon={<IconEditOutline16 />}
              tooltip={t('apiKeyEdit')}
              onClick={() => setEditing(true)}
            />
          </div>
        ) : (
          <div className={styles.apiKeyInput}>
            <input
              type="password"
              placeholder={t('apiKeyPlaceholder')}
              autoComplete="off"
              spellCheck={false}
              // 移动端打开设置时不弹键盘，点编辑后才聚焦
              autoFocus={!isMobile || editing}
              value={form.value}
              onChange={(event) => form.setValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  void form.submit()
                }
              }}
              onBlur={() => {
                // 修改时没输入就离开，回到已保存的状态
                if (apiKey && !form.value.trim()) {
                  setEditing(false)
                }
              }}
            />
            {!isMobile && form.value.trim() ? (
              <>
                <span className={styles.divider} />
                <button
                  type="button"
                  className={styles.confirm}
                  disabled={form.verifying}
                  // 保持输入框焦点
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => void form.submit()}
                >
                  {form.verifying ? t('apiKeyVerifying') : t('confirm')}
                </button>
              </>
            ) : null}
          </div>
        )}
        {showInput && form.error ? <div className={styles.error}>{form.error}</div> : null}
      </div>
    </div>
  )
}

/** 移动端：输入 API Key 时在选项下方显示整行「确定」 */
export const ApiKeyConfirm = ({ editor: { showInput } }: { editor: ApiKeyEditor }) => {
  const t = useTranslate()
  const styles = useSkin(official, obsidian)
  const form = useApiKeyForm()
  if (!showInput || !form.value.trim()) {
    return null
  }
  return (
    <button
      type="button"
      className={styles.mobileConfirm}
      disabled={form.verifying}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => void form.submit()}
    >
      {form.verifying ? t('apiKeyVerifying') : t('confirm')}
    </button>
  )
}
