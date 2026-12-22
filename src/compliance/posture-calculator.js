// src/compliance/posture-calculator.js
// Posture Calculator — Computes compliance scores
// ADR (internal): Compliance Mapping & Reporting

const { getFrameworkMapper } = require('./framework-mapper');
const {
  ADVISORY_CAVEAT,
  ADVISORY_STATUS_TERM,
  AWARE_MINTED_PROVENANCE,
  isAdvisoryFramework,
  advisoryTermForControl,
  assertTierABAllowed,
  renderAdvisoryControl
} = require('./advisory-gate');

/**
 * Compliance Status
 */
const ComplianceStatus = {
  COMPLIANT: 'COMPLIANT',
  PARTIAL: 'PARTIAL',
  NON_COMPLIANT: 'NON_COMPLIANT',
  NOT_ASSESSED: 'NOT_ASSESSED'
};

/**
 * Gap Severity
 */
const GapSeverity = {
  CRITICAL: 'CRITICAL',
  HIGH: 'HIGH',
  MEDIUM: 'MEDIUM',
  LOW: 'LOW'
};

/**
 * Posture Calculator — Computes compliance posture scores
 */
class PostureCalculator {
  constructor(config = {}) {
    this.frameworkMapper = getFrameworkMapper();
    this.gaps = new Map(); // gapId -> gap
    this.assessments = new Map(); // controlId -> assessment
    this.weights = config.weights || this.getDefaultWeights();

    // 2026-11-10 (scribe): hydrate from the durable store so a restart
    // does not reset the measured posture to zero. Assessments were
    // in-memory only (this.assessments), so every restart lost them and
    // every framework read 0 / CRITICAL regardless of what had actually
    // been assessed.
    try {
      const persistence = require('./persistence');
      const restored = persistence.applyAssessmentsTo(this);
      if (restored > 0) {
        console.log(`[posture-calculator] restored ${restored} assessment(s) from ${persistence.STATE_FILE}`);
      }
    } catch (err) {
      console.error('[posture-calculator] failed to restore assessments:', err.message);
    }
  }

  /**
   * Get default control weights based on framework
   * @returns {Object}
   */
  getDefaultWeights() {
    return {
      CRITICAL: 1.0,
      HIGH: 0.75,
      MEDIUM: 0.5,
      LOW: 0.25
    };
  }

  /**
   * Record an assessment result for a control
   * @param {string} controlId - Control ID
   * @param {string} frameworkId - Framework ID
   * @param {Object} assessment - Assessment data { status, evidence, notes }
   */
  recordAssessment(controlId, frameworkId, assessment) {
    const key = `${frameworkId}:${controlId}`;

    // 2026-11-10 (scribe): write through to the durable store. The
    // in-memory Map is the cache; the file is the record.
    try {
      require('./persistence').recordAssessment({
        frameworkId,
        controlId,
        status: assessment.status,
        evidence: assessment.evidence,
        notes: assessment.notes,
        assessedBy: assessment.assessedBy,
      });
    } catch (err) {
      console.error('[posture-calculator] failed to persist assessment:', err.message);
    }

    this.assessments.set(key, {
      controlId,
      frameworkId,
      status: assessment.status || ComplianceStatus.NOT_ASSESSED,
      evidence: assessment.evidence || [],
      notes: assessment.notes || '',
      assessedAt: Date.now(),
      assessedBy: assessment.assessedBy || 'system'
    });
  }

  /** Remove an assessment (durable store + in-memory cache). */
  removeAssessment(controlId, frameworkId) {
    let removed = false;
    try {
      removed = require('./persistence').deleteAssessment(frameworkId, controlId);
    } catch (err) {
      console.error('[posture-calculator] failed to delete assessment:', err.message);
    }
    const had = this.assessments.delete(`${frameworkId}:${controlId}`);
    return removed || had;
  }

  /**
   * Record a compliance gap
   * @param {Object} gap - Gap data
   */
  recordGap(gap) {
    const id = gap.id || `gap-${gap.controlId}-${Date.now()}`;

    // Convert severity to priority number
    const severityToPriority = (severity) => {
      const priorities = { CRITICAL: 1, HIGH: 2, MEDIUM: 3, LOW: 4 };
      return priorities[severity] ?? 5;
    };

    this.gaps.set(id, {
      id,
      controlId: gap.controlId,
      frameworkId: gap.frameworkId,
      severity: gap.severity || GapSeverity.MEDIUM,
      priority: severityToPriority(gap.severity || GapSeverity.MEDIUM),
      description: gap.description,
      remediation: gap.remediation || '',
      status: gap.status || 'OPEN',
      identifiedAt: gap.identifiedAt || Date.now(),
      remediatedAt: null,
      notes: gap.notes || []
    });

    return id;
  }

