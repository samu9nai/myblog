// 본문 이미지를 클릭할 때만 동적으로 불러오는 경량 라이트박스.
// 네이티브 <dialog>를 사용해 Esc·배경 클릭·포커스 복원을 브라우저에 맡긴다.

export interface ImageZoomTarget {
  src: string
  alt?: string
  caption?: string | null
}

let dialog: HTMLDialogElement | undefined
let imgEl: HTMLImageElement | undefined
let captionEl: HTMLElement | undefined

function ensureDialog() {
  if (dialog && imgEl && captionEl) return

  dialog = document.createElement('dialog')
  dialog.className = 'image-zoom-dialog dialog-pop'
  dialog.setAttribute('aria-label', '이미지 확대 보기')

  const closeBtn = document.createElement('button')
  closeBtn.type = 'button'
  closeBtn.className = 'image-zoom-close press'
  closeBtn.setAttribute('aria-label', '이미지 닫기')
  closeBtn.textContent = '×'
  closeBtn.addEventListener('click', () => dialog?.close())

  const figure = document.createElement('figure')
  figure.className = 'image-zoom-figure'

  imgEl = document.createElement('img')
  imgEl.className = 'image-zoom-img'
  imgEl.addEventListener('click', () => dialog?.close())

  captionEl = document.createElement('figcaption')
  captionEl.className = 'image-zoom-caption'

  figure.append(imgEl, captionEl)
  dialog.append(closeBtn, figure)

  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog?.close()
  })

  document.body.append(dialog)
}

export function openImageZoom({ src, alt = '', caption }: ImageZoomTarget) {
  ensureDialog()
  if (!dialog || !imgEl || !captionEl) return

  imgEl.src = src
  imgEl.alt = alt

  const text = caption?.trim() || alt.trim()
  captionEl.textContent = text
  captionEl.hidden = text === ''

  if (!dialog.open) dialog.showModal()
}
