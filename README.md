# 나두교양

진성의 평생 교양 커리큘럼. 6개 영역, 23개 트랙, 242개 주제의 학습 체크리스트입니다.

- 누구나 진도와 추천 영상을 볼 수 있습니다.
- 체크 저장은 숫자 PIN으로 로그인한 뒤에만 서버에 기록됩니다.
- 정적 페이지와 `api/*.js`만 있으면 되며, 별도 빌드 단계는 없습니다.

## Vercel 환경 변수

- `STUDY_PIN` — 쓰기용 숫자 PIN (4~12자리)
- `KV_REST_API_URL` 과 `KV_REST_API_TOKEN` — Upstash / Vercel KV REST
- 위 KV 변수가 없으면 `UPSTASH_REDIS_REST_URL` 과 `UPSTASH_REDIS_REST_TOKEN` 을 사용합니다.

환경 변수가 없으면 목록은 읽기 전용으로 열리고, 체크 저장은 잠깁니다. Redis 키는 모두 `nadoo-study:` 로 시작합니다.

## 로컬

```bash
node scripts/dev-server.js
```
