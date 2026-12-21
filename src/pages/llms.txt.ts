import type { APIContext } from 'astro'
import { site } from '@/site'
import { formatDate, getPosts } from '@/utils/posts'
import { formatKind, formatPeriod, getProjects } from '@/utils/projects'
import { getResume } from '@/utils/resume'
import { stripEmphasis } from '@/utils/text'

export async function GET(context: APIContext) {
  const origin = (context.site ?? new URL('https://blog.samu9nai.workers.dev'))
    .origin
  const [resume, projects, posts] = await Promise.all([
    getResume(),
    getProjects(),
    getPosts()
  ])
  const { profile, certifications, awards } = resume

  const lines: string[] = [
    `# ${profile.name} (${site.name})`,
    '',
    `> ${stripEmphasis(profile.summary)}`,
    '',
    `- 직무: ${profile.title}`,
    `- 사이트: ${origin}/`,
    `- 이력서: ${origin}/resume/`,
    `- GitHub: ${profile.github}`,
    `- 이메일: ${profile.email}`,
    `- RSS: ${origin}/rss.xml`,
    ''
  ]

  if (certifications.length > 0) {
    lines.push(
      '## 자격증',
      '',
      ...certifications.map(cert => `- ${cert.name}`),
      ''
    )
  }

  if (awards.length > 0) {
    lines.push(
      '## 수상',
      '',
      ...awards.map(
        award =>
          `- ${award.name} (${award.issuer}, ${award.date.replace('-', '.')})`
      ),
      ''
    )
  }

  lines.push(
    '## 프로젝트',
    '',
    ...projects.map(project => {
      const repo = project.data.links.repo
        ? ` · Repo: ${project.data.links.repo}`
        : ''
      return `- [${project.data.name}](${origin}/projects/${project.id}/) (${formatPeriod(project.data.period)} · ${formatKind(project.data)}): ${project.data.summary}${repo}`
    }),
    '',
    '## 글',
    '',
    ...posts.map(
      post =>
        `- [${post.data.title}](${origin}/posts/${post.id}/) (${formatDate(post.data.pubDate)}): ${post.data.description}`
    ),
    ''
  )

  return new Response(lines.join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' }
  })
}
