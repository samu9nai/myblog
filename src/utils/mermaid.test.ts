import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderStaticMermaid } from './mermaid.ts'

await test('renderStaticMermaid: 테마 변수를 상속하고 외부 폰트 import를 제거한다', () => {
  const svg = renderStaticMermaid('flowchart LR\n  A[요청] --> B[응답]')
  assert.ok(svg.startsWith('<svg '))
  assert.ok(!svg.includes('fonts.googleapis.com'))
  assert.ok(!/<svg\b[^>]*\sstyle=/.test(svg))
  assert.ok(svg.includes('font-family: inherit;'))
})
