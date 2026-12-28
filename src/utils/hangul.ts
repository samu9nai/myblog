// 한글 자모 분해·초성 추출·두벌식 QWERTY 변환 순수 함수.
// node --test에서 별칭 없이 그대로 실행된다.

const CHOSEONG = [
  'ㄱ',
  'ㄲ',
  'ㄴ',
  'ㄷ',
  'ㄸ',
  'ㄹ',
  'ㅁ',
  'ㅂ',
  'ㅃ',
  'ㅅ',
  'ㅆ',
  'ㅇ',
  'ㅈ',
  'ㅉ',
  'ㅊ',
  'ㅋ',
  'ㅌ',
  'ㅍ',
  'ㅎ'
] as const

const JUNGSEONG = [
  'ㅏ',
  'ㅐ',
  'ㅑ',
  'ㅒ',
  'ㅓ',
  'ㅔ',
  'ㅕ',
  'ㅖ',
  'ㅗ',
  'ㅗㅏ',
  'ㅗㅐ',
  'ㅗㅣ',
  'ㅛ',
  'ㅜ',
  'ㅜㅓ',
  'ㅜㅔ',
  'ㅜㅣ',
  'ㅠ',
  'ㅡ',
  'ㅡㅣ',
  'ㅣ'
] as const

const JONGSEONG = [
  '',
  'ㄱ',
  'ㄲ',
  'ㄱㅅ',
  'ㄴ',
  'ㄴㅈ',
  'ㄴㅎ',
  'ㄷ',
  'ㄹ',
  'ㄹㄱ',
  'ㄹㅁ',
  'ㄹㅂ',
  'ㄹㅅ',
  'ㄹㅌ',
  'ㄹㅍ',
  'ㄹㅎ',
  'ㅁ',
  'ㅂ',
  'ㅂㅅ',
  'ㅅ',
  'ㅆ',
  'ㅇ',
  'ㅈ',
  'ㅊ',
  'ㅋ',
  'ㅌ',
  'ㅍ',
  'ㅎ'
] as const

const COMPAT_DECOMPOSE: Record<string, string> = {
  ㄳ: 'ㄱㅅ',
  ㄵ: 'ㄴㅈ',
  ㄶ: 'ㄴㅎ',
  ㄺ: 'ㄹㄱ',
  ㄻ: 'ㄹㅁ',
  ㄼ: 'ㄹㅂ',
  ㄽ: 'ㄹㅅ',
  ㄾ: 'ㄹㅌ',
  ㄿ: 'ㄹㅍ',
  ㅀ: 'ㄹㅎ',
  ㅄ: 'ㅂㅅ',
  ㅘ: 'ㅗㅏ',
  ㅙ: 'ㅗㅐ',
  ㅚ: 'ㅗㅣ',
  ㅝ: 'ㅜㅓ',
  ㅞ: 'ㅜㅔ',
  ㅟ: 'ㅜㅣ',
  ㅢ: 'ㅡㅣ'
}

const JAMO_TO_QWERTY: Record<string, string> = {
  ㅂ: 'q',
  ㅃ: 'q',
  ㅈ: 'w',
  ㅉ: 'w',
  ㄷ: 'e',
  ㄸ: 'e',
  ㄱ: 'r',
  ㄲ: 'r',
  ㅅ: 't',
  ㅆ: 't',
  ㅛ: 'y',
  ㅕ: 'u',
  ㅑ: 'i',
  ㅐ: 'o',
  ㅒ: 'o',
  ㅔ: 'p',
  ㅖ: 'p',
  ㅁ: 'a',
  ㄴ: 's',
  ㅇ: 'd',
  ㄹ: 'f',
  ㅎ: 'g',
  ㅗ: 'h',
  ㅓ: 'j',
  ㅏ: 'k',
  ㅣ: 'l',
  ㅋ: 'z',
  ㅌ: 'x',
  ㅊ: 'c',
  ㅍ: 'v',
  ㅠ: 'b',
  ㅜ: 'n',
  ㅡ: 'm'
}

const HANGUL_START = 0xac00
const HANGUL_END = 0xd7a3

/**
 * 한글 음절과 복합 자모를 호환 자모 열로 분해한다.
 * 예: '소때잡' → 'ㅅㅗㄸㅐㅈㅏㅂ', '읽' → 'ㅇㅣㄹㄱ'
 */
export function decomposeHangul(text: string): string {
  let out = ''
  for (const ch of text) {
    const code = ch.charCodeAt(0)
    if (code >= HANGUL_START && code <= HANGUL_END) {
      const offset = code - HANGUL_START
      const cho = Math.floor(offset / 588)
      const jung = Math.floor((offset % 588) / 28)
      const jong = offset % 28
      out += CHOSEONG[cho] + JUNGSEONG[jung] + JONGSEONG[jong]
    } else if (ch in COMPAT_DECOMPOSE) {
      out += COMPAT_DECOMPOSE[ch]
    } else {
      out += ch
    }
  }
  return out
}

/**
 * 한글 음절에서 초성만 뽑아 낸다. 한글이 아닌 글자는 그대로 남긴다.
 * 예: '소때잡 2만' → 'ㅅㄸㅈ 2ㅁ'
 */
export function extractChoseong(text: string): string {
  let out = ''
  for (const ch of text) {
    const code = ch.charCodeAt(0)
    if (code >= HANGUL_START && code <= HANGUL_END) {
      out += CHOSEONG[Math.floor((code - HANGUL_START) / 588)]
    } else {
      out += ch
    }
  }
  return out
}

/**
 * 한글을 두벌식 영문 소문자 타건으로 바꾼다.
 * 예: 'ㄱㄷㅇㅑㄴ' → 'redis', '동시성' → 'ehdtltjd'
 */
export function toHangulQwerty(text: string): string {
  const decomposed = decomposeHangul(text)
  let out = ''
  for (const ch of decomposed) {
    out += ch in JAMO_TO_QWERTY ? JAMO_TO_QWERTY[ch] : ch
  }
  return out.toLowerCase()
}

export const isChoseongQuery = (term: string) => /^[ㄱ-ㅎ]+$/.test(term)
export const hasHangul = (term: string) => /[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(term)
export const isAsciiAlphaQuery = (term: string) => /^[a-z]+$/.test(term)
