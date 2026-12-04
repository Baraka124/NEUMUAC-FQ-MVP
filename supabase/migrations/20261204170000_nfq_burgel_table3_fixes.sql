-- Burgel PR et al. eClinicalMedicine 2025;88:103476: the stored class I list re-checked row by row
-- against Tables 3 and 4 of the published PDF (4 Dec 2026). Table 4 (groups R, X, E) matched exactly;
-- Table 3 matched 948 of 953 names and all 23 + 79 footnote markers. Corrections:
--  1. Three Table 3 frameshifts were missing: 2672delA, 2951insA, 2954delT (no footnote).
--  2. "2380_2387del;S753S" is one complex allele (footnote a). It had been split into "2380_2387del"
--     (no group) and "S753S"; the first row is corrected here. The stray "S753S" row matches no
--     catalogue variant and is left for a deletion the owner approves.
--  3. "(359insT)" is printed under 365-366insT as its other name, and the footnote a belongs to that
--     entry: 365-366insT gets the footnote too.
insert into nfq_reference.burgel_2025_class_i(name, burgel_group, variant_type, french_programme_evidence, variant_id, source)
select v.name, 'T', 'Frameshift', null, v.vid, 'Burgel PR et al. eClinicalMedicine 2025;88:103476, Tables 3-4'
from (values ('2672delA', 2208), ('2951insA', 1612), ('2954delT', 675)) v(name, vid)
where not exists (select 1 from nfq_reference.burgel_2025_class_i b where b.name = v.name);

update nfq_reference.burgel_2025_class_i
   set name = '2380_2387del;S753S', burgel_group = 'T', variant_type = 'Frameshift',
       french_programme_evidence = 'non-responsive in 1-2 participants', variant_id = 2667,
       source = 'Burgel PR et al. eClinicalMedicine 2025;88:103476, Tables 3-4'
 where name = '2380_2387del' and coalesce(burgel_group, '') = '';

update nfq_reference.burgel_2025_class_i
   set french_programme_evidence = 'non-responsive in 1-2 participants'
 where name = '365-366insT' and french_programme_evidence is null;
