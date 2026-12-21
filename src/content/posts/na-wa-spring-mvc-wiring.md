---
title: 'Spring Boot 없이 Spring MVC 5.3 WAR를 직접 배선하며 확인한 것들'
description: 'Spring Boot 자동 설정 없이 DispatcherServlet, Root·Servlet 컨텍스트, BOM 버전 정렬, HikariCP·Flyway·MyBatis·Security·Swagger를 직접 등록해 Tomcat 9용 WAR 구조를 잡았습니다.'
pubDate: 2026-12-21
tags:
  - na-wa
  - backend
  - spring
  - gradle
project: na-wa
caseOrder: 1
---

> NA-WA 백엔드는 Spring Boot가 아니라 `spring-framework-bom 5.3.39` 위에 WAR로 패키징해 Tomcat 9에서 실행하는 구조였습니다. 자동 설정이 한 줄도 없는 상태에서 Root·Servlet 컨텍스트 경계, Java 17 바이트코드·BOM 정렬, MyBatis·Flyway 초기화 순서, Swagger 서블릿 등록까지 직접 배선한 기록입니다.

## 왜 Spring Boot 없이 시작했나

KB IT's Your Life 7기 과정과 팀 합의에 따라 NA-WA 백엔드는 Spring Boot 스타터 대신 순수 Spring Framework 5.3(WAR) + Tomcat 9 구성을 택했습니다. 평소 `spring-boot-starter-web` 한 줄이면 숨어서 처리되던 서블릿 부팅, 필터 체인 등록, 의존성 버전 조합, 정적 리소스 매핑을 모두 코드로 직접 연결해야 했습니다.

