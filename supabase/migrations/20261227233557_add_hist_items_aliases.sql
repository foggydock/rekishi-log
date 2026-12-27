-- 項目の「別の呼び名」。取り込みのとき、別の呼び名でも同じ項目にまとめるために使う。
alter table public.hist_items add column if not exists aliases text[] not null default '{}';
