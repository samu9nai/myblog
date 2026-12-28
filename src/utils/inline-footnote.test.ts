import assert from 'node:assert/strict'
import { test } from 'node:test'
import { satteri } from '@astrojs/markdown-satteri'
import { inlineFootnotes } from './inline-footnote.ts'

const renderer = await satteri({
  mdastPlugins: [inlineFootnotes]
}).createRenderer({ syntaxHighlight: false })
const render = async (markdown: string) =>
  (await renderer.render(markdown)).code

/** 렌더 결과에서 각주 내용만 순서대로 꺼낸다. */
const notes = (html: string) =>
  [
    ...html.matchAll(
      /<span class="inline-footnote-content" hidden>(.*?)<\/span><\/span>/g
    )
  ].map(match => match[1])

await test('inlineFootnotes: ^[내용]을 번호가 붙은 접이식 각주로 바꾼다', async () => {
  const html = await render('본문^[첫 번째 설명] 이어서^[A & B]')
  assert.deepEqual(notes(html), ['첫 번째 설명', 'A &amp; B'])
  assert.ok(html.includes('aria-expanded="false" aria-label="각주 1 펼치기"'))
  assert.ok(html.includes('>[2]</button>'))
})

await test('inlineFootnotes: 각주 안의 코드·링크·강조·대괄호를 살린다', async () => {
  const html = await render(
    '가^[코드 `foo` 포함] 나^[[문서](https://example.com) 참고] 다^[**굵게** 강조] 라^[배열 a[0] 포함]'
  )
  assert.deepEqual(notes(html), [
    '코드 <code>foo</code> 포함',
    '<a href="https://example.com">문서</a> 참고',
    '<strong>굵게</strong> 강조',
    '배열 a[0] 포함'
  ])
  assert.ok(!html.includes('^['))
})

await test('inlineFootnotes: 강조 안에 있는 각주도 문서 순서대로 번호를 매긴다', async () => {
  const html = await render('**강조^[하나] 끝** 뒤^[둘]')
  assert.deepEqual(notes(html), ['하나', '둘'])
})

await test('inlineFootnotes: 닫히지 않았거나 비었거나 코드인 표기는 그대로 둔다', async () => {
  for (const markdown of ['열림^[닫힘 없음', '빈^[] 각주', '`^[코드]`']) {
    const html = await render(markdown)
    assert.ok(html.includes('^['), markdown)
    assert.ok(!html.includes('inline-footnote'), markdown)
  }
})
