// src/compliance/report-generator.js
// Report Generator — Generates compliance reports
// ADR (internal): Compliance Mapping & Reporting

const { getFrameworkMapper } = require('./framework-mapper');
const { getPostureCalculator } = require('./posture-calculator');
const { getGapTracker } = require('./gap-tracker');
const {
  ADVISORY_CAVEAT,
  AWARE_MINTED_PROVENANCE,
  isAdvisoryFramework,
  renderAdvisoryFramework,
  renderTierABControl,
  assertTierABAllowed,
  assertAdvisoryRenderingSafe,
  assertProvenanceOnEmittedIds,
  assertReportCarriesCaveat,
  AdvisoryGateError
} = require('./advisory-gate');

/**
 * Report Types
 */
const ReportType = {
  EXECUTIVE_SUMMARY: 'executive-summary',
  DETAILED_COMPLIANCE: 'detailed-compliance',
  GAP_STATUS: 'gap-status',
  INCIDENT: 'incident'
};

/**
 * Report Generator — Generates compliance reports
 */
class ReportGenerator {
  constructor(config = {}) {
    this.frameworkMapper = getFrameworkMapper();
    this.postureCalculator = getPostureCalculator();
    this.gapTracker = getGapTracker();
    this.generatedReports = new Map();
  }

  /**
   * Generate executive summary report
   * @param {Object} options
   * @returns {Object}
   */
  generateExecutiveSummary(options = {}) {
    const period = options.period || this.getCurrentPeriod();
    const overallPosture = this.postureCalculator.calculateOverallPosture();

    const report = {
      reportId: `rpt-exec-${Date.now()}`,
      type: ReportType.EXECUTIVE_SUMMARY,
      generatedAt: new Date().toISOString(),
      generatedBy: 'compliance-reporter',
      period,
      summary: {
        overallPosture: overallPosture.overallScore,
        postureTrend: 'STABLE', // Would be calculated from historical data
        totalGaps: overallPosture.totalGaps,
        openGaps: overallPosture.openGaps,
        criticalGaps: overallPosture.criticalGaps,
        frameworksAssessed: overallPosture.frameworks.length,
        compliancePercentage: overallPosture.overallPercentage
      },
      frameworkScores: overallPosture.frameworks.map(f => ({
        frameworkId: f.frameworkId,
        frameworkName: f.frameworkName,
        score: f.score,
        percentage: f.percentage,
        status: f.overallStatus
      })),
      keyMetrics: this.getKeyMetrics(),
      topGaps: this.getTopGaps(5),
      recommendations: this.getRecommendations(overallPosture),
      nextReviewDate: this.getNextReviewDate()
    };

    // ADR-089 R-D1.4: the executive summary cites every framework, so it
    // cites the advisory one too — and must therefore carry the caveat.
    // The advisory framework contributes no score to the aggregate, so it
    // is cited explicitly here rather than inherited from
    // overallPosture.frameworks.
    const advisoryFrameworks = this.getAdvisoryFrameworks();
    if (advisoryFrameworks.length > 0) {
      report.advisoryFrameworks = advisoryFrameworks.map((f) => f.id);
      report.caveat = ADVISORY_CAVEAT;
      for (const f of advisoryFrameworks) {
        assertReportCarriesCaveat(report, f.id);
      }
    }

    this.storeReport(report);

    return report;
  }

