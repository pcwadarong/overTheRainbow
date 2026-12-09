# 오로라 배경 측정 도구

오로라 배경을 버전끼리 같은 조건에서 비교하려고 만든 스크립트 모음이다. 루트 앱과 의존성을 섞지 않으려고 따로 패키지를 뒀다.

```sh
cd perf/aurora
npm install
```

## 버전

| 버전 | 커밋 | 날짜 | 방식 |
| --- | --- | --- | --- |
| v1 | `9583030` | 2024-11-12 | framer-motion 블롭 8개 + CSS blur, 마우스 반응 없음 |
| v2 | `51c758e` | 2025-04-30 | v1을 설정 파일로 분리 (블롭 9개) |
| v3 | `f1a42c0` | 2026-02-26 | CSS 키프레임 + SVG 필터 1개를 레이어 8개에 각각 적용 + 마우스 물리 |
| v4 | `661e357` | 2026-03-27 | PR #1, 레이어마다 다른 SVG 필터 8개 + 매 프레임 갱신 |
| v5 | `691c349` | 2026-12-07 | PR #4, SVG 필터 1개를 레이어 묶음에 한 번만 적용 |
| v5.1 | `6ef2646` | 2026-12-07 | 마우스 반응을 위치 패럴랙스 하나로 정리 (회전·기울기·노이즈 확대 제거) |
| v5.2 | `bebe7a4` | 2026-12-07 | 실험, 되돌림. v5.1 + 커서 주변 560px 창에만 강한 뒤틀림. 커서 주변이 우글우글해 보여서 PR #5에서 뺐다 |

과거 버전은 커밋 시점 소스를 그대로 꺼내 빌드한다.

```sh
for pair in v1:9583030 v2:51c758e v3:f1a42c0 v4:661e357 v5:691c349 v51:6ef2646; do
  n=${pair%%:*}; s=${pair##*:}; d=/tmp/otr-perf/$n
  mkdir -p $d && git -C ../.. archive $s | tar -x -C $d
  (cd $d && yarn install && yarn vite build)
done
```

지금 체크아웃도 빌드해 둔다. 예시의 `now`가 이 빌드다. 빌드하지 않으면 `../../dist`가 없어서 404 페이지를 재게 된다.

```sh
(cd ../.. && yarn install && yarn build)
```

## 스크립트

**`measure.mjs`: 부드러움과 비용**

```sh
node measure.mjs v1=/tmp/otr-perf/v1/dist now=../../dist --runs 3 --out results/xxx.json
```

- 실제 Chrome 창(1728x1117)을 띄워 잰다. 헤드리스는 화면 vsync를 기다리지 않아서 GPU가 밀려도 rAF가 60fps로 찍힌다. SVG 필터 비용이 숫자에 안 드러난다.
- 버전마다 "가만히 둠 6초", "마우스 이동 8초"(리사주 곡선, 8ms 간격) 구간의 rAF 간격을 `runs`번 재서 중앙값을 낸다.
- 비용은 마우스 이동 5초를 Chrome trace로 떠서 스레드별 점유율과 드롭 프레임 비율을 센다 (1회).
- Firebase 요청은 전부 막는다. 편지가 0개인 화면이라 오로라 비용만 남는다.
- 측정 중에는 창을 가리지 않는다. 가려진 창은 macOS가 렌더링을 줄인다.
- dist는 `shared.mjs`의 정적 서버가 `127.0.0.1`에만 띄운다. 요청 경로를 실제 경로(`realpath`)로 바꿔 검사해서, `..`로 나가는 요청이나 dist 밖을 가리키는 심볼릭 링크는 403으로 막는다.
- 없는 파일은 `index.html`이 아니라 404로 준다. 측정·스냅샷 중 dist에서 404가 나면 경고를 출력한다. 빌드에서 리소스가 빠지면 화면에서 조용히 사라지기만 해서, 비교 차이가 누락 때문인지 렌더링 방식 때문인지 구분하려는 것이다.
- 스레드 점유율의 분모는 trace 타임스탬프 구간에서 양 끝 0.1%를 잘라낸 길이다(`traceSpanMs`, 보통 5.0초). `KEEP_TRACE=1`을 붙이면 trace 파일을 지우지 않고 경로를 출력한다.

**`snapshot.mjs`: 같은 순간 스크린샷**

```sh
node snapshot.mjs v4=/tmp/otr-perf/v4/dist now=../../dist --at 8,24
```

시계(Playwright clock), CSS 애니메이션 currentTime, `Math.random` 시드를 고정한다. 시계는 1초 시각에 멈춘 채로 페이지를 열고 거기서 `--at`초만큼 프레임 단위로 돌린다. 그래서 `t8`은 "페이지를 연 뒤 8초"다. 같은 버전을 두 번 찍은 차이는 `meanDelta` 0이다. 그래서 리소스 누락 경고가 없으면 버전끼리의 차이는 렌더링 방식 차이만 남는다.

**`hover.mjs`: 마우스 반응 크기와 복귀**

