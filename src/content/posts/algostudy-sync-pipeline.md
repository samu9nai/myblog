---
title: '코딩 테스트 풀이 732개를 한 저장소에 모으는 자동화'
description: '네 플랫폼의 풀이를 GitHub 저장소 하나에 모읍니다. 형식이 다른 NeetCode 제출은 GitHub Actions로 정리하고, 문제 이름 맞추기와 AI 분석이 실패해도 풀이는 저장되게 만들었습니다.'
pubDate: 2027-01-01
tags:
  - github-actions
  - automation
  - algorithm
  - nodejs
---

> 백준, 프로그래머스, 코드트리, NeetCode의 풀이를 `algostudy` 저장소 하나에 모으고 있습니다. 앞의 세 곳은 기존 연동 도구로 충분했습니다. 이름과 폴더 형식이 다른 NeetCode만 직접 파이프라인을 만들었고, 지금까지 드러난 한계도 함께 적었습니다.

## 두 갈래로 모으기

2027년 1월 1일 기준으로 저장소에는 문제 732개가 있습니다.

| 플랫폼              | 문제 수 | 수집 방식                           |
| ------------------- | ------: | ----------------------------------- |
| 백준                |     386 | BaekjoonHub                         |
| 프로그래머스        |     312 | BaekjoonHub                         |
| 코드트리            |       6 | 코드트리 GitHub 연동                |
| LeetCode / NeetCode |      28 | 직접 만든 GitHub Actions 파이프라인 |

BaekjoonHub와 코드트리 연동은 제출한 코드를 바로 커밋합니다. 두 도구가 관리하는 폴더는 제 스크립트가 건드리지 않습니다.

NeetCode도 제출 코드를 GitHub에 커밋하지만 `anagram-groups/submission-1.java`처럼 저장합니다. 문제 번호와 난이도가 없고, 같은 문제를 다시 풀면 파일이 하나씩 늘어납니다. 그래서 제출은 `neetcode-submissions` 저장소에 그대로 받고, 정리한 결과만 `algostudy`로 보냅니다.

```mermaid
flowchart TD
    A[NeetCode 제출] --> B[neetcode-submissions<br/>원본 저장]
    B --> C[GitHub Actions]
    C --> D[문제별 최신 제출 선택]
    D --> E[번호·난이도·본문 조회]
    E --> F[README 생성]
    F --> G[algostudy에 커밋]
    G --> H[algostudy 워크플로로<br/>문제 수 표 갱신]
```

결과는 `LeetCode/Medium/0049. Group Anagrams/`처럼 난이도와 번호로 정리됩니다. 폴더마다 풀이 코드와 README가 하나씩 들어갑니다.

## 다른 문제 이름 자동으로 맞추기

LeetCode에서 문제 정보를 가져오려면 주소에 쓰는 이름(slug)이 필요합니다. NeetCode는 일부 문제에 다른 이름을 씁니다. 지금 모은 NeetCode 문제 중 11개가 그렇습니다.

| NeetCode                | LeetCode                          |
| ----------------------- | --------------------------------- |
| `duplicate-integer`     | `contains-duplicate`              |
| `buy-and-sell-crypto`   | `best-time-to-buy-and-sell-stock` |
| `reverse-a-linked-list` | `reverse-linked-list`             |

처음에는 이름을 짝지은 매핑 파일(`problem-map.json`)을 손으로 채웠습니다. 매핑 파일에 없는 문제를 풀면 `Unknown/0000. Reverse A Linked List`라는 폴더가 생겼고, 파일을 고쳐 다시 커밋해야 제자리로 옮겨졌습니다. 2026년 5월부터 7월까지 다섯 문제가 이 과정을 거쳤습니다.

12월에는 매핑 파일에 없는 이름을 스크립트가 직접 찾게 바꿨습니다.

1. NeetCode 문제 페이지에 있는 LeetCode 링크를 찾습니다.
2. 없으면 이름을 조금씩 바꿔 LeetCode에 조회합니다.
3. 그래도 없으면 제목으로 검색합니다.

이 글을 쓰면서 매핑 파일을 비운 채 스크립트를 파일 저장 없이(`--dry-run`) 돌려 봤습니다. 이름이 다른 11개를 모두 올바른 LeetCode 문제로 찾았습니다. 그래도 매핑 파일은 남겨 두었습니다. 자동으로 찾지 못하는 문제가 나오면 직접 적을 곳이 필요합니다.

## 바뀐 문제만 다시 처리하기

초기 스크립트는 제출 하나를 올릴 때마다 모든 제출 파일의 문제 정보를 다시 조회했습니다. 지금 파일 수로 계산하면 LeetCode에 32번, NeetCode에 28번 요청을 보내게 됩니다.