  /**
   * Generate detailed compliance report
   * @param {Object} options
   * @returns {Object}
   */
  generateDetailedComplianceReport(options = {}) {
    const { frameworkId } = options;
    const period = options.period || this.getCurrentPeriod();

    const frameworks = frameworkId
      ? [this.frameworkMapper.getFramework(frameworkId)]
      : Object.values(this.frameworkMapper.getFrameworks());

    const frameworkReports = [];

    for (const framework of frameworks) {
      if (!framework) continue;

      // ADR-089 §D1 / R-D1.2: an advisory framework may NOT be rendered by
      // the Tier A/B path. It gets its own Tier D branch below.
      //
      // The branch is a FAST PATH; `assertTierABAllowed` below is the
      // STRUCTURAL backstop. MEASURED DEFECT (t_4989fe9d): the refusal
      // used to be this branch ALONE, and the comment here claimed
      // "the refusal is structural — renderTierABControl throws — so a
      // future call site that forgets this branch fails loudly". That
      // was FALSE: the Tier A/B path never called renderTierABControl,
      // so deleting this branch silently rendered an advisory theme as
      // a compliance row. The backstop below is what makes the claim
      // true.
      if (isAdvisoryFramework(framework)) {
        frameworkReports.push(this.renderAdvisoryFrameworkReport(framework));
        continue;
      }

      // The structural refusal, at the point that stamps a Tier A/B
      // status onto a control.
      assertTierABAllowed(framework, 'generateDetailedComplianceReport');

      const posture = this.postureCalculator.calculateFrameworkPosture(framework.id);
      const controls = this.frameworkMapper.getFrameworkControls(framework.id);

      frameworkReports.push({
        frameworkId: framework.id,
        frameworkName: framework.name,
        posture,
        controls: controls.map(c => ({
          ...c,
          assessment: this.postureCalculator.assessments.get(`${framework.id}:${c.id}`)
        })),
        gaps: this.gapTracker.getAllGaps({ frameworkId: framework.id })
      });
    }

    const report = {
      reportId: `rpt-detailed-${Date.now()}`,
      type: ReportType.DETAILED_COMPLIANCE,
      generatedAt: new Date().toISOString(),
      generatedBy: 'compliance-reporter',
      period,
      frameworks: frameworkReports,
      totalControls: frameworkReports.reduce((sum, f) => sum + f.controls.length, 0),
      gapSummary: this.gapTracker.getStats()
    };

    // ADR-089 R-D1.4: EVERY compliance report that cites an advisory
    // framework carries the standing caveat — including the all-
    // frameworks report, which cites it implicitly. The caveat is
    // attached at the report level so a reader of the executive view
    // cannot see an FCA theme without also seeing that it is advisory.
    this.attachAdvisoryCaveats(report, frameworkReports);

    this.storeReport(report);

    return report;
  }

  /**
   * Get every advisory (Tier D) framework the mapper knows about.
   *
   * @returns {Array<Object>}
   */
  getAdvisoryFrameworks() {
    return Object.values(this.frameworkMapper.getFrameworks()).filter(isAdvisoryFramework);
  }

  /**
   * Attach the R-D1.4 standing caveat to any report that cites an
   * advisory framework, and assert it is present afterwards.
   *
   * @param {Object} report
   * @param {Array<Object>} frameworkReports
   * @returns {boolean} true when a caveat was attached
   */
  attachAdvisoryCaveats(report, frameworkReports) {
    const cited = (frameworkReports || []).filter((f) => f && f.advisory);
    if (cited.length === 0) return false;

    report.advisoryFrameworks = cited.map((f) => f.frameworkId);
    report.caveat = ADVISORY_CAVEAT;

    // Structural, not documentary: assert rather than trust.
    for (const f of cited) {
      assertReportCarriesCaveat(report, f.frameworkId);
    }
    return true;
  }

  /**
   * Render an advisory (Tier D) framework for an operator-facing report.
   *
   * ADR-089 §D1 / §D4 / R-D1.1 / R-D1.3 / R-D1.4.
   *
   * The shape deliberately has NO `posture` key carrying a score, NO
   * `gaps` array keyed to regulatory severity, and NO status in the
   * compliance sense. What it carries is the AWARE-side coverage class
   * per theme, the AWARE-minted provenance on every emitted ID, and the
   * standing caveat.
   *
   * @param {Object} framework
   * @returns {Object}
   */
  renderAdvisoryFrameworkReport(framework) {
    const controls = this.frameworkMapper.getFrameworkControls(framework.id);
    const assessments = {};
    for (const c of controls) {
      const a = this.postureCalculator.assessments.get(`${framework.id}:${c.id}`);
      if (a) assessments[c.id] = a;
    }

    const rendered = renderAdvisoryFramework(framework, controls, { assessments });

    // R-D1.3: every emitted AWARE-minted ID carries its provenance.
    assertProvenanceOnEmittedIds(rendered.controls, framework.id);

    const report = {
      frameworkId: framework.id,
      frameworkName: framework.name,
      advisory: true,
      binding: 'advisory',
      advisoryTerm: rendered.advisoryTerm,
      coverageBreakdown: rendered.coverageBreakdown,
      controls: rendered.controls,
      provenance: AWARE_MINTED_PROVENANCE,
      controlIdScheme: rendered.controlIdScheme,
      // MEASURED DEFECT (t_4989fe9d, 2026-12-06): the catalogue's LOAD
      // status was never surfaced, so a catalogue that FAILED TO LOAD
      // rendered as `coverageBreakdown: {total: 0}` — indistinguishable
      // from "this advisory framework has no coverage yet". A silent
      // zero reads as a measured finding; a missing catalogue is an
      // unmeasured one. The status says which it is.
      catalogueStatus: this.frameworkMapper.getAdvisoryCatalogueStatus(),
      // R-D1.4: the standing caveat travels on the report itself, not
      // only on the framework's own page.
      caveat: ADVISORY_CAVEAT
    };

    // Structural, not documentary (ADR-089 §D6): the rendered report is
    // checked for binding-requirement language before it is stored.
    assertAdvisoryRenderingSafe(report, `${framework.id} report`);

    return report;
  }