```sh
node hover.mjs v5=/tmp/otr-perf/v5/dist v51=/tmp/otr-perf/v51/dist --layer 1
```

마우스를 (0.3, 0.2)에 올려두기 2.5초(`hold`), 좌우로 빠르게 12번 흔들기(`shake`), 멈추고 1초(`stop1`), 1~4초(`stop4`) 동안 프레임마다 레이어 하나의 인라인 transform, 캔버스의 `--aurora-global-skew-*`, displacement `scale`, `baseFrequency`를 기록해 구간별 범위를 낸다. 실제 시간으로 돌리므로 같은 버전도 실행마다 숫자가 조금 다르다.

레이어는 평소에도 파형으로 회전한다. `--layer 1`(parallax 0.78, inertia 0.15)의 평소 회전 폭은 14 × 0.78 × 0.85 ≈ 9.3°라, `absRotMax`가 이보다 크면 마우스 때문에 생긴 회전이다.

**`diff.mjs`: 스크린샷 색 차이**

```sh
node diff.mjs screenshots/v4-t8.jpg screenshots/v5-t8.jpg
```

`meanDelta`는 픽셀당 RGB 차이 평균(0~255), `over10Pct`는 한 채널이라도 10 넘게 차이 나는 픽셀 비율, `saturation`은 두 이미지의 평균 채도다.

## 지표 읽는 법

| 지표 | 뜻 |
| --- | --- |
| fps | 1초에 rAF가 돈 횟수. 측정 기기 화면이 120Hz라 상한이 120 |
| p95 | 프레임 간격 상위 5% 값. 120Hz면 8.3ms, 60Hz면 16.7ms가 기준 |
| >17.7ms | 60Hz 한 프레임 예산(16.7ms)을 넘긴 프레임 비율. 60Hz 모니터에서도 끊겨 보이는 프레임. rAF 타임스탬프가 정상 프레임에서도 16.6~16.8ms로 흔들려서 1ms 여유를 둔다 (`JITTER_MS`) |
| >34.3ms | 같은 기준으로 두 프레임 예산(33.3ms) + 1ms를 넘긴 비율 |
| dropped | Chrome이 화면에 못 내보낸 프레임 비율 (trace의 `PipelineReporter` `STATE_DROPPED`) |
| GPU main | GPU 프로세스 메인 스레드 점유율. 실제 창에서는 화면 대기 시간이 섞여서, 프레임을 못 따라갈 때는 100%에 붙는다. 여유가 생겨야 숫자가 내려온다 |

## 결과

- `results/2026-12-07-v1-v5.json`: v1~v5 비교 (runs 3). 결과 키 `over16Pct`·`over33Pct`는 실제로 17.7ms·34.3ms 초과 비율이다. `cost.threadBusyPct`는 집계 버그 두 개를 고치기 전에 잰 값이다. 같은 이름의 렌더러 프로세스를 합산해서 `rendererMain`·`rendererCompositor`가 부풀 수 있었고, 분모를 trace 타임스탬프 최소~최대로 잡아서 동떨어진 값이 섞이면 모든 점유율이 쪼그라들 수 있었다. 부드러움 지표와 `mainBusyPct`(CDP)는 이 버그와 상관없다
- `results/2026-12-07-quickfix-candidates.json`: v5를 고르기 전에 잰 후보들 (runs 2). 후보 정의는 아래. 부드러움 지표와 `mainBusyPct`는 유효하고, `cost.threadBusyPct`는 위 v1~v5 결과와 같은 이유로 집계 버그를 고치기 전에 잰 값이다

| 후보 | v4에서 바꾼 것 |
| --- | --- |
| qa | `baseFrequency` 매 프레임 갱신 끔 |
| qb | qa + displacement `scale` 매 프레임 갱신 끔 |
| qc | qb + 블러 2단(feGaussianBlur 20 + CSS blur 22)을 CSS blur 30 하나로 |
| qd | qc + `numOctaves` 3 → 1 |
| qe | qc + SVG 필터 제거 (CSS blur만) |
| qg | qc + 필터를 레이어 8개가 아니라 레이어 묶음 1개에 적용 |
| qh | qg + displacement `scale` 매 프레임 갱신 다시 켬 |
| qi | qh + `baseFrequency` 매 프레임 갱신 다시 켬 (= v5) |

- `results/2026-12-07-v5-v51.json`: v5와 v5.1 (runs 3). trace 집계 버그를 고친 뒤 잰 값이라 `cost`도 유효하다
- `results/2026-12-07-hover-v5-v51.json`: `hover.mjs`로 잰 v5와 v5.1의 마우스 반응
- `results/2026-12-07-v51-warp.json`: v5.1, v5.2, 버린 후보 `warp-fullscreen`(화면 크기 복제본에 원형 마스크만 씌움) (runs 3)

`GPU main`은 세션마다 크게 흔들린다. 같은 v5.1 빌드가 한 세션에서는 84.9%, 다른 세션에서는 99.2%였다. 버전 비교는 fps·p95·dropped로 한다.

측정 기기: Apple M3 Pro, 내장 Liquid Retina XDR(120Hz), Chrome 158.
