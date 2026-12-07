-- =============================================================================
-- mutation_hash_v1 — FILE VEKTOR EMAS (A4.1 §7.2.3 aturan 8, tahap 3)
-- Migration M3: 20261206154842_sync_storage. Kontrak hash versi 1, PostgreSQL 17.12.
--
-- N (jumlah vektor yang diharapkan) : 32
-- Digest himpunan (ekspresi kanonik): 0a99f0c4c4da54a566b394877b8d5487fec7a861597b24b288e63b92cbb8425f
--
-- Asal:
--   - input_literal disalin mekanis dari query tahap 2 revisi 3
--     (stage2_query.sql, SHA-256 535733bc522906fe07bed79dd7e7aa02fc226f41a79e402be4b6336bc6a63f07),
--     tanpa perubahan whitespace, urutan, escaping, atau angka.
--   - expected_hex = v1_hex hasil aktual tahap 2 di jurnal-kaiara-staging (PostgreSQL 17.12):
--     total 32, matched 32, mismatched 0, pass true, V1–V9 true, V6b true,
--     seluruh hash_match true (_v1 = oracle untuk setiap vektor).
--   - Digest di atas = candidate_digest tahap 2 (ekspresi kanonik A4.1 yang sama atas
--     tripel yang sama).
--   - Sumber entity G001–G015: tests/fixtures/record-fixtures.ts.
--
-- Sejak tahap 3, isi file ini TIDAK BOLEH diubah atau dibuat ulang (A4.1 §7.2.3 aturan 8).
--
-- SELECT-only. Satu pernyataan. Tidak membuat, mengubah, atau menghapus objek/data.
-- Dijalankan sebagai postgres. Keluaran: 32 baris 'vector' + 1 baris 'summary'.
--
-- Pemeriksaan:
--   - V1–V10 sesuai definisi A4.1 §7.2.3 aturan 8 apa adanya (V6 = struktural/tipe saja).
--   - V6b = pemeriksaan semantik TAMBAHAN di luar definisi A4.1 (keputusan owner, opsi b):
--     entity aplikasi, op sah, pasangan op/data, base_version >= 0.
--   - Untuk setiap vektor: _v1(masukan) = expected_hex. KHUSUS bila server_version_num = 170012,
--     juga oracle sha256(convert_to(masukan::jsonb::text,'UTF8')) = expected_hex.
--   - N dibaca dari header (params.expected_n), bukan dihitung dari data.
--   - Digest dihitung ulang dengan ekspresi kanonik A4.1, hanya bila guard, V1–V9, dan V6b
--     lolos (selain itu NULL), lalu dibandingkan dengan digest di header.
-- Fail closed (V10): pass = true hanya bila semua pemeriksaan di atas lolos untuk SEMUA
-- vektor. Tidak ada baris yang dibuang, dinormalisasi, atau diubah. Gagal parse V4 = error
-- query. Bila pass bukan true, verifikasi gagal.
-- Literal ditulis dengan dollar-quoting $g$...$g$ sehingga teks input_literal persis sama
-- dengan literal JSON (tanpa escaping SQL).
-- =============================================================================
with
params as (
  select 32::bigint as expected_n,
         '0a99f0c4c4da54a566b394877b8d5487fec7a861597b24b288e63b92cbb8425f'::text as expected_digest
),
guard as (
  select
    current_setting('server_version_num')::integer = 170012 as server_is_170012,
    to_regprocedure('internal.mutation_hash_v1(text,text,text,bigint,jsonb)') is not null as v1_exists,
    current_setting('server_encoding') = 'UTF8' as server_encoding_ok,
    current_setting('client_encoding') = 'UTF8' as client_encoding_ok
),
golden (vector_id, input_literal, expected_hex) as (
  values
    ('G001', $g${"entity":"profile","id":"main","op":"upsert","base_version":0,"data":{"id":"main","fullName":"KAIARA AGSAINALA HUMAIRA","sex":"female","birthDate":"2026-06-03","birthTime":"06:27","birthWeightKg":2.9,"updatedAt":"2026-12-01T00:00:00.000Z"}}$g$,
     '3d5d4b12bfae3384a62ce693b5e8e2bd4cfaee11688d1f65cc0e63a6caebc51c'),
    ('G002', $g${"entity":"growth","id":"g1","op":"upsert","base_version":0,"data":{"id":"g1","date":"2026-12-01","weightKg":7.1,"lengthCm":65.5,"lengthMethod":"recumbent","createdAt":"2026-12-01T00:00:00.000Z","updatedAt":"2026-12-01T00:00:00.000Z"}}$g$,
     '855c3824dcf31ea47c6851a7f68b2945b42d7e920c9559984cde2ead624b2cd2'),
    ('G003', $g${"entity":"meals","id":"meal1","op":"upsert","base_version":0,"data":{"id":"meal1","date":"2026-12-01","mealType":"Makan pagi","menu":"Bubur","ingredients":[{"name":"Beras","category":"karbohidrat"}],"mediaIds":["m1"],"createdAt":"2026-12-01T00:00:00.000Z","updatedAt":"2026-12-01T00:00:00.000Z"}}$g$,
     'd66b5b9ae66ae6719402821fb89779455f06a196f162c64b74f1a6e217ba74b3'),
    ('G004', $g${"entity":"recipes","id":"rc1","op":"upsert","base_version":0,"data":{"id":"rc1","name":"Bubur beras","ingredients":[{"name":"Beras","category":"karbohidrat","amount":"2 sdm"},{"name":"Wortel","category":"sayuran"}],"steps":"Masak beras dan wortel dengan air hingga lunak, lalu saring.","storage":"Kulkas, habiskan dalam 24 jam","mediaIds":[],"createdAt":"2026-12-01T00:00:00.000Z","updatedAt":"2026-12-01T00:00:00.000Z"}}$g$,
     '5124a987ba970cd7cc6e03ece5043290b629c421680024c39d483d499156da4f'),
    ('G005', $g${"entity":"health","id":"h1","op":"upsert","base_version":0,"data":{"id":"h1","date":"2026-12-01","time":"08:00","symptoms":"Demam","temperatureC":37.8,"medications":[{"name":"Parasetamol","dose":"sesuai resep dokter","time":"08:15"}],"provider":"Puskesmas","mediaIds":[],"createdAt":"2026-12-01T00:00:00.000Z","updatedAt":"2026-12-01T00:00:00.000Z"}}$g$,
     'ebf425e4b7fc87708d6dd4a35be56c69846e0bd79768f85e2de563dbe59fb477'),
    ('G006', $g${"entity":"vaccines","id":"abc","op":"upsert","base_version":0,"data":{"id":"abc","name":"BCG","status":"sudah","givenDate":"2026-07-01","mediaIds":[],"createdAt":"2026-07-01T00:00:00Z","updatedAt":"2026-07-01T00:00:00Z"}}$g$,
     'd970a410a4211ef3d099b07ad37a8aefcd783ec3bc76bf8d71f5c09313048d07'),
    ('G007', $g${"entity":"milestones","id":"ms1","op":"upsert","base_version":0,"data":{"id":"ms1","category":"motorik_kasar","title":"Tengkurap sendiri","achievedDate":"2026-10-15","mediaIds":[],"createdAt":"2026-12-01T00:00:00.000Z","updatedAt":"2026-12-01T00:00:00.000Z"}}$g$,
     '7f7e10987e4e5a8e11f79e087ce652f766d6c7f2c8118ac335f6576cf5253008'),
    ('G008', $g${"entity":"documents","id":"d1","op":"upsert","base_version":0,"data":{"id":"d1","date":"2026-12-01","category":"Keseharian","mediaId":"m2","createdAt":"2026-12-01T00:00:00.000Z","updatedAt":"2026-12-01T00:00:00.000Z"}}$g$,
     '28368eb7bca015da9d10f5153851fbaf43841bd7b6cfdd716aa79ce758db59a1'),
    ('G009', $g${"entity":"sleep","id":"sl1","op":"upsert","base_version":0,"data":{"id":"sl1","startAt":"2026-11-30T13:00:00.000Z","endAt":"2026-11-30T21:00:00.000Z","type":"malam","createdAt":"2026-12-01T00:00:00.000Z","updatedAt":"2026-12-01T00:00:00.000Z"}}$g$,
     '60af9e3533454279af7a23934e211992ab3966a1a6ae6f73be13bbce5f8f3860'),
    ('G010', $g${"entity":"stools","id":"st1","op":"upsert","base_version":0,"data":{"id":"st1","date":"2026-12-01","time":"07:30","color":"cokelat","texture":"pasta","volume":"sedang","hasMucus":true,"hasBlood":false,"unusualOdor":false,"straining":true,"difficulty":false,"notes":"catatan uji","mediaIds":["bp1"],"createdAt":"2026-12-01T00:00:00.000Z","updatedAt":"2026-12-01T00:00:00.000Z"}}$g$,
     '25f67dfd60757e3f08a443ea540e4d608149ecc4345a9f45923e6704c9292888'),
    ('G011', $g${"entity":"diapers","id":"dp1","op":"upsert","base_version":0,"data":{"id":"dp1","changedAt":"2026-12-01T01:00:00.000Z","urine":"banyak","notes":"pagi","createdAt":"2026-12-01T00:00:00.000Z","updatedAt":"2026-12-01T00:00:00.000Z"}}$g$,
     '8bfea62dabd368f40e1dc9e9500f70475c52b646a53c2df461e70f18131f9fbb'),
    ('G012', $g${"entity":"setting","id":"sleepTargetHours","op":"upsert","base_version":0,"data":{"key":"sleepTargetHours","value":13}}$g$,
     '8e42a31de4f6ccca795ae3435fa2f2730af9a7986e1215c3c4f7e5020e63313b'),
    ('G013', $g${"entity":"setting","id":"sleepUseAgeRecommendation","op":"upsert","base_version":0,"data":{"key":"sleepUseAgeRecommendation","value":false}}$g$,
     'b1523998db40befce911ba6d77635f2c1d534eef192f4f59df1e7100702d457e'),
    ('G014', $g${"entity":"sleep","id":"sl1","op":"delete","base_version":1,"data":null}$g$,
     '4b80ceec800c6bb84091e1558f0bff27bf8aaedd1dc86aeb06c4cbb8d7e50a4d'),
    ('G015', $g${"entity":"meals","id":"meal1","op":"restore","base_version":2,"data":{"id":"meal1","date":"2026-12-01","mealType":"Makan pagi","menu":"Bubur","ingredients":[{"name":"Beras","category":"karbohidrat"}],"mediaIds":["m1"],"createdAt":"2026-12-01T00:00:00.000Z","updatedAt":"2026-12-01T00:00:00.000Z"}}$g$,
     'eadaf18a30b14bf528e548a90a5e031c73503b18710b8f79c8ec6c6c9a706fdd'),
    ('G016', $g${"entity":"meals","id":"g016","op":"upsert","base_version":1,"data":{"zzz":1,"a":2,"bb":3,"c":4,"aaaa":5,"B":6,"_":7,"0":8}}$g$,
     'ad26701a928c057cd50e6a1c37167545ce29710fc3f4d7b84ab80a77c2bc05ab'),
    ('G017', $g${"data": {"0": 8, "_": 7, "B": 6, "aaaa": 5, "c": 4, "bb": 3, "a": 2, "zzz": 1}, "base_version": 1, "op": "upsert", "id": "g016", "entity": "meals"}$g$,
     'ad26701a928c057cd50e6a1c37167545ce29710fc3f4d7b84ab80a77c2bc05ab'),
    ('G018', $g${"entity":"meals","id":"g018","op":"upsert","base_version":0,"data":{"key10":"a","key":"b","key2":"c","key1":"d","keyA":"e","ke":"f","key_":"g","Key":"h"}}$g$,
     'cc307ae0dd68156cac5f3c4a1addbd1bc7de4a1129609c835c4ddb2a7620fb87'),
    ('G019', $g${"entity":"meals","id":"g019","op":"upsert","base_version":0,"data":{"é":1,"e":2,"日本":3,"😀":4,"Z":5,"ß":6,"\u00e8":7,"z":8}}$g$,
     'e7db06585e658270465e2893db369b389ba4145b0957b2f4bc128df1c7ea6971'),
    ('G020', $g${"entity":"meals","id":"g020","op":"upsert","base_version":0,"data":{"a":1,"b":2,"a":3}}$g$,
     '2f7d08d50171c61bc6eedc40384b51b9e58aa68d660d1a8af5f0df8a6dc017ed'),
    ('G021', $g${"entity":"meals","id":"g021","op":"upsert","base_version":0,"data":{"quote":"say \"hi\"","backslash":"C:\\path\\to","both":"\\\"","slash":"a\/b","apostrophe":"it's","u_ascii":"\u0041\u0062"}}$g$,
     'd822c3c077d30449cafc7fd4616ded1470077f48348ae3414ab70350fd92a24e'),
    ('G022', $g${"entity":"meals","id":"g022","op":"upsert","base_version":0,"data":{"nl":"a\nb","tab":"a\tb","cr":"a\rb","bs":"a\bb","ff":"a\fb","u0001":"\u0001","u001f":"\u001f","del":"\u007f","mixed":"line1\r\nline2\t\u000b"}}$g$,
     '266299904d4fabb15082ae4995f05ef6cb90d169541055e70f2cf884572f7b0a'),
    ('G023', $g${"entity":"meals","id":"g023","op":"upsert","base_version":0,"data":{"text":"Bubur sumsum — manis","jp":"日本語","ar":"مرحبا","nfc":"é","nfd":"e\u0301","euro":"\u20ac","nbsp":"a\u00a0b","zwj":"\ud83d\udc69\u200d\ud83d\udc67"}}$g$,
     'd9b2fa0df01bfb1ff92c5534ddcf06ce40cc1d497555403a109aa43dc1da658c'),
    ('G024', $g${"entity":"meals","id":"g024","op":"upsert","base_version":0,"data":{"raw":"😀","escaped":"\ud83d\ude00","upper":"\uD83D\uDE00","mixed":"a😀b\ud83c\udf5a","flag":"🇮🇩"}}$g$,
     '487625a361bbb3b63242a1ea1df39897f664f86b3115174981ad9eb4c8a29bc6'),
    ('G025', $g${"entity":"meals","id":"g025","op":"upsert","base_version":0,"data":{"n":1}}$g$,
     '0c0d1b976de2c2e3f5432c8f292498a16a33942e35aa8f83d84b4730905a5792'),
    ('G026', $g${"entity":"meals","id":"g025","op":"upsert","base_version":0,"data":{"n":1.0}}$g$,
     '0524a50d345b58b24901f590aa14107065c8786e1a0490ced001d43526505fc6'),
    ('G027', $g${"entity":"meals","id":"g027","op":"upsert","base_version":0,"data":{"zero":0,"neg_zero":-0,"neg_zero_dec":-0.0,"zero_dec":0.0,"int":42,"neg":-42,"dec":3.5,"neg_dec":-0.25,"trail":1.50,"two_dp":1.00,"tenth":0.1}}$g$,
     '418c145a4fae347bdefd3fbd5a599d0dec8f2a5032cf80eaf4535e38a16bb016'),
    ('G028', $g${"entity":"meals","id":"g028","op":"upsert","base_version":0,"data":{"e3":1e3,"E3":1E3,"ep3":1e+3,"en3":1e-3,"frac_exp":1.5e-7,"neg_exp":-2.5E+10,"big_exp":1e100,"zero_exp":0e10}}$g$,
     '018af5197dd363b25bd0f6ff861622cafef1e61287104cd18e6660c2e1d66256'),
    ('G029', $g${"entity":"meals","id":"g029","op":"upsert","base_version":0,"data":{"bigint_max":9223372036854775807,"beyond_bigint":9223372036854775808,"huge":123456789012345678901234567890123456789,"neg_huge":-98765432109876543210,"pi":3.14159265358979323846264338327950288419716939937510,"tiny":0.000000000000000000000000000001,"js_unsafe":9007199254740993}}$g$,
     '8e865bfff9f3ed8b351aa902d9e61f99983cbf7d316ac9432995e677344c0b49'),
    ('G030', $g${"entity":"meals","id":"g030","op":"upsert","base_version":0,"data":{"nil":null,"t":true,"f":false,"arr":[],"obj":{},"arr_of_empty":[[],{},null],"str_empty":""}}$g$,
     'dae13a0465619e02aabc0a6647a39cabc91aadb06abb05c257efd6485ba03fbe'),
    ('G031', $g${"entity":"meals","id":"g031","op":"upsert","base_version":0,"data":{"l1":{"l2":{"l3":{"l4":{"l5":{"l6":{"l7":{"l8":{"l9":{"l10":{"leaf":[1,[2,[3,[4,[5,{"k":"v"}]]]]]}}}}}}}}}},"arr":[{"b":1,"a":2},{"a":[{"z":null,"y":true}]}]}}$g$,
     '7821d43acdaaf2bb872380cdfe32d34d91d7fea16fce315f7272ae79f7258513'),
    ('G032', $g${"entity":"meals","id":"g032","op":"upsert","base_version":9223372036854775807,"data":{}}$g$,
     '144823f54373f96bcb2d39bc847048fd906407fe32a78c0905cc9edf478bb77f')
),
parsed as (                                   -- V4: kedua cast harus berhasil (gagal = error query)
  select vector_id, input_literal, expected_hex,
         input_literal::json  as j,
         input_literal::jsonb as i
  from golden
),
checked as (
  select p.*,
    -- V2
    coalesce(p.vector_id ~ '^[A-Za-z0-9_-]{1,32}$'
             and octet_length(p.vector_id) = char_length(p.vector_id), false) as v2_ok,
    -- V5: key tingkat teratas dibaca dari tipe json (bukan jsonb), sehingga key ganda
    -- tetap terlihat: tepat 5 key, 5 key berbeda, semuanya anggota himpunan wajib.
    case when json_typeof(p.j) = 'object' then
      (select count(*) = 5
              and count(distinct keys.k) = 5
              and coalesce(bool_and(coalesce(keys.k in ('entity', 'id', 'op', 'base_version', 'data'), false)), false)
       from json_object_keys(p.j) as keys(k))
    else false end as v5_ok,
    -- V6 (definisi A4.1 apa adanya: tipe field; teks angka base_version dibaca dari tipe json)
    case when jsonb_typeof(p.i) = 'object'
          and jsonb_typeof(p.i -> 'entity') = 'string'
          and jsonb_typeof(p.i -> 'id') = 'string'
          and jsonb_typeof(p.i -> 'op') = 'string'
          and jsonb_typeof(p.i -> 'base_version') = 'number'
          and jsonb_typeof(p.i -> 'data') in ('object', 'null')
          and coalesce((p.j ->> 'base_version') ~ '^-?(0|[1-9][0-9]*)$', false)
         then (p.j ->> 'base_version')::numeric
                between -9223372036854775808 and 9223372036854775807
         else false end as v6_type_ok,
    -- V7
    coalesce(position(chr(9)  in p.input_literal) = 0
             and position(chr(10) in p.input_literal) = 0
             and position(chr(13) in p.input_literal) = 0
             and p.input_literal !~ '^[[:space:]]'
             and p.input_literal !~ '[[:space:]]$'
             and left(p.input_literal, 1) <> chr(65279), false) as v7_ok,
    -- V8
    coalesce(p.expected_hex ~ '^[0-9a-f]{64}$', false) as v8_ok
  from parsed p
),
semantic as (
  select c.*,
    -- V6b (pemeriksaan semantik TAMBAHAN, bukan bagian definisi V6 A4.1):
    -- entity aplikasi, op yang sah, pasangan op/data, base_version >= 0.
    -- Hanya dievaluasi bila V6 lolos (selain itu false), sehingga cast numeric tidak pernah gagal.
    case when c.v6_type_ok then
      coalesce(
        (c.i ->> 'entity') in ('profile', 'growth', 'meals', 'recipes', 'health', 'vaccines',
                               'milestones', 'documents', 'sleep', 'stools', 'diapers', 'setting')
        and (c.i ->> 'op') in ('upsert', 'delete', 'restore')
        and case c.i ->> 'op'
              when 'delete' then jsonb_typeof(c.i -> 'data') = 'null'
              else jsonb_typeof(c.i -> 'data') = 'object'
            end
        and (c.j ->> 'base_version')::numeric >= 0,
        false)
    else false end as v6_sem_ok
  from checked c
),
hashed as (
  select s.*,
    -- implementasi yang diuji (dihitung bila V6 lolos, agar cast bigint tidak error)
    case when s.v6_type_ok then
      encode(internal.mutation_hash_v1(s.i ->> 'entity', s.i ->> 'id', s.i ->> 'op',
                                       (s.i ->> 'base_version')::bigint, s.i -> 'data'), 'hex')
    end as v1_hex,
    -- oracle kontrak independen, ditulis langsung (tanpa _v1, tanpa kode M3);
    -- hanya sah dan hanya dihitung di PostgreSQL 17.12 (A4.1 §7.2.3 aturan 8)
    case when (select g.server_is_170012 from guard g) then
      encode(sha256(convert_to(s.input_literal::jsonb::text, 'UTF8')), 'hex')
    end as oracle_hex
  from semantic s
),
matched as (
  select h.*,
    coalesce(h.v1_hex = h.expected_hex, false) as v1_match,
    -- NULL bila bukan 17.12 (oracle tidak berlaku); selain itu wajib cocok
    case when (select g.server_is_170012 from guard g) then
      coalesce(h.oracle_hex = h.expected_hex, false)
    end as oracle_match
  from hashed h
),
verdict as (
  -- Agregat atas SELURUH baris (tanpa WHERE). bool_and melewati NULL, jadi setiap
  -- argumen dibungkus coalesce(..., false): nilai NULL membuat pemeriksaan gagal.
  select
    count(*)                                                               as total,
    count(*) filter (where m.v1_match)                                     as v1_matched,
    count(*) filter (where m.oracle_match)                                 as oracle_matched,
    (count(*) = count(m.vector_id) and count(*) = count(m.input_literal)
     and count(*) = count(m.expected_hex))                                 as v1_ok,
    coalesce(bool_and(coalesce(m.v2_ok, false)), false)                    as v2_ok,
    count(distinct m.vector_id) = count(*)                                 as v3_ok,
    true                                                                   as v4_ok,  -- tercapai = semua cast berhasil
    coalesce(bool_and(coalesce(m.v5_ok, false)), false)                    as v5_ok,
    coalesce(bool_and(coalesce(m.v6_type_ok, false)), false)               as v6_ok,   -- V6 A4.1 (struktural)
    coalesce(bool_and(coalesce(m.v6_sem_ok, false)), false)                as v6b_ok,  -- V6b tambahan (semantik)
    coalesce(bool_and(coalesce(m.v7_ok, false)), false)                    as v7_ok,
    coalesce(bool_and(coalesce(m.v8_ok, false)), false)                    as v8_ok,
    count(*) = (select expected_n from params)                             as v9_ok,
    coalesce(bool_and(coalesce(m.v1_match, false)), false)                 as all_v1_match,
    coalesce(bool_and(coalesce(m.oracle_match, false)), false)             as all_oracle_match
  from matched m
),
validity as (
  select v.*, g.*,
    -- prasyarat digest: guard, V1–V9 (A4.1) dan V6b
    (g.v1_exists and g.server_encoding_ok and g.client_encoding_ok
     and v.v1_ok and v.v2_ok and v.v3_ok and v.v4_ok and v.v5_ok and v.v6_ok
     and v.v6b_ok
     and v.v7_ok and v.v8_ok and v.v9_ok)                                  as triples_valid
  from verdict v cross join guard g
),
digest as (
  select x.*,
    -- digest himpunan: ekspresi kanonik A4.1 apa adanya, hanya bila himpunan valid; selain itu NULL
    case when x.triples_valid then
      (select
    encode(sha256(convert_to(
      string_agg(vector_id || E'\t' || input_literal || E'\t' || expected_hex,
                 E'\n' ORDER BY vector_id COLLATE "C"),
      'UTF8')), 'hex')
       from golden)
    end as computed_digest
  from validity x
),
decision as (
  select d.*,
    coalesce(d.computed_digest = (select expected_digest from params), false) as digest_match,
    -- V10 / putusan: semua pemeriksaan lolos; oracle wajib hanya di 17.12
    (d.triples_valid
     and d.all_v1_match
     and (not d.server_is_170012 or d.all_oracle_match)
     and coalesce(d.computed_digest = (select expected_digest from params), false)) as pass
  from digest d
)
select * from (
select 'vector' as row_type, m.vector_id, m.expected_hex, m.v1_hex, m.oracle_hex,
       m.v1_match, m.oracle_match,
       m.v2_ok, m.v5_ok, m.v6_type_ok, m.v6_sem_ok, m.v7_ok, m.v8_ok,
       null::bigint as total, null::bigint as v1_matched, null::bigint as oracle_matched,
       null::boolean as digest_match, null::boolean as pass,
       null::text as computed_digest, null::text as checks
from matched m
union all
-- baris summary: kolom v6_type_ok = V6 (A4.1), kolom v6_sem_ok = V6b (tambahan)
select 'summary', null, null, null, null,
       d.all_v1_match, case when d.server_is_170012 then d.all_oracle_match end,
       d.v2_ok, d.v5_ok, d.v6_ok, d.v6b_ok, d.v7_ok, d.v8_ok,
       d.total, d.v1_matched, d.oracle_matched,
       d.digest_match, d.pass,
       d.computed_digest,
       concat_ws(' ',
         'server_170012=' || d.server_is_170012, 'v1_exists=' || d.v1_exists,
         'server_enc=' || d.server_encoding_ok, 'client_enc=' || d.client_encoding_ok,
         'V1=' || d.v1_ok, 'V2=' || d.v2_ok, 'V3=' || d.v3_ok, 'V4=' || d.v4_ok,
         'V5=' || d.v5_ok, 'V6=' || d.v6_ok, 'V6b=' || d.v6b_ok,
         'V7=' || d.v7_ok, 'V8=' || d.v8_ok, 'V9=' || d.v9_ok,
         'v1_hash=' || d.all_v1_match,
         'oracle=' || case when d.server_is_170012 then d.all_oracle_match::text else 'n/a' end,
         'digest=' || d.digest_match)
from decision d
) as result
order by row_type desc, vector_id collate "C";