저는 백엔드 초기 구성(#2), Java 17 빌드와 의존성 호환성 정비(#20), Swagger 서블릿 컨텍스트 등록(#32), 그리고 이어지는 Spring Security·Redis 배선(#41)을 맡았습니다. 제 몫은 Tomcat 9에서 실행할 WAR 패키징과 애플리케이션 배선까지였고, Docker·EC2 배포 파이프라인은 다른 팀원이 담당했습니다(#6).

## 자동 설정이 없을 때 바로 드러난 문제들

- **컨텍스트가 둘로 나뉩니다.** `DispatcherServlet`이 관리하는 Servlet 컨텍스트와 `ContextLoaderListener`가 관리하는 Root 컨텍스트가 분리돼 있어, 빈을 잘못된 쪽에 등록하면 컨트롤러가 스캔되지 않거나 Swagger UI가 아예 열리지 않습니다.
- **의존성 버전을 직접 맞춰야 합니다.** Boot의 parent BOM이 없으므로 Spring 5.3(`javax`), Spring Security 5.8, Flyway, Log4j2, Jackson, AWS SDK v2 버전이 서로 충돌하지 않게 BOM을 일일이 고정해야 했습니다.
- **WAR에 들어가면 안 되는 라이브러리가 섞여 있었습니다.** 초기 마이그레이션 직후에는 `javax.servlet-api`가 WAR에 묶이거나, 실제로 쓰지 않는 JSP/JSTL·Taglibs·AspectJ·log4jdbc·Xerces 같은 레거시 의존성이 그대로 딸려 들어가 있었습니다.
- **초기화 순서를 코드로 강제해야 합니다.** DB 마이그레이션(Flyway)이 끝나기 전에 MyBatis `SqlSessionFactory`가 먼저 뜨면 스키마와 매퍼가 어긋날 수 있습니다.

## Root와 Servlet 컨텍스트 배선 구조

```mermaid
flowchart TD
    W[WebConfig<br/>AbstractAnnotationConfigDispatcherServletInitializer] --> R[Root Context<br/>RootConfig · SecurityConfig · RedisConfig]
    W --> S[Servlet Context<br/>ServletConfig · SwaggerConfig]
    R --> H[HikariDataSource]
    H --> F[Flyway migrate]
    F --> M[SqlSessionFactory / MyBatis]
    H --> T[DataSourceTransactionManager]
    S --> C[EnableWebMvc · Controllers]
    S --> SW[Swagger Docket · /swagger-ui.html]
```

### 1. 컨텍스트 역할 분리 (`WebConfig`, `RootConfig`, `ServletConfig`)

`WebConfig`가 `AbstractAnnotationConfigDispatcherServletInitializer`를 상속해 `DispatcherServlet`을 `/`에 매핑하고, Root와 Servlet 설정 클래스를 명확히 나눴습니다.

- **Root 컨텍스트(`RootConfig`)**: 서비스·리포지토리·인프라 계층이 공유하는 `HikariDataSource`, `Flyway`, `SqlSessionFactory`, `DataSourceTransactionManager`와 `RedisConfig`, `SecurityConfig`를 올렸습니다. 특히 `sqlSessionFactory(DataSource dataSource, Flyway flyway)`처럼 `Flyway` 빈을 메서드 파라미터로 받게 해, V1부터 마이그레이션이 끝난 뒤에야 MyBatis가 초기화되도록 순서를 고정했습니다.
- **Servlet 컨텍스트(`ServletConfig`, `SwaggerConfig`)**: `@EnableWebMvc`와 도메인별 컨트롤러 패키지 스캔, Swagger 정적 리소스 매핑을 두었습니다.

### 2. Java 17 바이트코드 계약과 WAR 다이어트 (#20)

빌드 머신마다 JDK가 달라도 Tomcat 9(JRE 17)과 바이트코드 계약이 어긋나지 않도록 Gradle Java toolchain과 `options.release = 17`을 함께 걸어 클래스 파일 major version 61을 고정했습니다.

의존성은 `spring-framework-bom 5.3.39`, `spring-security-bom 5.8.16`, `log4j-bom 2.26.1`, `jackson-bom 2.22.1`, `aws-sdk-bom 2.46.7`으로 직접 정렬했습니다. 또 Tomcat이 런타임에 제공하는 `javax.servlet-api`는 `compileOnly`로 내려 WAR에서 빼고, 쓰지 않는 JSP/JSTL·Taglibs·AspectJ·log4jdbc·Xerces 의존성과 설정을 정리했습니다.

### 3. Swagger는 왜 Servlet 컨텍스트에 등록했나 (#32)

저장소에 Springfox Swagger 2.9.2 의존성은 이미 있었지만 활성화 설정과 정적 리소스 매핑이 없어 문서가 열리지 않았습니다. 컨트롤러 핸들러 매핑을 읽는 `SwaggerConfig`(`Docket`, `/api/**`만 노출)는 Root가 아니라 **Servlet 컨텍스트**에 명시적으로 등록했고, `ServletConfig`의 `addResourceHandlers`에 `/swagger-ui.html`과 `/webjars/**` 경로를 연결했습니다. 이후 #41에서 Spring Security를 붙일 때 이 네 경로(`/v2/api-docs`, `/swagger-resources/**`, `/swagger-ui.html`, `/webjars/**`)의 접근 정책도 함께 이어서 검토할 수 있게 PR에 체크리스트로 남겼습니다.

## 검증 결과

- **PR #20 (빌드·WAR·마이그레이션 검증):**
  - `./gradlew test war --rerun-tasks --no-daemon` 성공 및 생성 클래스 major version `61` 확인
  - WAR 내부에서 `javax.servlet-api`, JSP/JSTL, AspectJ, log4jdbc, Xerces가 제외되고, `springfox-swagger2`·`springfox-swagger-ui`는 보존된 것 확인
  - `dependencyInsight`로 Flyway 12.11.0, JJWT 0.13.0, Log4j 2.26.1, Jackson 2.22.1 정렬 확인
  - 격리된 MySQL 8.4 + Tomcat 9(JRE 17) 환경에서 V1 최초 마이그레이션과 재기동 멱등성(`Schema ... is up to date. No migration necessary.`) 확인
- **PR #32 (Swagger 컨텍스트·리소스 검증):**
  - `WebApplicationContext` 기반 테스트 6건을 추가해 `SwaggerConfig` 등록, `/api/**` 필터, `/v2/api-docs`, `/swagger-resources`, `/swagger-ui.html`, `/webjars/**` JS 응답이 모두 HTTP 200임을 검증

## 남은 한계와 돌아보기

PR #20을 격리 Compose로 처음 띄웠을 때 MySQL healthcheck 통과 직후 외부 TCP 수신 준비 전에 백엔드가 접속을 시도하는 부팅 경합이 한 차례 있었고, MySQL 준비 후 재기동에서 정상 기동을 확인했습니다. PR #32 시점에는 로컬 Docker 데몬이 꺼져 있어 Tomcat 브라우저 스모크 테스트 대신 `WebApplicationContext` 테스트 6건으로 대체했습니다.

Spring Boot를 쓸 때는 스타터와 `application.yml` 몇 줄 뒤에 가려져 있던 것들—Root와 Servlet 컨텍스트의 경계, 서블릿 컨테이너 제공 스코프(`compileOnly`), 빈 초기화 순서 강제, 정적 리소스 핸들러 등록—을 손으로 한 번 엮어 보고 나니, 이후 소때잡이나 홍책방에서 Spring Boot를 다룰 때도 자동 설정이 내부에서 무엇을 대신하고 있는지 훨씬 또렷하게 읽히기 시작했습니다.

## 근거

- 초기 구성 및 정비: [PR #2](https://github.com/T-ravelers/NA-WA/pull/2), [PR #20](https://github.com/T-ravelers/NA-WA/pull/20)(Java 17·BOM·WAR 정리), [PR #32](https://github.com/T-ravelers/NA-WA/pull/32)(Swagger 서블릿 등록)
- 설정 코드: [build.gradle](https://github.com/T-ravelers/NA-WA/blob/main/backend/build.gradle), [WebConfig.java](https://github.com/T-ravelers/NA-WA/blob/main/backend/src/main/java/me/nawa/config/WebConfig.java), [RootConfig.java](https://github.com/T-ravelers/NA-WA/blob/main/backend/src/main/java/me/nawa/config/RootConfig.java), [ServletConfig.java](https://github.com/T-ravelers/NA-WA/blob/main/backend/src/main/java/me/nawa/config/ServletConfig.java)
