// 빌드 타임에 mermaid 코드 블록을 정적 SVG로 변환한다.
// 클라이언트 번들에 수 MB짜리 mermaid 런타임을 싣지 않고, 사이트 CSS 토큰으로 다크·라이트·인쇄를 자동 전환한다.
import { renderMermaidSVG } from 'beautiful-mermaid'

export function renderStaticMermaid(source: string) {
  const raw = renderMermaidSVG(source, {
    transparent: true,
    padding: 24
  })
  // 1) <svg> 인라인 style의 --bg/--fg 하드코딩을 제거해 :root 테마 토큰을 그대로 상속한다.
  // 2) 외부 Google Fonts @import를 제거하고 사이트 본문·인쇄 서체를 상속한다.
  return raw
    .replace(/(<svg\b[^>]*?)\s+style="[^"]*"/, '$1')
    .replace(/\s*@import url\([^)]+\);\s*/g, '\n  ')
    .replace(
      /text\s*\{\s*font-family:[^}]+\}/,
      'text { font-family: inherit; }'
    )
}

export const mermaidBlocks = {
  name: 'mermaid-blocks',
  code: (node: { lang?: string | null; value: string }) =>
    node.lang === 'mermaid'
      ? {
          type: 'html' as const,
          value: `<figure class="mermaid-diagram">${renderStaticMermaid(node.value)}</figure>`
        }
      : undefined
}
