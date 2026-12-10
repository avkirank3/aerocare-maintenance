"""
Google Gemini maintenance analyzer for the Aircraft Maintenance Platform.

This module sends deterministic engineering analytics plus the internal
maintenance manual PDF to Google Gemini via the official `google-genai` SDK.
It supports both structured maintenance report generation and grounded
multi-turn follow-up Q&A.
"""

from __future__ import annotations

import json
import logging
import os
import re
import time
from pathlib import Path
from typing import Any

from google import genai
from google.genai import errors, types


logger = logging.getLogger(__name__)

DEFAULT_GEMINI_MODEL = "gemini-3.6-flash"

FREE_TIER_MODELS = [
    {
        "id": "gemini-3.6-flash",
        "label": "Gemini 3.6 Flash",
        "description": "Fast, reliable Flash model for telemetry & manual analysis (Recommended)",
    },
    {
        "id": "gemini-3.5-flash-lite",
        "label": "Gemini 3.5 Flash-Lite",
        "description": "Fastest response & highest free-tier quota",
    },
    {
        "id": "gemini-4-hydrogen",
        "label": "Gemini 4 Hydrogen",
        "description": "Free-tier flagship model with 1M context window",
    },
    {
        "id": "gemini-3.8-flash",
        "label": "Gemini 3.8 Flash",
        "description": "Latest Flash release (falls back automatically if busy)",
    },
]


