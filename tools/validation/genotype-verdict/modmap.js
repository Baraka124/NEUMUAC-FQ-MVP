const MODULATOR_MAP = {
    'Trikafta (ETI)': {
        description: 'Elexacaftor / Tezacaftor / Ivacaftor',
        eligible: (a1, a2) => {
            // Tier 1: On FDA/EMA named label list (definitive)
            const onLabel = v => {
                if (!v) return false;
                const names = [v.legacy_name, v.protein_name, v.cdna_name]
                    .filter(Boolean).map(n => n.trim());
                return names.some(n => ETI_AUTHORITY?.fda_trikafta_approved?.has(n));
            };
            if (onLabel(a1) || onLabel(a2)) return true;
            // Tier 2: DB-curated eti_prediction=responsive (FRT assay / clinical evidence)
            // These variants have evidence supporting ETI response but may not yet be
            // on the hardcoded label list. Shown as eligible with evidence-tier caveat.
            // Tier 2: Only real lab evidence — NOT class-rule extrapolation
            const dbResponsive = v => v?.eti_prediction === 'responsive' &&
                ['clinical_trial','frt_assay','fda_approved'].includes(v?.eti_evidence_tier);
            if (dbResponsive(a1) || dbResponsive(a2)) return true;
            // Tier 3: Class II with class_rule (unvalidated novel Class II)
            // Shows as eligible with strong caveat — functional data required
            const classRuleClass2 = v => v?.cftr_class === 'II' && 
                v?.eti_evidence_tier === 'class_rule' && v?.eti_prediction === 'responsive';
            return classRuleClass2(a1) || classRuleClass2(a2);
        },
        requiresMDTConfirmation: (a1, a2) => {
            // MDT required when no F508del present — non-F508del label expansions have less evidence
            const f508 = v => {
                const n = (v?.legacy_name || '').toUpperCase().trim();
                const p = (v?.protein_name || '').toUpperCase().trim();
                return n === 'F508DEL' || p === 'P.PHE508DEL' || n === 'C.1521_1523DEL';
            };
            return !f508(a1) && !f508(a2);
        },
        cyp3aNote: 'CYP3A interactions: strong inhibitors (azoles, clarithromycin, HIV protease inhibitors) → reduce dose · strong inducers (rifampicin, carbamazepine, St John\'s Wort) → avoid · same pathway as Alyftrek',
        classes: ['II', 'II/III'],
        color: '#34d399',
        label: 'Trikafta eligible'
    },
    'Kalydeco (IVA)': {
        description: 'Ivacaftor monotherapy',
        eligible: (a1, a2) => {
            // Must match a specific FDA/EMA-approved gating mutation — class alone is insufficient
            const ivacSet = new Set(IVACAFTOR_VARIANTS.map(v => v.toUpperCase()));
            const names = v => [
                v?.legacy_name,
                v?.protein_name,
                ...(v?.alt_names ? v.alt_names.split(/[,;|]+/).map(s => s.trim()) : [])
            ].filter(Boolean).map(n => n.toUpperCase());
            return names(a1).some(n => ivacSet.has(n)) || names(a2).some(n => ivacSet.has(n));
        },
        classes: ['III', 'IV'],
        color: '#60a5fa',
        label: 'Kalydeco eligible'
    },
    'Symdeko (TEZ/IVA)': {
        description: 'Tezacaftor / Ivacaftor',
        eligible: (a1, a2) => {
            // EU label: F508del/F508del homozygous OR F508del + ivacaftor-eligible variant
            // NOT eligible for F508del + any other random variant
            const f508 = v => {
                const n = (v?.legacy_name || '').toUpperCase();
                const p = (v?.protein_name || '').toUpperCase();
                return n === 'F508DEL' || p === 'P.PHE508DEL' || n === 'C.1521_1523DEL';
            };
            const ivac = v => {
                if (!v) return false;
                const ivacSet = new Set(IVACAFTOR_VARIANTS.map(x => x.toUpperCase()));
                const names = [v.legacy_name, v.protein_name,
                    ...(v.alt_names ? v.alt_names.split(/[,;|]+/).map(s => s.trim()) : [])]
                    .filter(Boolean).map(n => n.toUpperCase());
                return names.some(n => ivacSet.has(n));
            };
            // Homozygous F508del
            if (f508(a1) && f508(a2)) return true;
            // F508del + ivacaftor-eligible variant (residual function)
            if ((f508(a1) && ivac(a2)) || (f508(a2) && ivac(a1))) return true;
            return false;
        },
        classes: ['II'],
        color: '#c084fc',
        label: 'Symdeko eligible'
    },
    'Orkambi (LUM/IVA)': {
        description: 'Lumacaftor / Ivacaftor — F508del homozygous only',
        eligible: (a1, a2) => {
            // Strict: only F508del EXACT homozygous — not any variant containing 'F508del' in name
            const f508exact = v => {
                const n = (v?.legacy_name || '').toUpperCase().trim();
                const p = (v?.protein_name || '').toUpperCase().trim();
                return n === 'F508DEL' || p === 'P.PHE508DEL' || n === 'C.1521_1523DEL';
            };
            return f508exact(a1) && f508exact(a2);
        },
        classes: ['II'],
        color: '#fbbf24',
        label: 'Orkambi eligible'
    },
    'Alyftrek (VNZ/TEZ/D-IVA)': {
        description: 'Vanzacaftor / Tezacaftor / Deutivacaftor · Once daily · EU/AEMPS approved',
        eligible: (a1, a2) => {
            // EU/EMA/AEMPS (Spain) label: eligible if ≥1 non-Class I mutation
            // Exception: Class I variants with direct clinical trial Alyftrek evidence ARE eligible
            // (e.g. 711+3A>G, 3120+1G>A, 1898+3A>G — confirmed in RIDGELINE trials)
            const isClassI = v => v?.cftr_class === 'I';
            const hasKnownClass = v => v?.cftr_class && v.cftr_class !== '';
            const hasDirectAlyftrekEvidence = v =>
                v?.alyftrek_prediction === 'responsive' && v?.alyftrek_evidence_tier === 'clinical_trial';
            const eitherClassKnown = hasKnownClass(a1) || hasKnownClass(a2);
            if (!eitherClassKnown) return false;
            // Allow if either has direct clinical trial evidence (even if Class I)
            if (hasDirectAlyftrekEvidence(a1) || hasDirectAlyftrekEvidence(a2)) return true;
            return !(isClassI(a1) && isClassI(a2));
        },
        requiresMDTConfirmation: (a1, a2) => {
            // Flag when ETI non-responsive OR unknown — both indicate clinical uncertainty
            // Non-responsive: expansion mutation, new with Alyftrek, less real-world data
            // Unknown: no ETI data at all — MDT must assess before prescribing
            const needsMDT = v => v?.eti_prediction === 'non_responsive' || 
                                  !v?.eti_prediction || v?.eti_prediction === 'unknown';
            return needsMDT(a1) || needsMDT(a2);
        },
        classes: ['II', 'III', 'IV', 'V', 'VI'],
        color: '#818cf8',
        label: 'Alyftrek eligible',
        boxedWarning: 'Hepatotoxicity (BOXED WARNING) — LFT monitoring: baseline → 1 month → 3 months → 6 months → 12 months → annually thereafter. Interrupt treatment if ALT/AST >5× ULN — do NOT dose-reduce.',
        dosingNote: '≥40 kg: 2 tablets (10mg VNZ/50mg TEZ/125mg D-IVA) · 20–<40 kg: 1 tablet (10mg/50mg/125mg) · 6–11y <20 kg: oral granules · All once daily',
        cyp3aNote: 'Moderate CYP3A inhibitors: every-other-day · Strong CYP3A inhibitors: once-weekly · Strong inducers: not recommended'
    }
};