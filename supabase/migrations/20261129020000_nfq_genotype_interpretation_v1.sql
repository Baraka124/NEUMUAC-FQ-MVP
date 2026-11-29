-- NFQ-025 Genotype interpretation: faithful server-side port of the original
-- computeCompoundHetVerdict + MODULATOR_MAP (Big-B-LAB/NeumuacFQ index.html, ef2d371).
-- Rule version 'original-ef2d371'. Output is rule matching for clinician review,
-- not a prescription; allelic phase (trans) is assumed, as in the original.

create table if not exists nfq_reference.modulator_label_name(
 list_key text not null check (list_key in ('original_eti_label','original_ivacaftor')),
 name text not null check (length(name) between 1 and 80),
 source text not null,
 primary key (list_key,name)
);
alter table nfq_reference.modulator_label_name enable row level security;
revoke all on nfq_reference.modulator_label_name from anon, authenticated;

insert into nfq_reference.modulator_label_name(list_key,name,source)
select 'original_eti_label',n,'Original NeumuacFQ ETI_AUTHORITY.fda_trikafta_approved (Big-B-LAB/NeumuacFQ ef2d371); cites https://www.accessdata.fda.gov/drugsatfda_docs/label/2023/212273s010lbl.pdf'
from unnest(array['F508del','p.Phe508del','c.1521_1523del','G551D','p.Gly551Asp','G178R','G551S','S549N','S549R','G970R','G1244E','S1251N','S1255P','G1349D','R117H','p.Arg117His','A455E','D110H','D1152H','E56K','P67L','R347H','R352Q','E193K','L206W','S945L','S977F','F1052V','K1060T','A1067T','G1069R','R1070Q','R1070W','F1074L','D579G','S1235R','711+3A>G','711+3A→G','711+3A->G','2789+5G>A','2789+5G→A','3272-26A>G','3272-26A→G','3849+10kbC>T','3849+10kbC→T','3120+1G>A','3120+1G->A','3120+1G→A','1898+3A>G','1898+3A->G','1898+3A→G','N1303K','p.Asn1303Lys','R74W','D614G','R668C','S13F','I807M','I148T']) n
union all
select 'original_ivacaftor',n,'Original NeumuacFQ IVACAFTOR_VARIANTS (Big-B-LAB/NeumuacFQ ef2d371)'
from unnest(array['G551D','G1244E','G1349D','G178R','G551S','S1251N','S1255P','S549N','S549R','R117H','p.Arg117His','E56K','P67L','R74W','D110H','R117C','L206W','R347H','R352Q','A455E','S977F','F1052V','K1060T','A1067T','G1069R','R1070Q','R1070W','F1074L','D1152H','G970R','D579G']) n
on conflict do nothing;

-- Per-allele features. Mirrors the original's exact string handling:
-- ETI label: legacy/protein/cDNA trimmed, case-sensitive; ivacaftor: legacy/protein
-- untrimmed + alt_names split on , ; | and trimmed, all upper-cased; F508del exact
-- (trimmed, Orkambi/MDT) and untrimmed (Symdeko) checks kept separate.
create or replace function public.nfq_genotype_allele_features(p_id bigint)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'id',v.id,'legacyName',v.legacy_name,'proteinName',v.protein_name,'cdnaName',v.cdna_name,
  'cls',coalesce(v.cftr_class,''),'sub',coalesce(v.class_subtype,''),
  'eti',coalesce(v.eti_prediction,''),'etiTier',coalesce(v.eti_evidence_tier,''),
  'aly',coalesce(v.alyftrek_prediction,''),'alyTier',coalesce(v.alyftrek_evidence_tier,''),
  'onLabel',exists(select 1 from nfq_reference.modulator_label_name l where l.list_key='original_eti_label'
     and l.name in (btrim(v.legacy_name),btrim(v.protein_name),btrim(v.cdna_name))),
  'iva',exists(select 1 from nfq_reference.modulator_label_name l where l.list_key='original_ivacaftor'
     and upper(l.name) in (select upper(x) from unnest(array[nullif(v.legacy_name,''),nullif(v.protein_name,'')]
        || coalesce((select array_agg(nullif(btrim(p),'')) from regexp_split_to_table(coalesce(v.alt_names,''),'[,;|]+') p),'{}'::text[])) x where x is not null)),
  'f508',(upper(btrim(coalesce(v.legacy_name,'')))='F508DEL' or upper(btrim(coalesce(v.protein_name,'')))='P.PHE508DEL' or upper(btrim(coalesce(v.legacy_name,'')))='C.1521_1523DEL'),
  'f508raw',(upper(coalesce(v.legacy_name,''))='F508DEL' or upper(coalesce(v.protein_name,''))='P.PHE508DEL' or upper(coalesce(v.legacy_name,''))='C.1521_1523DEL'))
 from public.variants v where v.id=p_id
$$;

