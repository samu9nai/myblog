import { getPosts } from '@/utils/posts'
import { getProjects } from '@/utils/projects'
import { stripMarkdownForSearch, type SearchEntry } from '@/utils/search'

// ⌘K 검색이 브라우저에서 내려받는 목록이다.
// 제목·설명·태그 외에 본문 평문도 함께 실어 본문 기술 키워드(@DynamicUpdate, ROW_NUMBER 등)까지 찾는다.
export async function GET() {
  const [projects, posts] = await Promise.all([getProjects(), getPosts()])
  const entries: SearchEntry[] = [
    ...projects.map(project => ({
      kind: 'project' as const,
      title: project.data.name,
      description: project.data.summary,
      tags: project.data.stack,
      body: stripMarkdownForSearch(
        [
          ...project.data.role,
          ...(project.data.kind === 'team' ? project.data.boundary.mine : []),
          project.body ?? ''
        ].join(' ')
      ),
      url: `/projects/${project.id}/`
    })),
    ...posts.map(post => ({
      kind: 'post' as const,
      title: post.data.title,
      description: post.data.description,
      tags: post.data.tags,
      body: stripMarkdownForSearch(post.body ?? ''),
      url: `/posts/${post.id}/`
    }))
  ]
  return Response.json(entries)
}
