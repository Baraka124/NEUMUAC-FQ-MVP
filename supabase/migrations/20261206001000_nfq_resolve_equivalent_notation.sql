-- Search: the same variant written another way.
-- 1. Deep-intronic positions may be counted from either neighbouring exon
--    (c.1584+18672A>G and c.1585-9412A>G are the same base; HGVS uses the nearer exon).
-- 2. Exon-level duplications/deletions with unknown breakpoints have two notations
--    (c.3469-?_3717+?dup and c.(3468+1_3469-1)_(3717+1_3718-1)dup).
-- 3. Changes on one allele may be listed in any order inside c.[a;b].
-- 4. Plain phrases such as "exon 22 duplication" are ambiguous between current and
--    legacy exon numbering: both readings are offered as suggestions, never opened automatically.
-- Search only: no classification, rule or answer changes.

-- Exon map of NM_000492.4 (Ensembl ENST00000003084, GRCh38), CDS start chr7:117480095.
-- Exon 1 starts in the 5' UTR (c.-70); exon 27 is stored with its coding end (c.4443).
create table if not exists nfq_reference.cftr_exon(
  exon smallint primary key,
  legacy_label text not null unique,
  c_start integer not null,
  c_end integer not null,
  g_start bigint not null,
  g_end bigint not null
);
comment on table nfq_reference.cftr_exon is
  'CFTR exons (NM_000492.4 = ENST00000003084, GRCh38) with c. boundaries and legacy labels. Source: Ensembl REST lookup, 2026-12-06.';
alter table nfq_reference.cftr_exon enable row level security;
insert into nfq_reference.cftr_exon(exon,legacy_label,c_start,c_end,g_start,g_end) values
 (1,'1',-70,53,117480025,117480147),(2,'2',54,164,117504253,117504363),(3,'3',165,273,117509034,117509142),
 (4,'4',274,489,117530899,117531114),(5,'5',490,579,117534276,117534365),(6,'6a',580,743,117535248,117535411),
 (7,'6b',744,869,117536548,117536673),(8,'7',870,1116,117540100,117540346),(9,'8',1117,1209,117542016,117542108),
 (10,'9',1210,1392,117548641,117548823),(11,'10',1393,1584,117559464,117559655),(12,'11',1585,1679,117587739,117587833),
 (13,'12',1680,1766,117590353,117590439),(14,'13',1767,2490,117591934,117592657),(15,'14a',2491,2619,117594930,117595058),
 (16,'14b',2620,2657,117602826,117602863),(17,'15',2658,2908,117603532,117603782),(18,'16',2909,2988,117606674,117606753),
 (19,'17a',2989,3139,117610519,117610669),(20,'17b',3140,3367,117611581,117611808),(21,'18',3368,3468,117614613,117614713),
 (22,'19',3469,3717,117627522,117627770),(23,'20',3718,3873,117642438,117642593),(24,'21',3874,3963,117652842,117652931),
 (25,'22',3964,4136,117664688,117664860),(26,'23',4137,4242,117665459,117665564),(27,'24',4243,4443,117666908,117668665)
on conflict (exon) do nothing;

-- c.N+x <-> c.(N+1)-y across the same intron (all intronic positions in the key).
create or replace function nfq_reference.intron_flip(k text)
returns text language plpgsql stable set search_path to '' as $$
declare r record; s text:=k; L int; rep text; changed boolean:=false;
begin
  if k is null or k !~ '^c\.' or k ~ '[?(]' then return null; end if;
  for r in select m[1]::int n, m[2] sg, m[3]::int d
           from regexp_matches(k,'(?<![0-9*-])([0-9]+)([+-])([0-9]+)(?![0-9])','g') m loop
    rep:=null;
    if r.sg='+' then
      select b.g_start-a.g_end-1 into L from nfq_reference.cftr_exon a join nfq_reference.cftr_exon b on b.exon=a.exon+1 where a.c_end=r.n;
      if L is not null and r.d between 1 and L then rep:=(r.n+1)::text||'-'||(L+1-r.d)::text; end if;
    else
      select b.g_start-a.g_end-1 into L from nfq_reference.cftr_exon a join nfq_reference.cftr_exon b on b.exon=a.exon+1 where b.c_start=r.n;
      if L is not null and r.d between 1 and L then rep:=(r.n-1)::text||'+'||(L+1-r.d)::text; end if;
    end if;
    if rep is not null then
      s:=regexp_replace(s,'(^|[^0-9*-])'||r.n||case r.sg when '+' then '\+' else '-' end||r.d||'(?![0-9])','\1'||rep);
      changed:=true;
    end if;
  end loop;
  return case when changed and s<>k then s end;
