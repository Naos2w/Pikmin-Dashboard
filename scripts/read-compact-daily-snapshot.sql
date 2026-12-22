-- One read; the result is bounded before crossing the connector.
-- Only fields consumed by daily planning are transmitted. Hashes use the
-- original JSON text with whitespace outside strings removed.
WITH s AS (
 SELECT snapshots_text::json d,operations_text::json o,revision,xmin::text row_version,snapshots_text
 FROM public.pikmin_dashboard_state WHERE singleton=true
), b AS (
 SELECT *,d->'snapshots'->-1 AS latest,d->'snapshots'->-2 AS previous FROM s
), h AS (
 SELECT a.key account,k.kind,v->>'category' category,v->>'series' series,v->>'species' species,
 min(coalesce(x.snap->>'at',x.snap->>'date')::timestamptz) first_at
 FROM b CROSS JOIN LATERAL json_array_elements(d->'snapshots') WITH ORDINALITY x(snap,i)
 CROSS JOIN LATERAL json_each(x.snap->'fullCensus'->'accounts') a
 CROSS JOIN LATERAL (VALUES ('families','ordinary'),('eventVariants','count')) k(kind,qty)
 CROSS JOIN LATERAL json_array_elements(a.value->k.kind) v
 WHERE x.i<json_array_length(d->'snapshots') AND (v->>k.qty)::integer>0
 GROUP BY 1,2,3,4,5
), smart AS (
 SELECT a.key id,
 (SELECT jsonb_object_agg(k,v) FROM jsonb_each(a.value) t(k,v) WHERE k IN ('stored','planted','observedAt','seedlings','candidates','plannedIds','rosterTotal','unresolvedGroups','desiredBuffer','reviewedReleaseOnly')) ||
 jsonb_build_object('roster',(SELECT jsonb_agg((SELECT jsonb_object_agg(k,CASE WHEN k='assessment' AND v<>'null'::jsonb THEN '{}'::jsonb WHEN k='evidence' AND jsonb_typeof(v)='object' THEN (SELECT jsonb_object_agg(ek,ev) FROM jsonb_each(v) z(ek,ev) WHERE ek IN ('section','row','col')) ELSE v END) FROM jsonb_each(r) t(k,v) WHERE k IN ('id','ordinal','category','series','species','classification','favorite','goldProgress','hearts','heartSlots','difficulty','decision','display','assessment','reason','evidence')) ORDER BY n) FROM jsonb_array_elements(a.value->'roster') WITH ORDINALITY t(r,n))) val
 FROM b CROSS JOIN LATERAL jsonb_each(latest::jsonb->'smartManagement'->'accounts') a
), cols AS (
 SELECT id,array_agg(DISTINCT k ORDER BY k) keys FROM smart CROSS JOIN LATERAL jsonb_array_elements(val->'roster') v CROSS JOIN LATERAL jsonb_object_keys(v) k GROUP BY id
), packed AS (
 SELECT smart.id,jsonb_build_object('data',val-'roster','keys',keys,'rows',
 (SELECT jsonb_agg(jsonb_build_array(
 (SELECT string_agg(CASE WHEN v ? k THEN '1' ELSE '0' END,'' ORDER BY i) FROM unnest(keys) WITH ORDINALITY t(k,i)),
 (SELECT jsonb_agg(v->k ORDER BY i) FROM unnest(keys) WITH ORDINALITY t(k,i))) ORDER BY n)
 FROM jsonb_array_elements(val->'roster') WITH ORDINALITY t(v,n))) AS account
 FROM smart JOIN cols USING(id)
), compact AS (
 SELECT revision,row_version,
 jsonb_build_object('root',d::jsonb-ARRAY['snapshots','lastAttempt','archivedAttempts','scanManager'],
 'latest',latest::jsonb-ARRAY['auditEvidence','smartManagement','fullCensus','note'],
 'census',jsonb_build_object('schema',latest->'fullCensus'->'schema','accounts',
 (SELECT jsonb_object_agg(k,jsonb_build_object('families',v->'families','eventVariants',v->'eventVariants')) FROM jsonb_each(latest::jsonb->'fullCensus'->'accounts') AS a(k,v))),
 'smart',jsonb_build_object('schema',latest->'smartManagement'->'schema','accounts',(SELECT jsonb_object_agg(id,account) FROM packed)),
 'history',(SELECT jsonb_agg(jsonb_build_array(account,kind,category,series,species,first_at)) FROM h),
 'previous_at',coalesce(previous->>'at',previous->>'date'),
 'events',o->'events','ledgerVersion',o->'version',
 'cache',jsonb_build_object('decorProjectionVersion',o->'dailyStrategySnapshot'->'decorProjectionVersion','schema',o->'dailyStrategySnapshot'->>'schema','date',o->'dailyStrategySnapshot'->'plan'->>'date','generatedAt',o->'dailyStrategySnapshot'->>'generatedAt','baseKey',o->'dailyStrategySnapshot'->'plan'->>'baseKey','planRevision',o->'dailyStrategySnapshot'->'plan'->>'revision','sourceHash',o->'dailyStrategySnapshot'->>'sourceHash','history',o->'dailyStrategySnapshot'->'history'),
 'sourceHash',encode(sha256(convert_to(regexp_replace(snapshots_text,'("(?:[^"\\]|\\.)*")|[[:space:]]+','\1','g'),'UTF8')||decode('00','hex')||convert_to(regexp_replace((o->'events')::text,'("(?:[^"\\]|\\.)*")|[[:space:]]+','\1','g'),'UTF8')),'hex'),
 'baseKey',coalesce(latest->>'at',latest->>'date')||':'||left(encode(sha256(convert_to(regexp_replace(latest::text,'("(?:[^"\\]|\\.)*")|[[:space:]]+','\1','g'),'UTF8')),'hex'),16),
 'prevKey',coalesce(previous->>'at',previous->>'date')||':'||left(encode(sha256(convert_to(regexp_replace(previous::text,'("(?:[^"\\]|\\.)*")|[[:space:]]+','\1','g'),'UTF8')),'hex'),16),
 'planHash',encode(sha256(convert_to(regexp_replace((o->'dailyStrategySnapshot'->'plan')::jsonb::text,'("(?:[^"\\]|\\.)*")|[[:space:]]+','\1','g'),'UTF8')),'hex')) payload
 FROM b
)
SELECT revision,row_version,octet_length(payload::text) AS bytes,CASE WHEN octet_length(payload::text)<=700000 THEN payload ELSE NULL END AS payload FROM compact;
