---
title: '소셜 로그인 상태를 저장소별로 나누고, 구현 뒤 찾은 보안 틈 닫기'
description: 'Google·LINE OAuth 2.0/OIDC 로그인의 인가 요청·코드 교환·ID token 검증을 직접 구현하고, 임시 상태는 Redis TTL에, 회원 원본은 MySQL에 두었습니다. 구현 뒤 찾은 보안 틈 두 개는 별도 PR로 보강했습니다.'
pubDate: 2026-10-14
updatedDate: 2026-12-21
tags:
  - na-wa
  - auth
  - security
  - backend
project: na-wa
caseOrder: 2
---

> Google·LINE OAuth 2.0/OIDC 로그인을 Spring Security `oauth2Login()`에 맡기지 않고 직접 구현했습니다. 임시 인증 상태는 Redis TTL에, 회원 원본은 MySQL에 분리해 두고, 구현 뒤 발견한 콜백 바인딩 누락과 정지 회원 토큰 갱신 문제는 후속 PR로 닫았습니다.

## 배경과 맡은 범위

NA-WA는 방한 외국인 여행자가 쓰는 서비스라 Google과 LINE 로그인을 지원합니다. 팀에서 가장 먼저 뚫어야 하는 도메인 기능이었고, 프론트엔드 공용 UI가 나오기 전이라 백엔드 인증 계약부터 확정해야 했습니다. 로그인 시작부터 콜백 처리, 회원 생성, 자체 JWT 세션 발급까지 백엔드 인증 흐름 전체를 구현했고, 이후 별도 PR 두 건으로 브라우저 바인딩과 refresh 시점의 회원 상태 검사를 보강했습니다. 프론트엔드 로그아웃 차단은 [다음 사례](/posts/na-wa-sign-out-barrier/)에서 이어서 다룹니다.

## 설계할 때 걸렸던 제약

- **인증 상태마다 수명이 다릅니다.** OAuth `state`·nonce·PKCE verifier는 10분 뒤 버려도 되는 임시 값이고, 회원과 소셜 계정의 연결은 영구 데이터입니다. refresh 세션은 그 중간에 놓여 14일 동안 유지되면서 갱신할 때마다 교체됩니다.
- **이메일 기준 자동 병합은 탈취 통로가 됩니다.** 이메일이 같다는 이유로 Google과 LINE 계정을 자동으로 묶으면, 이메일 검증이 느슨한 공급자를 거쳐 남의 계정에 들어갈 수 있습니다. LINE은 애초에 이메일을 내려 주지 않는 계정도 있습니다.
- **토큰 노출 경로를 막아야 합니다.** 액세스·리프레시 토큰과 개인정보가 리다이렉트 URL, 서버 로그, `localStorage` 어디에도 남지 않아야 합니다.
- **자동 설정이 없는 환경입니다.** 백엔드는 Spring Boot 없이 Spring MVC 5.3을 WAR로 패키징해 Tomcat 9에서 실행하는 구조라, Security 필터 체인과 인증 설정도 모두 직접 배선해야 했습니다.

## 주요 설계 결정

