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

await test('matchSearchEntries: 한글 조합 중 입력·초성·한영 오타를 찾는다', () => {
  const entries: SearchEntry[] = [
    {
      kind: 'project',
      title: '소때잡',
      description: '동시성 갱신 손실을 잡은 회고 서비스',
      tags: ['redis', 'spring'],
      url: '/projects/jittaejap/'
    }
  ]

  // 조합 중 입력
  assert.equal(
    matchSearchEntries(entries, '소때ㅈ')[0]?.url,
    '/projects/jittaejap/'
  )
  // 초성 검색
  assert.equal(
    matchSearchEntries(entries, 'ㅅㄸㅈ')[0]?.url,
    '/projects/jittaejap/'
  )
  // 한글 자판으로 영문 입력 ('ㄱㄷㅇㅑㄴ' → 'redis')
  assert.equal(
    matchSearchEntries(entries, 'ㄱㄷㅇㅑㄴ')[0]?.url,
    '/projects/jittaejap/'
  )
  // 영문 자판으로 한글 입력 ('ehdtltjd' → '동시성')
  assert.equal(
    matchSearchEntries(entries, 'ehdtltjd')[0]?.url,
    '/projects/jittaejap/'
  )
})

await test('matchSearchEntries: 짧은 2글자 영문은 한글 본문에 오탐하지 않는다', () => {
  const entries: SearchEntry[] = [
    {
      kind: 'post',
      title: '문제 해결',
      description: '설명',
      tags: [],
      body: '이렇게 해결했습니다',
      url: '/posts/a/'
    }
  ]
  // '해'의 두벌식 영타가 'go'지만 2글자 영문 검색에 오탐되면 안 된다.
  assert.deepEqual(matchSearchEntries(entries, 'go'), [])
})

await test('stripMarkdownForSearch: 인라인 각주는 안쪽 대괄호까지 평문으로 남긴다', () => {
  assert.equal(
    stripMarkdownForSearch(
      '본문^[배열 a[0]과 [문서](https://example.com) 참고] 끝'
    ),
    '본문 배열 a[0]과 문서 참고 끝'
  )
})