class AircraftMaintenanceAnalyzer:
    """
    Generate AI maintenance reports and answer follow-up engineering questions
    using Google Gemini (Google AI Studio) and a maintenance manual PDF.
    """

    def __init__(
        self,
        client: Any | None = None,
        api_key: str | None = None,
        model_id: str | None = None,
        manual_pdf_path: str | Path | None = None,
        manual_bytes: bytes | None = None,
        manual_filename: str | None = None,
        temperature: float = 0.2,
        max_tokens: int = 16384,
    ) -> None:
        self.model_id = (model_id or os.getenv("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL).strip()
        self.manual_pdf_path = Path(manual_pdf_path) if manual_pdf_path else None
        self.manual_bytes = manual_bytes
        self.manual_filename = manual_filename or (
            self.manual_pdf_path.name if self.manual_pdf_path else "maintenance_manual.pdf"
        )
        self.temperature = temperature
        self.max_tokens = max_tokens

        if client is not None:
            self.client = client
        else:
            resolved_key = (
                (api_key or "").strip()
                or os.getenv("GEMINI_API_KEY", "").strip()
                or os.getenv("GOOGLE_API_KEY", "").strip()
            )
            if not resolved_key:
                raise ValueError(
                    "Gemini API key is missing. Add GEMINI_API_KEY to backend/.env "
                    "or enter your free Google AI Studio key in the UI settings."
                )
            self.client = genai.Client(api_key=resolved_key)

    def load_manual(self) -> bytes:
        """Load the aircraft maintenance manual PDF as bytes."""
        if self.manual_bytes is not None:
            if not self.manual_bytes:
                raise ValueError("Uploaded maintenance manual PDF is empty.")
            return self.manual_bytes

        if self.manual_pdf_path is None:
            raise FileNotFoundError("No maintenance manual path or bytes provided.")

        if not self.manual_pdf_path.exists():
            raise FileNotFoundError(
                f"Maintenance manual not found: {self.manual_pdf_path}"
            )

        if self.manual_pdf_path.suffix.lower() != ".pdf":
            raise ValueError(
                "Maintenance manual must be a PDF file. "
                f"Received: {self.manual_pdf_path}"
            )

        logger.info("Loading maintenance manual: %s", self.manual_pdf_path)
        return self.manual_pdf_path.read_bytes()

    def build_prompt(self, engineering_analytics: dict[str, Any]) -> str:
        """Build the structured report prompt from engineering analytics JSON."""
        analytics_json = json.dumps(
            engineering_analytics,
            indent=2,
            ensure_ascii=False,
            default=str,
        )

        return f"""
You are a Senior Aircraft Maintenance Engineer.

Your task is to generate a professional aircraft maintenance engineering report
using two inputs:

1. Engineering Analytics JSON provided below.
2. The attached internal Aircraft Maintenance Manual PDF ({self.manual_filename}).

Important rules:
- Compare every engineering parameter in the analytics JSON against the
  thresholds, safe operating limits, risk matrix, decision trees, inspection
  procedures, failure modes, and maintenance actions defined in the manual.
- Use only thresholds and maintenance procedures found in the attached manual.
- Do not invent thresholds, limits, failure modes, or maintenance actions.
- If a required threshold or procedure is unavailable in the manual, state that
  explicitly in the JSON output.
- Prioritize maintenance actions when multiple actions apply.
- Determine whether the aircraft status is one of:
  SAFE, MONITOR, MAINTENANCE REQUIRED, GROUND AIRCRAFT.
- Produce a final flight decision for the operations dashboard. The decision
  must clearly state whether the aircraft may fly now, may fly with monitoring,
  or must not fly until maintenance is completed.
- Return JSON only. Do not include Markdown prose outside JSON or code fences.

Required analysis:
- Health Status
- Failure Severity
- Threshold Violations
- Maintenance Recommendation
- Flight Readiness
- Final Fly / No-Fly Decision
- Inspection Required
- Root Cause
- Confidence
- Generated Work Order

Engineering Analytics JSON:
{analytics_json}

Return exactly one JSON object with this schema:
{{
  "aircraft": "string",
  "aircraft_model": "string",
  "health_status": "SAFE | MONITOR | MAINTENANCE REQUIRED | GROUND AIRCRAFT",
  "risk_level": "LOW | MEDIUM | HIGH | CRITICAL | UNKNOWN",
  "safe_for_next_flight": true,
  "final_flight_decision": {{
    "decision": "CLEARED_TO_FLY | FLY_WITH_MONITORING | MAINTENANCE_REQUIRED_BEFORE_FLIGHT | GROUND_AIRCRAFT",
    "can_fly_now": true,
    "ui_statement": "string",
    "required_before_next_flight": "string",
    "decision_rationale": "string"
  }},
  "overall_summary": "string",
  "threshold_violations": [
    {{
      "parameter": "string",
      "observed_value": "number or string",
      "manual_threshold": "string",
      "severity": "LOW | MEDIUM | HIGH | CRITICAL | UNKNOWN",
      "manual_reference": "string",
      "explanation": "string"
    }}
  ],
  "root_cause": {{
    "most_likely_cause": "string",
    "supporting_evidence": ["string"],
    "manual_reference": "string"
  }},
  "maintenance_actions": [
    {{
      "priority": 1,
      "action": "string",
      "reason": "string",
      "manual_reference": "string"
    }}
  ],
  "inspection_checklist": [
    {{
      "step": 1,
      "inspection_item": "string",
      "acceptance_criteria": "string",
      "manual_reference": "string"
    }}
  ],
  "work_order": {{
    "title": "string",
    "aircraft_id": "string",
    "work_order_type": "INSPECTION | REPAIR | MONITORING | GROUNDING",
    "priority": "LOW | MEDIUM | HIGH | CRITICAL",
    "tasks": ["string"],
    "required_parts_or_tools": ["string"],
    "estimated_maintenance_category": "string"
  }},
  "confidence": {{
    "score": 0.0,
    "rationale": "string",
    "missing_information": ["string"]
  }}
}}
""".strip()

    def build_followup_prompt(
        self,
        question: str,
        engineering_analytics: dict[str, Any] | None = None,
        report: dict[str, Any] | None = None,
        history: list[dict[str, str]] | None = None,
    ) -> str:
        """Build a grounded prompt for follow-up engineering questions."""
        analytics_block = (
            json.dumps(engineering_analytics, indent=2, ensure_ascii=False, default=str)
            if engineering_analytics
            else "No flight telemetry dataset has been uploaded yet."
        )
        report_block = (
            json.dumps(report, indent=2, ensure_ascii=False, default=str)
            if report
            else "Structured maintenance summary has not been generated yet."
        )

        history_lines: list[str] = []
        for turn in (history or [])[-10:]:
            role = str(turn.get("role", "user")).strip().upper()
            content = str(turn.get("content", "")).strip()
            if content:
                history_lines.append(f"{role}: {content}")
        history_block = "\n".join(history_lines) if history_lines else "None"

        return f"""
You are a Senior Aircraft Maintenance Engineer assisting an operations & maintenance team.

Answer the engineer's follow-up question clearly, accurately, and concisely using ONLY:
1. The attached Aircraft Maintenance Manual PDF ({self.manual_filename})
2. The Engineering Analytics telemetry JSON below (if provided)
3. The Generated Maintenance Report JSON below (if provided)
4. Prior Q&A conversation context (if provided)

Rules:
- Ground every numeric value, threshold, inspection step, and recommendation in the attached manual and telemetry data.
- Never fabricate manual thresholds, part numbers, or sensor readings.
- If the answer is not covered by the manual or telemetry, say so explicitly.
- Keep the answer well-structured and actionable for a maintenance engineer.
- Return JSON only matching the schema below.

Engineering Analytics JSON:
{analytics_block}

Generated Maintenance Report JSON:
{report_block}

Recent Conversation History:
{history_block}

Engineer's Follow-up Question:
{question.strip()}

Return exactly one JSON object with this schema:
{{
  "answer": "Clear, detailed engineering answer (plain text with concise bullet points using '-' where helpful).",
  "manual_references": ["Specific manual section, table, or procedure cited"],
  "cited_parameters": ["Telemetry parameter names referenced, e.g. Engine_Vibration"],
  "suggested_questions": [
    "2 to 3 concise, relevant follow-up questions the engineer might ask next"
  ]
}}
""".strip()

    def analyze(self, engineering_analytics: dict[str, Any]) -> dict[str, Any]:
        """Generate a structured AI maintenance report from analytics and PDF."""
        prompt = self.build_prompt(engineering_analytics)
        return self._invoke_gemini_json(prompt, task_label="maintenance report")

    def answer_followup(
        self,
        question: str,
        engineering_analytics: dict[str, Any] | None = None,
        report: dict[str, Any] | None = None,
        history: list[dict[str, str]] | None = None,
    ) -> dict[str, Any]:
        """Answer a follow-up engineering question grounded in telemetry + manual."""
        if not question or not question.strip():
            raise ValueError("Please enter a follow-up question.")

        prompt = self.build_followup_prompt(
            question=question,
            engineering_analytics=engineering_analytics,
            report=report,
            history=history,
        )
        parsed = self._invoke_gemini_json(prompt, task_label="follow-up Q&A")

        # Normalize expected Q&A fields
        return {
            "answer": str(parsed.get("answer", "")).strip(),
            "manual_references": [
                str(item) for item in (parsed.get("manual_references") or []) if item
            ],
            "cited_parameters": [
                str(item) for item in (parsed.get("cited_parameters") or []) if item
            ],
            "suggested_questions": [
                str(item) for item in (parsed.get("suggested_questions") or []) if item
            ][:3],
        }

    def _candidate_models(self) -> list[str]:
        """Return ordered free-tier models starting with the requested model."""
        ordered = [self.model_id]
        for entry in FREE_TIER_MODELS:
            candidate = entry["id"]
            if candidate not in ordered:
                ordered.append(candidate)
        return ordered

    def _invoke_gemini_json(self, prompt: str, task_label: str) -> dict[str, Any]:
        """Call Gemini with retry and free-tier model fallback on transient errors."""
        manual_bytes = self.load_manual()

        contents = [
            types.Part.from_bytes(
                data=manual_bytes,
                mime_type="application/pdf",
            ),
            prompt,
        ]
        config = types.GenerateContentConfig(
            temperature=self.temperature,
            max_output_tokens=self.max_tokens,
            response_mime_type="application/json",
            thinking_config=types.ThinkingConfig(
                thinking_level=types.ThinkingLevel.LOW,
            ),
        )

        candidates = self._candidate_models()
        last_error: Exception | None = None
        attempted: list[str] = []

        for idx, model_name in enumerate(candidates):
            max_attempts = 2 if idx == 0 else 1
            for attempt in range(1, max_attempts + 1):
                try:
                    logger.info(
                        "Invoking Gemini model '%s' for %s (attempt %d/%d)",
                        model_name,
                        task_label,
                        attempt,
                        max_attempts,
                    )
                    response = self.client.models.generate_content(
                        model=model_name,
                        contents=contents,
                        config=config,
                    )
                    self.model_id = model_name
                    response_text = self._extract_response_text(response)
                    return self._parse_json_response(response_text)
                except errors.APIError as exc:
                    last_error = exc
                    status_code = getattr(exc, "code", None)
                    if status_code in (401, 403):
                        logger.exception("Gemini authentication failed")
                        raise PermissionError(
                            "Gemini API key was rejected. Verify your Google AI Studio API key."
                        ) from exc

                    # Transient overload (503), rate limit (429), or unavailable model (404):
                    # retry once on primary with brief backoff, then fall back to next free model.
                    if status_code in (404, 429, 500, 503, 504):
                        logger.warning(
                            "Gemini model '%s' returned %s (%s); %s",
                            model_name,
                            status_code,
                            exc,
                            "retrying..." if attempt < max_attempts else "trying fallback model...",
                        )
                        if attempt < max_attempts:
                            time.sleep(1.5)
                            continue
                        attempted.append(f"{model_name} ({status_code})")
                        break

                    logger.exception("Non-retryable Gemini API error")
                    raise RuntimeError(
                        f"Unable to invoke Gemini model '{model_name}': {exc}"
                    ) from exc
                except ValueError as exc:
                    last_error = exc
                    logger.warning(
                        "Gemini model '%s' returned invalid/truncated JSON (%s); trying fallback model...",
                        model_name,
                        exc,
                    )
                    attempted.append(f"{model_name} (invalid JSON)")
                    break
                except Exception as exc:
                    logger.exception("Unexpected error during Gemini invocation")
                    raise RuntimeError(
                        f"Gemini request failed for '{model_name}': {exc}"
                    ) from exc

        raise RuntimeError(
            f"All free-tier Gemini models were temporarily unavailable ({', '.join(attempted)}). "
            f"Last error: {last_error}"
        ) from last_error

    @staticmethod
    def _extract_response_text(response: Any) -> str:
        """Extract text from a google-genai GenerateContentResponse."""
        text = getattr(response, "text", None)
        if isinstance(text, str) and text.strip():
            return text.strip()

        candidates = getattr(response, "candidates", None) or []
        parts_text: list[str] = []
        for candidate in candidates:
            content = getattr(candidate, "content", None)
            parts = getattr(content, "parts", None) or []
            for part in parts:
                part_text = getattr(part, "text", None)
                if isinstance(part_text, str) and part_text.strip():
                    parts_text.append(part_text.strip())

        combined = "\n".join(parts_text).strip()
        if not combined:
            raise ValueError("Gemini returned an empty response")
        return combined

    @staticmethod
    def _parse_json_response(response_text: str) -> dict[str, Any]:
        """Parse and validate the JSON-only model response."""
        cleaned = response_text.strip()
        fence_match = re.match(
            r"^```(?:json)?\s*(.*?)\s*```$",
            cleaned,
            flags=re.DOTALL | re.IGNORECASE,
        )
        if fence_match:
            cleaned = fence_match.group(1).strip()

        try:
            parsed = json.loads(cleaned)
        except json.JSONDecodeError as exc:
            logger.error("Model returned non-JSON response: %s", response_text)
            raise ValueError("Gemini response was not valid JSON") from exc

        if isinstance(parsed, list) and parsed and isinstance(parsed[0], dict):
            parsed = parsed[0]

        if not isinstance(parsed, dict):
            raise ValueError("Gemini response JSON must be an object")

        return parsed
