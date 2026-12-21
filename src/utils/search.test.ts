import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  matchSearchEntries,
  stripMarkdownForSearch,
  type SearchEntry
} from './search.ts'

await test('stripMarkdownForSearch: mermaid는 빼고 본문·코드 키워드는 남긴다', () => {
  const md = [
    '## 해결 방법',
    '```mermaid',
    'flowchart LR',
    '  A --> B',
    '```',
    '`@DynamicUpdate`로 [PR #42](https://example.com) 문제를 고쳤습니다.'
  ].join('\n')
  const plain = stripMarkdownForSearch(md)
  assert.ok(!plain.includes('flowchart'))
  assert.ok(plain.includes('@DynamicUpdate'))
  assert.ok(plain.includes('PR #42'))
  assert.ok(!plain.includes('https://example.com'))
})

await test('matchSearchEntries: 제목·태그 일치를 본문 일치보다 앞에 둔다', () => {
  const entries: SearchEntry[] = [
    {
      kind: 'post',
      title: '다른 글',
      description: '설명',
      tags: ['backend'],
      body: '여기 본문에 Lua 스크립트가 나온다',
      url: '/posts/a/'
    },
    {
      kind: 'post',
      title: 'Lua 스크립트 정리',
      description: '설명',
      tags: ['redis'],
      body: '내용',
      url: '/posts/b/'
    }
  ]
  const results = matchSearchEntries(entries, 'lua')
  assert.deepEqual(
    results.map(item => item.url),
    ['/posts/b/', '/posts/a/']
  )
})