  /**
   * Update gap status
   * @param {string} gapId
   * @param {Object} update
   */
  updateGapStatus(gapId, update) {
    const gap = this.gaps.get(gapId);
    if (!gap) return false;

    gap.status = update.status || gap.status;
    gap.notes = update.notes ? [...(gap.notes || []), update] : gap.notes;

    if (update.status === 'REMEDIATED') {
      gap.remediatedAt = Date.now();
    }

    return true;
  }

  /**
   * Calculate posture score for a framework
   * @param {string} frameworkId
   * @returns {Object}
   */
  calculateFrameworkPosture(frameworkId) {
    const framework = this.frameworkMapper.getFramework(frameworkId);
    if (!framework) {
      return { error: 'FRAMEWORK_NOT_FOUND' };
    }

    // ADR-089 §D1 (Tier D) / §D4: an advisory regulatory framework gets
    // NO compliance score and NO regulatory status. A number computed
    // from "COMPLIANT" assessments on FCA themes would read as a
    // regulatory outcome, which is exactly what the FCA's own status
    // sentence denies. What the advisory path returns is the AWARE-side
    // coverage class per theme — a description of AWARE's surface, not
    // the firm's regulatory posture.
    //
    // MEASURED DEFECT (reviewer major finding M2, t_045878ac): this
    // was a BRANCH with nothing behind it. Ablating only this `if`
    // block made the advisory framework fall through to the Tier A/B
    // path, where it got `{"score":1,"percentage":100,"status":
    // "EXCELLENT"}` and entered `calculateOverallPosture().frameworks`
    // as a SCORING framework. The code's own comment claimed "a
    // structural backstop at every point that stamps a Tier A/B
    // status", and that claim was FALSE here.
    //
    // The backstop is now here, at the point that stamps the Tier A/B
    // status: `assertTierABAllowed` refuses an advisory framework, so
    // removing this branch makes the stamp THROW rather than silently
    // render an advisory theme as a compliance row. The comment's
    // claim is now true as written.
    if (isAdvisoryFramework(framework)) {
      return this.calculateAdvisoryPosture(framework);
    }

    return this.calculateTierABPosture(framework);
  }

  /**
   * Calculate the TIER A/B posture for a framework.
   *
   * This is the Tier A/B STAMP, and it is a SEPARATE, NAMED method so
   * that the backstop inside it can be tested directly. (reviewer major
   * finding M2, t_045878ac: the backstop used to sit in the same
   * method as the advisory branch, so no test could distinguish "the
   * branch was removed" from "the backstop was removed" — the
   * assertion pinned neither.)
   *
   * `assertTierABAllowed` is the FIRST line: this method stamps a
   * Tier A/B `status`, so an advisory framework is refused here rather
   * than rendered with a compliance score.
   *
   * @param {Object} framework
   * @returns {Object}
   */
  calculateTierABPosture(framework) {
    const frameworkId = framework.id;

    // The structural refusal, at the point that stamps a Tier A/B
    // `status` onto this framework's controls.
    assertTierABAllowed(framework, 'calculateTierABPosture');

    const controls = this.frameworkMapper.getFrameworkControls(frameworkId);
    // Fully auto-detected: every control is assessed from live signals;
    // manual assessments override. Nothing stays NOT_ASSESSED because a
    // human has not recorded it.
    const { autoAssessFramework } = require('./auto-detector');
    const auto = autoAssessFramework(framework, controls, this.assessments);
    const byControl = new Map(auto.results.map((r) => [r.controlId, r]));
    let totalWeight = 0;
    let achievedWeight = 0;

    for (const control of controls) {
      const assessment = byControl.get(control.id);
      if (!assessment) continue;

      // Determine severity based on control
      const severity = this.determineSeverity(control.id);
      const weight = this.weights[severity] || 0.5;

      totalWeight += weight;

      if (assessment.status === ComplianceStatus.COMPLIANT) {
        achievedWeight += weight;
      } else if (assessment.status === ComplianceStatus.PARTIAL) {
        achievedWeight += weight * 0.5;
      }
      // NON_COMPLIANT contributes 0
    }

    const score = totalWeight > 0 ? achievedWeight / totalWeight : 0;

    return {
      frameworkId,
      frameworkName: framework.name,
      score,
      percentage: Math.round(score * 100),
      status: this.getPostureStatus(score),
      controlsAssessed: auto.controlsAssessed,
      controlsTotal: controls.length,
      controlsAutoDetected: auto.counts.autoDetected,
      controlsManual: auto.counts.manual,
      detectorCoverage: auto.detectorCoverage,
      compliantControls: auto.counts.COMPLIANT,
      partialControls: auto.counts.PARTIAL,
      nonCompliantControls: auto.counts.NON_COMPLIANT,
      assessmentMethod: 'auto-detected (manual overrides)',
      assessedAt: auto.generatedAt,
      openGaps: this.getOpenGapCount(frameworkId)
    };
  }