| 결정                | 검토한 대안                               | 최종 선택                                                                                                     |
| ------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| 로그인 흐름         | Spring Security `oauth2Login()` 자동 흐름 | 인가 요청·코드 교환·콜백을 서비스 계층에 직접 구현하고, Google ID token 서명 검증에만 `NimbusJwtDecoder` 사용 |
| refresh 세션 저장소 | MySQL `auth_refresh_tokens` 테이블        | Redis 세션 (책임이 겹치던 MySQL 테이블 제거)                                                                  |
| 계정 식별 기준      | 이메일 기준 자동 병합                     | `(provider, provider_user_id)` 복합 키 기준, 이메일이 같아도 합치지 않음                                      |
| 콜백 바인딩(#220)   | 탭마다 별도 state 쿠키 발급               | 브라우저당 쿠키 1개 (두 탭 동시 로그인 시 나중 탭만 성공하지만 구현이 단순함)                                 |

저장소마다 맡는 역할을 한 줄로 떨어지게 나누는 데 초점을 맞췄습니다. MySQL은 회원과 소셜 연결의 원본, Redis는 다시 만들 수 있는 TTL 인증 상태, Spring Security는 CORS와 API 인증, Nginx는 프록시만 담당합니다.

## 구현 흐름

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant S as NA-WA 서버
    participant R as Redis
    participant P as Google·LINE
    participant M as MySQL

    B->>S: 로그인 시작
    S->>R: state·nonce·PKCE 저장 (10분 TTL)
    S-->>B: oauth_state 쿠키 + 공급자로 이동
    B->>P: 로그인
    P-->>B: 콜백으로 이동 (code, state)
    B->>S: 콜백 + oauth_state 쿠키
    S->>R: state 한 번만 소비 (읽고 삭제)
    S->>S: 쿠키 해시 상수 시간 비교
    S->>P: code 교환, ID token 검증
    S->>M: (provider, sub)로 회원 조회·생성
    S->>R: refresh 세션 저장 (토큰 해시만)
    S-->>B: HttpOnly access·refresh 쿠키
```

- **임시 state는 1회용으로 소비합니다.** 콜백이 들어오면 Redis Lua 스크립트로 state를 읽는 동시에 지워, 같은 state로 콜백을 재전송하지 못하게 막았습니다.
- **공급자 방식에 맞춰 ID token을 검증합니다.** Google은 JWK로 RS256 서명·발급자·대상·만료를 확인하고 nonce를 상수 시간으로 비교합니다. LINE은 공급자 검증 엔드포인트에 nonce를 함께 보내 확인한 뒤 발급자와 대상을 다시 대조하며, 인가 요청에 PKCE(S256)를 붙였습니다.
- **첫 로그인 동시 요청을 흡수합니다.** 같은 소셜 계정으로 두 요청이 동시에 처음 들어오면 한쪽이 유니크 제약에 걸립니다. 이때 에러로 끝내지 않고 먼저 생성된 회원을 다시 조회해 정상 흐름으로 이어 갑니다.
- **refresh 토큰은 원자적으로 교체합니다.** Redis에는 토큰 원문이 아니라 해시만 저장하고, 갱신 시 Lua 스크립트 하나로 해시를 비교한 뒤 새 토큰으로 바꿉니다. 이미 교체된 옛 토큰이 다시 들어오면 탈취·재사용으로 보고 세션을 즉시 폐기합니다.

### 구현 뒤에 발견해 닫은 두 가지 틈

- **로그인을 시작한 브라우저에서만 콜백 허용 (#220):** 로그인 시작 시 난수를 `oauth_state` 쿠키로 내려 주고, Redis에는 그 SHA-256 해시만 저장합니다. 콜백 요청에 쿠키가 없거나 해시가 다르면 공급자와 통신하기 전에 바로 거절합니다. 공급자 콜백은 외부 사이트에서 돌아오는 페이지 이동(top-level navigation)이라, 운영 환경에서 `SameSite=Strict`를 쓰면 쿠키가 빠지면서 로그인이 조용히 실패합니다. 그래서 이 쿠키만 `SameSite=Lax`로 고정했습니다.
- **refresh 직전에 회원 상태 확인 (#142):** 초기 구현에서는 정지되거나 탈퇴한 회원도 유효한 refresh 토큰만 있으면 새 토큰을 받을 수 있었습니다. 회전 직전에 MySQL에서 회원 상태를 읽고 `ACTIVE`일 때만 갱신하도록 바꿨으며, DB 조회가 실패하거나 상태를 판별할 수 없으면 갱신을 거절합니다.

## 검증 결과

- **#41:** 로컬 MySQL·Redis 통합 테스트를 포함해 백엔드 테스트 148건이 통과했습니다. 실제 Google·LINE 계정으로 브라우저 로그인 왕복과 `/auth/me` 응답을 확인했고, 같은 LINE 계정으로 다시 로그인했을 때 회원 ID가 유지되고 연결 행이 1건만 남는 것도 검증했습니다.
- **#142:** 회원 상태 검사 호출을 임시로 지웠을 때 정지 회원 회귀 테스트가 실제로 실패하는 것을 먼저 확인한 뒤 되돌렸습니다.
- **#220:** 인증·설정 테스트 160건이 통과했고, Redis 통합 테스트 5건이 건너뛰지 않고 실행됐는지 XML 리포트의 `skipped=0`으로 확인했습니다.
- 세 PR 모두 원격 CI를 통과했습니다.

## 남은 한계와 돌아보기

#220을 고친 뒤에는 로컬에 Google·LINE 공급자 비밀값이 없어 실제 Tomcat 기동과 브라우저 로그인 왕복까지는 직접 돌려 보지 못했습니다. 그래서 PR 본문에 8단계 스모크 테스트 절차를 남기고 팀원에게 병합 전 확인을 부탁했습니다. #142 역시 로컬에서 MySQL·Redis 통합 테스트를 띄우지 못해 CI 결과로 대체했습니다.

설계상 남은 한계도 있습니다. 정지된 회원이라도 이미 발급받은 access token은 남은 만료 시간(15분) 동안 유효하며, 회원별 세션 색인이나 access token 즉시 폐기는 프로젝트 범위 밖으로 두었습니다. MySQL 상태 조회와 Redis 토큰 회전은 서로 다른 저장소라 분산 트랜잭션으로 묶지 않았습니다.

기능이 돌아가는 시점에도 보안 틈은 늘 남아 있었고, 그때마다 이슈를 쪼개 후속 PR로 닫으면서 확인한 범위와 못 한 범위를 솔직하게 남긴 것이 팀 협업에 가장 큰 도움이 됐습니다.

## 근거

- 구현: [PR #41](https://github.com/T-ravelers/NA-WA/pull/41), [Issue #23](https://github.com/T-ravelers/NA-WA/issues/23)
- 보강: [PR #220](https://github.com/T-ravelers/NA-WA/pull/220)(콜백 브라우저 바인딩), [PR #142](https://github.com/T-ravelers/NA-WA/pull/142)(refresh 회원 상태 검증)
- 운영 문서: [AUTHENTICATION.md](https://github.com/T-ravelers/NA-WA/blob/main/backend/docs/AUTHENTICATION.md)
