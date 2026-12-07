\set ON_ERROR_STOP 1
\pset format unaligned
\pset tuples_only on
begin;
insert into auth.users values
 ('11111111-1111-1111-1111-111111111111','ayah@example.test', now()),
 ('22222222-2222-2222-2222-222222222222','ibu@example.test', now()),
 ('33333333-3333-3333-3333-333333333333','other@example.test', now());
create temp table t(k text primary key, v jsonb);
grant all on t to authenticated;
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, true); $$;
create function pg_temp.chk(name text, got jsonb, cond boolean) returns text language sql as $$ select (case when coalesce(cond,false) then 'PASS ' else 'FAIL ' end) || name || '  ' || left(got::text, 300) $$;
create function pg_temp.fid() returns uuid language sql as $$ select (v->>'family_id')::uuid from t where k='fam' $$;
create function pg_temp.mut(mid text, cs int, ent text, id text, op text, bv int, data jsonb) returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('mutation_id', mid, 'client_seq', cs, 'entity', ent, 'id', id, 'op', op, 'base_version', bv, 'data', data)) $$;
grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
insert into t select 'fam', public.create_family('Keluarga','Ayah','aaaaaaaa-0000-0000-0000-000000000001','HP Ayah');
insert into t select 'inv', public.create_invitation(pg_temp.fid(),'ibu@example.test',72);
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select pg_temp.chk('S00 ibu joins', r, (r->>'ok')::boolean) from (select public.accept_invitation((select v->>'code' from t where k='inv'),'Ibu','bbbbbbbb-0000-0000-0000-000000000001','HP Ibu') r) x;

-- AYAH pushes 2 records
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
insert into t select 'p1', public.push_changes(pg_temp.fid(),'aaaaaaaa-0000-0000-0000-000000000001',1, jsonb_build_array(
  pg_temp.mut('01900000-0000-7000-8000-000000000001',1,'growth','g1','upsert',0,'{"id":"g1","date":"2026-12-01","weightKg":7.1,"createdAt":"2026-12-01T00:00:00.000Z","updatedAt":"2026-12-01T00:00:00.000Z"}'),
  pg_temp.mut('01900000-0000-7000-8000-000000000002',2,'setting','sleepTargetHours','upsert',0,'{"key":"sleepTargetHours","value":13}')));
select pg_temp.chk('S01 push applied x2', v, v->'results'->0->>'status'='applied' and v->'results'->1->>'status'='applied' and (v->'results'->0->>'version')::int=1) from t where k='p1';
-- replay (D1)
select pg_temp.chk('S02 replay', r, r->'results'->0->>'status'='applied' and (r->'results'->0->>'replayed')::boolean and r->'results'->0->>'seq' = (select v->'results'->0->>'seq' from t where k='p1')) from (select public.push_changes(pg_temp.fid(),'aaaaaaaa-0000-0000-0000-000000000001',1, jsonb_build_array(
  pg_temp.mut('01900000-0000-7000-8000-000000000001',1,'growth','g1','upsert',0,'{"id":"g1","date":"2026-12-01","weightKg":7.1,"createdAt":"2026-12-01T00:00:00.000Z","updatedAt":"2026-12-01T00:00:00.000Z"}'))) r) x;
-- D4 reused
select pg_temp.chk('S03 mutation_id_reused', r, r->'results'->0->>'status'='mutation_id_reused' and r->'results'->0->'stored'->>'status'='applied') from (select public.push_changes(pg_temp.fid(),'aaaaaaaa-0000-0000-0000-000000000001',1, jsonb_build_array(
  pg_temp.mut('01900000-0000-7000-8000-000000000001',1,'growth','g1','upsert',0,'{"id":"g1","date":"2026-12-01","weightKg":9.9,"createdAt":"2026-12-01T00:00:00.000Z","updatedAt":"2026-12-01T00:00:00.000Z"}'))) r) x;
-- N1 seq_reused
select pg_temp.chk('S04 seq_reused', r, r->'results'->0->>'status'='seq_reused') from (select public.push_changes(pg_temp.fid(),'aaaaaaaa-0000-0000-0000-000000000001',1, jsonb_build_array(
  pg_temp.mut('01900000-0000-7000-8000-000000000099',2,'growth','g9','upsert',0,'{"id":"g9","date":"2026-12-01","weightKg":7,"createdAt":"2026-12-01T00:00:00.000Z","updatedAt":"2026-12-01T00:00:00.000Z"}'))) r) x;
-- invalid batch / guards
select pg_temp.chk('S05 invalid_batch bad entity', r, r->>'code'='invalid_batch') from (select public.push_changes(pg_temp.fid(),'aaaaaaaa-0000-0000-0000-000000000001',1, jsonb_build_array(pg_temp.mut('01900000-0000-7000-8000-0000000000a1',5,'nope','x','upsert',0,'{}'))) r) x;
select pg_temp.chk('S06 invalid_batch non-increasing', r, r->>'code'='invalid_batch') from (select public.push_changes(pg_temp.fid(),'aaaaaaaa-0000-0000-0000-000000000001',1, jsonb_build_array(
  pg_temp.mut('01900000-0000-7000-8000-0000000000a1',5,'growth','x','delete',1,null), pg_temp.mut('01900000-0000-7000-8000-0000000000a2',5,'growth','y','delete',1,null))) r) x;