  /**
   * Calculate the ADVISORY (Tier D) posture for a framework.
   *
   * ADR-089 §D1 / §D4. Deliberately NOT a compliance score:
   *
   *   - `status` is 'advisory expectation' — the only status-shaped term
   *     the Tier D vocabulary permits (R-D1.1). It is not COMPLIANT,
   *     PARTIAL or NON_COMPLIANT, because none of those is a regulatory
   *     outcome the FCA's material supports.
   *   - `coverage` is the AWARE-internal awareness class per theme
   *     (mapped | partial | gap). It describes AWARE's surface.
   *   - `provenance` is 'AWARE-minted' (R-D1.3).
   *   - `caveat` is the standing R-D1.4 caveat.
   *
   * @param {Object} framework
   * @returns {Object}
   */
  calculateAdvisoryPosture(framework) {
    const controls = this.frameworkMapper.getFrameworkControls(framework.id);

    const coverage = { mapped: 0, partial: 0, gap: 0, total: controls.length };

    // MEASURED DEFECT (t_4989fe9d, 2026-12-06): this built the theme
    // object by hand and copied `control.description` across VERBATIM,
    // with no vocabulary scan. So a poisoned description rendered into
    // the posture — and the posture is what
    // GET /api/compliance/posture returns and what the D6 test
    // serialises. The scan was not "missing from the posture"; it was
    // missing from the ONE surface that reaches the operator directly.
    //
    // The fix is delegation, not a second scan: the posture is built
    // from `renderAdvisoryControl`, which is the single Tier D render
    // path and which already scans the name, the description and the
    // relatedObligations labels. One render path, one scan, no second
    // implementation that can drift from the first.
    const themes = controls.map((control) => {
      const awareness = control.awareness || null;
      if (awareness === 'mapped') coverage.mapped += 1;
      else if (awareness === 'partial') coverage.partial += 1;
      else if (awareness === 'gap') coverage.gap += 1;

      const assessment = this.assessments.get(`${framework.id}:${control.id}`);

      const rendered = renderAdvisoryControl(framework, control, {
        assessment: assessment || null
      });

      return {
        ...rendered,
        coverage: awareness
      };
    });

    return {
      frameworkId: framework.id,
      frameworkName: framework.name,
      // No `score`, no `percentage`, no `status` in the compliance sense.
      // `status` is the advisory term, and it is what the caller sees.
      status: ADVISORY_STATUS_TERM,
      advisory: true,
      binding: 'advisory',
      coverage,
      themes,
      provenance: AWARE_MINTED_PROVENANCE,
      caveat: ADVISORY_CAVEAT
    };
  }

  /** Per-control assessments: manual override, else auto-detected. */
  getControlAssessments(frameworkId) {
    const framework = this.frameworkMapper.getFramework(frameworkId);
    if (!framework) return null;
    const { autoAssessFramework } = require('./auto-detector');
    return autoAssessFramework(framework,
      this.frameworkMapper.getFrameworkControls(frameworkId),
      this.assessments);
  }

  /**
   * Determine severity of a control
   * @param {string} controlId
   * @returns {string}
   */
  determineSeverity(controlId) {
    // Identity controls are typically higher severity
    if (controlId.includes('ID')) return GapSeverity.HIGH;
    if (controlId.includes('OPS')) return GapSeverity.HIGH;
    if (controlId.includes('MT')) return GapSeverity.MEDIUM;
    return GapSeverity.MEDIUM;
  }

  /**
   * Get posture status from score
   * @param {number} score
   * @returns {string}
   */
  getPostureStatus(score) {
    if (score >= 0.9) return 'EXCELLENT';
    if (score >= 0.7) return 'GOOD';
    if (score >= 0.5) return 'FAIR';
    if (score >= 0.3) return 'POOR';
    return 'CRITICAL';
  }

  /**
   * Get assessed count for framework
   * @param {string} frameworkId
   * @returns {number}
   */
  getAssessedCount(frameworkId) {
    let count = 0;
    for (const [key] of this.assessments) {
      if (key.startsWith(`${frameworkId}:`)) {
        count++;
      }
    }
    return count;
  }

