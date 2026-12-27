/**
 * 流式渲染的安全前缀：找到已完成内容的截止位置。
 * 围栏代码块未闭合时整段回退到围栏之前，避免半个代码块被当成正文；
 * 块级数学公式（$$）未闭合时同理。返回 0 表示当前没有可渲染的已完成内容。
 */
export const completedPrefixEnd = (content: string): number => {
  let end = content.length
  let fenceStart = -1
  let fenceMarker = ''
  let offset = 0
  for (const line of content.split('\n')) {
    const fence = /^ {0,3}(`{3,}|~{3,})/.exec(line)
    if (fenceStart < 0) {
      if (fence) {
        fenceStart = offset
        fenceMarker = fence[1]
      }
    } else if (
      fence &&
      fence[1][0] === fenceMarker[0] &&
      fence[1].length >= fenceMarker.length &&
      /^ {0,3}(`{3,}|~{3,})\s*$/.test(line)
    ) {
      fenceStart = -1
      fenceMarker = ''
    }
    offset += line.length + 1
  }
  if (fenceStart >= 0) {
    end = fenceStart
  }
  const head = content.slice(0, end)
  // 行首 $$ 成对出现；奇数个说明最后一个公式块还没写完
  const dollars = head.match(/^ {0,3}\$\$/gm) ?? []
  if (dollars.length % 2 === 1) {
    const lines = head.split('\n')
    let last = 0
    let offset = 0
    for (const line of lines) {
      if (/^ {0,3}\$\$/.test(line)) {
        last = offset
      }
      offset += line.length + 1
    }
    return completedPrefixEnd(head.slice(0, last))
  }
  return end
}
