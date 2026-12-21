---
title: '"Nginx가 막는다"던 주석을 걷어내고, 무인증 내부 API를 서버 코드로 닫기'
description: '운영 도메인에서 인증 없이 열려 있던 LLM 호출 엔드포인트를 Nginx 설정에 기대지 않고 서버 공유 시크릿 필터로 차단하고, 테스트 6건으로 고정했습니다.'
pubDate: 2026-10-14
updatedDate: 2026-12-21
tags:
  - jittaejap
  - backend
  - security
  - spring-security
project: jittaejap
caseOrder: 3
---

> 운영 도메인에서 `/internal-test/ai-ping`이 인증 없이 200을 돌려주고 있었습니다. 저장소 밖 Nginx 설정에 기대던 주석을 지우고, 기존 `InternalSecretFilter`의 검사 대상에 `/internal-test/`를 포함시켜 이슈 등록 후 4시간 안에 수정·병합했습니다.

## 배경과 사고 발견

소때잡의 Spring 서버와 AI 서버(FastAPI)는 내부 API로 통신하며, `X-Internal-Secret` 헤더의 공유 시크릿으로 서로를 인증합니다. 2026년 9월 10일, 팀원이 EC2 배포본으로 세 저장소 연동 리허설을 돌리다가 운영 도메인에서 `/internal-test/ai-ping`이 **인증 없이 200**을 응답하는 것을 실측해 이슈 #75로 올렸습니다. 제가 이 이슈를 맡아 PR #79로 수정했습니다(이슈 등록부터 병합까지 약 3시간 40분).

## 왜 뚫려 있었나

`ai-ping`은 연동 확인용 엔드포인트인데, 호출될 때마다 AI 서버의 `/chat`을 거쳐 LLM을 한 번 부릅니다. 누구나 주소만 알면 반복 호출해 OpenAI 비용을 발생시키고 메모리 1.9GiB EC2 인스턴스에 부하를 줄 수 있는 상태였습니다.

원인은 코드 주석에만 적혀 있던 허술한 전제였습니다. `SecurityConfig`가 `/internal-test/**`를 `permitAll`로 열어 두고, "운영에서는 프록시가 `/internal` 접두사를 막는다"는 주석에 기대고 있었습니다. 그런데 실제 EC2의 Nginx는 그 접두사를 막지 않고 있었고, Nginx 설정이 저장소 밖에 있다 보니 코드 리뷰에서도 테스트에서도 이 전제가 틀렸다는 걸 알아챌 방법이 없었습니다.

## 수정 방향 결정

- **Nginx 설정에서 `/internal` 막기:** 한 줄이면 끝나지만 여전히 저장소 밖 설정에 의존하므로, 같은 사고가 또 날 수 있어 주 방어선으로 삼지 않았습니다.
- **필터 대상을 `/internal/`로 넓히기:** 이슈 본문이 제안한 방향이었지만, 정작 문제 경로인 `/internal-test/ai-ping`은 `/internal` 뒤가 `/`가 아니라 `-`라서 `/internal/` 접두사에 걸리지 않습니다. 그대로 따랐다면 구멍이 그대로 남을 뻔했습니다.
- **필터 대상 접두사를 두 개로 명시하기:** `/internal/ai/`와 `/internal-test/`를 각각 명시해 서버 코드와 테스트 안에서 방어가 완결되도록 고쳤습니다. Nginx 차단은 버리지 않고 EC2에서 추가로 거는 선택적 이중 방어 절차로 README에 남겼습니다.

## 필터 범위 확장과 주석·문서 정리

```mermaid
flowchart TD
    R[요청] --> F{InternalSecretFilter<br/>대상 접두사인가?}
    F -- "/internal/ai/ · /internal-test/" --> H{시크릿 설정됨<br/>그리고 헤더 일치?}
    F -- 그 밖 --> S[Security 필터 체인]
    H -- 예 --> S
    H -- 아니오 --> X[401 UNAUTHORIZED]
```

- `InternalSecretFilter`의 검사 대상 접두사를 `/internal/ai/` 하나에서 `/internal/ai/`와 `/internal-test/` 둘로 넓혔습니다.
- 기존 필터에 이미 구현돼 있던 `MessageDigest.isEqual` 상수 시간 비교와 "서버에 시크릿이 비어 있으면 맞는 헤더라도 401을 반환하는 규칙"이 새 경로에도 그대로 적용됩니다.
- `SecurityConfig`의 "운영 프록시가 막는다" 주석을 지우고 "필터가 시크릿 헤더를 요구한다"로 고쳐, 다음 작업자가 잘못된 전제에 다시 기대지 않게 했습니다.
- README·AGENTS·CONTRIBUTING의 로컬 확인용 `curl` 명령에도 시크릿 헤더를 추가하고, 헤더 없이 호출하면 401이 정상임을 명시했습니다.

## 검증 결과

`InternalSecretFilterTest`에 테스트 6건을 추가했습니다.

1. `ai-ping`에 헤더가 없으면 401 반환
2. 올바른 시크릿 헤더는 통과
3. 틀린 시크릿 헤더는 401 반환
4. 기존 `/internal/ai/**` 차단 동작 유지
5. 공개 경로(`/actuator/health`, `/auth/login`)는 필터를 타지 않음
6. 서버 시크릿이 비어 있으면 헤더를 보내도 401 반환

로컬에서 내부 API·설정 테스트 18건이 통과했고, DB 통합 테스트를 포함한 원격 CI 빌드도 통과했습니다.

## 남은 한계와 돌아보기

배포 뒤에 운영 도메인에서 헤더 없이 호출해 401이 떨어지는 것까지는 직접 확인해 보지 못했습니다. 또 같은 서버 안의 다른 `permitAll` 경로에도 비슷한 외부 전제가 숨어 있는지 당시 전수 점검하지는 못한 점이 아쉬움으로 남습니다.

그래도 "프록시가 막아 줄 것"이라는 주석 한 줄이 실제 운영에서 얼마나 쉽게 어긋나는지 몸으로 겪었습니다. 보안 경계는 인프라 설정에 맡겨 두더라도, 애플리케이션 코드와 테스트 스스로가 한 번 더 막아 주도록 짜 두는 편이 훨씬 안전합니다.

## 근거

- 발견: [이슈 #75](https://github.com/jittaejap/sottaejap-server/issues/75)(팀원의 운영 실측), [이슈 #73](https://github.com/jittaejap/sottaejap-server/issues/73)(연동 리허설)
- 수정과 검증: [server PR #79](https://github.com/jittaejap/sottaejap-server/pull/79)
