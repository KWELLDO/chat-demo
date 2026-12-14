import { useSettings } from '../../services/settings.js'

/** 按当前界面风格选择对应的 CSS Module（默认黑曜石） */
export const useSkin = <T,>(official: T, obsidian: T): T =>
  useSettings((s) => s.uiStyle) === 'obsidian' ? obsidian : official
