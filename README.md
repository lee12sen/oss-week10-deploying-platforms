# oss-week10-deploying-platforms

Week 9 「다양한 플랫폼으로 배포하기」 실습 과제 1·3·4 제출 저장소입니다.

| 과제 | 플랫폼 | 라이브 URL | 워크플로우 |
|---|---|---|---|
| 과제1 프런트엔드 자동 배포 + PR 프리뷰 | GitHub Pages | https://lee12sen.github.io/oss-week10-deploying-platforms/ | [deploy.yml](.github/workflows/deploy.yml) |
| 과제3 Docker 배포 파이프라인 | GHCR + GitHub Actions | [ghcr.io 이미지](https://github.com/lee12sen/oss-week10-deploying-platforms/pkgs/container/oss-week10-deploying-platforms) | [deploy-docker.yml](.github/workflows/deploy-docker.yml) |
| 과제4 클라우드 컨테이너 배포 + 모니터링 | GCP Cloud Run | https://oss-week10-api-1036272637311.us-central1.run.app/health | [deploy-cloud-run.yml](.github/workflows/deploy-cloud-run.yml) |

## 저장소 구조

```
frontend/                         React (Vite) 앱 → GitHub Pages
backend/                          Express API (/, /health, /ready)
  Dockerfile                      멀티스테이지, node:22-alpine, USER node, HEALTHCHECK
docker-compose.yml                app + PostgreSQL 16
.github/workflows/
  deploy.yml                      과제1: Pages 배포 + PR 프리뷰
  deploy-docker.yml               과제3: 빌드 → 스모크 테스트 → GHCR Push → 배포/헬스체크 → 롤백
  deploy-cloud-run.yml            과제4: Artifact Registry → Cloud Run 무트래픽 배포 → 헬스체크 → 트래픽 전환/롤백
```

---

## 과제1. GitHub Pages 자동 배포 + PR 프리뷰

| 제출 항목 | 링크 |
|---|---|
| 라이브 URL | https://lee12sen.github.io/oss-week10-deploying-platforms/ |
| 워크플로우 | [.github/workflows/deploy.yml](.github/workflows/deploy.yml) |
| Actions 성공 로그 (main 배포) | [실행 #47351920598](https://github.com/lee12sen/oss-week10-deploying-platforms/actions/runs/47351920598) |
| PR 프리뷰 | https://lee12sen.github.io/oss-week10-deploying-platforms/pr-preview/pr-1/ · [PR #1](https://github.com/lee12sen/oss-week10-deploying-platforms/pull/1) · [프리뷰 실행 로그](https://github.com/lee12sen/oss-week10-deploying-platforms/actions/runs/47011725481) |

- `main` push → 사이트 루트에 Production 배포
- PR 생성/갱신 → `/pr-preview/pr-<번호>/` 에 프리뷰 배포, PR에 프리뷰 URL 댓글 자동 작성
- PR 종료 → 프리뷰 자동 삭제 (`rossjrw/pr-preview-action`)
- Vite `base: './'` 로 하위 경로(프리뷰)에서도 정적 자산 경로가 깨지지 않도록 설정

## 과제3. Docker 기반 배포 파이프라인

| 제출 항목 | 링크 |
|---|---|
| Docker 이미지 / 태그 | [ghcr.io/lee12sen/oss-week10-deploying-platforms](https://github.com/lee12sen/oss-week10-deploying-platforms/pkgs/container/oss-week10-deploying-platforms) (`sha-<커밋>`, `main`, `latest`, `stable`) |
| docker-compose.yml | [docker-compose.yml](docker-compose.yml) |
| Dockerfile | [backend/Dockerfile](backend/Dockerfile) |
| 워크플로우 | [.github/workflows/deploy-docker.yml](.github/workflows/deploy-docker.yml) |
| 배포 로그 | [실행 #47351920633](https://github.com/lee12sen/oss-week10-deploying-platforms/actions/runs/47351920633) |
| 롤백 테스트 로그 | [실행 #47352486943](https://github.com/lee12sen/oss-week10-deploying-platforms/actions/runs/47352486943) |

### 파이프라인

```
PR        : Build → Smoke Test(/health)                       (Push 안 함)
main push : Build → Smoke Test → Push(GHCR) → Deploy → Health Check
                                                 ├ 성공 → stable 태그 갱신
                                                 └ 실패 → 이전 stable 이미지로 롤백
```

- **이미지**: 멀티스테이지 빌드(deps → runtime), `node:22-alpine`, non-root(`USER node`), `HEALTHCHECK` 내장 → 245MB
- **태그**: 커밋 SHA(`sha-xxxxxxx`)로 버전 추적, `stable` = 헬스체크를 통과한 운영 버전
- **헬스체크**: `/health`(liveness, DB 무관) / `/ready`(readiness, DB 연결 확인, 실패 시 503)
- **롤백 테스트**: Actions → *Run workflow* → `simulate_failure` 체크 → 새 버전 헬스체크 실패 → 이전 `stable`로 자동 복구

### 로컬 실행

```bash
docker compose up -d --build
curl http://localhost:8080/health   # {"status":"ok",...}
curl http://localhost:8080/ready    # {"status":"ready","db":"ok"}
docker compose down
```

## 과제4. GCP Cloud Run 배포 자동화 + 모니터링

| 제출 항목 | 링크 |
|---|---|
| 라이브 URL | https://oss-week10-api-1036272637311.us-central1.run.app/health |
| 워크플로우 | [.github/workflows/deploy-cloud-run.yml](.github/workflows/deploy-cloud-run.yml) |
| 배포 로그 | [실행 #47358584184](https://github.com/lee12sen/oss-week10-deploying-platforms/actions/runs/47358584184) |
| 롤백 테스트 로그 | [실행 #47359588199](https://github.com/lee12sen/oss-week10-deploying-platforms/actions/runs/47359588199) |
| 모니터링 대시보드 | 아래 캡처 (GCP 콘솔은 로그인이 필요해 이미지로 첨부) |

### 배포 흐름

```
main push → GCP 인증(Workload Identity, 키 파일 없음)
          → Build & Push (Artifact Registry)
          → 새 리비전 배포 (트래픽 0%, candidate 태그)
          → candidate URL /health 헬스체크
               ├ 성공 → 트래픽 100% 전환
               └ 실패 → 이전 리비전에 트래픽 유지 (롤백, 사용자 영향 없음)
```

- **IAM/Secret 관리**: 서비스 계정 키를 만들지 않고 GitHub OIDC + Workload Identity로 인증, 이 저장소에서 온 요청만 허용. 배포 계정 권한은 `run.admin`, `artifactregistry.writer`, `iam.serviceAccountUser`로 최소화
- **롤백 테스트**: Actions → *Run workflow* → `simulate_failure` 체크 → `/health`가 503 → 트래픽 전환 없이 이전 리비전 유지

### 모니터링 (Cloud Monitoring)

- **업타임 체크**: 1분마다 `/health` 호출, 응답에 `"status":"ok"` 포함 여부 검사
- **알림**: 업타임 체크 실패 시 이메일 알림
- **대시보드**: 요청 수(응답 코드별), 응답 시간 p95, 인스턴스 수, 가동 상태

![Cloud Monitoring 대시보드](docs/images/monitoring-dashboard.png)
