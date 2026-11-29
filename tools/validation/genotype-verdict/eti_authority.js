module.exports=({

    // ── Tier 1: FDA-approved (Trikafta label, updated Jan 2025) ────────
    // Source: https://www.accessdata.fda.gov/drugsatfda_docs/label/2023/212273s010lbl.pdf
    // Variants approved for ELX/TEZ/IVA (elexacaftor/tezacaftor/ivacaftor)
    // Listed by all known aliases so matching works regardless of nomenclature used.
    fda_trikafta_approved: new Set([
        // Class II — F508del (most common CF allele, ~85% of CF patients have at least one copy)
        'F508del', 'p.Phe508del', 'c.1521_1523del',
        // Class III gating variants — approved for IVA monotherapy first, covered by Trikafta
        'G551D', 'p.Gly551Asp',
        'G178R', 'G551S', 'S549N', 'S549R', 'G970R',
        'G1244E', 'S1251N', 'S1255P', 'G1349D',
        // R117H — ivacaftor approved
        'R117H', 'p.Arg117His',
        // Residual function variants approved in expansion label
        'A455E',  'D110H',   'D1152H', 'E56K',
        'P67L',   'R347H',   'R352Q',  'E193K',
        'L206W',  'S945L',   'S977F',  'F1052V',
        'K1060T', 'A1067T',  'G1069R', 'R1070Q',
        'R1070W', 'F1074L',  'D579G',  'S1235R',
        // Splice/intronic approved (both notations)
        '711+3A>G',   '711+3A→G',   '711+3A->G',
        '2789+5G>A',  '2789+5G→A',
        '3272-26A>G', '3272-26A→G',
        '3849+10kbC>T', '3849+10kbC→T',
        // EU Kaftrio / Alyftrek expansion variants (confirmed RIDGELINE trials)
        '3120+1G>A', '3120+1G->A', '3120+1G→A',
        '1898+3A>G', '1898+3A->G', '1898+3A→G',
        // N1303K — EMA/EU Kaftrio label 2022 update: eligible compound with F508del
        // Source: EMA CHMP assessment 2022; NOT on original FDA label
        'N1303K', 'p.Asn1303Lys',
        // R74W + complex alleles
        'R74W', 'D614G', 'R668C', 'S13F', 'I807M', 'I148T',
    ]),

    // ── Tier 1: FDA/CFTR2 confirmed non-responsive ──────────────────────
    // Class I nonsense / severe frameshift — no functional protein produced.
    // No current modulator approved; readthrough agents (ataluren) in trials only.
    fda_non_responsive: new Set([
        'W1282X', 'p.Trp1282Ter',  // prevalent in Ashkenazi Jewish population
        'G542X',  'p.Gly542Ter',
        'R553X',  'p.Arg553Ter',
        'R1162X', 'p.Arg1162Ter',
        'Y1092X', 'p.Tyr1092Ter',
        '621+1G>T', '621+1G→T',
        '1717-1G>A', '1717-1G→A',
        'CFTRdele2,3',              // large deletion
    ]),

    // ── Tier 2: Class-based general rule (when specific variant not in table) ─
    // Conservative defaults — overridden by Tier 1 for known variants.
    class_eti_rule: Object.freeze({
        'I':     { prediction: 'non_responsive', note: 'No protein produced — modulators have no substrate' },
        'II':    { prediction: 'responsive',     note: 'Trikafta corrects misfolding and trafficking defect' },
        'III':   { prediction: 'responsive',     note: 'Ivacaftor corrects gating channel defect' },
        'IV':    { prediction: 'responsive',     note: 'Partial response — conductance partially restored' },
        'V':     { prediction: 'responsive',     note: 'Partial response — reduced but functional protein present' },
        'VI':    { prediction: 'unknown',         note: 'Accelerated degradation — variable modulator response' },
        'II/III':{ prediction: 'responsive',     note: 'Combined defect — Trikafta targets both mechanisms' },
    }),

    // ── Evidence tier metadata for UI display ─────────────────────────
    evidence_tier_meta: Object.freeze({
        fda_approved:       { label: 'FDA approved',           color: '#22c55e', badge: 'FDA ✓',     priority: 1 },
        fda_non_responsive: { label: 'Non-responsive (FDA)',   color: '#ef4444', badge: 'Non-resp.', priority: 2 },
        class_rule:         { label: 'Class-based estimate',   color: '#f59e0b', badge: 'Class rule',priority: 3 },
        literature:         { label: 'Literature signal',      color: '#3b82f6', badge: 'Literature',priority: 4 },
        insufficient:       { label: 'Insufficient evidence',  color: '#6b7280', badge: '—',          priority: 5 },
    }),
});