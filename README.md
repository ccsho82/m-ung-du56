# 멍두 스크리너

평일 저녁에 KRX 종목 일봉을 받아 스퀴즈 · 눌림목 · 감시 전략으로 분석하고, 폰에서 볼 수 있는 웹페이지를 갱신합니다.

- `fetch.py` : 종목 목록과 일봉 받기 (무료 FinanceDataReader)
- `build.js` : 분석하고 `site/` 만들기
- `web/` : 화면 (index.html, logic.js, app.js)
- `config.json` : 거래대금 기준 등 숫자 설정
- `.github/workflows/daily.yml` : 자동 실행 설정 (평일 18:37 KST)
