import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { BinaryFiles } from '@excalidraw/excalidraw/types'

export type WhiteboardScene = {
  elements: readonly ExcalidrawElement[]
  files: BinaryFiles
}

export type WhiteboardExportFormat = 'image' | 'mermaid' | 'both'

export type SemanticNodeKind = 'rectangle' | 'ellipse' | 'diamond' | 'text'

export type SemanticNode = {
  id: string
  sourceId: string
  kind: SemanticNodeKind
  label: string
}

export type SemanticEdge = {
  from: string
  to: string
  label: string
}

export type WhiteboardSemanticGraph = {
  nodes: SemanticNode[]
  edges: SemanticEdge[]
}

export type WhiteboardSceneStats = {
  shapes: number
  labels: number
  edges: number
  freehand: number
  unboundArrows: number
}

const SHAPE_KINDS = new Set<ExcalidrawElement['type']>(['rectangle', 'ellipse', 'diamond'])

const visibleElements = (scene: WhiteboardScene) =>
  scene.elements.filter((element) => !element.isDeleted)

const normalizedText = (value: string) => value.replace(/\r\n?/g, '\n').trim()

/**
 * 只把可结构化的图元抽成图：
 * - 矩形 / 椭圆 / 菱形是节点；
 * - 绑定到节点的文本是节点标签，未绑定的文本自身是节点；
 * - 两端都绑定到节点的箭头才是连线；
 * - 手绘和未绑定箭头只保留在图片里。
 */
export const extractSemanticGraph = (scene: WhiteboardScene): WhiteboardSemanticGraph => {
  const elements = visibleElements(scene)
  const labelsByContainer = new Map<string, string[]>()

  for (const element of elements) {
    if (element.type !== 'text' || !element.containerId) {
      continue
    }
    const text = normalizedText(element.text)
    if (!text) {
      continue
    }
    const labels = labelsByContainer.get(element.containerId)
    if (labels) {
      labels.push(text)
    } else {
      labelsByContainer.set(element.containerId, [text])
    }
  }

  const nodes: SemanticNode[] = []
  let nodeIndex = 0
  for (const element of elements) {
    if (SHAPE_KINDS.has(element.type)) {
      nodeIndex += 1
      nodes.push({
        id: `n${nodeIndex}`,
        sourceId: element.id,
        kind: element.type as Exclude<SemanticNodeKind, 'text'>,
        label: labelsByContainer.get(element.id)?.join(' / ') ?? '',
      })
      continue
    }
    if (element.type === 'text' && !element.containerId) {
      const label = normalizedText(element.text)
      if (label) {
        nodeIndex += 1
        nodes.push({
          id: `n${nodeIndex}`,
          sourceId: element.id,
          kind: 'text',
          label,
        })
      }
    }
  }

  const nodeBySourceId = new Map(nodes.map((node) => [node.sourceId, node]))
  const edges: SemanticEdge[] = []
  const seen = new Set<string>()
  for (const element of elements) {
    if (element.type !== 'arrow') {
      continue
    }
    const from = element.startBinding && nodeBySourceId.get(element.startBinding.elementId)
    const to = element.endBinding && nodeBySourceId.get(element.endBinding.elementId)
    if (!from || !to || from.id === to.id) {
      continue
    }
    const key = `${from.id}->${to.id}`
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    edges.push({
      from: from.id,
      to: to.id,
      label: labelsByContainer.get(element.id)?.join(' / ') ?? '',
    })
  }

  return {
    nodes,
    edges,
  }
}

export const getSceneStats = (scene: WhiteboardScene): WhiteboardSceneStats => {
  const elements = visibleElements(scene)
  const shapes = elements.filter((element) => SHAPE_KINDS.has(element.type)).length
  const elementsById = new Map(elements.map((element) => [element.id, element]))
  const labels = elements.filter(
    (element) =>
      element.type === 'text' &&
      normalizedText(element.text) &&
      (!element.containerId ||
        SHAPE_KINDS.has(elementsById.get(element.containerId)?.type ?? 'text'))
  ).length
  const arrows = elements.filter((element) => element.type === 'arrow')
  const boundEdges = extractSemanticGraph(scene).edges.length
  return {
    shapes,
    labels,
    edges: boundEdges,
    freehand: elements.filter((element) => element.type === 'freedraw').length,
    unboundArrows: Math.max(0, arrows.length - boundEdges),
  }
}

export const hasSceneContent = (scene: WhiteboardScene) =>
  scene.elements.some((element) => !element.isDeleted)

export const hasSemanticNodes = (scene: WhiteboardScene) =>
  extractSemanticGraph(scene).nodes.length > 0

export const hasBoundEdges = (scene: WhiteboardScene) =>
  extractSemanticGraph(scene).edges.length > 0

export const isEmptyScene = (scene: WhiteboardScene) => !hasSceneContent(scene)

export const sceneSignature = (scene: WhiteboardScene) =>
  scene.elements
    .map(
      (element) =>
        `${element.id}:${element.version}:${element.versionNonce}:${element.isDeleted ? 1 : 0}`
    )
    .join('|') +
  `#${Object.keys(scene.files).sort().join(',')}`
