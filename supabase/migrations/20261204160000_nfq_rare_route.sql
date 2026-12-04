-- Outside the label: the next steps the ECFS standards set for people whose genotype has no licensed
-- modulator, or whose allele has published evidence of reduced response, and the Spanish legal route
-- for use outside the authorised conditions (RD 1015/2009). Reference text with its source.
create table if not exists nfq_reference.rare_route_step(
  ord int primary key,
  step_key text not null unique,
  title text not null,
  body text not null,
  source_label text not null,
  source_url text not null check (source_url like 'https://%'),
  extra_label text,
  extra_url text check (extra_url is null or extra_url like 'https://%'),
  checked_on date not null
);
alter table nfq_reference.rare_route_step enable row level security;
revoke all on nfq_reference.rare_route_step from public, anon, authenticated;

insert into nfq_reference.rare_route_step values
(1,'confirm','Confirm that each allele causes CF',
 'A variant counts when CFTR2 or CFTR-France classes it as CF-causing or of varying clinical consequence. A variant without epidemiological or laboratory evidence is of uncertain significance and needs further evaluation.',
 'ECFS standards, statements 1 and 3','https://eprints.soton.ac.uk/487818/','CFTR-France database','https://cftr.iurc.montp.inserm.fr/cgi-bin/about_HowToUseIt.cgi','2026-12-04'),
(2,'lab','Look for laboratory response data',
 'Consider a modulator for a non-F508del variant when in vitro or trial data support response: FDA Table 6 (in vitro), EU Alyftrek Table 4 and published cell-model studies. The evidence passport above shows what the platform holds.',
 'ECFS standards, statement 5','https://eprints.soton.ac.uk/487818/',null,null,'2026-12-04'),
(3,'ex_vivo','Refer for ex vivo testing when response is unclear',
 'Offer referral to a centre able to test CFTR response ex vivo, for example patient-derived intestinal or nasal organoids.',
 'ECFS standards, statement 22','https://eprints.soton.ac.uk/487818/',null,null,'2026-12-04'),
(4,'n_of_1','If ex vivo testing suggests response, an n-of-1 trial',
 'Where ex vivo studies suggest a response, a clinical n-of-1 trial with clear respiratory and quality-of-life endpoints is warranted.',
 'ECFS standards, section 11','https://eprints.soton.ac.uk/487818/',null,null,'2026-12-04'),
(5,'spain','In Spain: use outside the authorised conditions',
 'Exceptional, and limited to patients without an authorised alternative. Justify it in the clinical record, inform the patient of benefits and risks and obtain consent (Ley 41/2002), and follow the centre''s protocol and any AEMPS recommendation. No case-by-case AEMPS authorisation is needed.',
 'Real Decreto 1015/2009, articles 13 and 15','https://www.boe.es/buscar/act.php?id=BOE-A-2009-12002',null,null,'2026-12-04'),
(6,'trials','Offer clinical trials',
 'Inform people without an effective modulator about clinical trials and support participation. Trials naming this genotype are listed below.',
 'ECFS standards, statement 24','https://eprints.soton.ac.uk/487818/',null,null,'2026-12-04'),
(7,'care','Keep full CF care',
 'People who do not respond to, or cannot receive, a modulator keep high-quality multidisciplinary CF care.',
 'ECFS standards, statement 23','https://eprints.soton.ac.uk/487818/',null,null,'2026-12-04')
on conflict (ord) do update set step_key = excluded.step_key, title = excluded.title, body = excluded.body, source_label = excluded.source_label,
  source_url = excluded.source_url, extra_label = excluded.extra_label, extra_url = excluded.extra_url, checked_on = excluded.checked_on;

create or replace function public.nfq_rare_route() returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('key', step_key, 'title', title, 'body', body, 'sourceLabel', source_label,
    'sourceUrl', source_url, 'extraLabel', extra_label, 'extraUrl', extra_url, 'checkedOn', checked_on) order by ord), '[]'::jsonb)
  from nfq_reference.rare_route_step
$$;
revoke all on function public.nfq_rare_route() from public;
grant execute on function public.nfq_rare_route() to anon, authenticated;