지금은 외부에 요청하기 전에 두 번 걸러 냅니다. 먼저 문제마다 최신 제출 하나만 고르고, 이미 저장된 풀이와 코드가 같으면 건너뜁니다. 번호를 찾지 못해 `Unknown`에 있는 문제는 건너뛰지 않고 다시 시도합니다. 이 변경을 올린 12월 21일 실행은 28문제를 모두 건너뛰고 16초 만에 끝났습니다.

`algostudy`에는 BaekjoonHub도 커밋합니다. 그 사이에 다른 커밋이 먼저 올라가면 push가 거절됩니다. 그래서 원격 커밋을 받아 rebase한 뒤 다시 push하는 과정을 최대 세 번 반복합니다.

## AI 분석이 실패해도 저장은 이어가기

README의 핵심 아이디어, 구현 흐름, 주의할 점, 복잡도는 Gemini가 제출 코드를 읽고 씁니다. 이 부분은 제가 쓴 해설이 아니라 나중에 풀이를 빠르게 훑기 위한 요약입니다.

외부 API는 한도를 넘거나 모델이 없어질 수 있습니다. 그래도 풀이 저장까지 멈추면 안 됩니다.

- **대체 모델:** 한 모델이 실패하면 다음 모델을 부릅니다. 403, 404, 429를 받은 모델은 그 실행에서 다시 부르지 않습니다.
- **기본 문구:** 모든 모델이 실패하면 문제 분류에 맞춘 기본 문구를 넣고 저장을 끝냅니다. 다음 실행에서 분석을 다시 시도합니다.
- **캐시:** 문제 정보와 코드의 해시를 README의 숨김 주석에 적습니다. 해시가 같으면 저장된 분석을 다시 씁니다.

```html
<!-- AI_ANALYSIS: version=v1 model=gemini-3.1-flash-lite hash=9ae8c7de5dc0b954 -->
```

## 확인한 결과

아카이브 복사본에서 스크립트를 실행해 봤습니다.

| 바꾼 것       | 결과                                 |
| ------------- | ------------------------------------ |
| 없음          | 28문제 모두 건너뜀, 파일 차이 없음   |
| 풀이 코드 1개 | 그 문제만 다시 처리, 27문제는 건너뜀 |
| 문제 설명 1개 | 28문제 모두 건너뜀                   |

GitHub Actions 실행 목록에 남은 21회는 모두 성공했습니다. 다만 이름을 찾지 못해 `Unknown` 폴더를 만든 실행도 성공으로 표시됩니다. 성공 표시만으로는 결과가 맞는지 알 수 없습니다.

## 남은 한계와 돌아보기

- **문제 설명의 변경은 반영되지 않습니다.** 해시에는 문제 설명도 들어 있지만, 12월에 더한 건너뛰기 단계가 코드만 비교하고 앞단에서 바로 건너뜁니다. 저장소 README에는 설명이 바뀌어도 분석을 다시 만든다고 적혀 있어, 문서와 동작이 다릅니다.
- **12월에 바꾼 기본 모델과 대체 모델은 아직 실제로 쓰이지 않았습니다.** 지금 있는 분석 28개는 모두 이전 기본 모델인 `gemini-3.1-flash-lite`가 만들었습니다. 모델을 바꾼 뒤에 새로 올린 LeetCode 문제가 없는 데다, 건너뛰기 단계도 기존 AI 마커 유무만 보고 모델 변경은 비교하지 않아 기존 28개가 그대로 남았습니다.
- **AI 분석의 정확성은 검사하지 않습니다.** 스크립트는 필요한 항목이 있는지만 확인합니다.
- **스크립트에 자동 테스트가 없습니다.** 위 결과는 수동으로 실행해 확인한 것입니다.

캐시를 만들고 그 앞에 더 빠른 건너뛰기를 더하면서, 캐시가 확인하던 조건 하나가 빠졌습니다. 실행 목록의 성공 표시와 README만으로는 보이지 않았고, 조건을 하나씩 바꿔 실행했을 때 드러났습니다.

## 근거

- 풀이 저장소: [algostudy](https://github.com/samu9nai/algostudy/tree/9f9ee5b576de134701536a9d97b79a46d17d5f4e)
- 정리 스크립트: [normalize-submissions.mjs](https://github.com/samu9nai/neetcode-submissions/blob/ede43dfafb3dd087520b67b094dea569e4f6f585/scripts/normalize-submissions.mjs)
- 동기화 작업: [sync-to-algostudy.yml](https://github.com/samu9nai/neetcode-submissions/blob/ede43dfafb3dd087520b67b094dea569e4f6f585/.github/workflows/sync-to-algostudy.yml), [12월 21일 실행](https://github.com/samu9nai/neetcode-submissions/actions/runs/50732394495)
- 건너뛰기와 자동 이름 찾기: [커밋 ede43df](https://github.com/samu9nai/neetcode-submissions/commit/ede43dfafb3dd087520b67b094dea569e4f6f585)
