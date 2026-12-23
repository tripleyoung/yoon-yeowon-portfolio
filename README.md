# 윤여원 포트폴리오 사이트

AI 프로덕트 엔지니어 윤여원의 포트폴리오입니다.

- 사이트: https://yoon-yeowon-portfolio.vercel.app
- 케이스 1: https://yoon-yeowon-portfolio.vercel.app/camp-lease.html
- 케이스 2: https://yoon-yeowon-portfolio.vercel.app/camp-napda.html

## 무엇이 들어 있나
| 구역 | 내용 |
|---|---|
| 첫 화면 | 이름 · 직군 · 한 줄 소개 · 대표 역량 3가지 · 이메일 · GitHub |
| 프로젝트 3칸 | 1차 계약서 특약 점검기 · 2차 냅다 · 최종 다온 사주 개선(예정) |
| 케이스 상세 | 문제 → 내 역할·판단 → 과정 → 결과 → 배운 점 → 링크 |
| 프로젝트 | 직접 만들고 운영하는 제품 5개 |
| 경력 | 회사 · 교육 · 자체 제품 연표 |

## 만든 방법
- 틀 없이 HTML · CSS · JavaScript 파일로 만들었습니다. `index.html`, `styles.css`, `site.js`, 케이스 쪽은 `camp-*.html`과 `camp.css`.
- 첫 화면은 위에서 내려다본 3D 작업대 하나입니다. 휴대폰·태블릿·컴퓨터에서 같은 물건이 놓이고, 창 모양에 맞춰 자리만 바뀝니다. 3D를 그리지 못하는 기기에서는 같은 자리에 사진이 놓입니다.
- 3D는 three.js(= 브라우저에서 3D를 그리는 공개 라이브러리)로 그립니다. `desk.js`
- 이름 옆 캐릭터의 최신 그림과 제작 도구는 이 저장소에 없습니다. 이 저장소를 그대로 실행하면 이전 캐릭터가 대신 나옵니다.
- 캐릭터의 인사는 배우의 실제 동작을 캐릭터의 관절에 옮겨 만들었습니다. [Bandai-Namco-Research-Motiondataset-1](https://github.com/BandaiNamcoResearchInc/Bandai-Namco-Research-Motiondataset)의 `bow_happy_001`(© Bandai Namco Research Inc., [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/deed.ko))을 쓰고, 숙이는 각도와 멈추는 시간을 줄였습니다.
- Vercel에 배포합니다(= 인터넷 주소로 누구나 열 수 있게 올립니다).
- 화면 자동 테스트(Playwright)를 넓은 화면 · 휴대폰 · 작은 휴대폰 세 크기로 돌립니다. `tests/`

```bash
python3 -m http.server 18780                      # 이 폴더에서 실행하면 http://127.0.0.1:18780
cd tests && npm install && npx playwright install chromium
npx playwright test                               # 화면 자동 테스트 (위 서버가 켜져 있어야 합니다)
PORTFOLIO_GPU=1 npx playwright test               # 그래픽카드가 있는 컴퓨터에서 3D 작업대까지 테스트
```

## AI 사용 지도
| 부분 | 만든 도구 | 쓴 프롬프트 · 스킬 | 사람이 결정한 것 |
|---|---|---|---|
| 첫 화면 | Claude Code | `prompts/첫화면.md` | 한 줄 소개, 대표 역량 3가지, 넣을 프로젝트 |
| 디자인 규칙 | Claude Code | `docs/DESIGN.md` | 우주 대신 작업대로 바꾸기, 글꼴 Pretendard, 흔들림 세기 |
| 3D 작업대 | Claude Code | `prompts/작업대.md` | 스크롤 대신 한 화면에 다 보이게 하기, 냅다 자리에 직접 만든 영상 틀기 |
| 케이스 글 | Claude Code | `prompts/케이스.md` | 넣을 숫자와 뺄 숫자, 팀 프로젝트에서 내 몫만 쓰기, 글 최종 승인 |
| 캐릭터 | Claude Code + Modak 캐릭터 스튜디오 (원화는 ChatGPT 이미지 생성) | `prompts/캐릭터.md` | 남자 캐릭터로 바꾸기, 커서를 따라보게 하기, 실제 사람의 동작으로 인사하게 하기 |
| 휴대폰 화면 | Claude Code + Playwright 스크린샷 | `prompts/화면점검.md` | 휴대폰에서도 문서가 아니라 작업대로 보이게 하기 |

AI가 틀린 것을 잡아 고친 기록은 `docs/위임로그/윤여원.md`에 있습니다.

## 문서
- `docs/brand.md` · `docs/DESIGN.md`
- `docs/위임로그/윤여원.md`
- `CLAUDE.md` — AI에게 준 작업 규칙
