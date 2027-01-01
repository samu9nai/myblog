---
title: 'H2 테스트가 놓친 버그: 한글 86자부터 저장되지 않던 판매글'
description: 'JPA가 자동으로 만들던 테이블을 Flyway로 옮기다가 본문 컬럼이 255바이트짜리 tinytext인 것을 발견했습니다. 실제 MySQL 테스트로 재현하고, 틀린 오류 안내까지 함께 고쳤습니다.'
pubDate: 2027-01-02
tags:
  - hongbookstore-plus
  - backend
  - mysql
  - flyway
  - testing
project: hongbookstore-plus
caseOrder: 5
---

> 판매글 본문의 입력 제한은 5,000자였지만 MySQL에는 한글 85자까지만 저장됐습니다. 백엔드 테스트 84개는 모두 H2에서 돌아 이 문제를 잡아내지 못했습니다. Flyway와 Testcontainers로 실제 MySQL을 쓰는 테스트를 만들고, 거기서 찾은 결함을 고친 과정입니다.

## 왜 테이블 관리부터 바꿨나

이어받은 홍책방의 개발용 프로필은 서버가 켜질 때 JPA가 테이블을 고치는 `ddl-auto: update`를 썼습니다. 테이블이 언제, 왜 바뀌었는지 기록이 남지 않습니다. 테스트는 H2를 MySQL 호환 모드로 띄우고 엔티티에서 테이블을 새로 만들었습니다. 실제로 쓰는 MySQL의 컬럼 형식과 잠금은 한 번도 확인하지 않은 셈입니다.

앞으로 소셜 계정 구분과 예약 동시성을 고치려면 테이블과 제약을 바꿔야 합니다. 그 전에 변경 이력과 검증 수단부터 마련하기로 했습니다.

## 있는 그대로 옮긴 V1

첫 마이그레이션 `V1`에는 JPA가 MySQL 8.4에 만들던 테이블 23개를 그대로 옮겼습니다. 그 과정에서 판매글 본문 컬럼의 형식이 입력 제한과 맞지 않는 것을 찾았습니다.

```sql
post_content tinytext NOT NULL,
```

엔티티에는 `@Lob`과 `@Column(nullable = false)`만 있고 길이를 적지 않았습니다. 그러면 `@Column`의 기본 길이 255가 적용되고, MySQL에는 255바이트까지 담는 `tinytext`가 만들어집니다. 한글은 한 글자가 3바이트라 85자가 한계입니다. 채팅 메시지 컬럼도 같았습니다.

그래도 `V1`에는 `tinytext`를 남겼습니다. `V1`의 목적은 지금 구조를 그대로 옮기는 것입니다. 수정까지 섞으면 "옮기기 전후가 같다"는 점을 확인할 수 없습니다. 전후 DB를 `mysqldump`로 비교해, 읽기 쉽게 바꾼 제약 이름 말고는 컬럼·인덱스·제약이 모두 같은 것을 확인했습니다. 결함은 백로그에 따로 적었습니다.

## 필요한 테스트만 실제 MySQL로

```mermaid
flowchart TD
    A[백엔드 테스트] --> B{MySQL에서 확인할<br/>동작인가}
    B -- 아니요 --> C[H2<br/>엔티티로 테이블 생성]
    B -- 예 --> D["@MySqlTest<br/>MySQL 8.4 컨테이너"]
    D --> E[Flyway로 테이블 생성]
    E --> F[엔티티와 다르면<br/>시작 실패]
```

기존 H2 테스트는 그대로 두고, `@MySqlTest`를 붙인 클래스만 Testcontainers의 MySQL 8.4에서 실행합니다. 이 테스트는 Flyway로 테이블을 만들고 `ddl-auto: validate`로 엔티티와 대조합니다. 마이그레이션을 빠뜨리거나 형식이 어긋나면 컨텍스트가 뜨지 않습니다.

새 테스트가 정말 결함을 잡는지도 확인했습니다. `V1`의 복사본에서 이메일 유일성 제약을 지우자 동시 가입 테스트가 실패했고, 컬럼 형식을 바꾸자 스키마 검증이 실패했습니다.

## 재현하고 나서 늘리기

이제 본문 길이 문제를 실제 MySQL 테스트로 재현할 수 있습니다. 수정 전 코드에서 `TextLengthTest` 4개를 실행하니 3개가 실패했습니다. 한글 5,000자 본문, 한글 5,000자 채팅 메시지, 그리고 오류 문구였습니다.

