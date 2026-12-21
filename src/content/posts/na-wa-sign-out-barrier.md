---
title: '로그아웃 응답이 끊겨도 세션이 되살아나지 않게 막은 방법'
description: '로그아웃 요청 뒤 응답을 받지 못했을 때 성공이나 실패를 추측하지 않고, 사용자가 새 로그인을 마칠 때까지 refresh와 원 요청 재시도를 막는 클라이언트 차단 플래그를 설계했습니다.'
pubDate: 2026-08-24
updatedDate: 2026-12-21
tags:
  - na-wa
  - auth
  - concurrency
  - frontend
project: na-wa
caseOrder: 3
---

> 로그아웃 요청을 보냈는데 네트워크가 끊겨 응답을 못 받으면, 서버가 세션을 지웠는지 안 지웠는지 브라우저가 알 수 없습니다. 상태를 추측해 자동 복구하지 않고, 새 로그인을 완료할 때까지 refresh와 요청 재시도를 막아 두는 차단 플래그(로그아웃 장벽)를 `localStorage`와 탭 간 이벤트로 묶어 구현했습니다.

## 배경과 맡은 범위

NA-WA 인증은 OAuth 로그인, HttpOnly refresh 쿠키, Redis 세션, 그리고 Axios의 401 자동 복구 인터셉터가 맞물려 돌아갑니다. 백엔드 소셜 로그인과 로그아웃 계약, 비활성 회원 refresh 차단까지 구현한 뒤, 마지막으로 브라우저 쪽에서 생기는 문제를 다뤘습니다. 사용자가 로그아웃을 눌렀는데 직후에 세션이 슬그머니 되살아나는 상황입니다.

## 왜 세션이 되살아나나

로그아웃 요청을 보낸 직후 네트워크가 끊기면, 브라우저는 서버가 Redis의 refresh 세션을 폐기했는지 알 길이 없습니다. 이걸 단순한 요청 실패로 취급하면 라우터 가드나 Axios 401 인터셉터가 남아 있는 쿠키로 곧바로 refresh를 시도하고, 서버에 로그아웃이 닿지 않았던 경우 세션이 그대로 살아납니다.

단순히 메모리 플래그만 두면 새로고침 한 번에 보호가 풀리고, 현재 탭만 막으면 옆에 열어 둔 다른 탭이 refresh를 보내 버립니다. 여기에 로그아웃 버튼을 누르기 **직전에** 이미 출발한 refresh 요청이 뒤늦게 응답을 받아 원 요청을 재시도하는 경쟁 조건도 있었습니다.

## 어떤 방식을 버리고 무엇을 골랐나

- **응답 실패 시 차단 해제:** 사용자 불편은 줄지만 서버 상태를 모른 채 세션을 살려 둘 위험이 있어 제외했습니다.
- **메모리 변수나 현재 탭만 차단:** 새로고침과 다중 탭에서 쉽게 뚫려 제외했습니다.
- **일정 시간 뒤 자동 해제:** 안전한 만료 시간을 근거 있게 정할 수 없어 제외했습니다.
- **새 OAuth 로그인 성공 전까지 차단 유지:** 다소 보수적이지만, 서버 상태를 억지로 추측하지 않고 사용자가 직접 다시 로그인할 때만 풀리도록 이 방식을 택했습니다.

## 차단 플래그와 경쟁 조건 처리

```mermaid
sequenceDiagram
    participant U as 사용자
    participant A as 현재 탭
    participant S as localStorage 장벽
    participant H as HTTP/refresh
    participant B as 다른 탭

    U->>A: 로그아웃 선택
    A->>S: 요청 전에 barrier 활성화
    S-->>B: storage 이벤트로 전파
    A->>H: POST /logout
    par 진행 중이던 401 복구
        H->>H: refresh 응답 대기
    and 로그아웃 응답 유실
        H--xA: 결과 불명
    end
    H->>S: await 이후 barrier 재확인
    S-->>H: 활성 상태
    H--xH: 원 요청 재시도 중단
    B--xH: 새 refresh 중단
    Note over A,S: 확인된 로그아웃 또는 새 OAuth 성공 때만 해제
```

