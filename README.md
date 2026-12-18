# 견적 단가표 홈페이지

명인코리아·이디마트 기준 견적 단가표(784개 품목)를 누구나 볼 수 있는
홈페이지로 배포하기 위한 코드입니다. 빌드 과정이 없어 Vercel에 그대로 올리면 됩니다.

## 구성

```
public/index.html      단가표 화면 (카테고리 탭, 검색, 견적 담기, 엑셀 복사)
public/data/items.json 단가 데이터 (784개)
api/refresh.js         전체 새로고침 서버리스 API (POST /api/refresh)
lib/parse-price.mjs    상품 페이지 가격 파싱/매칭
lib/refresh-core.mjs   URL별 조회, 동시 요청 제한, 캐시
scripts/refresh.mjs    로컬/CI에서 데이터 파일 자체를 갱신
.github/workflows/     매주 월요일 자동 새로고침 + 커밋 (Vercel 자동 재배포)
```

## 전체 새로고침 동작 방식

- 화면의 **🔄 전체 새로고침** 버튼을 누르면 같은 상품 링크 품목끼리 묶어
  약 120개씩 배치로 나누고 배치 2개를 동시에 돌려 `/api/refresh`가
  각 품목의 상품 링크(명인코리아/이디마트)를 조회합니다. 진행률이 표시됩니다.
- 명인코리아는 옵션 가격(예: `(1002904) 25A : 159,170원`)을 규격과 매칭하고,
  스파이럴 4M본→M 같은 단위 환산은 기존 가격 비율로 감지합니다.
- 이디마트는 상품 대표 가격을 읽습니다 (EUC-KR 인코딩 처리 포함).
- 매칭 실패·접속 실패 품목은 **기존 가격을 유지**하고 화면에 "새로고침 실패"로 표시됩니다.
- 사이트별 동시 요청 제한(이디마트 3 / 명인코리아 6, 배치 병렬 시 최대 2배)과
  10분 캐시, 같은 URL 중복 조회 방지, 429·서버 오류 시 1회 재시도로
  이디마트 요청 제한(429)을 피하면서 속도를 높였습니다.
- 같은 상품 링크를 공유하는 품목(차단기 정격 옵션 등)은 대표 가격이
  기존 가격과 맞으면 그대로 인정해 매칭 실패를 줄였습니다.
- 공개 화면은 조회/검색/견적 담기/전체 새로고침만 제공합니다.
  품목 추가·수정·삭제는 공개 화면에 없습니다 (Space 단가표에서 관리).
- 하단의 **단가 데이터 백업 파일 받기**는 지금 화면 단가 전체를 파일로
  내려받아 백업해 두는 기능입니다 (복원·이전용).
- 새로고침된 가격은 그 브라우저(localStorage)에 저장됩니다.
  **모든 방문자에게 반영**하려면 아래 주간 자동 새로고침(GitHub Actions)이
  데이터 파일을 커밋하고 Vercel이 재배포하는 방식을 쓰세요.

## 배포 순서 (Cha 계정 필요 단계 표시)

1. **GitHub 저장소 만들기** *(Cha 로그인 필요)*
   - github.com → New repository → 이름 예: `price-table` → Public/Private 선택
2. **코드 push** (로컬 터미널)
   ```bash
   cd price-table-site
   git init && git add -A && git commit -m "견적 단가표 홈페이지"
   git branch -M main
   git remote add origin https://github.com/<계정>/price-table.git
   git push -u origin main
   ```
3. **Vercel 연결** *(Cha 로그인 필요)*
   - vercel.com → Add New → Project → GitHub 저장소 Import
   - Framework Preset: **Other** (빌드 명령 없음, Output Directory 비움)
   - 환경변수: **필요 없음** (기본 기능 기준)
   - Deploy → `https://price-table-xxxx.vercel.app` 주소 발급
4. **도메인 연결** (선택, *Cha 로그인 필요*)
   - Vercel 프로젝트 → Settings → Domains → 보유 도메인 입력 후 안내대로 DNS 설정
5. **주간 자동 새로고침** (선택)
   - GitHub 저장소 Settings → Actions → General → Workflow permissions를
     "Read and write permissions"로 설정하면 매주 월요일 아침 자동 실행됩니다.

## 로컬 실행

```bash
npm run dev      # http://localhost:3000 (새로고침 API 포함)
npm test         # 가격 파싱 테스트
npm run refresh  # 데이터 파일 자체를 최신 단가로 갱신
```

## 참고 / 한계

- 배기팬(인성모터 견적 출처)처럼 상품 링크가 없는 품목은 새로고침 대상이 아닙니다.
- 이디마트 가격은 부가세 포함 여부가 페이지에 표기되지 않습니다.
- 옵션 가격이 규격과 매칭되지 않는 품목은 실패로 남고 기존 가격이 유지됩니다.
  실패가 많은 품목은 상품 링크를 정확한 상품 페이지로 바꿔주면 됩니다.
- 방문자가 단가를 직접 수정해 모두에게 저장하는 기능은 없습니다.
  필요하면 Vercel KV/Blob 같은 저장소를 붙여야 합니다.
