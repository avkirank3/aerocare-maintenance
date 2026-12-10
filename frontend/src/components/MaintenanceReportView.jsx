import {
  AlertTriangleIcon,
  CheckIcon,
  ClipboardCheckIcon,
  FileTextIcon,
  ShieldCheckIcon,
  WrenchIcon,
} from './Icons';

function getHealthTone(status) {
  switch (status?.toUpperCase()) {
    case 'SAFE':
    case 'OK':
    case 'NORMAL':
      return 'ok';
    case 'MONITOR':
      return 'warn';
    default:
      return 'danger';
  }
}

function getRiskTone(level) {
  switch (level?.toUpperCase()) {
    case 'LOW':
      return 'ok';
    case 'MEDIUM':
      return 'warn';
    case 'HIGH':
    case 'CRITICAL':
      return 'danger';
    default:
      return 'warn';
  }
}

export default function MaintenanceReportView({
  report,
  modelUsed,
  manualUsed,
  checkedSteps = {},
  onToggleStep,
}) {
  if (!report) return null;

  const canFly = Boolean(report.final_flight_decision?.can_fly_now);
  const checklist = report.inspection_checklist || [];
  const completedCount = checklist.filter((_, idx) => checkedSteps[idx]).length;

  const toggleStep = (idx) => {
    if (onToggleStep) {
      onToggleStep(idx);
    }
  };

  return (
    <div className="report-stack">
      {/* Flight Release Banner */}
      {report.final_flight_decision ? (
        <div className={`release-banner ${canFly ? 'tone-ok' : 'tone-danger'}`}>
          <div className="release-banner-top">
            <div className="release-title-group">
              <div className={`release-icon ${canFly ? 'ok' : 'danger'}`}>
                {canFly ? <ShieldCheckIcon size={20} /> : <AlertTriangleIcon size={20} />}
              </div>
              <div>
                <div className="release-kicker">Final Operational Release Decision</div>
                <h3 className="release-heading">
                  {report.final_flight_decision.decision?.replace(/_/g, ' ')}
                </h3>
              </div>
            </div>

            <div className="release-badges">
              <span className={`pill-badge tone-${getHealthTone(report.health_status)}`}>
                {report.health_status}
              </span>
              <span className={`pill-badge tone-${getRiskTone(report.risk_level)}`}>
                {report.risk_level} RISK
              </span>
            </div>
          </div>

          <p className="release-statement">{report.final_flight_decision.ui_statement}</p>

          <div className="release-meta-grid">
            <div>
              <span className="meta-label">Required Before Next Flight</span>
              <p className="meta-text">{report.final_flight_decision.required_before_next_flight}</p>
            </div>
            {report.final_flight_decision.decision_rationale ? (
              <div>
                <span className="meta-label">Engineering Rationale</span>
                <p className="meta-text">{report.final_flight_decision.decision_rationale}</p>
              </div>
            ) : null}
          </div>

          <div className="release-footer">
            <span>Aircraft: <strong>{report.aircraft}</strong> ({report.aircraft_model})</span>
            {manualUsed ? <span>Manual: {manualUsed}</span> : null}
            {modelUsed ? <span>Model: {modelUsed}</span> : null}
          </div>
        </div>
      ) : null}

      {/* Executive Summary & Confidence Split */}
      <div className="report-two-col">
        {report.overall_summary ? (
          <section className="subpanel">
            <div className="subpanel-header">
              <h4>Executive Engineering Assessment</h4>
            </div>
            <p className="prose-text">{report.overall_summary}</p>
          </section>
        ) : null}

        <section className="subpanel compact-meta-panel">
          <div className="stat-block">
            <span className="meta-label">Model Confidence</span>
            <div className="confidence-row">
              <strong className="mono-lg">
                {report.confidence?.score !== undefined
                  ? `${(Number(report.confidence.score) * 100).toFixed(0)}%`
                  : 'N/A'}
              </strong>
              <div className="confidence-track">
                <div
                  className="confidence-fill"
                  style={{ width: `${Math.min((Number(report.confidence?.score) || 0) * 100, 100)}%` }}
                />
              </div>
            </div>
            {report.confidence?.rationale ? (
              <p className="meta-note">{report.confidence.rationale}</p>
            ) : null}
          </div>

          {report.work_order ? (
            <div className="stat-block border-top">
              <span className="meta-label">Work Order Classification</span>
              <div className="wo-summary-line">
                <strong>{report.work_order.work_order_type || 'N/A'}</strong>
                <span className={`pill-badge tone-${getRiskTone(report.work_order.priority)}`}>
                  {report.work_order.priority}
                </span>
              </div>
              <p className="meta-note">{report.work_order.estimated_maintenance_category}</p>
            </div>
          ) : null}
        </section>
      </div>

      {/* Threshold Violations */}
      {report.threshold_violations?.length > 0 ? (
        <section className="subpanel">
          <div className="subpanel-header">
            <div className="header-with-icon">
              <AlertTriangleIcon size={16} className="icon-danger" />
              <h4>Threshold Violations ({report.threshold_violations.length})</h4>
            </div>
            <span className="muted-caption">Manual limit comparison</span>
          </div>

          <div className="violations-list">
            {report.threshold_violations.map((v, idx) => (
              <div className="violation-row-card" key={`${v.parameter}-${idx}`}>
                <div className="violation-row-head">
                  <span className="violation-name">{v.parameter?.replace(/_/g, ' ')}</span>
                  <div className="violation-tags">
                    {v.manual_reference ? (
                      <span className="ref-tag">{v.manual_reference}</span>
                    ) : null}
                    <span className={`pill-badge tone-${getRiskTone(v.severity)}`}>
                      {v.severity}
                    </span>
                  </div>
                </div>
                <div className="violation-compare">
                  <div>
                    <span className="meta-label">Observed</span>
                    <span className="mono val-bad">{v.observed_value}</span>
                  </div>
                  <div>
                    <span className="meta-label">Manual Limit</span>
                    <span className="mono">{v.manual_threshold}</span>
                  </div>
                </div>
                {v.explanation ? <p className="violation-desc">{v.explanation}</p> : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Root Cause & Maintenance Actions */}
      <div className="report-two-col">
        {report.root_cause ? (
          <section className="subpanel">
            <div className="subpanel-header">
              <h4>Root Cause Analysis</h4>
              {report.root_cause.manual_reference ? (
                <span className="ref-tag">{report.root_cause.manual_reference}</span>
              ) : null}
            </div>
            <p className="cause-headline">{report.root_cause.most_likely_cause}</p>
            <ul className="clean-bullets">
              {(report.root_cause.supporting_evidence || []).map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </section>
        ) : null}

        {report.maintenance_actions?.length > 0 ? (
          <section className="subpanel">
            <div className="subpanel-header">
              <div className="header-with-icon">
                <WrenchIcon size={16} />
                <h4>Prioritized Maintenance Actions</h4>
              </div>
            </div>
            <div className="action-stack">
              {report.maintenance_actions.map((action, idx) => (
                <div className="action-row" key={idx}>
                  <span className="priority-chip">P{action.priority}</span>
                  <div className="action-body">
                    <div className="action-title">{action.action}</div>
                    <p className="action-desc">{action.reason}</p>
                    {action.manual_reference ? (
                      <span className="ref-tag">{action.manual_reference}</span>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </div>

      {/* Interactive Inspection Checklist */}
      {checklist.length > 0 ? (
        <section className="subpanel">
          <div className="subpanel-header">
            <div className="header-with-icon">
              <ClipboardCheckIcon size={16} />
              <h4>Pre-Release Inspection Checklist</h4>
            </div>
            <span className="mono-tag">
              {completedCount} / {checklist.length} verified
            </span>
          </div>
          <div className="checklist-stack">
            {checklist.map((item, idx) => {
              const checked = Boolean(checkedSteps[idx]);
              return (
                <button
                  type="button"
                  key={idx}
                  onClick={() => toggleStep(idx)}
                  className={`check-row ${checked ? 'is-checked' : ''}`}
                >
                  <span className={`check-box ${checked ? 'checked' : ''}`}>
                    {checked ? <CheckIcon size={12} /> : item.step}
                  </span>
                  <div className="check-body">
                    <div className="check-title">{item.inspection_item}</div>
                    <div className="check-criteria">Acceptance: {item.acceptance_criteria}</div>
                  </div>
                  {item.manual_reference ? (
                    <span className="ref-tag">{item.manual_reference}</span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Work Order & Missing Info */}
      {report.work_order ? (
        <section className="subpanel">
          <div className="subpanel-header">
            <div className="header-with-icon">
              <FileTextIcon size={16} />
              <h4>Work Order — {report.work_order.title}</h4>
            </div>
            <span className="mono-tag">{report.work_order.aircraft_id}</span>
          </div>

          {report.work_order.tasks?.length > 0 ? (
            <ul className="wo-task-list">
              {report.work_order.tasks.map((task, idx) => (
                <li key={idx}>{task}</li>
              ))}
            </ul>
          ) : null}

          {report.work_order.required_parts_or_tools?.length > 0 ? (
            <div className="wo-parts-wrap">
              <span className="meta-label">Required Parts &amp; Tooling</span>
              <div className="parts-row">
                {report.work_order.required_parts_or_tools.map((part, idx) => (
                  <span className="part-tag" key={idx}>
                    {part}
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {report.confidence?.missing_information?.length > 0 ? (
        <section className="subpanel gaps-panel">
          <div className="subpanel-header">
            <h4>Telemetry &amp; Documentation Gaps</h4>
          </div>
          <ul className="clean-bullets">
            {report.confidence.missing_information.map((info, idx) => (
              <li key={idx}>{info}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