create or replace function public.nfq_genotype_verdict(a jsonb, b jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
declare
 e1 text:=a->>'eti'; e2 text:=b->>'eti';
 c1 text:=a->>'cls'; c2 text:=b->>'cls';
 u1 boolean:=e1='' or e1='unknown'; u2 boolean:=e2='' or e2='unknown';
 tri boolean; tri_mdt boolean; kal boolean; sym boolean; ork boolean; aly boolean; aly_mdt boolean;
 r1 int; r2 int; any_el boolean; uncertain boolean; category text; label text; eligible text[]:='{}';
begin
 tri:=(a->>'onLabel')::boolean or (b->>'onLabel')::boolean
   or (e1='responsive' and a->>'etiTier' in ('clinical_trial','frt_assay','fda_approved'))
   or (e2='responsive' and b->>'etiTier' in ('clinical_trial','frt_assay','fda_approved'))
   or (c1='II' and a->>'etiTier'='class_rule' and e1='responsive')
   or (c2='II' and b->>'etiTier'='class_rule' and e2='responsive');
 tri_mdt:=not (a->>'f508')::boolean and not (b->>'f508')::boolean;
 kal:=(a->>'iva')::boolean or (b->>'iva')::boolean;
 sym:=((a->>'f508raw')::boolean and (b->>'f508raw')::boolean)
   or ((a->>'f508raw')::boolean and (b->>'iva')::boolean) or ((b->>'f508raw')::boolean and (a->>'iva')::boolean);
 ork:=(a->>'f508')::boolean and (b->>'f508')::boolean;
 if c1='' and c2='' then aly:=false;
 elsif (a->>'aly'='responsive' and a->>'alyTier'='clinical_trial') or (b->>'aly'='responsive' and b->>'alyTier'='clinical_trial') then aly:=true;
 else aly:=not (c1='I' and c2='I'); end if;
 aly_mdt:=e1='non_responsive' or u1 or e2='non_responsive' or u2;
 if tri then eligible:=eligible||'Trikafta (ETI)'; end if;
 if kal then eligible:=eligible||'Kalydeco (IVA)'; end if;
 if sym then eligible:=eligible||'Symdeko (TEZ/IVA)'; end if;
 if ork then eligible:=eligible||'Orkambi (LUM/IVA)'; end if;
 if aly then eligible:=eligible||'Alyftrek (VNZ/TEZ/D-IVA)'; end if;
 any_el:=cardinality(eligible)>0; uncertain:=(u1 or u2) and any_el;
 r1:=case c1 when 'I' then 6 when 'II' then 5 when 'III' then 4 when 'IV' then 3 when 'V' then 2 when 'VI' then 1 else 0 end;
 r2:=case c2 when 'I' then 6 when 'II' then 5 when 'III' then 4 when 'IV' then 3 when 'V' then 2 when 'VI' then 1 else 0 end;
 if tri then category:=case when uncertain then 'eti_confirm' else 'eti_candidate' end;
  label:=case when uncertain then '? Trikafta — confirm ETI status' else '✓ Trikafta candidate' end;
 elsif aly then category:='alyftrek_only'; label:='✓ Alyftrek eligible (EU/AEMPS)';
 elsif any_el then category:='alternative'; label:='◎ Alternative modulator';
 else category:='none'; label:='✗ No current modulator'; end if;
 return jsonb_build_object(
  'ruleVersion','original-ef2d371',
  'regimens',jsonb_build_array(
    jsonb_build_object('name','Trikafta (ETI)','eligible',tri,'requiresMdtConfirmation',tri_mdt),
    jsonb_build_object('name','Kalydeco (IVA)','eligible',kal,'requiresMdtConfirmation',false),
    jsonb_build_object('name','Symdeko (TEZ/IVA)','eligible',sym,'requiresMdtConfirmation',false),
    jsonb_build_object('name','Orkambi (LUM/IVA)','eligible',ork,'requiresMdtConfirmation',false),
    jsonb_build_object('name','Alyftrek (VNZ/TEZ/D-IVA)','eligible',aly,'requiresMdtConfirmation',aly_mdt)),
  'eligible',to_jsonb(eligible),
  'dominantAllele',case when r1>=r2 then 1 else 2 end,
  'responsiveAllele',case when e1='responsive' then 1 when e2='responsive' then 2 end,
  'trikaftaEligible',tri,'alyftrekEligible',aly,'alyftrekOnlyEligible',aly and not tri,
  'alyftrekExpansionMutation',aly and (e1='non_responsive' or e2='non_responsive'),
  'anyEligible',any_el,'eligibilityUncertain',uncertain,
  'hasUnknownEti',u1 or u2,'eti1Unknown',u1,'eti2Unknown',u2,
  'hasExceptionalClassI',(c1='I' and a->>'sub'='exceptional') or (c2='I' and b->>'sub'='exceptional'),
  'bothSameClass',c1<>'' and c1=c2,
  'etiMismatch',e1<>'' and e2<>'' and e1<>e2,
  'category',category,'label',label);
end $$;

create or replace function public.nfq_genotype_interpret(p_allele1 bigint, p_allele2 bigint)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb; b jsonb;
begin
 if p_allele1 is null or p_allele2 is null then raise exception 'Two variant ids are required' using errcode='22023'; end if;
 a:=public.nfq_genotype_allele_features(p_allele1); b:=public.nfq_genotype_allele_features(p_allele2);
 if a is null or b is null then raise exception 'Unknown variant id' using errcode='P0002'; end if;
 return public.nfq_genotype_verdict(a,b)||jsonb_build_object('allele1',a,'allele2',b,
  'phaseAssumed','trans','computedAt',now(),
  'notice','Rule matching from the original NeumuacFQ rules for clinician and MDT review; not a prescription.');
end $$;

revoke all on function public.nfq_genotype_allele_features(bigint) from public, anon, authenticated;
revoke all on function public.nfq_genotype_verdict(jsonb,jsonb) from public, anon, authenticated;
revoke all on function public.nfq_genotype_interpret(bigint,bigint) from public;
grant execute on function public.nfq_genotype_interpret(bigint,bigint) to anon, authenticated;
