import type { WhiteboardScene } from './scene.js'

const visibleElements = (scene: WhiteboardScene) =>
  scene.elements.filter((element) => !element.isDeleted)

const exportOptions = (
  scene: WhiteboardScene,
  maxWidthOrHeight?: number,
  exportScale = 1
) => ({
  elements: visibleElements(scene),
  appState: {
    exportBackground: false,
    viewBackgroundColor: 'transparent',
    exportWithDarkMode: false,
    exportScale,
    exportPadding: 24,
  },
  files: scene.files,
  maxWidthOrHeight,
})

/** Excalidraw 只在真正导出时加载，首屏不承担画板内核。 */
export const exportSceneToBlob = async (
  scene: WhiteboardScene,
  maxWidthOrHeight = 2400
): Promise<Blob | null> => {
  if (visibleElements(scene).length === 0) {
    return null
  }
  const { exportToBlob } = await import('@excalidraw/excalidraw')
  return exportToBlob({
    ...exportOptions(scene, maxWidthOrHeight, 3),
    mimeType: 'image/png',
  })
}

export const exportSceneToDataUrl = async (
  scene: WhiteboardScene,
  maxWidthOrHeight = 360
): Promise<string> => {
  if (visibleElements(scene).length === 0) {
    return ''
  }
  const { exportToCanvas } = await import('@excalidraw/excalidraw')
  const canvas = await exportToCanvas(exportOptions(scene, maxWidthOrHeight))
  return canvas.toDataURL('image/png')
}