  /**
   * Generate gap status report
   *
   * MEASURED DEFECT (reviewer minor finding m1, t_045878ac): this
   * report cites a framework by id and renders its gaps with a
   * COMPLIANCE-SENSE severity — `severity: "CRITICAL"` — but it did
   * NOT carry the R-D1.4 standing caveat, because the gap path was not
   * in `attachAdvisoryCaveats`. Measured: `generateGapStatusReport(
   * {frameworkId:'FCA_AI_AGENTS'})` returned a report with no caveat
   * and a CRITICAL severity row for an FCA theme. So a reader of the
   * gap report saw an FCA theme rendered as a regulatory defect with
   * nothing saying the framework is advisory.
   *
   * The caveat is attached whenever the report cites an advisory
   * framework — whether the citation is by filter or by the gaps
   * themselves — and it is ASSERTED afterwards, not merely written.
   *
   * @param {Object} options
   * @returns {Object}
   */
  generateGapStatusReport(options = {}) {
    const { frameworkId, status } = options;

    const gaps = this.gapTracker.getAllGaps({ frameworkId, status });

    const report = {
      reportId: `rpt-gaps-${Date.now()}`,
      type: ReportType.GAP_STATUS,
      generatedAt: new Date().toISOString(),
      generatedBy: 'compliance-reporter',
      filters: { frameworkId, status },
      summary: this.gapTracker.getStats(),
      gaps: gaps.map(g => ({
        id: g.id,
        controlId: g.controlId,
        frameworkId: g.frameworkId,
        severity: g.severity,
        title: g.title,
        status: g.status,
        owner: g.owner,
        age: Math.round((Date.now() - g.createdAt) / (24 * 60 * 60 * 1000)),
        notes: g.notes.length
      })),
      bySeverity: {
        CRITICAL: gaps.filter(g => g.severity === 'CRITICAL').length,
        HIGH: gaps.filter(g => g.severity === 'HIGH').length,
        MEDIUM: gaps.filter(g => g.severity === 'MEDIUM').length,
        LOW: gaps.filter(g => g.severity === 'LOW').length
      },
      byStatus: {
        OPEN: gaps.filter(g => g.status === 'OPEN').length,
        IN_PROGRESS: gaps.filter(g => g.status === 'IN_PROGRESS').length,
        REMEDIATED: gaps.filter(g => g.status === 'REMEDIATED').length
      }
    };

    // ADR-089 R-D1.4: a gap report that cites an advisory framework
    // carries the standing caveat. The citation can be explicit (the
    // filter names the framework) or implicit (the gaps themselves
    // belong to it), and BOTH count.
    const citedFrameworkIds = new Set();
    if (frameworkId) citedFrameworkIds.add(frameworkId);
    for (const g of gaps) {
      if (g && g.frameworkId) citedFrameworkIds.add(g.frameworkId);
    }

    const advisoryCited = Array.from(citedFrameworkIds).filter((id) => {
      const f = this.frameworkMapper.getFramework(id);
      return f && isAdvisoryFramework(f);
    });

    if (advisoryCited.length > 0) {
      report.advisoryFrameworks = advisoryCited;
      report.caveat = ADVISORY_CAVEAT;

      // Structural, not documentary: assert rather than trust.
      for (const id of advisoryCited) {
        assertReportCarriesCaveat(report, id);
      }
    }

    this.storeReport(report);

    return report;
  }

