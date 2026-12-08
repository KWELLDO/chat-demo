import { create } from 'zustand'

type SearchDialogState = {
  open: boolean
  openSearch: () => void
  closeSearch: () => void
}

/** 全局搜索弹窗的开合；侧边栏按钮与 Ctrl/Cmd+K 都走这里 */
export const useSearchDialog = create<SearchDialogState>((set) => ({
  open: false,
  openSearch: () => set({ open: true }),
  closeSearch: () => set({ open: false }),
}))
