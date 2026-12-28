import { getCollection } from 'astro:content'
import { checkProjects, isVisible } from '@/utils/projects'

/**
 * 공개할 글을 최신순으로 돌려준다. 같은 날 발행한 사례 글은 프로젝트끼리 모아 caseOrder 순서로 둔다.
 * draft는 개발 서버에서만 보인다.
 */
export async function getPosts() {
  await checkProjects()
  const posts = await getCollection('posts', isVisible)
  return posts.sort(
    (a, b) =>
      b.data.pubDate.valueOf() - a.data.pubDate.valueOf() ||
      (a.data.project?.id ?? '').localeCompare(b.data.project?.id ?? '') ||
      (a.data.caseOrder ?? Infinity) - (b.data.caseOrder ?? Infinity)
  )
}

/** 프로젝트에 묶인 사례 글을 caseOrder 순으로 돌려준다. */
export async function getCases(projectId: string) {
  const posts = await getPosts()
  return posts
    .filter(post => post.data.project?.id === projectId)
    .sort((a, b) => (a.data.caseOrder ?? 0) - (b.data.caseOrder ?? 0))
}

const dateFormat = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: 'Asia/Seoul'
})

/** 2026-08-24 → '2026.08.24' (Asia/Seoul) */
export const formatDate = (date: Date) =>
  dateFormat.format(date).replaceAll('-', '.')

/** 2026-08-24 → '2026' (Asia/Seoul) */
export const formatYear = (date: Date) => dateFormat.format(date).slice(0, 4)

/** 2026-08-24 → '08.24' (Asia/Seoul) */
export const formatMonthDay = (date: Date) =>
  dateFormat.format(date).slice(5).replace('-', '.')

/** 정렬된 글 목록을 발행 연도(Asia/Seoul) 기준으로 묶는다. */
export function groupPostsByYear<T extends { data: { pubDate: Date } }>(
  posts: T[]
): Array<{ year: string; posts: T[] }> {
  const groups = new Map<string, T[]>()
  for (const post of posts) {
    const year = formatYear(post.data.pubDate)
    const bucket = groups.get(year)
    if (bucket) bucket.push(post)
    else groups.set(year, [post])
  }
  return [...groups.entries()].map(([year, items]) => ({ year, posts: items }))
}
