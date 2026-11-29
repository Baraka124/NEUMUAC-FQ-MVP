-- Fix: text[] || 'literal' parsed the literal as an array; use array_append.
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
 if tri then eligible:=array_append(eligible,'Trikafta (ETI)'::text); end if;
 if kal then eligible:=array_append(eligible,'Kalydeco (IVA)'::text); end if;
 if sym then eligible:=array_append(eligible,'Symdeko (TEZ/IVA)'::text); end if;
 if ork then eligible:=array_append(eligible,'Orkambi (LUM/IVA)'::text); end if;
 if aly then eligible:=array_append(eligible,'Alyftrek (VNZ/TEZ/D-IVA)'::text); end if;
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

revoke all on function public.nfq_genotype_verdict(jsonb,jsonb) from public, anon, authenticated;