세 번째 실패는 잘못된 안내였습니다. 서버는 DB 저장 오류를 전부 "이미 사용 중인 값입니다"로 안내했습니다. 본문이 길어서 실패했는데 중복이라고 알려 주니, 사용자는 글을 줄일 생각을 할 수 없습니다.

두 가지를 함께 고쳤습니다.

```sql
-- V2
ALTER TABLE sale_post MODIFY post_content text NOT NULL;
ALTER TABLE chat_message MODIFY message text NOT NULL;
```

- **컬럼:** 65,535바이트까지 담는 `text`로 늘렸습니다. 이미 병합한 `V1`은 고치지 않고 `V2`를 추가했습니다.
- **오류 문구:** 유일성 제약을 어겼을 때만 중복으로 안내하고, 나머지는 길이와 형식을 확인하라고 안내합니다.

## 검증 결과

- **백엔드 테스트:** 90개가 모두 통과했습니다. 수정 전에 실패한 3개도 포함합니다.
- **경계값:** 로컬 서버의 API와 WebSocket으로 확인하니 한글 86자와 5,000자 본문은 저장됐고, 5,001자는 입력 검증에서 거절됐습니다. 채팅은 한글 9,000자까지 보내고 다시 받았습니다.
- **기존 데이터:** `V1` 서버에서 쓴 판매글이 `V2`를 적용한 뒤에도 같은지 길이와 MD5로 비교했습니다.
- **리뷰 의견:** PR 리뷰를 맡긴 Gemini는 예외가 여러 겹일 때 중복 판정을 놓칠 수 있다고 지적했습니다. 유일성 제약을 네 가지 경로로 어겨 보니 모두 예외의 바로 아래 원인(`ex.getCause()`)에 들어 있어, 순회 코드를 넣지 않고 근거를 리뷰 문서에 남겼습니다. 오류 처리기를 직접 부르던 테스트를 실제 요청으로 바꾸자는 의견은 반영했습니다.

이 테스트 설정은 바로 다음 수정에도 썼습니다. 찜이나 채팅 기록이 있는 판매글은 외래키 때문에 지울 수 없었는데, `@MySqlTest`로 먼저 재현한 뒤 행을 남기고 숨기는 방식으로 바꿨습니다(PR #130).

## 남은 한계와 돌아보기

- 나머지 테스트는 여전히 H2에서 실행합니다. H2와 MySQL의 동작 차이가 다른 곳에도 숨어 있을 수 있습니다. 모두 옮기지 않은 것은 마이그레이션과 동시성처럼 MySQL에서만 의미 있는 검증에 먼저 쓰기로 정했기 때문입니다.
- 백엔드 전체 테스트를 실행하려면 이제 Docker가 필요합니다.
- 채팅 메시지에는 아직 입력 길이 제한이 없습니다. 65,535바이트를 넘으면 저장에 실패합니다.

JPA가 만들던 테이블을 SQL 파일로 옮기자 그동안 보이지 않던 컬럼 형식이 리뷰할 수 있는 코드가 됐습니다. 마이그레이션 파일은 변경 이력일 뿐 아니라, 실제 테이블이 입력 제한과 맞는지 확인할 자료도 됐습니다.

## 근거

- Flyway와 MySQL 테스트: [PR #121](https://github.com/samu9nai/hongbookstore/pull/121), [리뷰 기록](https://github.com/samu9nai/hongbookstore/blob/932c055ff380963e3f683f08fa9ac4ce5e610076/docs/reviews/2026-12-29-gemini-pr121.md)
- 본문 길이와 오류 문구: [이슈 #122](https://github.com/samu9nai/hongbookstore/issues/122), [PR #123](https://github.com/samu9nai/hongbookstore/pull/123), [리뷰 기록](https://github.com/samu9nai/hongbookstore/blob/d5504342d3320aea97024c95d75c1c7d2319e7a0/docs/reviews/2026-12-29-gemini-pr123.md)
- 판매글 숨김 처리: [PR #130](https://github.com/samu9nai/hongbookstore/pull/130), 결정: [decisions.md](https://github.com/samu9nai/hongbookstore/blob/b5d261bbbb8aa0ad2de00960493355ad38a18a56/docs/decisions.md) D-12, D-16
