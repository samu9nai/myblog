---
title: '이름만 바꿨는데 적립액 2만 원이 사라졌다 — Hibernate lost update 재현과 수정'
description: 'Hibernate가 엔티티 전체 컬럼을 UPDATE해 다른 트랜잭션이 더한 실적을 덮어쓰는 lost update를 실제 PostgreSQL에서 재현하고, 수정을 되돌리면 테스트가 실패하는 것까지 확인했습니다.'
pubDate: 2026-10-14
updatedDate: 2026-12-21
tags:
  - jittaejap
  - backend
  - jpa
  - concurrency
  - testing
project: jittaejap
caseOrder: 2
---

> 목표 이름만 고치는 `PUT /goals/{id}` 요청이 월간 리포트 확정이 그사이 더해 둔 절감 실적 20,000원을 `0`으로 덮어쓰는 문제를 실제 PostgreSQL에서 재현했습니다. `@DynamicUpdate`로 바뀐 컬럼만 갱신하도록 고친 뒤, 동료 리뷰에서 추가로 찾아낸 엔티티 세 종까지 모두 재현 테스트로 고정했습니다.

## 배경과 문제 발견

소때잡에서는 사용자가 절약 목표를 세우고, 월간 리포트가 확정되면 그달 절감액이 목표 실적(`currentAmount`)에 자동으로 더해집니다. 제가 월간 리포트와 목표 실적 배분을 구현한 PR(#32)을 올렸을 때, 리뷰를 보던 팀원이 "목표 이름을 바꾸는 요청과 실적 배분이 겹치면 실적이 날아갈 수 있다"고 짚어 주었습니다. 이 지적을 이슈 #36으로 따로 떼어 내고 재현과 수정을 맡았습니다.

## 왜 실적이 덮어써졌나

실적 배분은 `current_amount = current_amount + ?` 형태의 JPQL로 DB에서 원자적으로 더합니다. 문제는 목표 수정 API(`PUT /goals/{id}`) 쪽이었습니다. 이 API는 `Goal` 엔티티를 조회해 이름만 바꾸지만, Hibernate 기본 더티 체킹은 변경 여부와 상관없이 **엔티티의 모든 컬럼**을 UPDATE 문에 싣습니다. 결국 `PUT` 트랜잭션이 자기가 먼저 읽어 둔 옛 `currentAmount`(0)를 그대로 다시 써 버립니다.

```text
Tx1 (월간 리포트 확정)  update goals set current_amount = current_amount + 20000
Tx2 (이름만 변경)       select goal (current = 0) … update goals set name = …, current_amount = 0
                        → 20,000원 실적이 사라짐
```

API 명세에는 "`currentAmount`를 생략하면 기존 값을 유지한다"고 적혀 있었지만, 실제 서버는 메모리에 들고 있던 옛 값을 덮어쓰고 있었습니다. 게다가 수정 시점이 해커톤 본선 전날이라, 클라이언트 에러 처리나 API 응답 규격까지 건드리는 방식은 쓰기 어려웠습니다.

## 왜 `@Version` 대신 `@DynamicUpdate`를 골랐나

| 대안                                            | 장점                                        | 선택하지 않은 이유                                                                       |
| ----------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------- |
| JPQL 부분 갱신 (`name`·`targetAmount`만 UPDATE) | 어떤 컬럼을 고치는지 SQL에 그대로 보임      | 같은 엔티티의 수정 경로가 JPA 더티 체킹과 JPQL 둘로 갈라짐                               |
| `@Version` 낙관적 락                            | 경합을 감지해 한쪽을 409로 거절             | 명세에 없는 409 계약을 새로 추가해야 하고, 실적 배분 JPQL도 version을 올리도록 바꿔야 함 |
| `@DynamicUpdate`                                | 실제로 바뀐 컬럼만 UPDATE, 어노테이션 한 줄 | **채택**                                                                                 |

본선 전날에 API 계약을 깨지 않고 가장 안전하게 넣을 수 있는 방법이 `@DynamicUpdate`였습니다. 도입 전에 Hibernate 2차 캐시나 JDBC 배치 설정과 충돌할 여지가 있는지도 먼저 확인했고, 두 설정 모두 쓰지 않아 부작용이 없음을 확인했습니다.

## 실제 PostgreSQL 경합 재현과 수정

```mermaid
sequenceDiagram
    participant O as 바깥 트랜잭션 (PUT)
    participant I as 안쪽 트랜잭션 (REQUIRES_NEW)
    participant DB as PostgreSQL

    O->>DB: goal 읽기 (current = 0)
    I->>DB: current_amount + 20000
    I->>DB: 커밋
    O->>DB: 이름만 바꿔 커밋
    Note over O,DB: 수정 전 — 모든 컬럼을 UPDATE해 current = 0<br/>수정 후 — name만 UPDATE해 current = 20000
```

먼저 `GoalUpdateRaceIntegrationTest`로 경합 순서를 결정적으로 재현했습니다. 바깥 트랜잭션이 목표를 읽고, 안쪽 `REQUIRES_NEW` 트랜잭션이 20,000원을 더해 커밋한 뒤, 바깥 트랜잭션이 이름만 바꿔 커밋하는 순서입니다. 멀티스레드 타이밍 운에 맡기지 않고 단일 스레드 안에서 `TransactionTemplate` 두 개로 순서를 고정했기 때문에 돌릴 때마다 결과가 흔들리지 않습니다.

그다음 `Goal` 엔티티에 `@DynamicUpdate`를 붙였습니다. 이제 요청에서 생략된 `currentAmount`는 UPDATE SQL에 포함되지 않으므로, 어느 트랜잭션이 먼저 커밋되든 20,000원 배분이 그대로 남습니다.

## 역검증과 리뷰에서 확장된 세 엔티티

- 수정 후 테스트는 `currentAmount = 20000`을 유지한 채 이름과 목표액만 바뀐 것을 확인하며 통과했습니다.
- 테스트가 정말로 결함을 잡는지 확인하려고 `@DynamicUpdate`를 잠시 빼고 돌려 보니, 기대했던 대로 `expected: <20000> but was: <0>`으로 실패했습니다. 실패를 확인한 뒤 어노테이션을 원복했습니다.
- PR 리뷰에서 동료가 같은 조건에 놓인 엔티티 세 종—`User`(설정 변경 ↔ 재계산), `Suggestion`(재계산 ↔ 사용자 채택), `BehaviorCluster`(재계산 ↔ 이름 짓기)—을 추가로 찾아 재현까지 해 주었습니다. 세 엔티티에도 `@DynamicUpdate`를 붙이고 각각 재현 테스트 3건을 추가했으며, 어노테이션을 뺐을 때 3건 모두 실패하는 것까지 확인했습니다.
- DB 통합 테스트를 포함한 로컬 빌드에서 504건이 통과했고, 테스트가 만든 행이 DB에 남지 않는 것과 원격 CI 통과까지 확인했습니다.

이 일을 계기로 팀 결정 로그에 E-100 규칙을 남겼습니다. "서로 다른 요청이 겹치지 않는 컬럼을 각자 읽어 수정하는 엔티티는 바뀐 컬럼만 UPDATE한다."

## 남은 한계와 돌아보기

만약 `PUT` 요청에 `currentAmount`를 **직접 담아 보낸** 경우라면 실적 배분과 겹쳤을 때 여전히 나중 요청이 이깁니다. 사용자가 실적을 수동으로 고치는 의도된 경로라 그대로 두었고, 이 케이스는 별도로 테스트하지 않았습니다. 대신 클라이언트에서 목표 수정 화면을 붙일 때 `currentAmount`를 실어 보내지 않도록 클라이언트 이슈에 메모를 남겼습니다.

`@DynamicUpdate`는 코드 한 줄짜리 어노테이션이라 나중에 누군가 무심코 지우면 버그가 고스란히 되살아납니다. 그래서 서버 `AGENTS.md`에 "지우면 #36이 재발한다"고 적어 두고, 누군가 어노테이션을 건드리면 엔티티 4종의 재현 테스트 4건이 즉시 실패하도록 막아 두었습니다.

## 근거

- 발견과 분리: [server PR #32 리뷰](https://github.com/jittaejap/sottaejap-server/pull/32), [이슈 #36](https://github.com/jittaejap/sottaejap-server/issues/36)
- 수정과 검증: [server PR #42](https://github.com/jittaejap/sottaejap-server/pull/42)
- 결정: [결정 로그](https://github.com/jittaejap/sottaejap-docs/blob/main/01_%EA%B2%B0%EC%A0%95%EB%A1%9C%EA%B7%B8.md) E-100