  /**
   * Get compliant count for framework
   * @param {string} frameworkId
   * @returns {number}
   */
  getCompliantCount(frameworkId) {
    let count = 0;
    for (const [key, assessment] of this.assessments) {
      if (key.startsWith(`${frameworkId}:`) && assessment.status === ComplianceStatus.COMPLIANT) {
        count++;
      }
    }
    return count;
  }

  /**
   * Get non-compliant count for framework
   * @param {string} frameworkId
   * @returns {number}
   */
  getNonCompliantCount(frameworkId) {
    let count = 0;
    for (const [key, assessment] of this.assessments) {
      if (key.startsWith(`${frameworkId}:`) && assessment.status === ComplianceStatus.NON_COMPLIANT) {
        count++;
      }
    }
    return count;
  }

  /**
   * Get open gap count for framework
   * @param {string} frameworkId
   * @returns {number}
   */
  getOpenGapCount(frameworkId) {
    let count = 0;
    for (const gap of this.gaps.values()) {
      if (gap.frameworkId === frameworkId && gap.status === 'OPEN') {
        count++;
      }
    }
    return count;
  }

  /**
   * Calculate overall posture across all frameworks
   * @returns {Object}
   */
  calculateOverallPosture() {
    const frameworks = Object.keys(this.frameworkMapper.getFrameworks());
    const postures = [];

    let totalScore = 0;
    let totalWeight = 0;

    for (const frameworkId of frameworks) {
      const posture = this.calculateFrameworkPosture(frameworkId);
      if (posture.error) continue;

      // ADR-089 §D4: an advisory (Tier D) framework contributes NO score
      // to the overall compliance posture. Its posture object carries no
      // `score` field by design — summing it would poison the aggregate
      // with NaN and, worse, would let advisory themes move a number an
      // operator reads as a compliance percentage.
      if (posture.advisory) continue;

      postures.push(posture);

      // Weight frameworks equally for now
      totalScore += posture.score;
      totalWeight += 1;
    }

    const overallScore = totalWeight > 0 ? totalScore / totalWeight : 0;

    const autoTotals = postures.reduce((acc, p) => ({
      controls: acc.controls + (p.controlsTotal || 0),
      assessed: acc.assessed + (p.controlsAssessed || 0),
      autoDetected: acc.autoDetected + (p.controlsAutoDetected || 0),
      manual: acc.manual + (p.controlsManual || 0),
    }), { controls: 0, assessed: 0, autoDetected: 0, manual: 0 });
    return {
      overallScore,
      overallPercentage: Math.round(overallScore * 100),
      overallStatus: this.getPostureStatus(overallScore),
      assessmentMethod: 'auto-detected (manual overrides)',
      detectorCoverage: autoTotals.controls
        ? autoTotals.assessed / autoTotals.controls : 0,
      controlsTotal: autoTotals.controls,
      controlsAssessed: autoTotals.assessed,
      controlsAutoDetected: autoTotals.autoDetected,
      controlsManual: autoTotals.manual,
      frameworks: postures,
      totalGaps: this.gaps.size,
      openGaps: Array.from(this.gaps.values()).filter(g => g.status === 'OPEN').length,
      criticalGaps: Array.from(this.gaps.values()).filter(g => g.severity === GapSeverity.CRITICAL && g.status === 'OPEN').length
    };
  }

  /**
   * Get gap report
   * @param {string} frameworkId - Optional filter
   * @returns {Array}
   */
  getGapReport(frameworkId = null) {
    const gaps = [];

    for (const gap of this.gaps.values()) {
      if (frameworkId && gap.frameworkId !== frameworkId) continue;
      gaps.push(gap);
    }

    return gaps.sort((a, b) => {
      // Sort by severity (CRITICAL first), then by date
      const severityOrder = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
      const severityDiff = severityOrder[a.severity] - severityOrder[b.severity];
      if (severityDiff !== 0) return severityDiff;
      return b.identifiedAt - a.identifiedAt;
    });
  }

  /**
   * Get trend analysis
   * @param {string} frameworkId
   * @param {number} periods - Number of periods to analyze
   * @returns {Object}
   */
  getTrendAnalysis(frameworkId, periods = 6) {
    // This would normally query historical data
    // For now, return placeholder structure
    return {
      frameworkId,
      periods,
      trend: 'STABLE', // UP, DOWN, STABLE
      change: 0,
      historicalScores: []
    };
  }
}

// Singleton instance
let instance = null;

/**
 * Get or create PostureCalculator singleton
 * @returns {PostureCalculator}
 */
function getPostureCalculator() {
  if (!instance) {
    instance = new PostureCalculator();
  }
  return instance;
}

module.exports = {
  PostureCalculator,
  getPostureCalculator,
  ComplianceStatus,
  GapSeverity
};