end $$;

-- 'dup:22-22' for exon-level CNVs written with unknown breakpoints (current numbering).
create or replace function nfq_reference.cnv_exons(k text)
returns text language plpgsql stable set search_path to '' as $$
declare m text[]; a smallint; b smallint;
begin
  m:=regexp_match(k,'^c\.(\(\?_-?1\)|\([0-9]+\+1_[0-9]+-1\)|[0-9]+-\?)_(\(\*1_\?\)|\([0-9]+\+1_[0-9]+-1\)|[0-9]+\+\?)(del|dup)$');
  if m is null then return null; end if;
  if m[1] like '(?%' then a:=1;
  else select exon into a from nfq_reference.cftr_exon where c_start=(substring(m[1] from case when m[1] like '(%' then '_([0-9]+)-1\)$' else '^([0-9]+)-' end))::int;
  end if;
  if m[2] like '(*%' then b:=27;
  else select exon into b from nfq_reference.cftr_exon where c_end=(substring(m[2] from case when m[2] like '(%' then '^\(([0-9]+)\+' else '^([0-9]+)\+' end))::int;
  end if;
  if a is null or b is null or a>b then return null; end if;
  return m[3]||':'||a||'-'||b;
end $$;

create or replace function nfq_reference.exon_span_label(a smallint,b smallint)
returns text language sql stable set search_path to '' as $$
  select case when a=b then 'exon '||a||' (legacy '||(select legacy_label from nfq_reference.cftr_exon where exon=a)||')'
    else 'exons '||a||'–'||b||' (legacy '||(select legacy_label from nfq_reference.cftr_exon where exon=a)||'–'||(select legacy_label from nfq_reference.cftr_exon where exon=b)||')' end
$$;

-- Parts of c.[a;b] in a fixed order.
create or replace function nfq_reference.cis_sorted(k text)
returns text language sql immutable set search_path to '' as $$
  select case when k ~ '^c\.\[.*;.*\]$' then
    'c.['||(select string_agg(p,';' order by p) from unnest(string_to_array(substr(k,4,length(k)-4),';')) p)||']' end
$$;

-- Index keys that name the same variant as k, with the reason.
create or replace function nfq_reference.equivalent_keys(k text)
returns table(key text, reading text, kind text) language plpgsql stable set search_path to '' as $$
declare f text; q text; cs text; parts text[];
begin
  f:=nfq_reference.intron_flip(k);
  if f is not null then
    return query select f,'the same intronic base counted from the neighbouring exon (HGVS counts from the nearer exon)'::text,'intron_anchor'::text;
  end if;
  q:=nfq_reference.cnv_exons(k);
  if q is not null then
    parts:=regexp_match(q,'^(del|dup):([0-9]+)-([0-9]+)$');
    return query select distinct i.key,
      'the same '||case parts[1] when 'dup' then 'duplication' else 'deletion' end||' of '||nfq_reference.exon_span_label(parts[2]::smallint,parts[3]::smallint)||', written with another breakpoint notation','cnv'::text
      from nfq_reference.variant_name_index i
      where i.variant_id is not null and i.key<>k and i.key ~ '^c\.(\(|[0-9]+-\?)' and nfq_reference.cnv_exons(i.key)=q
        -- "(?_-1)" (from upstream of the gene) and "(?_1)" are kept apart for identity
        and (i.key like 'c.(?\_-1)%') = (k like 'c.(?\_-1)%');
  end if;
  cs:=nfq_reference.cis_sorted(k);
  if cs is not null then
    return query select distinct i.key,'the same changes on one allele, listed in another order'::text,'cis_order'::text
      from nfq_reference.variant_name_index i
      where i.key like 'c.[%;%]' and i.key<>k and nfq_reference.cis_sorted(i.key)=cs;
  end if;
end $$;

