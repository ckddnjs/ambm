-- 조별 리그 묶음 이름(1조·2조·본선 · 결승 등). 비어 있으면 기존처럼 라운드로 묶는다. (2027-01-01)
alter table public.matches add column if not exists group_name text;
alter table public.matches add constraint matches_group_name_safe
  check (group_name is null or (group_name !~ '[<>"''`&\\]' and char_length(group_name) between 1 and 20));
comment on column public.matches.group_name is '조별 리그 묶음 이름. 기록 화면 제목으로 쓴다';

-- 2027-01-01 점수지(묶음 2762965d): 조 이름을 넣고 메모는 비운다
update public.matches set
  group_name = case when sequence_no in (1,3,6) then '1조'
                    when sequence_no in (2,4,5,7,8,9) then '2조'
                    when sequence_no in (10,11) then '본선 · 준결승'
                    when sequence_no = 12 then '본선 · 3·4위전'
                    when sequence_no = 13 then '본선 · 결승' end,
  note = null, updated_at = now()
where import_batch_id = '2762965d-bf35-4abd-9538-7169e5c1966a';
