import { defineConfig } from 'astro/config'
import { satteri } from '@astrojs/markdown-satteri'
import sitemap from '@astrojs/sitemap'
import tailwindcss from '@tailwindcss/vite'
import astroExpressiveCode from 'astro-expressive-code'
import { mermaidBlocks } from './src/utils/mermaid'

export default defineConfig({
  site: 'https://blog.samu9nai.workers.dev',
  trailingSlash: 'always',
  markdown: {
    processor: satteri({ mdastPlugins: [mermaidBlocks] })
  },
  integrations: [
    // 사이트 테마(data-theme)에 맞춰 다크(mocha)와 라이트(latte) 코드 블록을 전환한다.
    astroExpressiveCode({
      themes: ['catppuccin-mocha', 'catppuccin-latte'],
      emitExternalStylesheet: false,
      useDarkModeMediaQuery: false,
      themeCssSelector: theme => `[data-theme='${theme.type}']`,
      defaultProps: {
        wrap: false
      },
      frames: {
        extractFileNameFromCode: true,
        showCopyToClipboardButton: true
      },
      styleOverrides: {
        borderColor: 'var(--border)',
        borderRadius: '0.75rem',
        borderWidth: '1px',
        codeFontFamily:
          '"Maple Mono", "D2Coding", "Sarasa Mono K", "Sarasa Mono J", "Sarasa Mono HC", ui-monospace, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
        codeFontSize: '0.875rem',
        codeLineHeight: '1.65',
        focusBorder: 'var(--accent)',
        uiFontFamily:
          '"Pretendard Variable", "Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif',
        uiFontSize: '0.75rem',
        frames: {
          editorActiveTabIndicatorTopColor: 'var(--accent)',
          frameBoxShadowCssValue: 'none',
          shadowColor: 'transparent'
        }
      }
    }),
    sitemap()
  ],
  vite: {
    plugins: [tailwindcss()],
    // mermaid는 글 페이지에서 동적으로 불러온다. 개발 서버가 뒤늦게 발견해 의존성을 다시 묶으면
    // 이미 열린 페이지의 import가 504(Outdated Optimize Dep)로 깨지므로 처음부터 묶어 둔다.
    optimizeDeps: { include: ['mermaid'] }
  }
})