select pg_temp.chk('S07 client_outdated', r, r->>'code'='client_outdated') from (select public.push_changes(pg_temp.fid(),'aaaaaaaa-0000-0000-0000-000000000001',0,'[]') r) x;
select pg_temp.chk('S08 unknown_device (other user device)', r, r->>'code'='unknown_device') from (select public.push_changes(pg_temp.fid(),'bbbbbbbb-0000-0000-0000-000000000001',1,'[]') r) x;
-- rejected by validator
select pg_temp.chk('S09 rejected validator', r, r->'results'->0->>'status'='rejected' and r->'results'->0->>'code'='unknown_field') from (select public.push_changes(pg_temp.fid(),'aaaaaaaa-0000-0000-0000-000000000001',1, jsonb_build_array(
  pg_temp.mut('01900000-0000-7000-8000-000000000003',3,'growth','g2','upsert',0,'{"id":"g2","date":"2026-12-01","weightKg":7,"hack":1,"createdAt":"2026-12-01T00:00:00.000Z","updatedAt":"2026-12-01T00:00:00.000Z"}'))) r) x;

-- IBU pulls, sees record, edits it
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
insert into t select 'pull1', public.pull_changes(pg_temp.fid(), 0, 500);
select pg_temp.chk('S10 ibu pull sees growth', v, exists(select 1 from jsonb_array_elements(v->'changes') e where e->>'t'='record' and e->>'id'='g1') and not (v->>'has_more')::boolean and v->>'next_seq'=v->>'last_seq') from t where k='pull1';
select pg_temp.chk('S11 pull has no email', v, position('@' in v::text)=0) from t where k='pull1';
select pg_temp.chk('S12 ibu update v1->v2', r, r->'results'->0->>'status'='applied' and r->'results'->0->>'version'='2') from (select public.push_changes(pg_temp.fid(),'bbbbbbbb-0000-0000-0000-000000000001',1, jsonb_build_array(
  pg_temp.mut('01900000-0000-7000-8000-000000000101',1,'growth','g1','upsert',1,'{"id":"g1","date":"2026-12-01","weightKg":7.2,"createdAt":"2026-12-01T00:00:00.000Z","updatedAt":"2026-12-02T00:00:00.000Z"}'))) r) x;
-- AYAH edits with stale base -> conflict with server data
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select pg_temp.chk('S13 conflict version_mismatch + server', r, r->'results'->0->>'status'='conflict' and r->'results'->0->>'code'='version_mismatch' and r->'results'->0->'server'->'data'->>'weightKg'='7.2') from (select public.push_changes(pg_temp.fid(),'aaaaaaaa-0000-0000-0000-000000000001',1, jsonb_build_array(
  pg_temp.mut('01900000-0000-7000-8000-000000000004',4,'growth','g1','upsert',1,'{"id":"g1","date":"2026-12-01","weightKg":7.3,"createdAt":"2026-12-01T00:00:00.000Z","updatedAt":"2026-12-02T00:00:00.000Z"}'))) r) x;
