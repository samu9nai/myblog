// 검색 색인과 매칭에 쓰는 순수 함수. node --test가 그대로 읽도록 별칭을 쓰지 않는다.
import {
  decomposeHangul,
  extractChoseong,
  hasHangul,
  isAsciiAlphaQuery,
  isChoseongQuery,
  toHangulQwerty
} from './hangul.ts'

export interface SearchEntry {
  kind: 'post' | 'project'
  title: string
  description: string
  tags: string[]
  body?: string
  url: string
}

interface SearchTarget {
  raw: string
  decomposed: string
  choseong: string
  qwerty?: string
}

function makeTarget(text: string, includeQwerty: boolean): SearchTarget {
  const raw = text.toLowerCase()
  return {
    raw,
    decomposed: decomposeHangul(raw),
    choseong: extractChoseong(raw),
    ...(includeQwerty && { qwerty: toHangulQwerty(raw) })
  }
}

function matchesDirect(target: SearchTarget, term: string): boolean {
  if (target.raw.includes(term)) return true
  if (isChoseongQuery(term) && target.choseong.includes(term)) return true
  if (hasHangul(term) && target.decomposed.includes(decomposeHangul(term))) {
    return true
  }
  return false
}

function matchesTypo(target: SearchTarget, term: string): boolean {
  // 한글 자판으로 영문 단어를 친 경우(예: 'ㄱㄷㅇㅑㄴ' → 'redis')
  if (hasHangul(term)) {
    const qwerty = toHangulQwerty(term)
    if (qwerty.length >= 2 && target.raw.includes(qwerty)) return true
  }
  // 영문 자판으로 한글 단어를 친 경우(예: 'ehdtltjd' → '동시성', 짧은 2글자 오탐 방지 위해 3자 이상)
  if (isAsciiAlphaQuery(term) && term.length >= 3 && target.qwerty) {
    if (target.qwerty.includes(term)) return true
  }
  return false
}

/**
 * Markdown 본문에서 mermaid 블록·링크 문법·서식 기호를 걷어 내 검색용 평문을 만든다.
 * 코드 키워드(@DynamicUpdate, ROW_NUMBER 등)는 검색될 수 있게 남긴다.
 */
export function stripMarkdownForSearch(markdown: string) {
  return markdown
    .replace(/```mermaid[\s\S]*?```/g, ' ')
    .replace(/```[^\n]*\n([\s\S]*?)```/g, ' $1 ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\^\[((?:[^[\]]|\[[^[\]]*\])+)\]/g, ' $1 ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[`*_~>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * 모든 검색어가 들어 있는 항목을 추린다.
 * 제목·설명·태그 직접 일치 → 본문 직접 일치 → 한영 오타 일치 순으로 정렬한다.
 */
export function matchSearchEntries(
  all: SearchEntry[],
  query: string,
  limit = 8
) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return all.slice(0, limit)

  const primary: SearchEntry[] = []
  const secondary: SearchEntry[] = []
  const typo: SearchEntry[] = []

  for (const entry of all) {
    const metaText = [entry.title, entry.description, ...entry.tags].join(' ')
    const metaTarget = makeTarget(metaText, true)
    if (terms.every(term => matchesDirect(metaTarget, term))) {
      primary.push(entry)
      continue
    }

    const fullText = entry.body ? `${metaText} ${entry.body}` : metaText
    const fullTarget = makeTarget(fullText, false)
    if (terms.every(term => matchesDirect(fullTarget, term))) {
      secondary.push(entry)
      continue
    }

    if (
      terms.every(
        term =>
          matchesDirect(fullTarget, term) ||
          matchesTypo(metaTarget, term) ||
          matchesTypo(fullTarget, term)
      )
    ) {
      typo.push(entry)
    }
  }

  return [...primary, ...secondary, ...typo].slice(0, limit)
}
