const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000').replace(/\/$/, '');

async function request(path, options = {}) {
  const url = `${API_BASE_URL}${path}`;

  try {
    const response = await fetch(url, {
      ...options,
      headers: {
        ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...options.headers,
      },
    });

    const contentType = response.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await response.json() : await response.text();

    if (!response.ok) {
      const detail = typeof data === 'string' ? data : data.detail || 'Request failed';
      throw new Error(detail);
    }

    return data;
  } catch (error) {
    if (error instanceof Error) {
      throw new Error(error.message.includes('Failed to fetch')
        ? `Unable to reach backend at ${url}. Ensure FastAPI is running on port 8000.`
        : error.message);
    }
    throw new Error(`Failed to connect to backend at ${url}`);
  }
}

function buildGeminiHeaders(apiKey) {
  const trimmed = (apiKey || '').trim();
  return trimmed ? { 'X-Gemini-Api-Key': trimmed } : {};
}

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read the selected PDF file.'));
    reader.readAsDataURL(file);
  });
}

export async function healthCheck() {
  try {
    return await request('/');
  } catch {
    return request('/testing/health');
  }
}

export async function uploadAnalyticsFile(file, aircraftId = null) {
  const formData = new FormData();
  formData.append('excel_file', file);
  if (aircraftId) {
    formData.append('aircraft_id', aircraftId);
  }

  return request('/aircraft/analytics', {
    method: 'POST',
    body: formData,
  });
}

export async function loadSampleAnalytics(aircraftId = null) {
  return request('/aircraft/sample-analytics', {
    method: 'POST',
    body: JSON.stringify(aircraftId ? { aircraft_id: aircraftId } : {}),
  });
}

export async function getMaintenanceRecommendation({
  analyticsPayload,
  manualPdfBase64 = null,
  manualFilename = null,
  model = null,
  apiKey = null,
}) {
  return request('/aircraft/maintenance-prediction', {
    method: 'POST',
    headers: buildGeminiHeaders(apiKey),
    body: JSON.stringify({
      ...analyticsPayload,
      ...(manualPdfBase64 ? { manual_pdf_base64: manualPdfBase64, manual_filename: manualFilename } : {}),
      ...(model ? { model } : {}),
    }),
  });
}

export async function askFollowupQuestion({
  question,
  analyticsPayload = null,
  report = null,
  history = [],
  manualPdfBase64 = null,
  manualFilename = null,
  model = null,
  apiKey = null,
}) {
  return request('/aircraft/ask', {
    method: 'POST',
    headers: buildGeminiHeaders(apiKey),
    body: JSON.stringify({
      question,
      ...(analyticsPayload || {}),
      ...(report ? { report } : {}),
      history,
      ...(manualPdfBase64 ? { manual_pdf_base64: manualPdfBase64, manual_filename: manualFilename } : {}),
      ...(model ? { model } : {}),
    }),
  });
}