-- delete, then delete again, then upsert on tombstone, restore
select pg_temp.chk('S14 delete', r, r->'results'->0->>'status'='applied' and r->'results'->0->>'version'='3') from (select public.push_changes(pg_temp.fid(),'aaaaaaaa-0000-0000-0000-000000000001',1, jsonb_build_array(pg_temp.mut('01900000-0000-7000-8000-000000000005',5,'growth','g1','delete',2,null))) r) x;
select pg_temp.chk('S15 delete again noop', r, r->'results'->0->>'code'='noop_already_deleted') from (select public.push_changes(pg_temp.fid(),'aaaaaaaa-0000-0000-0000-000000000001',1, jsonb_build_array(pg_temp.mut('01900000-0000-7000-8000-000000000006',6,'growth','g1','delete',2,null))) r) x;
select pg_temp.chk('S16 upsert on tombstone -> deleted', r, r->'results'->0->>'code'='deleted' and (r->'results'->0->'server'->>'deleted')::boolean) from (select public.push_changes(pg_temp.fid(),'aaaaaaaa-0000-0000-0000-000000000001',1, jsonb_build_array(pg_temp.mut('01900000-0000-7000-8000-000000000007',7,'growth','g1','upsert',3,'{"id":"g1","date":"2026-12-01","weightKg":1,"createdAt":"2026-12-01T00:00:00.000Z","updatedAt":"2026-12-01T00:00:00.000Z"}'))) r) x;
select pg_temp.chk('S17 snapshot', r, r->'data'->>'weightKg'='7.2') from (select public.get_deleted_snapshot(pg_temp.fid(),'growth','g1') r) x;
select pg_temp.chk('S18 restore', r, r->'results'->0->>'status'='applied' and r->'results'->0->>'version'='4') from (select public.push_changes(pg_temp.fid(),'aaaaaaaa-0000-0000-0000-000000000001',1, jsonb_build_array(pg_temp.mut('01900000-0000-7000-8000-000000000008',8,'growth','g1','restore',3,(select r2->'data' from (select public.get_deleted_snapshot(pg_temp.fid(),'growth','g1') r2) y)))) r) x;
select pg_temp.chk('S19 restore on active -> not_deleted', r, r->'results'->0->>'code'='not_deleted') from (select public.push_changes(pg_temp.fid(),'aaaaaaaa-0000-0000-0000-000000000001',1, jsonb_build_array(pg_temp.mut('01900000-0000-7000-8000-000000000009',9,'growth','g1','restore',4,'{"id":"g1","date":"2026-12-01","weightKg":1,"createdAt":"2026-12-01T00:00:00.000Z","updatedAt":"2026-12-01T00:00:00.000Z"}'))) r) x;
select pg_temp.chk('S20 upsert missing base>0 -> not_found', r, r->'results'->0->>'code'='not_found' and r->'results'->0->>'version'='0') from (select public.push_changes(pg_temp.fid(),'aaaaaaaa-0000-0000-0000-000000000001',1, jsonb_build_array(pg_temp.mut('01900000-0000-7000-8000-000000000010',10,'growth','gz','upsert',5,'{"id":"gz","date":"2026-12-01","weightKg":1,"createdAt":"2026-12-01T00:00:00.000Z","updatedAt":"2026-12-01T00:00:00.000Z"}'))) r) x;
-- one_active_sleep invariant
select pg_temp.chk('S21 two active sleeps -> invariant', r, r->'results'->0->>'status'='applied' and r->'results'->1->>'status'='invariant' and r->'results'->1->>'code'='sleep_active_exists') from (select public.push_changes(pg_temp.fid(),'aaaaaaaa-0000-0000-0000-000000000001',1, jsonb_build_array(
  pg_temp.mut('01900000-0000-7000-8000-000000000011',11,'sleep','s1','upsert',0,'{"id":"s1","startAt":"2026-12-01T13:00:00.000Z","type":"malam","createdAt":"2026-12-01T13:00:00.000Z","updatedAt":"2026-12-01T13:00:00.000Z"}'),
  pg_temp.mut('01900000-0000-7000-8000-000000000012',12,'sleep','s2','upsert',0,'{"id":"s2","startAt":"2026-12-01T14:00:00.000Z","type":"malam","createdAt":"2026-12-01T14:00:00.000Z","updatedAt":"2026-12-01T14:00:00.000Z"}'))) r) x;
-- watermark advanced to 12
reset role;
select pg_temp.chk('S22 watermark=12', to_jsonb(applied_client_seq), applied_client_seq=12) from public.devices where id='aaaaaaaa-0000-0000-0000-000000000001';
select pg_temp.chk('S23 records seq unique & <= last_seq', to_jsonb(count(*)), count(*)=0) from public.records r join public.families f on f.id=r.family_id where r.seq > f.last_seq;
set local role authenticated;
-- paging: limit 2 walk until has_more false, collect all seqs
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
do $$
declare c bigint := 0; r jsonb; n int := 0; total int := 0; pages int := 0;
begin
  loop
    r := public.pull_changes(pg_temp.fid(), c, 2);
    pages := pages + 1;
    total := total + jsonb_array_length(r->'changes');
    c := (r->>'next_seq')::bigint;
    exit when not (r->>'has_more')::boolean or pages > 100;
  end loop;
  insert into t values ('paging', jsonb_build_object('total', total, 'pages', pages, 'cursor', c,
     'all', (public.pull_changes(pg_temp.fid(), 0, 500)->'changes')));
end $$;
select pg_temp.chk('S24 paging sees all rows once', v - 'all', (v->>'total')::int = jsonb_array_length(v->'all') and (v->>'cursor')::bigint = (select last_seq from public.families where id=pg_temp.fid())) from t where k='paging';
select pg_temp.chk('S25 cursor_ahead', r, r->>'code'='cursor_ahead') from (select public.pull_changes(pg_temp.fid(), 999999, 10) r) x;
select pg_temp.chk('S26 list_audit no snapshots', r, jsonb_array_length(r->'entries')>0 and not (r->'entries'->0 ? 'before')) from (select public.list_audit(pg_temp.fid(), null, 50) r) x;
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select pg_temp.chk('S27 outsider pull', r, r->>'code'='not_member') from (select public.pull_changes(pg_temp.fid(), 0, 10) r) x;
select pg_temp.chk('S28 outsider push', r, r->>'code'='not_member') from (select public.push_changes(pg_temp.fid(),'aaaaaaaa-0000-0000-0000-000000000001',1,'[]') r) x;
select pg_temp.chk('S29 outsider sees no records', to_jsonb(count(*)), count(*)=0) from public.records;
reset role;
select pg_temp.chk('S30 anon cannot push', to_jsonb(1), not has_function_privilege('anon','public.push_changes(uuid,uuid,integer,jsonb)','execute'));
select pg_temp.chk('S31 authenticated can push', to_jsonb(1), has_function_privilege('authenticated','public.push_changes(uuid,uuid,integer,jsonb)','execute'));
set constraints all immediate;
select 'constraints OK';
rollback;
