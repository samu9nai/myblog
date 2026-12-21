---
title: 'TypeScript가 못 막은 백엔드 응답 불일치를 요청별 Zod로 잡기'
description: 'TypeScript 타입과 다른 백엔드 응답이 화면 깊숙이 퍼지던 문제를, 기존 API 전체를 흔들지 않는 요청별 Zod 검증과 feature 소유 스키마로 차단했습니다.'
pubDate: 2026-08-24
updatedDate: 2026-12-21
tags:
  - na-wa
  - zod
  - typescript
  - frontend
project: na-wa
caseOrder: 5
---

> 백엔드가 내려 준 `endDate: null` 하나에 탐색 목록 전체가 깨진 뒤, 공용 Axios 계층에 요청별 선택 검증(`responseSchema`)을 붙였습니다. 스키마는 각 도메인 feature가 직접 소유하게 해 기존 API 수십 개를 건드리지 않고 위험한 경계부터 점진적으로 보호했습니다.

## 배경과 맡은 범위

유저 테스트를 앞두고 백엔드가 nullable 배열 날짜를 내려 보내면서 탐색 화면 전체가 런타임 오류로 무너진 사건이 있었습니다(#160). 컴파일 타임 타입만으로는 API 경계를 지킬 수 없었기 때문에, 공용 Axios 클라이언트에 런타임 검증 훅을 추가하고 Explore·Wallet 도메인의 읽기 요청 7개에 스키마와 테스트를 먼저 적용했습니다.

## 한꺼번에 도입할 수 없었던 이유

TypeScript 제네릭은 빌드 시점에 사라지므로 `get<Foo>()`가 실제 JSON 모양을 보장해 주지 않습니다. 그렇다고 모든 API 요청에 스키마 검증을 한 번에 강제하면 기존 호출 수십 개는 물론 인증 refresh, CSRF, blob 오류 처리 흐름까지 동시에 흔들립니다. 반대로 호출하는 곳마다 `safeParse`를 직접 넣으면 오류 형식과 로깅이 제각각 흩어지고, 공용 HTTP 계층이 feature 스키마를 직접 import하면 `shared → features`로 의존 방향이 뒤집힙니다.

## 도입 방식 비교

| 방식                                       | 판단                                                                    |
| ------------------------------------------ | ----------------------------------------------------------------------- |
| 모든 요청에 전역 스키마 강제               | 장기적으로는 이상적이지만, 한 번에 바꿀 범위와 회귀 위험이 너무 커 제외 |
| 각 composable에서 직접 `safeParse` 호출    | 빨리 붙일 수 있지만 중복 코드와 제각각인 오류 처리가 생겨 제외          |
| 요청 config에 선택적 `responseSchema` 지정 | 기존 호출을 건드리지 않고 위험한 API부터 단계적으로 넓힐 수 있어 선택   |

기존 refresh·CSRF 흐름을 그대로 유지하면서, 각 도메인이 자기 스키마를 소유하고, 오류 로그에 민감한 응답 본문이 남지 않는 구조가 필요했습니다.

## 요청별 검증 구조

```mermaid
flowchart TD
    F[Feature API] --> A[Axios 요청]
    A --> I[공용 success interceptor]
    I --> D{responseSchema 지정?}
    D -->|아니오| R[원본 payload 반환]
    D -->|예| P{safeParse 성공?}
    P -->|예| R
    P -->|아니오| E[경로·코드·기대값만 정규화]
    E --> N[NormalizedApiError UNKNOWN]
    N --> U[기존 UI 오류 처리]
```

Axios 요청 설정에 선택 옵션 `responseSchema`를 추가했습니다. 스키마를 넘기지 않은 기존 요청은 아무 변화 없이 원본 payload를 그대로 돌려받습니다. 스키마가 붙은 요청만 success interceptor에서 `safeParse`로 검사하고, 통과하면 Zod가 변환한 값이 아니라 **서버 원본 payload**를 반환해 조용한 값 변형을 막았습니다.

검증에 실패하면 query와 hash를 떼어 낸 URL과 Zod issue의 `path`·`code`·`expected`만 추려 기록하고, 응답 본문 자체는 오류 메시지에 남기지 않습니다. 이 예외는 기존 `NormalizedApiError`로 합쳐지므로 호출부의 UI 오류 처리를 그대로 재사용할 수 있습니다.

스키마는 Explore와 Wallet feature가 각자 소유합니다. 상태 코드나 이벤트 종류처럼 모르는 값이 들어오면 분기가 깨지는 필드는 Java·Flyway 정의와 대조해 enum으로 엄격히 막았고, 새 값이 추가돼도 화면 폴백으로 안전하게 보여 줄 수 있는 필드는 string을 유지했습니다. Jackson이 문자열과 배열 두 형식으로 내려 줄 수 있는 날짜와 nullable 목록도 실제 응답 계약에 맞춰 모델링했습니다.

## 검증 결과와 번들 영향

Explore·Wallet 읽기 요청 7개에 적용해 관련 단위 테스트 8개 파일 76건, 전체 단위 테스트 94개 파일 494건, 포맷·린트·타입 검사·빌드를 통과했습니다. 401 재시도와 blob 오류 경로가 기존 순서를 깨지 않는지도 회귀 테스트로 고정했습니다.

번들 크기도 함께 측정했습니다. 공통 엔트리 증가분은 +0.22kB(gzip, 52.57 → 52.79kB)에 그쳤고, Zod 스키마는 별도 청크 65.17KB(gzip 17.51KB)로 분리됐습니다(PWA precache +68.1KiB). 다만 테스트 fixture 기준으로 검증한 결과라, 실제 백엔드가 내려 주는 모든 Jackson 직렬화 조합을 브라우저에서 직접 확인한 것은 아닙니다.

## 남은 한계와 돌아보기

선택적(opt-in) 구조는 스키마를 아직 붙이지 않은 API를 보호하지 못합니다. 대신 장애가 실제로 발생한 feature부터 차례로 넓히고, 계약이 안정된 뒤 공통 DTO를 뽑아 올리는 쪽이 4주 일정에는 훨씬 현실적이었습니다. 돌아보면 핵심은 Zod라는 라이브러리 자체보다, 공용 HTTP 계층은 검증 실행만 맡고 무엇이 유효한지는 각 도메인이 소유하게 나눈 경계였습니다. 덕분에 기존 API를 깨뜨리지 않고 런타임 안전망을 끼워 넣을 수 있었습니다.

## 근거

- 배경과 구현: [Issue #160](https://github.com/T-ravelers/NA-WA/issues/160), [Issue #171](https://github.com/T-ravelers/NA-WA/issues/171), [PR #188](https://github.com/T-ravelers/NA-WA/pull/188)
- 핵심 코드: [responseSchema.ts](https://github.com/T-ravelers/NA-WA/blob/9ed7a70a3829fdb5fdc2e3e8373c32d740f249c8/frontend/src/shared/api/responseSchema.ts), [httpClient.ts](https://github.com/T-ravelers/NA-WA/blob/9ed7a70a3829fdb5fdc2e3e8373c32d740f249c8/frontend/src/shared/api/httpClient.ts)
- feature 소유권: [Explore schema](https://github.com/T-ravelers/NA-WA/blob/9ed7a70a3829fdb5fdc2e3e8373c32d740f249c8/frontend/src/features/explore/api/exploreResponseSchemas.ts), [Wallet schema](https://github.com/T-ravelers/NA-WA/blob/9ed7a70a3829fdb5fdc2e3e8373c32d740f249c8/frontend/src/features/wallet/api/walletResponseSchemas.ts)
