---
title: '인증된 쓰기 1건이 요청 3건이 되던 이유: STATELESS와 CSRF 쿠키'
description: 'Spring Security 5.8의 STATELESS 설정에서는 인증된 요청마다 XSRF-TOKEN 쿠키가 바뀌었습니다. 요청 범위 저장소로 회전을 멈추고, 함께 사라지는 로그인 시점의 토큰 교체를 OAuth 콜백으로 옮겼습니다.'
pubDate: 2027-01-02
tags:
  - na-wa
  - backend
  - spring-security
  - csrf
  - testing
project: na-wa
caseOrder: 10
---

> 인증된 요청이 한 번 지나갈 때마다 서버가 CSRF 쿠키를 바꿨습니다. 프론트엔드가 캐시한 토큰은 바로 무효가 됐고, 쓰기 1건이 요청 3건이 됐습니다. 오류 없이 요청 수만 늘어나던 원인을 없애고, 로그인할 때의 토큰 교체는 따로 지킨 기록입니다.

## 배경과 맡은 범위

NA-WA는 JWT를 HttpOnly 쿠키에 담아 인증합니다. 쿠키는 브라우저가 자동으로 보내므로, 쓰기 요청에는 CSRF 토큰도 필요합니다. 프론트엔드는 `GET /api/v1/auth/csrf`로 받은 토큰을 변수에 캐시하고 쓰기마다 헤더에 넣습니다. 서버가 `403 AUTH-005`를 보내면 토큰을 다시 받아 한 번 더 시도합니다.

이 문제는 팀원들이 먼저 찾았습니다. 부하 테스트 환경을 만드는 PR #411의 리뷰에서 한 팀원이 쿠키가 바뀌는 원인과 고칠 방향을 짚었고, 다른 팀원이 이슈 #449로 정리했습니다. 저는 정규 프로젝트가 끝난 뒤 후속 정비 과정인 2026년 11월에 이 이슈를 맡아 재현, 소스 확인, 수정과 검증을 했습니다.

## 쓰기 1건이 3건이 되는 과정

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant S as 서버

    B->>S: 인증된 GET
    S-->>B: XSRF 쿠키를 새 값으로 교체
    B->>S: POST (캐시한 옛 토큰)
    S-->>B: 403 AUTH-005
    B->>S: GET /auth/csrf
    S-->>B: 새 토큰
    B->>S: POST (새 토큰)
    S-->>B: 200
```

재시도는 자동이라 사용자에게는 오류가 보이지 않습니다. 부하 테스트에서도 드러나지 않았습니다. k6 스크립트는 쓰기 전에 쿠키에서 토큰을 매번 다시 읽어, 토큰을 캐시하는 브라우저와 다르게 동작했습니다.

기존 `SecurityConfigTest`는 오히려 "성공한 쓰기 뒤에는 쿠키를 갈아 끼운다"를 기댓값으로 고정하고 있었습니다.

## STATELESS가 매 요청을 새 로그인으로 보는 이유

Spring Security 5.8.16 소스에서 이슈의 설명을 확인했습니다.

1. `STATELESS`로 설정하면 `SessionManagementConfigurer`가 체인 전체의 인증 컨텍스트 저장소로 `NullSecurityContextRepository`를 등록합니다. 이 저장소는 아무것도 저장하지 않습니다.
2. `SessionManagementFilter`는 저장소에 인증 컨텍스트가 없는데 현재 요청이 인증돼 있으면 방금 로그인했다고 판단합니다.
3. 로그인으로 판단하면 `CsrfAuthenticationStrategy`가 `XSRF-TOKEN` 쿠키를 지우고 새로 발급합니다.

JWT 인증은 요청마다 일어납니다. 그래서 모든 인증 요청이 로그인으로 보였습니다. 인증 없이 보낸 `GET`에서는 쿠키가 바뀌지 않았습니다.

## 오판을 없애고, 교체는 로그인으로 옮기기

`JwtAuthenticationFilter`가 인증한 컨텍스트를 요청 범위 저장소에 남기게 했습니다. 여기에 담긴 컨텍스트는 요청이 끝나면 사라지므로 세션은 여전히 만들지 않습니다. `SecurityConfig`가 이 필터를 생성자로 받기 때문에, 순환 참조를 피하려고 저장소 빈은 `static`으로 두었습니다.

```java
@Bean
public static SecurityContextRepository securityContextRepository() {
    return new RequestAttributeSecurityContextRepository();
}
```

```java
SecurityContextHolder.getContext().setAuthentication(authentication);
securityContextRepository.saveContext(
        SecurityContextHolder.getContext(), request, response);
