---
title: 'Gradle Kotlin DSL과 TypeScript 60개 파일 전환에서 "안 바뀌었다"를 증명한 방법'
description: 'Gradle 빌드 스크립트를 Kotlin DSL로 옮기고 JavaScript 60개 파일을 10개 PR로 나눠 TypeScript strict로 전환하면서, 단계마다 의존성 트리와 비압축 번들을 전후로 비교했습니다.'
pubDate: 2026-10-30
updatedDate: 2026-12-21
tags:
  - hongbookstore-plus
  - migration
  - typescript
  - gradle
  - testing
project: hongbookstore-plus
caseOrder: 2
---

> 빌드 도구와 언어를 옮기는 작업은 겉보기 동작이 하나도 달라지지 않아야 성공입니다. Groovy Gradle을 Kotlin DSL로 바꾸고 프론트엔드 앱 소스 JavaScript 60개 파일을 10개 PR에 걸쳐 TypeScript `strict`로 옮기면서, 단계마다 의존성 출력과 비압축 번들 diff로 동치성을 확인했습니다.

## 왜 동치성 증거가 필요했나

홍책방 고도화에서 결함 백로그를 세운 다음, 본격적인 보안 수정에 앞서 저장소 구조와 빌드 도구·언어 기반부터 정비하기로 했습니다. 문제는 로컬에 운영용 MySQL·Redis·`.env`가 없어 실제 백엔드를 붙인 전체 화면 시나리오를 매번 돌려 보기 어려웠다는 점입니다.

레이아웃 이동, 빌드 스크립트 변환, JavaScript → TypeScript 전환을 한 PR에 몰아넣거나, 옮기는 김에 눈에 띄는 버그까지 같이 고치면 회귀가 터졌을 때 원인을 좁힐 수가 없습니다. 그래서 전환 PR에서는 **기능 변경을 일절 섞지 않고**, 각 단계가 끝날 때마다 빌드 산출물 자체가 바뀌지 않았음을 기계적으로 비교하는 기준을 세웠습니다. 반복적인 타입 선언과 기계적 이동은 AI 에이전트에게 맡기고, 저는 단계 분할과 전후 비교 기준, 병합 판단을 맡았습니다.

## 단계를 쪼갠 방식

### 1. 저장소 레이아웃과 Gradle Kotlin DSL (PR #7, #8)

- `src/main/frontend`를 `frontend/`로, 백엔드를 `backend/`로 분리했습니다. 이때 299개 파일을 이동만 하고 내용을 한 줄도 안 건드린 커밋과 경로 참조를 고친 커밋을 분리해, 나중에 `git log --follow`로 과거 이력이 끊기지 않게 했습니다(PR #7).
- Groovy `build.gradle`을 Kotlin DSL(`build.gradle.kts`)로 옮길 때는 의존성 추가·삭제·버전 변경을 하나도 섞지 않았습니다(PR #8). 기존 빌드에 있던 `reactor-test` 중복 선언이나 macOS 전용 netty 의존성 같은 이상도 범위 밖이라 건드리지 않고 백로그로 넘겼습니다.

### 2. JavaScript 60개 파일의 TypeScript `strict` 전환 (PR #45~#69)

- 의존이 적은 아래층 모듈부터 다섯 단계로 차례차례 올라갔습니다: ① `utils`·`lib`·`api` ② `contexts`·`styles`·`components/ui` ③ 나머지 `components` ④ 기능 폴더 6개 ⑤ `App`·`main`·`i18n` 전환과 `allowJs` 끄기.
- 4단계에 들어가기 전에 폴더 구조를 `app → features → shared` 세 층으로 먼저 정리해(PR #55), 파일을 두 번 옮기지 않고 기능 폴더별로 PR을 깔끔하게 자를 수 있게 했습니다.
- PR 안의 커밋 순서도 매번 통일했습니다. 확장자만 바꾼 커밋(유사도 100%) → import 경로 정리 → 타입 추가 → 문서 순입니다.
- API 응답 타입은 백엔드 DTO 소스를 직접 대조해 적었고, 확인하지 못한 필드는 선택 속성이나 `unknown`으로 두었습니다. 타입을 붙이다가 드러난 기존 코드의 버그는 바로 고치지 않고 `@ts-expect-error`와 백로그 항목으로만 남겨 동작 변경이 섞이지 않게 했습니다.

## 전후 비교로 확인한 결과

- **Kotlin DSL 전환 (PR #8, 로컬):** 전환 전후 `./gradlew dependencies` 출력이 `compileClasspath` 등 8개 구성 전체에서 한 줄도 다르지 않았습니다. `group`·`version`·`name`과 `bootJar` 레이어 4개가 그대로 유지됐고, deprecation 경고는 0개였습니다.
- **TypeScript 전환 (PR #45~#69, 로컬):** 매 PR마다 압축을 끈 빌드(`vite build --minify false`) 결과물을 전후로 diff했습니다. 달라진 줄은 PR 본문에 표로 전부 적었고(예: `isNaN(d)` → `isNaN(d.getTime())`), CSS 결과물은 모든 단계에서 바이트 단위로 같았습니다.
- 기능 폴더별로 타입을 붙이기 전 `type-check` 오류는 auth 7, map 93, account 142, wanted 152, marketplace 482, chat 281, app 5개였고, 전환을 마치며 모두 0개가 됐습니다.
- 마지막 PR(#69)에서 `tsc --listFilesOnly`로 `src` 아래 `.js`·`.jsx`가 검사 대상에서 완전히 빠진 것을 확인했고, `main` 푸시의 원격 CI도 통과했습니다.

## 남은 한계와 돌아보기

- "프론트엔드 100% TypeScript"는 아닙니다. 앱 소스 전환을 끝내고 `allowJs`를 껐지만, 실행하지 않는 스크립트인 `check_keys.js`와 Vercel 서버리스 함수 `frontend/api/*.js`는 아직 JavaScript로 남아 있습니다.
- 메인 JS 번들은 1,055.54 kB(#45)에서 1,037.73 kB(#69)로 조금 줄었는데, 최적화 작업의 성과가 아니라 TypeScript 변환 과정에서 쓰지 않던 import가 빠진 부수 효과입니다(#65).
- 전환 PR의 화면 확인은 가짜 API 응답 기반 스모크로 진행했고, 실제 백엔드·DB·OAuth를 붙인 흐름은 각 PR의 "실행하지 못한 검증"에 남겨 두었습니다. 10월 29일 기준 프론트엔드 자동 테스트는 단위 테스트 7개와 홈·로그인 e2e 2개입니다([AGENTS.md 기준선](https://github.com/samu9nai/hongbookstore/blob/005eb0415bd857d5e36d25edb0f7b3c50691439e/AGENTS.md)).

빌드 도구나 언어를 옮길 때는 "무엇을 새로 고쳤나"보다 "기존 동작이 그대로인가"를 확인하는 데 더 많은 공이 들었습니다. 60개 파일을 10개 PR로 쪼개 단계마다 비압축 번들을 비교해 둔 덕분에 리뷰 부담과 회귀 의심 범위가 모두 작게 유지됐습니다.

## 근거

- 레이아웃과 빌드: [PR #7](https://github.com/samu9nai/hongbookstore/pull/7), [PR #8](https://github.com/samu9nai/hongbookstore/pull/8)
- 폴더 구조: [PR #55](https://github.com/samu9nai/hongbookstore/pull/55)
- TypeScript 전환: [PR #45](https://github.com/samu9nai/hongbookstore/pull/45) ~ [PR #69](https://github.com/samu9nai/hongbookstore/pull/69)
