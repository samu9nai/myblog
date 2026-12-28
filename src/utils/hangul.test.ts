import assert from 'node:assert/strict'
import { test } from 'node:test'
import { decomposeHangul, extractChoseong, toHangulQwerty } from './hangul.ts'

await test('decomposeHangul: 음절과 겹모음·겹받침을 호환 자모로 분해한다', () => {
  assert.equal(decomposeHangul('소때잡'), 'ㅅㅗㄸㅐㅈㅏㅂ')
  assert.equal(decomposeHangul('읽기'), 'ㅇㅣㄹㄱㄱㅣ')
  assert.equal(decomposeHangul('과제'), 'ㄱㅗㅏㅈㅔ')
  assert.equal(decomposeHangul('Redis 7'), 'Redis 7')
})

await test('extractChoseong: 한글 음절에서 초성만 추출한다', () => {
  assert.equal(extractChoseong('소때잡'), 'ㅅㄸㅈ')
  assert.equal(extractChoseong('동시성 이슈'), 'ㄷㅅㅅ ㅇㅅ')
})

await test('toHangulQwerty: 한글 입력과 두벌식 영타를 소문자 키열로 맞춘다', () => {
  assert.equal(toHangulQwerty('ㄱㄷㅇㅑㄴ'), 'redis')
  assert.equal(toHangulQwerty('동시성'), 'ehdtltjd')
  assert.equal(toHangulQwerty('소때잡'), 'theowkq')
})
