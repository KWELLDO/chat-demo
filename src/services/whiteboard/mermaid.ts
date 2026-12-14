import { extractSemanticGraph, type WhiteboardScene } from './scene.js'

const escapeLabel = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r?\n/g, '<br/>')

const nodeMarkup = (
  id: string,
  kind: 'rectangle' | 'ellipse' | 'diamond' | 'text',
  label: string
) => {
  if (kind === 'diamond') {
    return `  ${id}{"${label}"}`
  }
  if (kind === 'ellipse') {
    return `  ${id}(["${label}"])`
  }
  return `  ${id}["${label}"]`
}

/** 纯函数：结构化图元 → Mermaid flowchart；手绘不会进入结果。 */
export const sceneToMermaid = (scene: WhiteboardScene) => {
  const graph = extractSemanticGraph(scene)
  const lines = ['flowchart LR']
  if (graph.nodes.length === 0) {
    lines.push('  %% 画板中没有可导出的语义图元')
    return lines.join('\n')
  }
  graph.nodes.forEach((node, index) => {
    const fallback = node.kind === 'text' ? `Label ${index + 1}` : `Node ${index + 1}`
    lines.push(nodeMarkup(node.id, node.kind, escapeLabel(node.label || fallback)))
  })
  graph.edges.forEach((edge) => {
    const label = edge.label ? `|"${escapeLabel(edge.label)}"|` : ''
    lines.push(`  ${edge.from} -->${label} ${edge.to}`)
  })
  return lines.join('\n')
}

export const mermaidCodeBlock = (source: string) => {
  const code = source.trim()
  return code ? `\`\`\`mermaid\n${code}\n\`\`\`` : ''
}
