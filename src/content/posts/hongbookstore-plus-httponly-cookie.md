---
title: '로그인 토큰을 HttpOnly 쿠키로 옮기며 함께 바꾼 것들'
description: 'URL과 localStorage에 있던 로그인 토큰을 HttpOnly 쿠키로 옮겼습니다. 저장 위치를 바꾸자 CSRF 방어, 토큰 재발급, 여러 탭의 동시 요청, 채팅 연결까지 함께 다시 정해야 했습니다.'
pubDate: 2027-01-02
tags:
  - hongbookstore-plus
  - auth
  - security
  - backend
  - frontend
project: hongbookstore-plus
caseOrder: 6
---

> 홍책방은 로그인 토큰을 URL로 전달하고 `localStorage`에 저장했습니다. 이를 HttpOnly 쿠키로 옮기면서 CSRF 방어와 토큰 재발급을 새로 만들었습니다. 같은 refresh 토큰으로 30개 요청을 동시에 보내도 하나만 성공하는 것까지 확인한 과정입니다.

## 토큰이 있던 곳

소셜 로그인에 성공하면 서버는 프론트엔드 주소 뒤에 access 토큰과 refresh 토큰을 붙여 보냈습니다. 알림 구독(SSE)도 URL로 토큰을 보냈습니다. URL은 브라우저 기록과 서버 로그에 남을 수 있습니다.

프론트엔드는 두 토큰을 `localStorage`에 저장했습니다. 페이지에서 실행되는 스크립트라면 무엇이든 읽을 수 있는 곳입니다. 재발급 API는 없어서, access 토큰의 유효 기간인 1시간이 지나면 다시 로그인해야 했습니다.

## 옮기기 전에 정한 순서

저장 위치만 먼저 바꿀 수는 없었습니다. 2026년 12월에 세 단계로 나눠 진행했습니다.