  /**
   * Generate incident report
   * @param {Object} incidentData
   * @returns {Object}
   */
  generateIncidentReport(incidentData) {
    const report = {
      reportId: `rpt-incident-${Date.now()}`,
      type: ReportType.INCIDENT,
      generatedAt: new Date().toISOString(),
      generatedBy: 'compliance-reporter',
      incident: {
        id: incidentData.id || `inc-${Date.now()}`,
        title: incidentData.title,
        severity: incidentData.severity,
        description: incidentData.description,
        detectedAt: incidentData.detectedAt || new Date().toISOString(),
        reportedBy: incidentData.reportedBy
      },
      relatedGaps: incidentData.relatedGapIds || [],
      affectedControls: incidentData.affectedControls || [],
      immediateActions: incidentData.immediateActions || [],
      rootCause: incidentData.rootCause || null,
      remediationPlan: incidentData.remediationPlan || null,
      timeline: incidentData.timeline || []
    };

    this.storeReport(report);

    return report;
  }

  /**
   * Get current reporting period
   * @returns {Object}
   */
  getCurrentPeriod() {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);

    return {
      from: startOfMonth.toISOString(),
      to: endOfMonth.toISOString()
    };
  }

  /**
   * Get key metrics
   * @returns {Array}
   */
  getKeyMetrics() {
    const stats = this.gapTracker.getStats();

    return [
      { name: 'Total Gaps', value: stats.total, change: null },
      { name: 'Open Gaps', value: stats.byStatus.OPEN, change: null },
      { name: 'Revieweral Gaps', value: stats.bySeverity.CRITICAL, change: null },
      { name: 'Remediated Gaps', value: stats.byStatus.REMEDIATED, change: null }
    ];
  }

  /**
   * Get top gaps
   * @param {number} limit
   * @returns {Array}
   */
  getTopGaps(limit = 5) {
    const openGaps = this.gapTracker.getAllGaps({ status: 'OPEN' });

    return openGaps
      .sort((a, b) => a.priority - b.priority)
      .slice(0, limit)
      .map(g => ({
        id: g.id,
        controlId: g.controlId,
        frameworkId: g.frameworkId,
        severity: g.severity,
        title: g.title,
        owner: g.owner
      }));
  }

  /**
   * Get recommendations based on posture
   * @param {Object} overallPosture
   * @returns {Array}
   */
  getRecommendations(overallPosture) {
    const recommendations = [];

    if (overallPosture.overallScore < 0.7) {
      recommendations.push({
        priority: 'HIGH',
        recommendation: 'Overall compliance posture is below target. Immediate action required.',
        area: 'Overall'
      });
    }

    // Check framework-specific issues
    for (const framework of overallPosture.frameworks) {
      if (framework.score < 0.6) {
        recommendations.push({
          priority: 'HIGH',
          recommendation: `${framework.frameworkName} compliance needs attention. Score: ${framework.percentage}%`,
          area: framework.frameworkName
        });
      }
    }

    // Check for critical gaps
    if (overallPosture.criticalGaps > 0) {
      recommendations.push({
        priority: 'CRITICAL',
        recommendation: `${overallPosture.criticalGaps} critical gap(s) require immediate remediation.`,
        area: 'Gap Remediation'
      });
    }

    return recommendations;
  }

  /**
   * Get next review date
   * @returns {string}
   */
  getNextReviewDate() {
    const now = new Date();
    const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    return nextMonth.toISOString();
  }

  /**
   * Store report
   * @param {Object} report
   */
  storeReport(report) {
    this.generatedReports.set(report.reportId, report);
  }

  /**
   * Get stored report
   * @param {string} reportId
   * @returns {Object|null}
   */
  getReport(reportId) {
    return this.generatedReports.get(reportId) || null;
  }

  /**
   * List all generated reports
   * @param {Object} filters
   * @returns {Array}
   */
  listReports(filters = {}) {
    let reports = Array.from(this.generatedReports.values());

    if (filters.type) {
      reports = reports.filter(r => r.type === filters.type);
    }

    return reports.sort((a, b) =>
      new Date(b.generatedAt) - new Date(a.generatedAt)
    );
  }

  /**
   * Export report as JSON
   * @param {string} reportId
   * @returns {string}
   */
  exportReportAsJSON(reportId) {
    const report = this.getReport(reportId);
    if (!report) return null;

    return JSON.stringify(report, null, 2);
  }
}

// Singleton instance
let instance = null;

/**
 * Get or create ReportGenerator singleton
 * @returns {ReportGenerator}
 */
function getReportGenerator() {
  if (!instance) {
    instance = new ReportGenerator();
  }
  return instance;
}

module.exports = {
  ReportGenerator,
  getReportGenerator,
  ReportType
};
