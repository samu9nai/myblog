import assert from 'node:assert/strict'
import { test } from 'node:test'
import { estimateReadingMinutes } from './reading-time.ts'

await test('estimateReadingMinutes: 짧은 글도 최소 1분을 돌려준다', () => {
  assert.equal(estimateReadingMinutes('짧은 문장입니다.'), 1)
})

await test('estimateReadingMinutes: 공백 제외 글자 수와 mermaid 제외를 반영한다', () => {
  const body = '가'.repeat(1200)
  const withMermaid = `${body}\n\`\`\`mermaid\n${'A --> B\n'.repeat(200)}\`\`\``
  assert.equal(estimateReadingMinutes(withMermaid), 3)
})
