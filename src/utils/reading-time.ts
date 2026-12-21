// 글의 예상 읽기 시간을 분 단위로 계산한다. node --test가 그대로 읽도록 별칭을 쓰지 않는다.
import { stripMarkdownForSearch } from './search.ts'

// 한국어 기술 글 기준 분당 약 500자(공백 제외)로 계산한다.
const CHARS_PER_MINUTE = 500

export function estimateReadingMinutes(markdown: string) {
  const plain = stripMarkdownForSearch(markdown).replace(/\s+/g, '')
  return Math.max(1, Math.ceil(plain.length / CHARS_PER_MINUTE))
}
