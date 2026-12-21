---
title: '린트 오류 323개인 레거시에 바뀐 파일만 0건을 요구하는 래칫 CI 세우기'
description: '기존 오류 때문에 전체 린트를 바로 강제할 수 없는 저장소에 PR에서 바뀐 파일만 오류 0건을 요구하는 CI를 걸어, 별도 일정 없이 전체 린트 오류를 323개에서 2개로 줄였습니다.'
pubDate: 2026-10-30
updatedDate: 2026-12-21
tags:
  - hongbookstore-plus
  - ci
  - github-actions
  - lint
project: hongbookstore-plus
caseOrder: 3
---

> oxlint의 type-aware 검사를 켜자 레거시 코드에서 린트 오류가 323개 쏟아졌습니다. 전체 린트를 당장 강제하면 모든 PR이 막히고, 경고로만 두면 새 오류를 막지 못합니다. PR에서 추가·수정한 파일만 `--max-warnings=0`으로 검사하는 래칫(ratchet) CI를 걸었더니, 다른 작업을 진행하는 동안 전체 오류가 자연스럽게 2개까지 줄었습니다.

## 왜 바로 전체 린트를 켤 수 없었나

졸업 프로젝트 원본을 이어받았을 때는 활성 CI가 없었습니다. 프론트엔드 린터를 ESLint에서 `oxlint` type-aware 검사로 바꾸자(PR #9) 기존 오류 227개가 323개로 늘었습니다. 새로 잡힌 오류의 상당수는 처리하지 않은 Promise를 짚어 주는 `no-floating-promises` 126건이었습니다.

이 상태에서 CI에 전체 린트를 바로 걸면 323개를 다 고치기 전까지 어떤 PR도 병합할 수 없습니다. 반대로 린트 323개를 한 PR에 몰아서 고치면 diff가 너무 커져 리뷰가 불가능하고, `no-floating-promises`를 손대다가 의도치 않게 동작까지 바꿔 버릴 위험이 큽니다. 그렇다고 린트를 경고로만 낮춰 두면 새로 짜는 코드가 오류를 계속 늘려도 막을 방법이 없습니다.

## 바뀐 파일 기준 래칫 CI 설계

```mermaid
flowchart LR
    P[PR] --> D[base 이후 추가·수정한<br/>JS·TS 파일 목록]
    D --> L["oxlint --max-warnings=0"]
    L -- 오류 0 --> M[병합 가능]
    L -- 오류 있음 --> X[CI 실패]
    H[pre-commit 훅] --> L
```

그래서 "새로 건드리는 파일만큼은 오류가 0건이어야 병합된다"는 래칫 규칙으로 CI를 짰습니다.

- GitHub Actions에 백엔드 `./gradlew test`, 프론트엔드 서식·타입·린트·단위 테스트·빌드, Playwright e2e 세 개 job을 구성하고, 워크플로 토큰 권한은 최소한(`contents: read`)으로 제한했습니다(PR #14).
- 린트 단계에서는 PR base 이후 추가하거나 수정한 JS·TS 파일만 뽑아 `oxlint --max-warnings=0`을 돌립니다. 로컬 `husky` + `lint-staged` pre-commit 훅에도 똑같은 기준을 걸어 커밋 시점에 먼저 걸리게 했습니다.
- CI가 실제로 불량 코드를 막아 주는지 확인하려고, 미사용 변수가 들어 있는 시험 파일을 일부러 push해 CI 실패를 눈으로 확인한 뒤 파일을 지우고 다시 통과시켰습니다.
- 이 게이트 덕분에 어떤 기능을 손대려면 그 파일에 쌓여 있던 기존 린트 오류도 같이 정리해야 하는 흐름이 자리 잡았습니다. 예를 들어 아이콘을 lucide로 통일하기 전에 대상 파일 20개의 린트 오류부터 따로 정리했습니다(PR #37).
- 문서와 실제 CI 동작이 어긋난 부분도 바로잡았습니다. 처음에 `AGENTS.md`에는 "린트 오류를 늘리지 않는다"고 적혀 있었는데, 실제 CI와 훅은 "바뀐 파일 0건"을 요구하고 있었습니다. 더 엄격한 0건 기준을 정본으로 확정해 결정 기록에 남겼습니다(D-L, PR #41).

## 숫자로 확인한 변화

- **CI 동작 검증 (PR #14):** 정상 통과 → 시험 커밋으로 의도한 실패 → 파일 삭제 후 재통과 순서로 세 번의 run을 확인했습니다. 당시 원격 CI 소요 시간은 백엔드 108초, 프론트엔드 검사 33초, e2e 62초였습니다.
- **전체 린트 오류 추이:** 별도로 "린트 청소 주간"을 잡지 않았는데도 PR이 쌓이면서 전체 oxlint 오류가 `323(#9) → 322(#33) → 81(#37) → 76(#45) → 51(#47) → 32(#53) → 2(#55)`로 줄었습니다. 경고도 24개에서 0개(#53)가 됐습니다.

## 남은 한계와 돌아보기

- 10월 29일 기준 전체 `pnpm lint`에는 아직 Vercel 서버리스 함수 `frontend/api/*.js`의 오류 2개가 남아 있어, CI는 계속 "바뀐 파일 0건" 기준을 유지하고 있습니다.
- CI를 처음 세울 때 백엔드 테스트는 `contextLoads()` 1개뿐이었습니다. 이후 보안·API 회귀 테스트를 붙이면서 10월 29일 기준 기동 1개, API 응답 6개, 구해요 소유자 검사 7개, 채팅방 참가자 검사 5개로 총 19개가 통과하는 상태까지 늘렸습니다([PR #86](https://github.com/samu9nai/hongbookstore/pull/86)).

기존 오류 323개를 한꺼번에 잡으려 했다면 시작도 못 했을 텐데, 건드리는 파일부터 다시 나빠지지 않게 막아 두니 다른 정비 작업을 진행하는 동안 자연스럽게 2개까지 내려왔습니다.

## 근거

- CI 도입과 차단 확인: [PR #14](https://github.com/samu9nai/hongbookstore/pull/14)
- 도구 전환과 기준선: [PR #9](https://github.com/samu9nai/hongbookstore/pull/9)
- 파일 단위 정리: [PR #37](https://github.com/samu9nai/hongbookstore/pull/37), 기준 확정: [PR #41](https://github.com/samu9nai/hongbookstore/pull/41), 오류 2개: [PR #55](https://github.com/samu9nai/hongbookstore/pull/55)
