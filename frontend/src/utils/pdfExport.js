function sanitizeFilenamePart(value, fallback = 'NA') {
  const cleaned = String(value || fallback)
    .trim()
    .replace(/[<>:"/\\|?*\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || fallback;
}

function safePdfText(input) {
  if (input === null || input === undefined) return '';
  return String(input)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2014/g, ' - ')
    .replace(/\u2013/g, '-')
    .replace(/\u2022/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\u2191/g, '^')
    .replace(/\u2193/g, 'v')
    .replace(/\u2713/g, '[OK]')
    .replace(/[^\x20-\xFF\n]/g, '');
}

export function buildPdfFilename({ analyticsResult, report }) {
  const record = analyticsResult?.summary?.current_record || {};
  const aircraftName = sanitizeFilenamePart(
    report?.aircraft || analyticsResult?.aircraft_id || 'Aircraft',
    'Aircraft',
  );
  const aircraftModel = sanitizeFilenamePart(
    report?.aircraft_model || record.Aircraft_Model || 'Manual-Review',
    'Model',
  );
  const flightNumber = analyticsResult?.summary?.latest_flight_cycle
    ? `Flight-${analyticsResult.summary.latest_flight_cycle}`
    : 'Manual-QA';
  const today = new Date().toISOString().slice(0, 10);
  const flightDate = sanitizeFilenamePart(record.Last_Maintenance_Date || today, today);

  return `${aircraftName}_${aircraftModel}_${flightNumber}_${flightDate}.pdf`;
}

export async function exportMaintenancePdf({
  analyticsResult = null,
  report = null,
  qaMessages = [],
  checkedSteps = {},
  manualName = 'AeroTech_ATX200_Maintenance_Manual.pdf',
  modelUsed = '',
}) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const contentWidth = pageWidth - margin * 2;
  let y = margin;

  const ensureSpace = (needed = 24) => {
    if (y + needed > pageHeight - 52) {
      doc.addPage();
      y = margin;
    }
  };

  const addSectionHeading = (title) => {
    ensureSpace(34);
    y += 8;
    doc.setDrawColor(210, 216, 224);
    doc.setLineWidth(0.75);
    doc.line(margin, y, pageWidth - margin, y);
    y += 16;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(23, 29, 38);
    doc.text(safePdfText(title.toUpperCase()), margin, y);
    y += 14;
  };

  const addWrappedParagraph = (text, { bold = false, size = 9.5, color = [51, 65, 85], indent = 0, gap = 6 } = {}) => {
    const clean = safePdfText(text);
    if (!clean) return;
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(clean, contentWidth - indent);
    const lineHeight = size * 1.38;
    for (const line of lines) {
      ensureSpace(lineHeight + 4);
      doc.text(line, margin + indent, y);
      y += lineHeight;
    }
    y += gap;
  };

  const addKeyValueRow = (label, value) => {
    const labelClean = safePdfText(`${label}: `);
    const valueClean = safePdfText(value);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    const labelWidth = doc.getTextWidth(labelClean);
    const lines = doc.splitTextToSize(valueClean, Math.max(contentWidth - labelWidth, 160));
    const lineHeight = 13.5;
    ensureSpace(lines.length * lineHeight + 4);

    doc.setTextColor(23, 29, 38);
    doc.text(labelClean, margin, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    lines.forEach((line, idx) => {
      doc.text(line, margin + (idx === 0 ? labelWidth : 12), y);
      y += lineHeight;
    });
    y += 2;
  };

  const record = analyticsResult?.summary?.current_record || {};
  const aircraftId = report?.aircraft || analyticsResult?.aircraft_id || 'N/A';
  const aircraftModel = report?.aircraft_model || record.Aircraft_Model || 'N/A';
  const flightCycle = analyticsResult?.summary?.latest_flight_cycle ?? 'N/A';
  const exportTimestamp = new Date().toLocaleString();

  // ─── Document Header Banner ───
  doc.setFillColor(23, 29, 38);
  doc.rect(0, 0, pageWidth, 74, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(255, 255, 255);
  doc.text('AEROCARE MAINTENANCE', margin, 32);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text('Post-Flight Engineering Report & Follow-Up Q&A Transcript', margin, 49);

  doc.setFontSize(8.5);
  doc.text(safePdfText(`Generated: ${exportTimestamp}`), pageWidth - margin, 32, { align: 'right' });
  doc.text(safePdfText(`Manual: ${manualName}`), pageWidth - margin, 49, { align: 'right' });

  y = 96;

  // ─── Flight Metadata Box ───
  doc.setFillColor(244, 246, 249);
  doc.setDrawColor(216, 222, 230);
  doc.roundedRect(margin, y - 12, contentWidth, 58, 4, 4, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(safePdfText(`Aircraft: ${aircraftId}   |   Model: ${aircraftModel}`), margin + 12, y + 6);
  doc.text(safePdfText(`Flight Cycle: ${flightCycle}   |   Engine: ${record.Engine_Model || 'N/A'}`), margin + 12, y + 22);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(
    safePdfText(
      `Station: ${record.Airport_Code || 'N/A'}   |   Flight Hours: ${record.Flight_Hours ?? 'N/A'}   |   AI Model: ${modelUsed || 'Gemini'}`,
    ),
    margin + 12,
    y + 38,
  );
  y += 64;

  // ─── Telemetry Snapshot ───
  if (analyticsResult?.summary) {
    addSectionHeading('Telemetry Snapshot');
    addKeyValueRow(
      'Core Indicators',
      `Risk Score: ${record.Risk_Score ?? 'N/A'} | RUL: ${record.Remaining_Useful_Life ?? 'N/A'} cycles | Engine Vibration: ${record.Engine_Vibration ?? 'N/A'} mm/s`,
    );
    addKeyValueRow(
      'Propulsion Readings',
      `Engine Temp: ${record.Engine_Temperature ?? 'N/A'} C | EGT: ${record.Exhaust_Gas_Temperature ?? 'N/A'} C | Oil Temp: ${record.Oil_Temperature ?? 'N/A'} C | Oil Pressure: ${record.Oil_Pressure ?? 'N/A'} psi | RPM: ${record.Engine_RPM ?? 'N/A'}`,
    );
  }

  // ─── Structured AI Maintenance Report ───
  if (report) {
    addSectionHeading('Operational Flight Decision & Summary');
    const decision = report.final_flight_decision || {};
    addKeyValueRow('Health Status', `${report.health_status || 'N/A'} (Risk: ${report.risk_level || 'N/A'})`);
    addKeyValueRow('Flight Decision', decision.decision?.replace(/_/g, ' ') || 'N/A');
    if (decision.ui_statement) addWrappedParagraph(decision.ui_statement, { bold: true, color: [15, 23, 42] });
    if (decision.required_before_next_flight) {
      addKeyValueRow('Required Pre-Flight', decision.required_before_next_flight);
    }
    if (decision.decision_rationale) {
      addKeyValueRow('Decision Rationale', decision.decision_rationale);
    }
    if (report.overall_summary) {
      addKeyValueRow('Executive Assessment', report.overall_summary);
    }

    if (report.threshold_violations?.length > 0) {
      addSectionHeading(`Threshold Violations (${report.threshold_violations.length})`);
      report.threshold_violations.forEach((v, idx) => {
        addWrappedParagraph(
          `${idx + 1}. ${v.parameter?.replace(/_/g, ' ')} [${v.severity}] - Observed: ${v.observed_value} | Limit: ${v.manual_threshold}`,
          { bold: true, size: 9.5, color: [153, 27, 27], gap: 2 },
        );
        if (v.explanation) {
          addWrappedParagraph(`${v.explanation}${v.manual_reference ? ` (Ref: ${v.manual_reference})` : ''}`, {
            indent: 12,
            size: 9,
            gap: 6,
          });
        }
      });
    }

    if (report.root_cause) {
      addSectionHeading('Root Cause Analysis');
      addWrappedParagraph(report.root_cause.most_likely_cause, { bold: true, color: [15, 23, 42], gap: 4 });
      (report.root_cause.supporting_evidence || []).forEach((ev) => {
        addWrappedParagraph(`- ${ev}`, { indent: 10, size: 9, gap: 3 });
      });
      if (report.root_cause.manual_reference) {
        addWrappedParagraph(`Manual Reference: ${report.root_cause.manual_reference}`, { size: 8.5, color: [71, 85, 105] });
      }
    }

    if (report.maintenance_actions?.length > 0) {
      addSectionHeading('Prioritized Maintenance Actions');
      report.maintenance_actions.forEach((a) => {
        addWrappedParagraph(`[P${a.priority}] ${a.action}`, { bold: true, size: 9.5, color: [15, 23, 42], gap: 2 });
        addWrappedParagraph(`${a.reason}${a.manual_reference ? ` (Ref: ${a.manual_reference})` : ''}`, {
          indent: 14,
          size: 9,
          gap: 5,
        });
      });
    }

    if (report.inspection_checklist?.length > 0) {
      addSectionHeading('Pre-Release Inspection Checklist');
      report.inspection_checklist.forEach((item, idx) => {
        const mark = checkedSteps[idx] ? '[x]' : '[ ]';
        addWrappedParagraph(`${mark} Step ${item.step}: ${item.inspection_item}`, {
          bold: true,
          size: 9.2,
          color: [15, 23, 42],
          gap: 2,
        });
        addWrappedParagraph(
          `Acceptance: ${item.acceptance_criteria}${item.manual_reference ? ` (${item.manual_reference})` : ''}`,
          { indent: 18, size: 8.8, gap: 4 },
        );
      });
    }

    if (report.work_order) {
      addSectionHeading('Generated Work Order');
      addKeyValueRow('Title', report.work_order.title);
      addKeyValueRow(
        'Classification',
        `${report.work_order.work_order_type} | Priority: ${report.work_order.priority} | Category: ${report.work_order.estimated_maintenance_category}`,
      );
      (report.work_order.tasks || []).forEach((task) => {
        addWrappedParagraph(`- ${task}`, { indent: 10, size: 9, gap: 3 });
      });
      if (report.work_order.required_parts_or_tools?.length > 0) {
        addKeyValueRow('Required Parts / Tools', report.work_order.required_parts_or_tools.join(', '));
      }
    }
  }

  // ─── Follow-Up Q&A Transcript ───
  if (qaMessages.length > 0) {
    addSectionHeading(`Engineering Follow-Up Q&A Transcript (${qaMessages.length} messages)`);
    qaMessages.forEach((msg) => {
      const speaker = msg.role === 'user' ? 'ENGINEER QUESTION' : `AEROCARE AI (${msg.modelUsed || modelUsed || 'Gemini'})`;
      addWrappedParagraph(speaker, {
        bold: true,
        size: 8.5,
        color: msg.role === 'user' ? [43, 76, 126] : [21, 115, 71],
        gap: 2,
      });
      addWrappedParagraph(msg.content, { indent: 8, size: 9.2, color: [30, 41, 59], gap: 4 });
      if (msg.manualReferences?.length > 0) {
        addWrappedParagraph(`Manual References: ${msg.manualReferences.join(' | ')}`, {
          indent: 8,
          size: 8.2,
          color: [100, 116, 139],
          gap: 6,
        });
      }
    });
  }

  // ─── Page Footer ───
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      safePdfText(`AeroCare Maintenance Operations · ${aircraftId} (${aircraftModel})`),
      margin,
      pageHeight - 24,
    );
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 24, { align: 'right' });
  }

  const filename = buildPdfFilename({ analyticsResult, report });
  doc.save(filename);
  return filename;
}