차단 상태는 `localStorage`에 저장하고, 같은 탭에는 커스텀 이벤트로, 다른 탭에는 `storage` 이벤트로 즉시 알립니다. 플래그는 `POST /logout` 요청을 보내기 **전에** 먼저 켜고, 서버에서 로그아웃이 정상 확인되거나 새 OAuth 로그인에 성공했을 때만 지웁니다.

세션 복구 인터셉터는 refresh를 시작하기 전에 차단 상태를 확인합니다. 코드 리뷰에서 "이미 출발한 refresh가 로그아웃 뒤에 성공해 원 요청을 다시 보내는" 경쟁 조건을 지적받은 뒤에는, `await refreshOnce()`가 끝난 직후에도 차단 상태를 한 번 더 확인하도록 막았습니다. 401 응답이 동시에 쏟아져도 refresh 요청이 중복 발사되지 않게 하는 `refreshOnce` 단일 실행 구조도 그대로 유지했습니다.

## 검증 결과

PR #167에서 포맷·린트·타입 검사·빌드와 단위 테스트 68개 파일 359건을 통과했습니다. Chromium Playwright E2E로는 정상 로그아웃, 응답 유실, 새로고침·다중 탭 동기화 시나리오 3건을 확인했고, 응답 시점을 수동으로 늦출 수 있는 refresh promise로 "refresh가 먼저 시작되고 로그아웃이 뒤따라온" 경쟁 조건 회귀 테스트도 추가했습니다. 다만 E2E는 API를 스텁으로 두고 Chromium에서만 돌렸기 때문에, 실제 Redis 장애 상황이나 Firefox·WebKit 환경까지는 아직 검증하지 못했습니다.

## 남은 한계와 돌아보기

fail-closed 방식을 골랐기 때문에 로그아웃 응답이 유실된 사용자는 한 번 더 로그인해야 할 수 있습니다. 그래도 인증 경계에서는 서버 상태를 추측해 세션을 이어 주기보다 명시적 재인증을 요구하는 편이 훨씬 안전하고 납득할 수 있는 선택이었습니다. 서버의 회원 활성 상태 검증은 refresh를 새로 내줄지 결정하는 역할이고, 클라이언트 차단 플래그는 상태가 불확실할 때 브라우저가 임의로 요청을 재개하지 못하게 막는 역할이라 둘이 함께 있어야 경계가 닫힙니다.

## 근거

- 구현 흐름: [PR #41](https://github.com/T-ravelers/NA-WA/pull/41), [PR #131](https://github.com/T-ravelers/NA-WA/pull/131), [PR #142](https://github.com/T-ravelers/NA-WA/pull/142), [PR #167](https://github.com/T-ravelers/NA-WA/pull/167), [PR #220](https://github.com/T-ravelers/NA-WA/pull/220), [Issue #134](https://github.com/T-ravelers/NA-WA/issues/134)
- 경쟁 조건: [리뷰 지적](https://github.com/T-ravelers/NA-WA/pull/167#discussion_r3762914057), [수정 답변](https://github.com/T-ravelers/NA-WA/pull/167#discussion_r3763064755), [Changes requested](https://github.com/T-ravelers/NA-WA/pull/167#pullrequestreview-4912142693)
- 최종 코드: [signOutBarrier.ts](https://github.com/T-ravelers/NA-WA/blob/43e7ddcdb6ff2de25bf820dd7196acd953f916f7/frontend/src/shared/api/signOutBarrier.ts), [sessionRecovery.ts](https://github.com/T-ravelers/NA-WA/blob/43e7ddcdb6ff2de25bf820dd7196acd953f916f7/frontend/src/shared/api/sessionRecovery.ts), [httpClient.spec.ts](https://github.com/T-ravelers/NA-WA/blob/43e7ddcdb6ff2de25bf820dd7196acd953f916f7/frontend/src/shared/api/__tests__/httpClient.spec.ts)
