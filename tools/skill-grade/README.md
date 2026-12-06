# 실력 등급(베타) 데이터 만들기

분석 탭 "실력 등급" 카드(`skillgrade.js`)가 읽는 `skillgrade-data.js`를 만든다. 서버 없이 PC에서 돌려 결과 파일을 커밋하는 방식(베타).

```
cd tools/skill-grade
python fetch.py          # 승인 경기·프로필을 matches.json/profiles.json으로 받음(공개 anon 키, core.js에서 읽음)
python export_app.py     # ../../skillgrade-data.js 생성
```

- 필요: Python 3, numpy, scipy
- 시즌이 바뀌면 `export_app.py`의 `SEASON`, `START`를 고친다. 카드는 데이터 시즌 번호가 앱의 현재 시즌과 같을 때만 보인다.
- `EXCLUDE`에는 profiles.exclude_stats 회원 이름을 둔다(앱에서도 한 번 더 거른다).
- `best_lp.npy`(설정값 추정 결과)가 없으면 처음 한 번 몇 분 걸려 추정한다.
- 모형: `bayes.py` — 득점률 로짓 = 팀 실력 합(월별 랜덤워크) + 짝 궁합 − 상대, 경험적 베이즈. `rank.py`는 기본 집계와 릿지 비교용.
- 적중률(61.4% / 확신 상위 30% 72.2%, 6~12월 793경기 날짜순 예측)은 2026-12-06 검증값을 `export_app.py`에 적어 둔 것이다.