1. **토큰 종류 구분(PR #111):** 두 토큰의 형식이 같아 24시간짜리 refresh 토큰으로도 일반 API를 부를 수 있었습니다. 토큰에 `type`을 넣고 일반 API는 access 토큰만 받게 했습니다.
2. **API 호출 통일(PR #128):** 401을 한곳에서 처리하려면 모든 요청이 같은 클라이언트를 거쳐야 합니다.
3. **쿠키 전환(PR #134):** 한쪽만 병합하면 로그인이 끊기므로 백엔드와 프론트엔드를 한 PR로 묶었습니다.

## 쿠키로 옮기면 CSRF가 생긴다

`Authorization` 헤더는 프론트엔드 코드가 직접 넣어야 하지만, 쿠키는 브라우저가 자동으로 보냅니다. 다른 사이트가 사용자의 브라우저로 요청을 보내게 만드는 CSRF를 막아야 합니다.

| 쿠키            | 경로        | 유효 기간 | 공통 속성                  |
| --------------- | ----------- | --------- | -------------------------- |
| `access_token`  | `/`         | 1시간     | `HttpOnly`, `SameSite=Lax` |
| `refresh_token` | `/api/auth` | 24시간    | `HttpOnly`, `SameSite=Lax` |

`SameSite=Lax` 쿠키는 다른 사이트에서 보낸 `POST` 요청에 붙지 않습니다. 여기에 더해, 허용 목록에 없는 출처(Origin)의 요청은 서버가 403으로 거절합니다. refresh 토큰은 재발급과 로그아웃 주소에만 보냅니다. 로컬 HTTP에서도 동작하도록 `Secure` 속성은 요청 프로토콜(`request.isSecure()`)에 맞춰 켭니다.

대신 배포 구성에 제약이 생겼습니다. 원본 서비스처럼 프론트엔드는 `vercel.app`, 백엔드는 `run.app`에 두면 서로 다른 사이트라 쿠키가 전달되지 않습니다. 이 저장소는 로컬에서만 실행하므로 이 제약을 받아들였고, 다시 배포하려면 공통 도메인이 필요하다고 결정 기록에 남겼습니다.

## 재발급은 한 번만 성공해야 한다

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant S as 서버
    participant R as Redis

    B->>S: API 요청 (만료된 access)
    S-->>B: 401
    B->>S: POST /api/auth/refresh
    S->>R: 쓴 토큰으로 기록 (SET NX)
    R-->>S: 처음이면 성공
    S-->>B: 새 쿠키 두 개
    B->>S: 처음 요청 다시 보내기
```

재발급하면 쓴 refresh 토큰은 폐기합니다. 확인과 기록을 따로 하면 동시에 온 두 요청이 모두 통과할 수 있어, 키가 없을 때만 저장하는 Redis의 `SET NX`로 한 번에 처리했습니다. 토큰 문자열 자체를 키로 쓰므로, 같은 초에 새 토큰을 발급해도 값이 겹치지 않도록 토큰마다 고유 ID(`jti`)를 넣었습니다.

```java
long remaining = jwtTokenProvider.getExpiration(refreshToken);
if (remaining <= 0
        || !jwtTokenRedisRepository.setIfAbsent(refreshToken, "used", remaining)) {
    return Optional.empty();
}
return Optional.of(issueTokens(userId));
```

서버 검사가 엄격해지면 정상 사용자도 의도치 않게 로그아웃될 수 있습니다. 화면 하나가 API 여러 개를 부르다 함께 401을 받거나, 탭 두 개가 동시에 재발급하면 하나만 성공하고 나머지는 로그아웃됩니다. 프론트엔드에서 차례를 지키게 했습니다.

- **같은 탭:** 동시에 실패한 요청들은 재발급 한 번을 함께 기다립니다.
- **여러 탭:** 브라우저의 Web Locks API(`navigator.locks`)로 한 탭씩 재발급합니다. 뒤에 온 탭은 앞 탭이 받은 새 쿠키를 보냅니다.
- **실패 구분:** 재발급이 401을 받았을 때만 로그아웃합니다. 네트워크 오류로는 로그아웃하지 않습니다.

## 쿠키로 바꾸며 함께 고친 것

- **302 대신 401:** 서버는 인증이 없으면 로그인 화면으로 이동시켰습니다. 프론트엔드가 만료를 알아차리고 재발급할 수 있게 401을 보냅니다.
- **폐기된 토큰의 처리:** 쿠키는 로그인 화면으로 갈 때도 붙습니다. 폐기된 토큰이 있다고 요청을 거절하면 다시 로그인할 수 없으므로, 토큰이 없는 요청으로 봅니다.
- **채팅과 알림:** WebSocket 연결도 HTTP 요청으로 시작하므로 쿠키로 인증합니다. 연결 인증 방식을 바꾸면서, 끊기면 자동 재연결하고 놓친 메시지를 채우는 기능도 함께 구현했습니다.

## 검증 결과

- **자동 테스트(로컬):** 백엔드 113개, 프론트엔드 단위 13개, e2e 19개가 통과했습니다. 새로 추가한 `AuthCookieTest` 11개는 수정 전 코드에서 모두 실패했습니다.
- **동시 재발급:** 실제 Redis와 MySQL에 연결한 서버에 같은 refresh 토큰으로 30개 요청을 동시에 보냈습니다. 10번 모두 1개만 성공하고 29개는 401을 받았습니다.
- **브라우저:** access 토큰 수명을 8초로 줄이고 Chromium에서 확인했습니다. 만료된 뒤 탭 두 개를 동시에 새로고침해도 둘 다 로그인을 유지했습니다. 요청 주소, `localStorage`, `document.cookie`에는 토큰이 없었습니다.
- **리뷰에서 찾은 결함:** PR 리뷰를 맡긴 Gemini가 재발급을 처리하는 도중 토큰이 만료되는 경우를 지적했습니다. 테스트로 재현해 보니 남은 시간이 0 이하가 되면서 Redis가 `PX 0`을 오류로 거절해 401 대신 500이 나왔습니다. 위 코드처럼 `remaining <= 0`일 때 바로 거절하도록 고쳤습니다.

## 남은 한계와 돌아보기

- HttpOnly 쿠키는 스크립트가 토큰을 읽지 못하게 할 뿐입니다. 페이지에서 악성 스크립트가 실행되면 사용자의 쿠키로 요청을 보낼 수 있습니다.
- 이미 쓴 refresh 토큰이 다시 오면 그 요청만 거절합니다. 같은 로그인에서 이어진 다른 토큰까지 폐기하지는 않습니다.
- 재발급할 때마다 refresh 토큰의 24시간이 다시 시작됩니다. 로그인의 최대 유지 시간은 정하지 않았습니다.
- 로그아웃해도 다른 탭에서 이미 연 채팅과 알림 연결은 바로 끊기지 않습니다(SEC-21).
- 소셜 계정을 아직 이메일만으로 합칩니다. 공급자별 회원 ID로 구분하는 작업이 남아 있습니다(SEC-08).
- 실제 네이버·카카오·구글 로그인과 HTTPS의 `Secure` 쿠키, Safari와 Firefox에서는 확인하지 못했습니다.

토큰의 저장 위치를 바꾸는 일은 쿠키 속성 몇 개로 끝나지 않았습니다. 브라우저가 토큰을 대신 보내기 시작하자 CSRF, 재발급 순서, 배포 도메인까지 함께 정해야 했습니다.

## 근거

- 토큰 종류 구분: [이슈 #109](https://github.com/samu9nai/hongbookstore/issues/109), [PR #111](https://github.com/samu9nai/hongbookstore/pull/111)
- API 호출 통일: [PR #128](https://github.com/samu9nai/hongbookstore/pull/128)
- 쿠키 전환: [이슈 #110](https://github.com/samu9nai/hongbookstore/issues/110), [PR #134](https://github.com/samu9nai/hongbookstore/pull/134), [리뷰 기록](https://github.com/samu9nai/hongbookstore/blob/894ac2a2914f0fe51c9b2c3b25f6a5de15062c3d/docs/reviews/2026-12-30-gemini-pr134.md)
- 결정: [decisions.md](https://github.com/samu9nai/hongbookstore/blob/894ac2a2914f0fe51c9b2c3b25f6a5de15062c3d/docs/decisions.md) D-03, D-06
