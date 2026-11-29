function computeCompoundHetVerdict(allele1, allele2) {
    if (!allele1 || !allele2) return null;

    // ── ETI uncertainty flags ──────────────────────────────────────────────
    const eti1Unknown = !allele1.eti_prediction || allele1.eti_prediction === 'unknown';
    const eti2Unknown = !allele2.eti_prediction || allele2.eti_prediction === 'unknown';
    const hasUnknownEti = eti1Unknown || eti2Unknown;

    // ── Exceptional Class I detection ─────────────────────────────────────
    // class_subtype === 'exceptional' means a Class I variant that may still respond
    // to ETI despite typical Class I exclusion rules. Flag for clinician review.
    const isExceptionalClassI = v => v?.cftr_class === 'I' && v?.class_subtype === 'exceptional';
    const hasExceptionalClassI = isExceptionalClassI(allele1) || isExceptionalClassI(allele2);

    const eligibleModulators = [];
    const ineligibleModulators = [];

    for (const [name, mod] of Object.entries(MODULATOR_MAP)) {
        if (mod.eligible(allele1, allele2)) {
            eligibleModulators.push({ name, ...mod });
        } else {
            ineligibleModulators.push({ name, ...mod });
        }
    }

    // ── Phenotype-dominant allele (most severe class) ──────────────────────
    const classRank = { 'I': 6, 'II': 5, 'III': 4, 'IV': 3, 'V': 2, 'VI': 1 };
    const rank1 = classRank[allele1.cftr_class] || 0;
    const rank2 = classRank[allele2.cftr_class] || 0;
    const dominantAllele = rank1 >= rank2 ? allele1 : allele2;

    // ── Treatment-relevant allele (responsive one drives ETI messaging) ────
    const responsiveAllele =
        allele1.eti_prediction === 'responsive' ? allele1 :
        allele2.eti_prediction === 'responsive' ? allele2 : null;

    // ── Alyftrek-specific flags ────────────────────────────────────────────
    const alyftrekEligible = eligibleModulators.some(m => m.name.includes('Alyftrek'));
    // ETI-no but Alyftrek-yes: confirmed by DB alyftrek_prediction=responsive + eti=non_responsive
    const alyftrekOnlyEligible = alyftrekEligible &&
        !eligibleModulators.some(m => m.name.includes('Trikafta'));
    const alyftrekExpansionMutation =
        alyftrekEligible &&
        (allele1.eti_prediction === 'non_responsive' || allele2.eti_prediction === 'non_responsive');

    // ── Overall eligibility ────────────────────────────────────────────────
    const trikaftaEligible = eligibleModulators.some(m => m.name.includes('Trikafta'));
    const anyEligible = eligibleModulators.length > 0;
    const eligibilityUncertain = hasUnknownEti && anyEligible;

    // Updated label — now accounts for Alyftrek-only cases
    const eligibility_color = trikaftaEligible
        ? (eligibilityUncertain ? '#fbbf24' : '#34d399')
        : alyftrekEligible ? '#818cf8'
        : anyEligible ? '#60a5fa' : '#f87171';

    const eligibility_label = trikaftaEligible
        ? (eligibilityUncertain ? '? Trikafta — confirm ETI status' : '✓ Trikafta candidate')
        : alyftrekOnlyEligible ? '✓ Alyftrek eligible (EU/AEMPS)'
        : anyEligible ? '◎ Alternative modulator' : '✗ No current modulator';

    // ── Clinical summary flags ─────────────────────────────────────────────
    const bothSameClass = allele1.cftr_class && allele1.cftr_class === allele2.cftr_class;
    const etiMismatch = allele1.eti_prediction && allele2.eti_prediction &&
        allele1.eti_prediction !== allele2.eti_prediction;

    return {
        eligibleModulators,
        ineligibleModulators,
        dominantAllele,
        responsiveAllele,
        eligibility_color,
        eligibility_label,
        trikaftaEligible,
        alyftrekEligible,
        alyftrekOnlyEligible,
        alyftrekExpansionMutation,
        anyEligible,
        eligibilityUncertain,
        hasUnknownEti,
        eti1Unknown,
        eti2Unknown,
        hasExceptionalClassI,
        bothSameClass,
        etiMismatch,
        allele1,
        allele2
    };
}
