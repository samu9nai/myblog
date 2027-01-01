---
name: 홍책방 고도화
summary: 팀 졸업 프로젝트 홍책방을 이어받아 빌드·CI·의존성을 정비하고, 프론트엔드 앱 소스 TypeScript 전환과 보안 결함 수정을 단계적으로 진행 중인 개인 프로젝트
period:
  start: 2026-10
kind: solo
basedOn: hongbookstore
role:
  - 결함 분석 교차 검토, 백로그와 결정 기록 관리
  - 저장소 레이아웃 재구성과 빌드 도구 이전 (Gradle Kotlin DSL, pnpm 워크스페이스), 전후 결과물 비교 검증
  - CI, 커밋 훅, 의존성 업데이트 자동화 (GitHub Actions, husky와 lint-staged, Renovate), 바뀐 파일 기준 린트 게이트
  - 미사용 패키지 제거, Renovate 직접 의존성 경고 49건과 pnpm audit 전이 의존성 경고 26건 해소
  - 메이저 업데이트 (Spring Boot 4.1, Vite 8, i18next 26)와 화면 캡처·빌드 비교 검증
  - 프론트엔드 앱 소스 JavaScript 60개 파일을 10개 PR로 나눈 TypeScript strict 전환
  - 회원·구해요·채팅·알림 API의 인증과 권한 검사 보강(SEC-01~04), 로그인 토큰의 HttpOnly 쿠키 전환(SEC-06), AI 코딩 에이전트 작업 규칙·검증 기준 설계
stack:
  - Gradle (Kotlin DSL)
  - pnpm
  - GitHub Actions
  - Renovate
  - Spring Boot 4.2.1
  - React 19
  - Java 21
  - Spring Security
  - Spring Data JPA
  - MySQL
  - Redis
  - Flyway
  - Testcontainers
  - Vite 8
  - TypeScript 7
  - oxlint
  - Vitest
  - Playwright
links:
  repo: https://github.com/samu9nai/hongbookstore
order: 4
---

졸업 프로젝트로 만든 [홍책방](/projects/hongbookstore/)을 이어받아 혼자 정비하고 있습니다. 서비스를 다시 띄워 운영하려는 것이 아니라, 기존 스택을 유지한 채 보안·정합성·유지보수성을 단계적으로 끌어올리는 작업입니다.

처음에는 Claude와 Codex 두 코딩 에이전트의 코드 분석을 교차 검토해 결함 백로그를 세우고, 정책 판단이 필요한 항목은 결정 기록으로 따로 뺐습니다. 그다음 보안 코드를 바로 건드리기 전에 저장소 구조, 빌드 스크립트, CI, 의존성 관리 체계부터 정비했습니다.

이어서 Vite 8·i18next 26·Spring Boot 4.1 같은 메이저 업데이트와 프론트엔드 앱 소스의 TypeScript strict 전환을 마쳤습니다. 단계마다 비압축 빌드 결과나 화면 캡처를 전후로 비교해 기존 동작이 바뀌지 않았는지 확인했습니다. 코드 작성과 리뷰의 상당 부분은 AI 코딩 에이전트를 활용했고, 저는 에이전트가 따를 작업 규칙과 검증 기준을 정하고 결정과 병합을 맡았습니다.

보안 결함 중에서는 구해요 글·댓글의 작성자를 로그인 주체로 확인하도록 고쳤고([PR #82](https://github.com/samu9nai/hongbookstore/pull/82)), 채팅은 REST API([PR #84](https://github.com/samu9nai/hongbookstore/pull/84))와 STOMP([PR #102](https://github.com/samu9nai/hongbookstore/pull/102)) 모두 방 참가자만 쓸 수 있게 막았습니다. 회원 API의 이메일 노출을 막고([PR #90](https://github.com/samu9nai/hongbookstore/pull/90)) 알림 구독에도 인증을 붙였으며([PR #100](https://github.com/samu9nai/hongbookstore/pull/100)), 로그인 토큰은 `localStorage`에서 HttpOnly 쿠키로 옮겼습니다([PR #134](https://github.com/samu9nai/hongbookstore/pull/134)). 남은 결함은 백로그의 우선순위에 따라 계속 고치고 있습니다.
