select t.n, t.expect, coalesce(r.code,'OK')||'/'||coalesce(r.field,'-') as got,
       case when coalesce(r.code,'OK')||'/'||coalesce(r.field,'-') = t.expect then 'PASS' else 'FAIL' end
from (values
 ('N01','bad','x','{"id":"x"}','invalid_entity/entity'),
 ('N02','meals','bad id!','{"id":"bad id!"}','invalid_id/id'),
 ('N03','profile','other','{"id":"other"}','invalid_id/id'),
 ('N04','setting','foo','{"key":"foo","value":1}','invalid_id/id'),
 ('N05','meals','m1','[1,2]','invalid_type/-'),
 ('N06','meals','m1','{"id":"m2","date":"2026-12-01","mealType":"a","menu":"b"}','id_mismatch/id'),
 ('N07','meals','m1','{"id":"m1","date":"2026-12-01","mealType":"a","menu":"b","hack":1}','unknown_field/hack'),
 ('N08','meals','m1','{"id":"m1","date":"2026-12-01","mealType":"a"}','missing_field/menu'),
 ('N09','meals','m1','{"id":"m1","date":"2026-02-30","mealType":"a","menu":"b"}','invalid_format/date'),
 ('N10','meals','m1','{"id":"m1","date":"2026-12-01","mealType":"a","menu":"b","time":"25:00"}','invalid_format/time'),
 ('N11','growth','g1','{"id":"g1","date":"2026-12-01","weightKg":99}','out_of_range/weightKg'),
 ('N12','growth','g1','{"id":"g1","date":"2026-12-01","weightKg":"7"}','invalid_type/weightKg'),
 ('N13','growth','g1','{"id":"g1","date":"2026-12-01"}','missing_field/weightKg'),
 ('N14','stools','s1','{"id":"s1","date":"2026-12-01","color":"ungu","texture":"pasta"}','invalid_enum/color'),
 ('N15','vaccines','v1','{"id":"v1","name":"BCG","status":"sudah"}','missing_field/givenDate'),
 ('N16','sleep','sl','{"id":"sl","startAt":"2026-12-01T10:00:00.000Z","endAt":"2026-12-01T09:00:00.000Z","type":"malam"}','out_of_range/endAt'),
 ('N17','sleep','sl','{"id":"sl","startAt":"2026-12-01T10:00:00.000Z","endAt":"2026-12-02T11:00:00.000Z","type":"malam"}','out_of_range/endAt'),
 ('N18','setting','sleepTargetHours','{"key":"sleepTargetHours","value":30}','out_of_range/value'),
 ('N19','setting','sleepUseAgeRecommendation','{"key":"sleepUseAgeRecommendation","value":"yes"}','invalid_type/value'),
 ('N20','meals','m1','{"id":"m1","date":"2026-12-01","mealType":"a","menu":"b","notes":"'||repeat('x',2001)||'"}','too_long/notes'),
 ('N21','meals','m1','{"id":"m1","date":"2026-12-01","mealType":"a","menu":"b","ingredients":[{"name":"x","category":"zzz"}]}','invalid_enum/ingredients'),
 ('N22','meals','m1','{"id":"m1","date":"2026-12-01","mealType":"a","menu":"b","mediaIds":["ok","no way"]}','invalid_format/mediaIds'),
 ('N23','health','h1','{"id":"h1","date":"2026-12-01","symptoms":"x","medications":[{"name":"p","time":"8:00"}]}','invalid_format/medications'),
 ('N24','meals','m1','{"id":"m1","date":"2026-12-01","mealType":"   ","menu":"b"}','missing_field/mealType'),
 ('N25','meals','m1','{"id":"m1","date":"2026-12-01","mealType":"a","menu":"b","notes":"'||repeat('x',70000)||'"}','too_large/-'),
 ('N26','sleep','sl','{"id":"sl","startAt":"2026-12-01T10:00:00.000Z","type":"malam"}','OK/-'),
 ('N27','documents','d1','{"id":"d1","date":"2026-12-01","category":"x"}','missing_field/mediaId')
) t(n,e,id,d,expect), lateral internal.validate_record(t.e,t.id, case when t.e in ('setting','profile','bad') or left(t.d,1)<>'{' then t.d::jsonb else t.d::jsonb || '{"createdAt":"2026-12-01T00:00:00Z","updatedAt":"2026-12-01T00:00:00Z"}' end) r
union all select 'N28','missing_data', coalesce(r.code,'OK')||'/'||coalesce(r.field,'-'), case when r.code='missing_data' then 'PASS' else 'FAIL' end from internal.validate_record('meals','m1',null) r
order by 1;
