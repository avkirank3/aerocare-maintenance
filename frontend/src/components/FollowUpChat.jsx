import { useEffect, useRef, useState } from 'react';
import { DownloadIcon, MessageSquareIcon, SendIcon } from './Icons';

function FormattedAnswer({ text }) {
  if (!text) return null;
  const blocks = text.split(/\n{2,}/);

  return (
    <div className="qa-answer-body">
      {blocks.map((block, blockIdx) => {
        const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
        const isList = lines.length > 0 && lines.every((l) => /^([-*•]|\d+\.)\s+/.test(l));

        if (isList) {
          return (
            <ul key={blockIdx} className="qa-answer-list">
              {lines.map((line, lineIdx) => (
                <li key={lineIdx}>{line.replace(/^([-*•]|\d+\.)\s+/, '')}</li>
              ))}
            </ul>
          );
        }

        return (
          <p key={blockIdx}>
            {lines.map((line, lineIdx) => (
              <span key={lineIdx}>
                {line}
                {lineIdx < lines.length - 1 ? <br /> : null}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}

export default function FollowUpChat({
  messages,
  onSendQuestion,
  onClearChat,
  onExportPdf,
  isAsking,
  analyticsResult,
  report,
  manualName,
  modelLabel,
}) {
  const [draft, setDraft] = useState('');
  const threadEndRef = useRef(null);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, isAsking]);

  const starterQuestions = analyticsResult
    ? [
        `What is the primary safety risk for ${analyticsResult.aircraft_id} right now?`,
        'Compare observed vibration and EGT against manual limits.',
        'Which inspection tasks must happen before release to service?',
        'What spare parts and tooling should line maintenance stage?',
      ]
    : [
        'What are the warning and critical EGT limits in the manual?',
        'When does the manual require grounding the aircraft?',
        'What is the bearing inspection threshold for engine vibration?',
      ];

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!draft.trim() || isAsking) return;
    onSendQuestion(draft.trim());
    setDraft('');
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (draft.trim() && !isAsking) {
        onSendQuestion(draft.trim());
        setDraft('');
      }
    }
  };

  return (
    <aside className="copilot-card">
      <div className="copilot-header">
        <div className="copilot-title-row">
          <MessageSquareIcon size={17} />
          <div>
            <h3>Engineering Copilot</h3>
            <p>Manual &amp; telemetry Q&amp;A</p>
          </div>
        </div>
        <div className="copilot-header-actions">
          {onExportPdf && (messages.length > 0 || report) ? (
            <button
              type="button"
              className="text-action-btn with-icon"
              onClick={onExportPdf}
              title="Download report & Q&A as PDF"
            >
              <DownloadIcon size={13} />
              <span>PDF</span>
            </button>
          ) : null}
          {messages.length > 0 ? (
            <button type="button" className="text-action-btn" onClick={onClearChat} disabled={isAsking}>
              Clear
            </button>
          ) : null}
        </div>
      </div>

      {/* Grounding indicator bar */}
      <div className="copilot-context">
        <span className="ctx-badge active" title={manualName}>
          {manualName.replace(/\.pdf$/i, '').replace(/_/g, ' ')}
        </span>
        {analyticsResult ? (
          <span className="ctx-badge active">
            {analyticsResult.aircraft_id} · Cyc {analyticsResult.summary?.latest_flight_cycle}
          </span>
        ) : (
          <span className="ctx-badge">Manual only</span>
        )}
        {report ? <span className="ctx-badge active">Report linked</span> : null}
      </div>

      {/* Scrollable thread */}
      <div className="copilot-thread">
        {messages.length === 0 ? (
          <div className="copilot-empty">
            <p className="copilot-intro">
              Ask follow-up questions about thresholds, troubleshooting steps, root causes, or required tooling.
            </p>
            <div className="starter-list">
              {starterQuestions.map((question) => (
                <button
                  key={question}
                  type="button"
                  className="starter-item"
                  onClick={() => onSendQuestion(question)}
                  disabled={isAsking}
                >
                  <span>{question}</span>
                  <span className="starter-chevron">→</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg, idx) => (
            <div key={idx} className={`chat-turn ${msg.role}`}>
              <div className="chat-meta">
                <span>{msg.role === 'user' ? 'You' : 'AeroCare AI'}</span>
                {msg.modelUsed ? <small>{msg.modelUsed}</small> : null}
              </div>

              <div className="chat-bubble">
                {msg.role === 'user' ? (
                  <p>{msg.content}</p>
                ) : (
                  <>
                    <FormattedAnswer text={msg.content} />

                    {(msg.manualReferences?.length > 0 || msg.citedParameters?.length > 0) ? (
                      <div className="chat-citations">
                        {msg.manualReferences?.map((ref, refIdx) => (
                          <span key={`ref-${refIdx}`} className="ref-tag">
                            {ref}
                          </span>
                        ))}
                        {msg.citedParameters?.map((param, paramIdx) => (
                          <span key={`param-${paramIdx}`} className="param-tag">
                            {param.replace(/_/g, ' ')}
                          </span>
                        ))}
                      </div>
                    ) : null}

                    {msg.suggestedQuestions?.length > 0 ? (
                      <div className="chat-followups">
                        {msg.suggestedQuestions.map((sq, sqIdx) => (
                          <button
                            key={sqIdx}
                            type="button"
                            className="followup-chip"
                            onClick={() => onSendQuestion(sq)}
                            disabled={isAsking}
                          >
                            {sq}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            </div>
          ))
        )}

        {isAsking ? (
          <div className="chat-turn assistant">
            <div className="chat-meta">
              <span>AeroCare AI</span>
              <small>{modelLabel}</small>
            </div>
            <div className="chat-bubble typing-bubble">
              <span className="pulse-dot" />
              <span>Reviewing manual &amp; flight signals...</span>
            </div>
          </div>
        ) : null}
        <div ref={threadEndRef} />
      </div>

      {/* Input form */}
      <form onSubmit={handleSubmit} className="copilot-composer">
        <textarea
          rows={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask a follow-up question... (Enter to send)"
          disabled={isAsking}
        />
        <button
          type="submit"
          className="send-btn"
          disabled={!draft.trim() || isAsking}
          aria-label="Send question"
        >
          <SendIcon size={16} />
        </button>
      </form>
    </aside>
  );
}