-- "exon 22 duplication": both numbering readings, as suggestions.
create or replace function nfq_reference.exon_phrase_suggestions(k text)
returns jsonb language plpgsql stable set search_path to '' as $$
declare m text[]; typ text; f text; t text; out jsonb:='[]'::jsonb; a smallint; b smallint; q text; rd record;
begin
  m:=regexp_match(k,'^(?:cftr)?(?:(dup|del|duplication|deletion)(?:of)?(?:exons?|ex)([0-9]+[ab]?)(?:(?:-|_|to|–|through)([0-9]+[ab]?))?|(?:exons?|ex)([0-9]+[ab]?)(?:(?:-|_|to|–|through)([0-9]+[ab]?))?(dup|del|duplication|deletion))$');
  if m is null then return out; end if;
  typ:=case when coalesce(m[1],m[6]) like 'dup%' then 'dup' else 'del' end;
  f:=coalesce(m[2],m[4]); t:=coalesce(m[3],m[5],f);
  for rd in select * from (values ('current'),('legacy')) v(basis) loop
    a:=null;b:=null;
    if rd.basis='current' then
      if f ~ '^[0-9]+$' and t ~ '^[0-9]+$' then select exon into a from nfq_reference.cftr_exon where exon=f::int; select exon into b from nfq_reference.cftr_exon where exon=t::int; end if;
    else
      select exon into a from nfq_reference.cftr_exon where legacy_label=f or legacy_label=f||'a' order by exon limit 1;
      select exon into b from nfq_reference.cftr_exon where legacy_label=t or legacy_label=t||'b' order by exon desc limit 1;
    end if;
    if a is null or b is null or a>b then continue; end if;
    q:=typ||':'||a||'-'||b;
    out:=out||coalesce((select jsonb_agg(jsonb_build_object('raw',v.legacy_name,'variantId',v.id,'origin','catalogue','legacyName',v.legacy_name,'similarity',1,
        'reading','Read in '||rd.basis||' exon numbering: '||nfq_reference.exon_span_label(a,b)))
      from public.variants v where v.cdna_name is not null and nfq_reference.cnv_exons(nfq_reference.name_key(v.cdna_name))=q
        and not exists (select 1 from jsonb_array_elements(out) e where (e->>'variantId')::bigint=v.id)),'[]'::jsonb);
  end loop;
  return out;
end $$;

revoke all on function nfq_reference.intron_flip(text), nfq_reference.cnv_exons(text), nfq_reference.exon_span_label(smallint,smallint),
  nfq_reference.cis_sorted(text), nfq_reference.equivalent_keys(text), nfq_reference.exon_phrase_suggestions(text) from public, anon, authenticated;

-- Resolver: try equivalent keys when the typed key is unknown to every source.
do $patch$
declare d text:=pg_get_functiondef('public.nfq_variant_resolve(text[])'::regprocedure); n text;
begin
  if d like '%equivalent_keys%' then return; end if;
  n:=d;
  n:=replace(n,'m text[];alt text;reading jsonb;','m text[];alt text;reading jsonb;ks text[];eq jsonb;');
  n:=replace(n,
'    select coalesce(array_agg(distinct i.variant_id) filter (where i.variant_id is not null),''{}''),',
'    ks:=array[k];eq:=''[]''::jsonb;
    if not exists (select 1 from nfq_reference.variant_name_index i where i.key=k) then
      select coalesce(jsonb_agg(jsonb_build_object(''key'',e.key,''reading'',e.reading,''kind'',e.kind)),''[]'') into eq from nfq_reference.equivalent_keys(k) e;
      ks:=ks||array(select x->>''key'' from jsonb_array_elements(eq) x);
    end if;
    select coalesce(array_agg(distinct i.variant_id) filter (where i.variant_id is not null),''{}''),');
  n:=replace(n,'into ids,strong,vias from nfq_reference.variant_name_index i where i.key=k;','into ids,strong,vias from nfq_reference.variant_name_index i where i.key=any(ks);');
  n:=replace(n,'where i.key=k and i.variant_id is null and i.origin<>''catalogue''','where i.key=any(ks) and i.variant_id is null and i.origin<>''catalogue''');
  n:=replace(n,'    sugg:=''[]''::jsonb;
    if status=''not_found'' then','    sugg:=''[]''::jsonb;
    if status=''not_found'' then
      sugg:=nfq_reference.exon_phrase_suggestions(k);');
  n:=replace(n,'jsonb_build_object(''variantId'',v.id,''legacyName'',v.legacy_name,''proteinName'',v.protein_name,''cdnaName'',v.cdna_name,',
    'jsonb_build_object(''variantId'',v.id,''legacyName'',v.legacy_name,''proteinName'',v.protein_name,''cdnaName'',v.cdna_name,
          ''reading'',(select x->>''reading'' from jsonb_array_elements(eq) x where exists (select 1 from nfq_reference.variant_name_index i2 where i2.variant_id=v.id and i2.key=x->>''key'') limit 1),');
  if (length(n)-length(replace(n,'any(ks)','')))/7<>2 or n not like '%exon_phrase_suggestions(k)%' or n not like '%ks text[];eq jsonb;%'
     or n not like '%''reading'',(select x->>''reading''%' or n not like '%ks:=array[k]%' then
    raise exception 'nfq_variant_resolve patch did not apply cleanly';
  end if;
  execute n;
end $patch$;
