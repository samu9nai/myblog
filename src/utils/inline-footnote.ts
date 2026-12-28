// Markdown 본문에서 `^[각주 내용]` 표기를 접이식 인라인 각주 HTML로 변환한다.
// 각주 안의 코드·링크·강조는 그대로 두고, 여는 `^[`와 닫는 `]` 자리에만 태그를 끼운다.
// 문서에 `^[`가 없으면 파이프라인에 참여하지 않는다.

interface InlineNode {
  type: string
  value?: string
}

type FootnotePart =
  { type: 'text'; value: string } | { type: 'html'; value: string }

interface Mark {
  child: number
  start: number
  end: number
  kind: 'open' | 'close'
}

const openTag = (index: number) =>
  `<span class="inline-footnote"><button type="button" class="inline-footnote-toggle" aria-expanded="false" aria-label="각주 ${index} 펼치기">[${index}]</button><span class="inline-footnote-content" hidden>`
const CLOSE_TAG = '</span></span>'

/**
 * 한 부모의 인라인 자식들에서 짝이 맞는 `^[`와 `]`의 위치를 찾는다.
 * 안쪽 대괄호(`a[0]`)는 깊이를 세어 건너뛰고, 닫히지 않은 `^[`는 무시한다.
 */
export function findFootnoteMarks(children: readonly InlineNode[]): Mark[] {
  const marks: Mark[] = []
  let open: Mark | undefined
  let depth = 0

  children.forEach((node, child) => {
    if (node.type !== 'text' || node.value === undefined) return
    const text = node.value
    for (let i = 0; i < text.length; i++) {
      if (!open) {
        if (!text.startsWith('^[', i)) continue
        open = { child, start: i, end: i + 2, kind: 'open' }
        depth = 1
        i++
      } else if (text[i] === '[') {
        depth++
      } else if (text[i] === ']' && --depth === 0) {
        const isEmpty =
          open.child === child && text.slice(open.end, i).trim() === ''
        if (!isEmpty) {
          marks.push(open, { child, start: i, end: i + 1, kind: 'close' })
        }
        open = undefined
      }
    }
  })
  return marks
}

/** `child`번째 텍스트 노드를 표시 위치에서 잘라 텍스트와 태그 조각으로 바꾼다. */
export function splitAtMarks(
  text: string,
  child: number,
  marks: readonly Mark[],
  nextIndex: () => number
): FootnotePart[] | null {
  const own = marks.filter(mark => mark.child === child)
  if (own.length === 0) return null

  const parts: FootnotePart[] = []
  let last = 0
  for (const { start, end, kind } of own) {
    if (start > last) {
      parts.push({ type: 'text', value: text.slice(last, start) })
    }
    parts.push({
      type: 'html',
      value: kind === 'open' ? openTag(nextIndex()) : CLOSE_TAG
    })
    last = end
  }
  if (last < text.length) parts.push({ type: 'text', value: text.slice(last) })
  return parts
}

interface TextNode {
  type: 'text'
  value: string
}

interface FootnoteContext {
  parent: (node: TextNode) => { children: readonly InlineNode[] }
  indexOf: (node: TextNode) => number | undefined
  replaceNode: (target: TextNode, replacement: FootnotePart[]) => void
}

export const inlineFootnotes = (factoryCtx: { readonly source: string }) => {
  if (!factoryCtx.source.includes('^[')) return null

  let counter = 0
  return {
    name: 'inline-footnotes',
    text: (node: TextNode, ctx: FootnoteContext) => {
      const child = ctx.indexOf(node)
      if (child === undefined) return
      const parts = splitAtMarks(
        node.value,
        child,
        findFootnoteMarks(ctx.parent(node).children),
        () => ++counter
      )
      if (parts) ctx.replaceNode(node, parts)
    }
  }
}
