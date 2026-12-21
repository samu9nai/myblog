// 검색 색인과 매칭에 쓰는 순수 함수. node --test가 그대로 읽도록 별칭을 쓰지 않는다.

export interface SearchEntry {
  kind: 'post' | 'project'
  title: string
  description: string
  tags: string[]
  body?: string
  url: string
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
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[`*_~>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * 모든 검색어가 들어 있는 항목을 추린다.
 * 제목·설명·태그에서 모두 맞는 항목을 본문에서만 맞는 항목보다 앞에 둔다.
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

  for (const entry of all) {
    const metaText = [entry.title, entry.description, ...entry.tags]
      .join(' ')
      .toLowerCase()
    if (terms.every(term => metaText.includes(term))) {
      primary.push(entry)
      continue
    }
    const fullText = entry.body
      ? `${metaText} ${entry.body.toLowerCase()}`
      : metaText
    if (terms.every(term => fullText.includes(term))) {
      secondary.push(entry)
    }
  }

  return [...primary, ...secondary].slice(0, limit)
}
