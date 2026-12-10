import { useEffect, useMemo, useRef, useState } from 'react';
import {
  askFollowupQuestion,
  fileToBase64,
  getMaintenanceRecommendation,
  healthCheck,
  loadSampleAnalytics,
  uploadAnalyticsFile,
} from './api/client';
import FollowUpChat from './components/FollowUpChat';
import {
  ActivityIcon,
  AlertTriangleIcon,
  CloseIcon,
  DownloadIcon,
  FileTextIcon,
  MessageSquareIcon,
  PlaneIcon,
  RefreshIcon,
  SlidersIcon,
  SparkIcon,
  UploadCloudIcon,
} from './components/Icons';
import MaintenanceReportView from './components/MaintenanceReportView';
import TelemetryView from './components/TelemetryView';
import { exportMaintenancePdf } from './utils/pdfExport';

const FALLBACK_MODELS = [
  { id: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash', description: 'Fast, reliable Flash model for telemetry & manual analysis (Recommended)' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', description: 'Fastest response & highest free-tier quota' },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', description: 'Free-tier flagship model with 1M context window' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', description: 'Latest Flash release (falls back automatically if busy)' },
];

function App() {
  const [excelFile, setExcelFile] = useState(null);
  const [dataSourceMode, setDataSourceMode] = useState(null); // 'upload' | 'sample'
  const [manualFile, setManualFile] = useState(null);
  const [manualBase64, setManualBase64] = useState(null);
  const [isDraggingExcel, setIsDraggingExcel] = useState(false);

  const [backendInfo, setBackendInfo] = useState(null);
  const [isBackendOnline, setIsBackendOnline] = useState(false);
  const [isWakingBackend, setIsWakingBackend] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingPhase, setLoadingPhase] = useState(''); // 'analytics' | 'ai' | 'qa'
  const [analyticsResult, setAnalyticsResult] = useState(null);
  const [recommendation, setRecommendation] = useState(null);
  const [activeTab, setActiveTab] = useState('telemetry'); // 'telemetry' | 'report' | 'qa'
  const [qaMessages, setQaMessages] = useState([]);
  const [checkedSteps, setCheckedSteps] = useState({});
  const [exportNotice, setExportNotice] = useState('');
  const [error, setError] = useState('');

  // Modals
  const [showGeminiModal, setShowGeminiModal] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showManualOnlyChat, setShowManualOnlyChat] = useState(false);

  // Gemini Settings
  const [geminiApiKey, setGeminiApiKey] = useState(() => sessionStorage.getItem('aerocare_gemini_key') || '');
  const [selectedModel, setSelectedModel] = useState(() => sessionStorage.getItem('aerocare_gemini_model') || 'gemini-3.6-flash');

  const excelInputRef = useRef(null);
  const manualInputRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    const pingBackend = async () => {
      const maxAttempts = 4;
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
          const result = await healthCheck();
          if (cancelled) return;
          setBackendInfo(result);
          setIsBackendOnline(true);
          setIsWakingBackend(false);
          setError('');
          if (result.default_model && !sessionStorage.getItem('aerocare_gemini_model')) {
            setSelectedModel(result.default_model);
          }
          return;
        } catch (err) {
          if (cancelled) return;
          if (attempt < maxAttempts) {
            await new Promise((resolve) => setTimeout(resolve, 4000));
            continue;
          }
          setIsBackendOnline(false);
          setIsWakingBackend(false);
          setError(err.message);
        }
      }
    };

    pingBackend();
    return () => {
      cancelled = true;
    };
  }, []);

  const availableModels = backendInfo?.available_models?.length
    ? backendInfo.available_models
    : FALLBACK_MODELS;

  const activeModelObj = availableModels.find((m) => m.id === selectedModel) || availableModels[0];
  const hasGeminiKey = Boolean(backendInfo?.gemini_configured || geminiApiKey.trim());
  const activeManualName = manualFile?.name || backendInfo?.default_manual || 'AeroTech_ATX200_Maintenance_Manual.pdf';

  const handleSaveSettings = (event) => {
    event.preventDefault();
    if (geminiApiKey.trim()) {
      sessionStorage.setItem('aerocare_gemini_key', geminiApiKey.trim());
    } else {
      sessionStorage.removeItem('aerocare_gemini_key');
    }
    sessionStorage.setItem('aerocare_gemini_model', selectedModel);
    setShowGeminiModal(false);
    setError('');
  };

  const handleManualSelect = async (file) => {
    if (!file) {
      setManualFile(null);
      setManualBase64(null);
      return;
    }
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setError('Maintenance manual must be a PDF file (.pdf).');
      return;
    }
    setManualFile(file);
    setError('');
    try {
      const encoded = await fileToBase64(file);
      setManualBase64(encoded);
    } catch (err) {
      setError(err.message);
    }
  };

  const resetAnalysisState = () => {
    setRecommendation(null);
    setQaMessages([]);
    setCheckedSteps({});
    setError('');
  };

  const handleToggleStep = (idx) => {
    setCheckedSteps((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const handleExportPdf = async () => {
    try {
      const filename = await exportMaintenancePdf({
        analyticsResult,
        report: recommendation?.report || null,
        qaMessages,
        checkedSteps,
        manualName: activeManualName,
        modelUsed: recommendation?.model || activeModelObj?.label || selectedModel,
      });
      setExportNotice(`Downloaded ${filename}`);
      setTimeout(() => setExportNotice(''), 4000);
    } catch (err) {
      setError(`PDF export failed: ${err.message}`);
    }
  };

  const handleAnalyzeFile = async (targetFile = excelFile) => {
    if (!targetFile) {
      setError('Select an Excel telemetry workbook (.xlsx or .xls) first.');
      return;
    }

    setIsLoading(true);
    setLoadingPhase('analytics');
    resetAnalysisState();

    try {
      const response = await uploadAnalyticsFile(targetFile);
      setAnalyticsResult(response);
      setDataSourceMode('upload');
      setActiveTab('telemetry');
      setShowUploadModal(false);
      setShowManualOnlyChat(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setIsLoading(false);
      setLoadingPhase('');
    }
  };

  const handleLoadSample = async (aircraftId = null) => {
    setIsLoading(true);
    setLoadingPhase('analytics');
    resetAnalysisState();

    try {
      const response = await loadSampleAnalytics(aircraftId);
      setAnalyticsResult(response);
      setDataSourceMode('sample');
      setActiveTab('telemetry');
      setShowUploadModal(false);
      setShowManualOnlyChat(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setIsLoading(false);
      setLoadingPhase('');
    }
  };

  const handleSwitchAircraft = async (nextAircraftId) => {
    if (!nextAircraftId || nextAircraftId === analyticsResult?.aircraft_id) return;

    if (dataSourceMode === 'upload' && excelFile) {
      setIsLoading(true);
      setLoadingPhase('analytics');
      resetAnalysisState();
      try {
        const response = await uploadAnalyticsFile(excelFile, nextAircraftId);
        setAnalyticsResult(response);
        setActiveTab('telemetry');
      } catch (err) {
        setError(err.message);
      } finally {
        setIsLoading(false);
        setLoadingPhase('');
      }
    } else {
      await handleLoadSample(nextAircraftId);
    }
  };

  const handleRecommendation = async () => {
    if (!analyticsResult) {
      setError('Load flight telemetry before generating a maintenance report.');
      return;
    }

    setIsLoading(true);
    setLoadingPhase('ai');
    setActiveTab('report');
    setError('');

    try {
      const response = await getMaintenanceRecommendation({
        analyticsPayload: analyticsResult,
        manualPdfBase64: manualBase64,
        manualFilename: manualFile?.name,
        model: selectedModel,
        apiKey: geminiApiKey,
      });
      setRecommendation(response);
    } catch (err) {
      setError(err.message);
      if (err.message.toLowerCase().includes('api key')) {
        setShowGeminiModal(true);
      }
    } finally {
      setIsLoading(false);
      setLoadingPhase('');
    }
  };

  const handleAskQuestion = async (questionText) => {
    if (!questionText.trim()) return;

    const userMessage = { role: 'user', content: questionText.trim() };
    setQaMessages((prev) => [...prev, userMessage]);
    setIsLoading(true);
    setLoadingPhase('qa');
    setError('');

    try {
      const response = await askFollowupQuestion({
        question: questionText.trim(),
        analyticsPayload: analyticsResult,
        report: recommendation?.report || null,
        history: qaMessages.map((m) => ({ role: m.role, content: m.content })),
        manualPdfBase64: manualBase64,
        manualFilename: manualFile?.name,
        model: selectedModel,
        apiKey: geminiApiKey,
      });

      const assistantMessage = {
        role: 'assistant',
        content: response.answer,
        manualReferences: response.manual_references || [],
        citedParameters: response.cited_parameters || [],
        suggestedQuestions: response.suggested_questions || [],
        modelUsed: response.model || selectedModel,
      };
      setQaMessages((prev) => [...prev, assistantMessage]);
    } catch (err) {
      setError(err.message);
      if (err.message.toLowerCase().includes('api key')) {
        setShowGeminiModal(true);
      }
    } finally {
      setIsLoading(false);
      setLoadingPhase('');
    }
  };

  const handleExcelDrop = (event) => {
    event.preventDefault();
    setIsDraggingExcel(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      if (!file.name.toLowerCase().endsWith('.xlsx') && !file.name.toLowerCase().endsWith('.xls')) {
        setError('Please drop a valid Excel workbook (.xlsx or .xls).');
        return;
      }
      setExcelFile(file);
      setError('');
    }
  };

  const currentRecord = analyticsResult?.summary?.current_record;
  const availableAircraft = analyticsResult?.available_aircraft || [];
  const recommendationSummary = recommendation?.report || null;

  const instrumentStrip = useMemo(() => {
    if (!analyticsResult?.summary) return [];

    const summary = analyticsResult.summary;
    const analysis = summary.historical_analysis || [];
    const riskSignal = analysis.find((item) => item.column === 'Risk_Score');
    const vibrationSignal = analysis.find((item) => item.column === 'Engine_Vibration');
    const rulSignal = analysis.find((item) => item.column === 'Remaining_Useful_Life');
    const record = summary.current_record || {};

    return [
      {
        label: 'Risk Score',
        value: riskSignal ? `${riskSignal.latest_value}` : `${record.Risk_Score ?? 'N/A'}`,
        sub: riskSignal
          ? `${riskSignal.change_percent > 0 ? '+' : ''}${riskSignal.change_percent.toFixed(1)}% vs baseline`
          : 'Composite index',
        tone:
          (riskSignal?.latest_value ?? record.Risk_Score ?? 0) > 70
            ? 'danger'
            : (riskSignal?.latest_value ?? record.Risk_Score ?? 0) > 50
            ? 'warn'
            : 'ok',
      },
      {
        label: 'Remaining Life',
        value: rulSignal ? `${rulSignal.latest_value} cyc` : `${record.Remaining_Useful_Life ?? 'N/A'} cyc`,
        sub: rulSignal
          ? `${rulSignal.change_percent > 0 ? '+' : ''}${rulSignal.change_percent.toFixed(1)}% vs avg`
          : 'Estimated RUL',
        tone:
          (rulSignal?.latest_value ?? record.Remaining_Useful_Life ?? 100) < 30
            ? 'danger'
            : (rulSignal?.latest_value ?? record.Remaining_Useful_Life ?? 100) < 50
            ? 'warn'
            : 'ok',
      },
      {
        label: 'Engine Vibration',
        value: vibrationSignal ? `${vibrationSignal.latest_value} mm/s` : `${record.Engine_Vibration ?? 'N/A'} mm/s`,
        sub: vibrationSignal ? vibrationSignal.trend_direction : 'Latest cycle',
        tone: vibrationSignal?.trend_direction === 'INCREASING' ? 'warn' : 'neutral',
      },
      {
        label: 'Engine / EGT',
        value: `${record.Engine_Temperature ?? 'N/A'}° / ${record.Exhaust_Gas_Temperature ?? 'N/A'}°`,
        sub: `RPM ${record.Engine_RPM?.toLocaleString() ?? 'N/A'}`,
        tone: (record.Engine_Temperature ?? 0) > 696 || (record.Exhaust_Gas_Temperature ?? 0) > 668 ? 'danger' : 'neutral',
      },
      {
        label: 'Oil Press / Temp',
        value: `${record.Oil_Pressure ?? 'N/A'} psi · ${record.Oil_Temperature ?? 'N/A'}°C`,
        sub: `Last maint: ${record.Last_Maintenance_Date || 'N/A'}`,
        tone: (record.Oil_Temperature ?? 0) > 95 ? 'warn' : 'neutral',
      },
    ];
  }, [analyticsResult]);

  return (
    <div className="app-shell">
      {/* Hidden file inputs */}
      <input
        ref={excelInputRef}
        type="file"
        accept=".xlsx,.xls"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0] || null;
          if (f) {
            setExcelFile(f);
            setError('');
          }
        }}
      />
      <input
        ref={manualInputRef}
        type="file"
        accept=".pdf"
        className="sr-only"
        onChange={(e) => handleManualSelect(e.target.files?.[0] || null)}
      />

      {/* ─── Precision Top Navbar ─── */}
      <header className="navbar">
        <div className="nav-inner">
          <div className="nav-brand">
            <div className="brand-icon">
              <PlaneIcon size={17} />
            </div>
            <span className="brand-name">AeroCare</span>
            <span className="nav-sep">/</span>
            {analyticsResult ? (
              <div className="nav-breadcrumb">
                <span className="crumb-id">{analyticsResult.aircraft_id}</span>
                <span className="crumb-sub">
                  {currentRecord?.Aircraft_Model || 'Aircraft'} · Cycle {analyticsResult.summary?.latest_flight_cycle}
                </span>
              </div>
            ) : (
              <span className="nav-context-muted">Maintenance Operations</span>
            )}
          </div>

          <div className="nav-actions">
            <div className={`conn-indicator ${isBackendOnline ? 'online' : isWakingBackend ? 'waking' : 'offline'}`}>
              <span className="conn-dot" />
              <span>{isBackendOnline ? 'API Connected' : isWakingBackend ? 'Connecting...' : 'API Offline'}</span>
            </div>

            <button
              type="button"
              className={`nav-btn ${!hasGeminiKey && isBackendOnline ? 'attention' : ''}`}
              onClick={() => setShowGeminiModal(true)}
            >
              <SlidersIcon size={15} />
              <span>{activeModelObj?.label || selectedModel}</span>
              {!hasGeminiKey && isBackendOnline ? <span className="key-tag">Set Key</span> : null}
            </button>

            {analyticsResult ? (
              <button
                type="button"
                className="nav-btn"
                onClick={() => setShowUploadModal(true)}
              >
                <UploadCloudIcon size={15} />
                <span>Upload / Manual</span>
              </button>
            ) : null}
          </div>
        </div>
      </header>

      <main className="page-container">
        {exportNotice ? (
          <div className="toast-banner" role="status">
            <DownloadIcon size={15} />
            <span>{exportNotice}</span>
          </div>
        ) : null}

        {error ? (
          <div className="alert-banner" role="alert">
            <AlertTriangleIcon size={17} />
            <div className="alert-text">{error}</div>
            <button type="button" className="alert-close" onClick={() => setError('')} aria-label="Dismiss error">
              <CloseIcon size={15} />
            </button>
          </div>
        ) : null}

        {/* ─── STATE A: Serene Intake Studio (No telemetry loaded yet) ─── */}
        {!analyticsResult && !showManualOnlyChat ? (
          <section className="intake-stage">
            <div className="intake-hero">
              <span className="intake-kicker">Post-Flight Engineering Workspace</span>
              <h1>Inspect landed telemetry and verify airworthiness against your manual.</h1>
              <p>
                Upload a flight telemetry export to inspect propulsion trends, generate a
                manual-referenced release decision with Gemini, and ask follow-up engineering questions.
              </p>
            </div>

            <div className="intake-card">
              <div className="dropzone-grid">
                {/* Excel Dropzone */}
                <div
                  className={`dropzone ${isDraggingExcel ? 'dragging' : ''} ${excelFile ? 'has-file' : ''}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingExcel(true);
                  }}
                  onDragLeave={() => setIsDraggingExcel(false)}
                  onDrop={handleExcelDrop}
                  onClick={() => excelInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && excelInputRef.current?.click()}
                >
                  <div className="dropzone-icon">
                    <UploadCloudIcon size={22} />
                  </div>
                  <div className="dropzone-copy">
                    <strong>Flight Telemetry Workbook</strong>
                    <span>
                      {excelFile
                        ? `${excelFile.name} (${(excelFile.size / 1024).toFixed(1)} KB)`
                        : 'Drop .xlsx or .xls file here, or click to browse'}
                    </span>
                  </div>
                </div>

                {/* Manual Dropzone */}
                <div
                  className={`dropzone ${manualFile ? 'has-file' : ''}`}
                  onClick={() => manualInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && manualInputRef.current?.click()}
                >
                  <div className="dropzone-icon">
                    <FileTextIcon size={22} />
                  </div>
                  <div className="dropzone-copy">
                    <strong>Maintenance Manual PDF</strong>
                    <span>
                      {manualFile
                        ? `Custom: ${manualFile.name}`
                        : `Default: ${activeManualName}`}
                    </span>
                  </div>
                </div>
              </div>

              <div className="intake-actions">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => handleAnalyzeFile()}
                  disabled={isLoading || !excelFile}
                >
                  {isLoading && loadingPhase === 'analytics'
                    ? 'Analyzing Telemetry...'
                    : 'Analyze Uploaded Workbook'}
                </button>

                {backendInfo?.sample_dataset_available !== false ? (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => handleLoadSample()}
                    disabled={isLoading}
                  >
                    {isLoading && loadingPhase === 'analytics' && !excelFile
                      ? 'Loading Sample Fleet...'
                      : 'Load Sample Fleet (5 Aircraft)'}
                  </button>
                ) : null}

                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setShowManualOnlyChat(true)}
                  disabled={isLoading}
                >
                  <MessageSquareIcon size={15} />
                  <span>Ask Manual Q&amp;A Directly</span>
                </button>
              </div>
            </div>
          </section>
        ) : !analyticsResult && showManualOnlyChat ? (
          /* Manual-only Q&A mode before Excel upload */
          <section className="manual-chat-stage">
            <div className="manual-chat-topbar">
              <div>
                <h2>Maintenance Manual Q&amp;A</h2>
                <p>Querying {activeManualName} directly. Upload telemetry anytime for aircraft-specific diagnostics.</p>
              </div>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setShowManualOnlyChat(false)}
              >
                ← Back to Telemetry Intake
              </button>
            </div>
            <div className="manual-chat-frame">
              <FollowUpChat
                messages={qaMessages}
                onSendQuestion={handleAskQuestion}
                onClearChat={() => setQaMessages([])}
                onExportPdf={handleExportPdf}
                isAsking={isLoading && loadingPhase === 'qa'}
                analyticsResult={null}
                report={null}
                manualName={activeManualName}
                modelLabel={activeModelObj?.label || selectedModel}
              />
            </div>
          </section>
        ) : (
          /* ─── STATE B: Active Engineering Operations Workspace ─── */
          <div className="workspace">
            {/* Command Strip */}
            <section className="command-strip">
              <div className="command-left">
                {availableAircraft.length > 1 ? (
                  <select
                    className="aircraft-select"
                    value={analyticsResult.aircraft_id}
                    onChange={(e) => handleSwitchAircraft(e.target.value)}
                    disabled={isLoading}
                    aria-label="Select aircraft"
                  >
                    {availableAircraft.map((id) => (
                      <option key={id} value={id}>
                        {id}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="aircraft-pill">{analyticsResult.aircraft_id}</span>
                )}

                <div className="flight-specs">
                  <span>{currentRecord?.Aircraft_Model || 'Unknown Model'}</span>
                  <span className="dot-sep" />
                  <span>{currentRecord?.Engine_Model || 'N/A'}</span>
                  <span className="dot-sep" />
                  <span>Station {currentRecord?.Airport_Code || 'N/A'}</span>
                  <span className="dot-sep" />
                  <span>{currentRecord?.Flight_Hours ?? 0} FH</span>
                  <span className="dot-sep" />
                  <button
                    type="button"
                    className="inline-link"
                    onClick={() => manualInputRef.current?.click()}
                    title="Click to switch maintenance manual PDF"
                  >
                    Manual: {activeManualName}
                  </button>
                </div>
              </div>

              <div className="command-right">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={handleExportPdf}
                  disabled={isLoading || (!recommendationSummary && qaMessages.length === 0)}
                  title={
                    !recommendationSummary && qaMessages.length === 0
                      ? 'Generate an AI report or ask a Q&A question first to export PDF'
                      : 'Download Report & Q&A as PDF'
                  }
                >
                  <DownloadIcon size={15} />
                  <span>Export PDF</span>
                </button>

                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleRecommendation}
                  disabled={isLoading}
                >
                  {isLoading && loadingPhase === 'ai' ? (
                    <>
                      <span className="btn-spinner" />
                      <span>Generating Report...</span>
                    </>
                  ) : recommendationSummary ? (
                    <>
                      <RefreshIcon size={15} />
                      <span>Regenerate AI Report</span>
                    </>
                  ) : (
                    <>
                      <SparkIcon size={15} />
                      <span>Generate AI Maintenance Report</span>
                    </>
                  )}
                </button>
              </div>
            </section>

            {/* Unified Instrument Strip */}
            <section className="instrument-strip" aria-label="Key telemetry indicators">
              {instrumentStrip.map((item) => (
                <div className={`instrument-cell tone-${item.tone}`} key={item.label}>
                  <span className="inst-label">{item.label}</span>
                  <strong className="inst-value">{item.value}</strong>
                  <span className="inst-sub">{item.sub}</span>
                </div>
              ))}
            </section>

            {/* Two-Column Operations Grid: Left Tabs (Telemetry | Report) + Right Docked Copilot */}
            <div className="ops-grid">
              <div className="ops-primary">
                <div className="workspace-tabs" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'telemetry'}
                    className={`ws-tab ${activeTab === 'telemetry' ? 'active' : ''}`}
                    onClick={() => setActiveTab('telemetry')}
                  >
                    <ActivityIcon size={15} />
                    <span>Telemetry &amp; Signals</span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'report'}
                    className={`ws-tab ${activeTab === 'report' ? 'active' : ''}`}
                    onClick={() => setActiveTab('report')}
                  >
                    <FileTextIcon size={15} />
                    <span>AI Maintenance Report</span>
                    {recommendationSummary ? <span className="tab-dot" /> : null}
                  </button>

                  {/* Mobile-only tab for Q&A */}
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'qa'}
                    className={`ws-tab mobile-only-tab ${activeTab === 'qa' ? 'active' : ''}`}
                    onClick={() => setActiveTab('qa')}
                  >
                    <MessageSquareIcon size={15} />
                    <span>Copilot ({qaMessages.length})</span>
                  </button>
                </div>

                <div className="ws-panel">
                  {activeTab === 'telemetry' ? (
                    isLoading && loadingPhase === 'analytics' ? (
                      <div className="state-box">
                        <div className="loader-ring" />
                        <p>Processing flight telemetry workbook...</p>
                      </div>
                    ) : (
                      <TelemetryView analyticsResult={analyticsResult} />
                    )
                  ) : null}

                  {activeTab === 'report' ? (
                    isLoading && loadingPhase === 'ai' ? (
                      <div className="state-box">
                        <div className="loader-ring" />
                        <div>
                          <strong>Analyzing {analyticsResult.aircraft_id} with {activeModelObj?.label || selectedModel}</strong>
                          <p>Cross-checking sensor thresholds and maintenance decision trees in {activeManualName}...</p>
                        </div>
                      </div>
                    ) : recommendationSummary ? (
                      <MaintenanceReportView
                        report={recommendationSummary}
                        modelUsed={recommendation?.model}
                        manualUsed={recommendation?.manual_used}
                        checkedSteps={checkedSteps}
                        onToggleStep={handleToggleStep}
                      />
                    ) : (
                      <div className="state-box">
                        <SparkIcon size={24} className="muted-icon" />
                        <div>
                          <strong>AI Maintenance Report Not Yet Generated</strong>
                          <p>
                            Generate a structured fly / no-fly engineering report grounded in {activeManualName},
                            or ask specific questions anytime in the Engineering Copilot on the right.
                          </p>
                        </div>
                        <button
                          type="button"
                          className="btn-primary"
                          onClick={handleRecommendation}
                          disabled={isLoading}
                        >
                          Generate AI Maintenance Report
                        </button>
                      </div>
                    )
                  ) : null}

                  {activeTab === 'qa' ? (
                    <div className="mobile-qa-wrap">
                      <FollowUpChat
                        messages={qaMessages}
                        onSendQuestion={handleAskQuestion}
                        onClearChat={() => setQaMessages([])}
                        onExportPdf={handleExportPdf}
                        isAsking={isLoading && loadingPhase === 'qa'}
                        analyticsResult={analyticsResult}
                        report={recommendationSummary}
                        manualName={activeManualName}
                        modelLabel={activeModelObj?.label || selectedModel}
                      />
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Desktop Docked Engineering Copilot */}
              <div className="ops-copilot-desktop">
                <FollowUpChat
                  messages={qaMessages}
                  onSendQuestion={handleAskQuestion}
                  onClearChat={() => setQaMessages([])}
                  onExportPdf={handleExportPdf}
                  isAsking={isLoading && loadingPhase === 'qa'}
                  analyticsResult={analyticsResult}
                  report={recommendationSummary}
                  manualName={activeManualName}
                  modelLabel={activeModelObj?.label || selectedModel}
                />
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ─── Upload / Swap Files Modal (when already in workspace) ─── */}
      {showUploadModal ? (
        <div className="modal-backdrop" onClick={() => setShowUploadModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3>Flight Data &amp; Manual Sources</h3>
                <p>Upload a new telemetry workbook or switch the reference PDF manual.</p>
              </div>
              <button type="button" className="icon-btn" onClick={() => setShowUploadModal(false)}>
                <CloseIcon size={16} />
              </button>
            </div>

            <div className="modal-body-stack">
              <button
                type="button"
                className="dropzone compact"
                onClick={() => excelInputRef.current?.click()}
              >
                <UploadCloudIcon size={18} />
                <div className="dropzone-copy">
                  <strong>Telemetry Workbook (.xlsx / .xls)</strong>
                  <span>{excelFile ? excelFile.name : 'Click to select a workbook'}</span>
                </div>
              </button>

              <button
                type="button"
                className="dropzone compact"
                onClick={() => manualInputRef.current?.click()}
              >
                <FileTextIcon size={18} />
                <div className="dropzone-copy">
                  <strong>Maintenance Manual (.pdf)</strong>
                  <span>{manualFile ? `Custom: ${manualFile.name}` : `Default: ${activeManualName}`}</span>
                </div>
              </button>

              <div className="modal-footer-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => handleLoadSample()}
                  disabled={isLoading}
                >
                  Load Sample Fleet
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => handleAnalyzeFile()}
                  disabled={isLoading || !excelFile}
                >
                  Analyze Selected Workbook
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* ─── Gemini Settings Modal ─── */}
      {showGeminiModal ? (
        <div className="modal-backdrop" onClick={() => setShowGeminiModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3>Gemini API &amp; Model Settings</h3>
                <p>Configure your Google AI Studio free-tier model and optional session key.</p>
              </div>
              <button type="button" className="icon-btn" onClick={() => setShowGeminiModal(false)}>
                <CloseIcon size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveSettings} className="modal-body-stack">
              <div className="env-status-row">
                <span>Server <code>backend/.env</code> key</span>
                <strong className={backendInfo?.gemini_configured ? 'status-ok' : 'status-warn'}>
                  {backendInfo?.gemini_configured ? 'Configured' : 'Not set'}
                </strong>
              </div>

              <label className="field-group">
                <span>Session API Key Override (optional)</span>
                <input
                  type="password"
                  value={geminiApiKey}
                  onChange={(e) => setGeminiApiKey(e.target.value)}
                  placeholder="AIza..."
                  autoComplete="off"
                />
                <small>
                  Get a free key at{' '}
                  <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
                    aistudio.google.com/apikey
                  </a>
                  . Stored only in browser sessionStorage.
                </small>
              </label>

              <label className="field-group">
                <span>Preferred Free-Tier Model</span>
                <select value={selectedModel} onChange={(e) => setSelectedModel(e.target.value)}>
                  {availableModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} ({m.id})
                    </option>
                  ))}
                </select>
                <small>{activeModelObj?.description}</small>
              </label>

              <div className="modal-footer-actions">
                <button type="button" className="btn-secondary" onClick={() => setShowGeminiModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Save Configuration
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default App;
