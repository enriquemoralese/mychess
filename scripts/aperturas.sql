set memory_limit = '9GB';
set threads = 8;
create temp table juegos as
select case when nivel < 1050 then 0 when nivel < 1300 then 1 when nivel < 1550 then 2 when nivel < 1800 then 3 else 4 end::tinyint as banda, puntos,
  string_split(trim(regexp_replace(regexp_replace(left(movetext, 1500), '\{[^}]*(\}|$)|[0-9]+\.+|[?!]+|1-0|0-1|1/2-1/2|\*', ' ', 'g'), '\s+', ' ', 'g')), ' ')[1:16] as jugadas
from (
  select (WhiteElo + BlackElo) / 2 as nivel, case Result when '1-0' then 2 when '0-1' then 0 else 1 end::tinyint as puntos, movetext
  from 'parquet/*.parquet'
  where abs(WhiteElo - BlackElo) <= 150 and (Event like 'Rated Blitz%' or Event like 'Rated Rapid%') and Result <> '*'
)
where len(jugadas) >= 6;
copy (select banda, count(*) from juegos group by banda order by banda) to 'bandas.tsv' (delimiter '\t', header false);
copy (
  select banda, array_to_string(jugadas[1:largo], ' ') as camino, count(*) as partidas, sum(puntos) as puntos
  from juegos, range(1, 17) as r(largo)
  where len(jugadas) >= largo
  group by all
  having count(*) >= 20
  order by camino, banda
) to 'caminos.tsv' (delimiter '\t', header false);
