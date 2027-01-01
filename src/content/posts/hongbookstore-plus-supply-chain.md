---
title: '의존성 취약점 75건을 제거·대기 정책·audit로 0건까지 정리한 기록'
description: '쓰지 않는 패키지는 업데이트 대신 지우고, Renovate가 놓치는 전이 의존성 취약점은 pnpm audit로 따로 찾아 직접 49건과 전이 26건을 모두 해소했습니다.'
pubDate: 2026-10-30
updatedDate: 2027-01-02
tags:
  - hongbookstore-plus
  - security
  - dependencies
  - renovate
project: hongbookstore-plus
caseOrder: 4
---

> 이어받은 프론트엔드에는 직접 의존성 취약점 49건과 전이 의존성 취약점 26건이 있었습니다. 무작정 전체 패키지를 최신으로 올리지 않고, 쓰지 않는 패키지 7개를 먼저 덜어 낸 뒤 3일 릴리스 대기 정책과 `pnpm audit`를 함께 써서 취약점 75건을 0건으로 줄였습니다.

## 이어받은 취약점과 함정

홍책방 프론트엔드를 이어받았을 때 Renovate OSV 조회에서 직접 의존성 공개 취약점(GHSA)이 49건 잡혔습니다(axios 35, vite 5, postcss 4, next-auth 3, http-proxy-middleware 2). 여기서 다루는 것은 외부 npm 패키지의 공급망 취약점이며, 애플리케이션 코드의 권한·인증 결함과는 별개의 트랙입니다.

취약점을 없애는 가장 손쉬운 방법은 lockfile을 지우고 전부 최신 버전으로 다시 설치하는 것입니다. 하지만 앞서 패키지 매니저를 pnpm으로 옮길 때 확인해 보니, lockfile을 새로 만들면 런타임 의존성 25개가 한꺼번에 올라가면서(PR #9) 취약점과 무관한 동작 변화가 뒤섞였습니다. 게다가 방금 배포된 따끈한 패키지를 곧바로 받는 것은 그 자체로 공급망 공격에 노출될 위험이 있습니다.

그래서 세 가지 순서로 접근했습니다. **안 쓰는 패키지는 업데이트 대신 지우고**, 꼭 올려야 하는 패키지는 **semver 범위 안에서 최소한만 올리며**, 새 버전은 **공개 후 3일이 지난 것만** 받기로 했습니다.

## 단계별 정리 과정

- **Renovate 대기 정책과 메이저 묶음 설정 (PR #16):** 새 버전은 공개 후 3일이 지나야 PR을 열도록 `minimumReleaseAge`를 설정했습니다. pnpm의 기본 1일 대기 옵션은 non-strict라 Renovate가 올린 버전을 막아 주지 못하기 때문입니다. OSV 취약점 알림을 켜고, peer 의존성이 얽힌 메이저 업데이트는 3개 그룹(i18next, vite, spring boot)으로 묶어 대시보드에서 승인한 뒤에만 PR이 열리게 했습니다.
- **미사용 의존성 먼저 제거 (PR #23):** 코드 전체를 훑어 실제로 쓰지 않는 패키지 7개(`next-auth`, `http-proxy-middleware`, `dotenv`, `zod`, `@tanstack/react-query`, `react-kakao-maps-sdk`, `@vercel/speed-insights`)를 지웠습니다. 취약점이 있던 `next-auth`와 `http-proxy-middleware`는 버전을 올릴 필요도 없이 제거만으로 끝났습니다.
- **남은 직접 의존성 보안 업데이트 (PR #25):** 실제로 쓰는 패키지 중 취약점이 남은 세 개는 Renovate 보안 PR(postcss #19, axios #21, vite #22)로 패치했습니다.
- **Renovate가 못 본 전이 의존성 26건 해소 (PR #27):** 여기서 도구 한계를 하나 확인했습니다. Renovate의 OSV 조회는 직접 의존성만 보고 전이 의존성 취약점은 잡지 못했습니다. `pnpm audit`를 따로 돌려 전이 의존성 취약점 26건(high 15, moderate 8, low 3)을 찾아냈고, `package.json` 범위는 건드리지 않은 채 lockfile만 semver 범위 안에서 갱신해 해소했습니다. 수동으로 올린 전이 패키지에도 똑같이 3일 대기 기준을 적용했습니다.

## 검증 결과

- 10월 3일(#25) 기준 Renovate Dependency Dashboard의 직접 의존성 취약점이 49건에서 0건이 됐습니다.
- 10월 8일(#27) 기준 전이 의존성 26건을 해소한 뒤 `pnpm audit`에서 `No known vulnerabilities found`를 확인했습니다.
- 미사용 패키지 제거 PR(#23)에서는 lockfile 패키지가 396개에서 300개로 줄었고, 추가되거나 버전이 바뀐 패키지는 0개였으며, 메인 청크 해시도 그대로였습니다.
- 전이 의존성 갱신(#27) 전후로 6개 화면의 1280×800 캡처 PNG를 바이트 단위로 비교해 완전히 일치하고 `pageerror`가 0건임을 확인했습니다.

## 남은 한계와 돌아보기

- 남은 취약점이 없다는 결과는 해당 PR 시점의 스냅샷입니다. 이후 새로 공개되는 CVE는 Renovate 보안 PR과 3일 대기 정책으로 계속 추적하고 있습니다.
- 화면 캡처 비교는 가짜 API 응답 기준이라 실제 백엔드를 붙인 흐름까지는 확인하지 못했습니다.
- 애플리케이션 코드 쪽 권한·인증 백로그는 별도 트랙으로 나눠 순차적으로 다루고 있으며, 10월 29일에 구해요 작성자 검사(SEC-02, [PR #82](https://github.com/samu9nai/hongbookstore/pull/82))와 채팅 REST API 참가자 검사(SEC-04, [PR #84](https://github.com/samu9nai/hongbookstore/pull/84))를 먼저 반영했습니다. 12월 22일에는 회원 API의 이메일 노출(SEC-01, [PR #90](https://github.com/samu9nai/hongbookstore/pull/90)), 알림 구독 인증(SEC-03, [PR #100](https://github.com/samu9nai/hongbookstore/pull/100)), 채팅 STOMP의 인증과 참가자 검사(SEC-04, [PR #102](https://github.com/samu9nai/hongbookstore/pull/102))까지 고쳐 P0 보안 결함 4건을 모두 해소했습니다.

버전을 올리기 전에 "이 패키지를 정말 쓰고 있나"부터 확인하니, 불필요한 업데이트 대신 패키지 96개 분량의 의존성 트리 자체를 덜어 낼 수 있었습니다. 또 Renovate 대시보드가 0건이라고 해서 안심하지 않고 `pnpm audit`를 교차 실행해 본 덕분에, 자동화 도구 하나가 놓치고 있던 전이 취약점 26건까지 같이 정리할 수 있었습니다.

## 근거

- 업데이트 정책: [PR #16](https://github.com/samu9nai/hongbookstore/pull/16)
- 미사용 의존성 제거: [PR #23](https://github.com/samu9nai/hongbookstore/pull/23)
- 직접 의존성: [PR #19](https://github.com/samu9nai/hongbookstore/pull/19), [PR #21](https://github.com/samu9nai/hongbookstore/pull/21), [PR #22](https://github.com/samu9nai/hongbookstore/pull/22), [PR #25](https://github.com/samu9nai/hongbookstore/pull/25)
- 전이 의존성: [PR #27](https://github.com/samu9nai/hongbookstore/pull/27)
