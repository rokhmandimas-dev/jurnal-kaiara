\set ON_ERROR_STOP 1
\pset format unaligned
\pset tuples_only on
begin;
insert into auth.users values
 ('11111111-1111-1111-1111-111111111111','ayah@example.test', now()),
 ('22222222-2222-2222-2222-222222222222','Ibu@Example.test ', now()),
 ('33333333-3333-3333-3333-333333333333','other@example.test', now()),
 ('44444444-4444-4444-4444-444444444444','unverified@example.test', null);
create temp table t(k text primary key, v jsonb);
grant all on t to authenticated;
create or replace function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, true); $$;
create or replace function pg_temp.chk(name text, got jsonb, cond boolean) returns text language sql as $$ select (case when cond then 'PASS ' else 'FAIL ' end) || name || '  ' || got::text $$;
grant execute on function pg_temp.chk(text,jsonb,boolean), pg_temp.as_user(text) to authenticated;
set local role authenticated;
-- A: anon-like (no uid)
select pg_temp.chk('T01 no uid', r, r->>'code'='not_authenticated') from (select public.create_family('F','Ayah','aaaaaaaa-0000-0000-0000-000000000001','HP Ayah') r) x;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
insert into t select 'fam', public.create_family('Keluarga Kaiara','Ayah','aaaaaaaa-0000-0000-0000-000000000001','HP Ayah','android');
select pg_temp.chk('T02 create_family', v, (v->>'ok')::boolean) from t where k='fam';
select pg_temp.chk('T03 second family refused', r, r->>'code'='already_in_family') from (select public.create_family('X','Ayah','aaaaaaaa-0000-0000-0000-000000000009','HP') r) x;
select pg_temp.chk('T04 member row visible', to_jsonb(count(*)), count(*)=1) from public.family_members where family_id=(select (v->>'family_id')::uuid from t where k='fam');
select pg_temp.chk('T05 bad ttl', r, r->>'code'='invalid_argument') from (select public.create_invitation((select (v->>'family_id')::uuid from t where k='fam'),'ibu@example.test',200) r) x;
select pg_temp.chk('T06 bad email', r, r->>'code'='invalid_email') from (select public.create_invitation((select (v->>'family_id')::uuid from t where k='fam'),'nope',72) r) x;
insert into t select 'inv', public.create_invitation((select (v->>'family_id')::uuid from t where k='fam'),'  IBU@example.TEST',72);
select pg_temp.chk('T07 invite created', v, (v->>'ok')::boolean and length(v->>'code')=26) from t where k='inv';
select pg_temp.chk('T08 dup invite', r, r->>'code'='invite_exists') from (select public.create_invitation((select (v->>'family_id')::uuid from t where k='fam'),'ibu@example.test',72) r) x;
select pg_temp.chk('T09 list invites', r, jsonb_array_length(r->'invitations')=1 and r->'invitations'->0->>'status'='active') from (select public.list_invitations((select (v->>'family_id')::uuid from t where k='fam')) r) x;
-- wrong user tries code
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select pg_temp.chk('T10 non-owner list', r, r->>'code'='not_owner') from (select public.list_invitations((select (v->>'family_id')::uuid from t where k='fam')) r) x;
select pg_temp.chk('T11 mismatch -> invite_invalid', r, r->>'code'='invite_invalid') from (select public.accept_invitation((select v->>'code' from t where k='inv'),'Lain','cccccccc-0000-0000-0000-000000000001','HP') r) x;
select pg_temp.chk('T12 garbage code', r, r->>'code'='invite_invalid') from (select public.accept_invitation('ZZZZ','Lain','cccccccc-0000-0000-0000-000000000001','HP') r) x;
select pg_temp.as_user('44444444-4444-4444-4444-444444444444');
select pg_temp.chk('T13 unverified', r, r->>'code'='email_unverified') from (select public.accept_invitation((select v->>'code' from t where k='inv'),'U','dddddddd-0000-0000-0000-000000000001','HP') r) x;
-- correct user, code with dashes/lowercase
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select pg_temp.chk('T14 accept', r, (r->>'ok')::boolean and r->>'role'='member') from (select public.accept_invitation(lower(substr(v->>'code',1,13)||'-'||substr(v->>'code',14)),'Ibu','bbbbbbbb-0000-0000-0000-000000000001','HP Ibu','android') r from t where k='inv') x;
select pg_temp.chk('T15 reuse code', r, r->>'code' in ('already_member','invite_invalid')) from (select public.accept_invitation((select v->>'code' from t where k='inv'),'Ibu','bbbbbbbb-0000-0000-0000-000000000001','HP Ibu') r) x;
select pg_temp.chk('T16 member sees 2 members', to_jsonb(count(*)), count(*)=2) from public.family_members where family_id=(select (v->>'family_id')::uuid from t where k='fam');
select pg_temp.chk('T17 member sees 2 devices', to_jsonb(count(*)), count(*)=2) from public.devices;
select pg_temp.chk('T18 member cannot invite', r, r->>'code'='not_owner') from (select public.create_invitation((select (v->>'family_id')::uuid from t where k='fam'),'x@example.test',72) r) x;
select pg_temp.chk('T19 member cannot retire owner device', r, r->>'code'='not_allowed') from (select public.retire_device((select (v->>'family_id')::uuid from t where k='fam'),'aaaaaaaa-0000-0000-0000-000000000001') r) x;
select pg_temp.chk('T20 register 2nd device', r, (r->>'ok')::boolean) from (select public.register_device((select (v->>'family_id')::uuid from t where k='fam'),'bbbbbbbb-0000-0000-0000-000000000002','Tablet') r) x;
select pg_temp.chk('T21 register idempotent', r, (r->>'ok')::boolean) from (select public.register_device((select (v->>'family_id')::uuid from t where k='fam'),'bbbbbbbb-0000-0000-0000-000000000002','Tablet') r) x;
select pg_temp.chk('T22 device id taken', r, r->>'code'='device_id_taken') from (select public.register_device((select (v->>'family_id')::uuid from t where k='fam'),'aaaaaaaa-0000-0000-0000-000000000001','X') r) x;
select pg_temp.chk('T23 retire own device', r, (r->>'ok')::boolean) from (select public.retire_device((select (v->>'family_id')::uuid from t where k='fam'),'bbbbbbbb-0000-0000-0000-000000000002') r) x;
select pg_temp.chk('T24 member settings refused', r, r->>'code'='not_owner') from (select public.update_family_settings((select (v->>'family_id')::uuid from t where k='fam'),1,'{"retention_months":12}') r) x;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select pg_temp.chk('T25 settings ok', r, (r->>'ok')::boolean and r->>'version'='2') from (select public.update_family_settings((select (v->>'family_id')::uuid from t where k='fam'),1,'{"retention_months":12}') r) x;
select pg_temp.chk('T26 settings conflict', r, r->>'code'='conflict') from (select public.update_family_settings((select (v->>'family_id')::uuid from t where k='fam'),1,'{"retention_months":13}') r) x;
select pg_temp.chk('T27 settings out_of_range', r, r->>'code'='out_of_range') from (select public.update_family_settings((select (v->>'family_id')::uuid from t where k='fam'),2,'{"retention_months":99}') r) x;
select pg_temp.chk('T28 settings unknown key', r, r->>'code'='invalid_argument') from (select public.update_family_settings((select (v->>'family_id')::uuid from t where k='fam'),2,'{"foo":1}') r) x;
select pg_temp.chk('T29 owner cannot leave', r, r->>'code'='owner_cannot_leave') from (select public.leave_family((select (v->>'family_id')::uuid from t where k='fam')) r) x;
select pg_temp.chk('T30 cannot remove owner', r, r->>'code'='cannot_remove_owner') from (select public.remove_member((select (v->>'family_id')::uuid from t where k='fam'),'11111111-1111-1111-1111-111111111111') r) x;
select pg_temp.chk('T31 remove member', r, (r->>'ok')::boolean) from (select public.remove_member((select (v->>'family_id')::uuid from t where k='fam'),'22222222-2222-2222-2222-222222222222') r) x;
select pg_temp.chk('T32 removed member devices retired', to_jsonb(count(*)), count(*)=0) from public.devices where user_id='22222222-2222-2222-2222-222222222222' and retired_at is null;
-- re-invite + rejoin
insert into t select 'inv2', public.create_invitation((select (v->>'family_id')::uuid from t where k='fam'),'ibu@example.test',1);
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select pg_temp.chk('T33 rejoin with new device', r, (r->>'ok')::boolean) from (select public.accept_invitation((select v->>'code' from t where k='inv2'),'Bunda','bbbbbbbb-0000-0000-0000-000000000003','HP Ibu baru') r) x;
select pg_temp.chk('T34 member leave', r, (r->>'ok')::boolean) from (select public.leave_family((select (v->>'family_id')::uuid from t where k='fam')) r) x;
-- rate/cooldown: user 3 fails 5 times -> cooldown
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select pg_temp.chk('T35 fail '||g, r, r->>'code'='invite_invalid') from generate_series(1,3) g, lateral (select public.accept_invitation('BAD'||g,'L','cccccccc-0000-0000-0000-000000000001','HP') r) x;
select pg_temp.chk('T36 cooldown reached', r, r ? 'cooldown_until') from (select public.accept_invitation('BAD9','L','cccccccc-0000-0000-0000-000000000001','HP') r) x;
select pg_temp.chk('T37 in cooldown', r, r->>'code'='cooldown') from (select public.accept_invitation('BAD10','L','cccccccc-0000-0000-0000-000000000001','HP') r) x;
reset role;
select pg_temp.chk('T38 seq monotonic & last_seq', to_jsonb(f.last_seq), f.last_seq = (select max(s) from (select seq s from public.family_members where family_id=f.id union all select seq from public.devices where family_id=f.id union all select seq from public.family_settings where family_id=f.id) z)) from public.families f;
select pg_temp.chk('T39 audit has no email/code', to_jsonb(count(*)), count(*)=0) from public.audit_log a where coalesce(a.before::text,'')||coalesce(a.after::text,'')||coalesce(a.note,'') ~* ('@|'||(select v->>'code' from t where k='inv'));
select pg_temp.chk('T40 anon no execute', to_jsonb(has_function_privilege('anon','public.create_family(text,text,uuid,text,text)','execute')), not has_function_privilege('anon','public.create_family(text,text,uuid,text,text)','execute'));
select pg_temp.chk('T41 authenticated no internal', to_jsonb(has_function_privilege('authenticated','internal.add_device(uuid,uuid,text,text)','execute')), not has_function_privilege('authenticated','internal.add_device(uuid,uuid,text,text)','execute'));
set constraints all immediate;
select 'constraints OK';
rollback;