```

여기서 끝내면 빠지는 것이 있습니다. 로그인 전에 받은 CSRF 토큰은 로그인 뒤에 쓰지 못해야 합니다. 지금까지는 요청마다 토큰이 교체된 덕분에 로그인 직후에도 자연스럽게 새 토큰을 받았습니다. 회전을 멈추면 이 교체도 사라집니다. 그래서 OAuth 콜백이 로그인에 성공하면 쿠키를 직접 지우게 했습니다.

```java
csrfTokenRepository.saveToken(null, request, response);
```

콜백 뒤에는 페이지가 새로 열려 프론트엔드의 캐시도 비어 있습니다. 첫 쓰기 전에 `/csrf`를 한 번만 더 부르면 됩니다.

### 한 줄짜리 대안을 고르지 않은 이유

리뷰에서 팀원이 더 짧은 방법을 물었습니다.

```java
.sessionAuthenticationStrategy(new NullAuthenticatedSessionStrategy())
```

CSRF 설정에 이 한 줄을 넣어도 회전은 멈춥니다. 그래도 저장소를 바꾸는 쪽을 유지했습니다.

- 세션 관리 필터는 여전히 매 요청을 새 로그인으로 봅니다. 나중에 세션 전략을 더하면 그것도 매 요청 실행됩니다.
- 어느 방법이든 로그인 시점의 교체는 콜백이 맡아야 합니다. 설정이 빠지면 오류 없이 요청 3건으로 돌아가는 것도 같으므로, 재현 테스트와 문서도 똑같이 필요합니다.

저장소를 바꾸는 방식에도 대가는 있습니다. 체인 전체의 저장소가 바뀌어 같은 요청의 ERROR 디스패치에서도 인증 컨텍스트가 보입니다. 5.8의 `AuthorizationFilter`는 기본값으로 ERROR 디스패치를 건너뛰므로 권한 판정은 달라지지 않습니다.

## 검증 결과

수정 전 `main`과 수정한 브랜치의 WAR를 로컬 Tomcat 9와 MySQL 8.4에서 각각 실행했습니다. 토큰을 캐시하고, 인증된 `GET`을 두 번 보낸 뒤, 캐시한 토큰으로 `POST`를 보냈습니다.

| 단계                                       | 수정 전                        | 수정 후 |
| ------------------------------------------ | ------------------------------ | ------- |
| 인증된 `GET`(2회 모두)의 XSRF `Set-Cookie` | 2줄 (삭제, 새 값)              | 0줄     |
| 캐시한 토큰으로 보낸 `POST`                | `403` → `/csrf` → 재시도 `200` | `200`   |
| **쓰기 1건의 요청 수**                     | **3**                          | **1**   |

같은 순서를 옮긴 재현 테스트는 수정 전 코드에서 실패하고 수정 뒤 통과했습니다. 로컬 전체 빌드의 테스트 1,149건에서도 실패가 없었습니다(155건은 게이트 통합 테스트라 건너뜀).

이 수정은 한 줄이 빠져도 오류가 나지 않습니다. 그래서 고친 부분을 하나씩 되돌려 테스트가 잡는지 확인했습니다.

| 되돌린 부분               | 결과                                  |
| ------------------------- | ------------------------------------- |
| 필터의 `saveContext` 호출 | `SecurityConfigTest` 2건 실패         |
| 저장소 등록               | 같은 2건 실패                         |
| 콜백의 쿠키 삭제          | `AuthControllerTest` 콜백 테스트 실패 |

## 남은 한계와 돌아보기

- 전후 비교는 브라우저의 요청 순서를 스크립트로 흉내 낸 것입니다. 실제 브라우저에서 요청 수를 세지는 않았습니다.
- 실제 Google·LINE 로그인으로 콜백의 쿠키 삭제를 확인하지 않았습니다. 이 동작은 `AuthControllerTest`로만 확인했습니다.
- 프론트엔드의 403 재시도는 남겨 두었습니다. 토큰이 바뀌는 다른 경우에 필요합니다.
- Spring Security 6은 `STATELESS`에서 `SessionManagementFilter`를 기본으로 등록하지 않습니다. 버전을 올리면 이 저장소 설정이 계속 필요한지 다시 확인해야 합니다.

매 요청 바뀌던 쿠키는 낭비였지만, 그 안에는 로그인할 때 토큰을 바꾸는 필요한 동작도 들어 있었습니다. 불필요한 동작을 멈출 때는 그것이 우연히 지켜 주던 것이 무엇인지 함께 확인해야 했습니다.

## 근거

- 처음 원인을 짚은 리뷰: [PR #411 댓글](https://github.com/T-ravelers/NA-WA/pull/411#issuecomment-5381314610)
- 문제 정리와 재현: [이슈 #449](https://github.com/T-ravelers/NA-WA/issues/449), [재현 댓글](https://github.com/T-ravelers/NA-WA/issues/449#issuecomment-6953678580)
- 수정과 전후 비교: [PR #609](https://github.com/T-ravelers/NA-WA/pull/609)
- 인증 문서: [AUTHENTICATION.md](https://github.com/T-ravelers/NA-WA/blob/1cb6710de286a09d659a2ce6cdc0c39732d351b6/backend/docs/AUTHENTICATION.md)
