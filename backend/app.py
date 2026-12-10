"""
FastAPI backend for the AeroCare Aircraft Maintenance platform.

Exposes endpoints for:
1. Health & Gemini configuration status
2. Aircraft engineering analytics from uploaded or built-in Excel telemetry
3. Structured AI maintenance prediction via Google Gemini (Google AI Studio)
4. Multi-turn follow-up engineering Q&A grounded in telemetry + manual PDF
"""

from __future__ import annotations

import base64
import os
import tempfile
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from src.aircraft_maintenance.engineering_analytics import AircraftEngineeringAnalytics
from src.aircraft_maintenance.gemini_maintenance_analyzer import (
    DEFAULT_GEMINI_MODEL,
    FREE_TIER_MODELS,
    AircraftMaintenanceAnalyzer,
)

# Load environment variables from .env file
load_dotenv(override=True)

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_MANUAL_PATH = BASE_DIR / "data" / "AeroTech_ATX200_Maintenance_Manual.pdf"
DEFAULT_DATASET_PATH = BASE_DIR / "data" / "aircraft_maintenance_intelligence_dataset.xlsx"

app = FastAPI(
    title="AeroCare Aircraft Maintenance API",
    version="2.0.0",
    description="Aircraft engineering analytics, Gemini AI maintenance reporting, and follow-up Q&A",
)

cors_origins_env = os.getenv("CORS_ORIGINS", "*").strip()
allowed_origins = (
    ["*"]
    if cors_origins_env == "*"
    else [origin.strip() for origin in cors_origins_env.split(",") if origin.strip()]
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _is_gemini_configured(override_key: str | None = None) -> bool:
    load_dotenv(override=True)
    return bool(
        (override_key or "").strip()
        or os.getenv("GEMINI_API_KEY", "").strip()
        or os.getenv("GOOGLE_API_KEY", "").strip()
    )


def _resolve_manual_source(payload: dict[str, Any]) -> tuple[str | None, bytes | None, str]:
    """Return either custom uploaded PDF bytes or the default manual path."""
    manual_b64 = payload.get("manual_pdf_base64")
    manual_filename = str(payload.get("manual_filename") or "").strip()

    if isinstance(manual_b64, str) and manual_b64.strip():
        raw_b64 = manual_b64.split(",", 1)[-1].strip()
        try:
            pdf_bytes = base64.b64decode(raw_b64, validate=True)
        except Exception as exc:
            raise HTTPException(status_code=400, detail="Invalid manual PDF encoding.") from exc
        if not pdf_bytes:
            raise HTTPException(status_code=400, detail="Uploaded manual PDF is empty.")
        return None, pdf_bytes, manual_filename or "uploaded_manual.pdf"

    if not DEFAULT_MANUAL_PATH.exists():
        raise HTTPException(
            status_code=404,
            detail=f"Maintenance manual not found at: {DEFAULT_MANUAL_PATH}.",
        )
    return str(DEFAULT_MANUAL_PATH), None, DEFAULT_MANUAL_PATH.name


def _extract_engineering_json(payload: dict[str, Any]) -> dict[str, Any] | None:
    """Extract the analytics summary dictionary from various payload shapes."""
    if isinstance(payload.get("summary"), dict) and payload["summary"]:
        return payload["summary"]
    if isinstance(payload.get("engineering_json"), dict) and payload["engineering_json"]:
        return payload["engineering_json"]
    if "current_record" in payload or "aircraft_id" in payload:
        return payload
    return None


@app.get("/")
def root() -> dict[str, Any]:
    """Root endpoint so the frontend can confirm backend & Gemini readiness."""
    default_model = os.getenv("GEMINI_MODEL", DEFAULT_GEMINI_MODEL).strip() or DEFAULT_GEMINI_MODEL
    return {
        "status": "ok",
        "service": "aerocare-maintenance-api",
        "message": "Backend is running",
        "llm_provider": "google-gemini",
        "default_model": default_model,
        "gemini_configured": _is_gemini_configured(),
        "available_models": FREE_TIER_MODELS,
        "default_manual": DEFAULT_MANUAL_PATH.name if DEFAULT_MANUAL_PATH.exists() else None,
        "sample_dataset_available": DEFAULT_DATASET_PATH.exists(),
    }


@app.get("/testing/health")
def health_check() -> dict[str, Any]:
    """Health check endpoint for smoke testing."""
    return root()


@app.post("/aircraft/analytics")
async def aircraft_analytics(
    excel_file: UploadFile = File(...),
    aircraft_id: str | None = Form(default=None),
) -> dict[str, Any]:
    """
    Generate engineering analytics from an uploaded Excel telemetry file.
    Defaults to the first aircraft if `aircraft_id` is omitted.
    """
    if not excel_file.filename:
        raise HTTPException(status_code=400, detail="Please upload an Excel file.")

    if not excel_file.filename.lower().endswith((".xlsx", ".xls")):
        raise HTTPException(
            status_code=400,
            detail="Please upload a valid Excel file (.xlsx or .xls).",
        )

    temp_path: str | None = None

    try:
        with tempfile.NamedTemporaryFile(
            delete=False,
            suffix=Path(excel_file.filename).suffix,
        ) as temp_file:
            content = await excel_file.read()
            temp_file.write(content)
            temp_path = temp_file.name

        analytics = AircraftEngineeringAnalytics(
            excel_path=temp_path,
            sheet_name=0,
        )
        analytics.load_dataset()

        aircraft_list = analytics.list_aircraft()
        if not aircraft_list:
            raise ValueError("No aircraft data found in the uploaded file.")

        selected_aircraft = (
            aircraft_id if aircraft_id and aircraft_id in aircraft_list else aircraft_list[0]
        )
        summary = analytics.generate_summary(
            aircraft_id=selected_aircraft,
            history_window=10,
        )
        return {
            "message": "Analytics generated successfully",
            "aircraft_id": selected_aircraft,
            "available_aircraft": aircraft_list,
            "summary": summary.to_dict(),
        }

    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Analytics failed: {exc}") from exc
    finally:
        if temp_path and os.path.exists(temp_path):
            os.remove(temp_path)


@app.post("/aircraft/sample-analytics")
def sample_aircraft_analytics(payload: dict[str, Any] | None = None) -> dict[str, Any]:
    """Load engineering analytics from the bundled sample Excel dataset."""
    if not DEFAULT_DATASET_PATH.exists():
        raise HTTPException(status_code=404, detail="Sample dataset not found on server.")

    requested_aircraft = (payload or {}).get("aircraft_id")
    try:
        analytics = AircraftEngineeringAnalytics(
            excel_path=str(DEFAULT_DATASET_PATH),
            sheet_name=0,
        )
        analytics.load_dataset()
        aircraft_list = analytics.list_aircraft()
        if not aircraft_list:
            raise ValueError("No aircraft data found in the sample dataset.")

        selected_aircraft = (
            requested_aircraft
            if requested_aircraft and requested_aircraft in aircraft_list
            else aircraft_list[0]
        )
        summary = analytics.generate_summary(
            aircraft_id=selected_aircraft,
            history_window=10,
        )
        return {
            "message": "Sample analytics generated successfully",
            "aircraft_id": selected_aircraft,
            "available_aircraft": aircraft_list,
            "dataset_name": DEFAULT_DATASET_PATH.name,
            "summary": summary.to_dict(),
        }
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Sample analytics failed: {exc}") from exc


@app.post("/aircraft/maintenance-prediction")
def maintenance_prediction(
    payload: dict[str, Any],
    x_gemini_api_key: str | None = Header(default=None),
) -> dict[str, Any]:
    """
    Generate a structured maintenance prediction report from the analytics output
    and maintenance manual PDF using Google Gemini.
    """
    load_dotenv(override=True)
    if not isinstance(payload, dict) or not payload:
        raise HTTPException(status_code=400, detail="Please send the analytics output first.")

    engineering_json = _extract_engineering_json(payload)
    if not engineering_json:
        raise HTTPException(status_code=400, detail="The analytics payload is empty or invalid.")

    manual_path, manual_bytes, manual_name = _resolve_manual_source(payload)
    model_id = (
        str(payload.get("model") or os.getenv("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL).strip()
    )

    try:
        analyzer = AircraftMaintenanceAnalyzer(
            api_key=x_gemini_api_key,
            model_id=model_id,
            manual_pdf_path=manual_path,
            manual_bytes=manual_bytes,
            manual_filename=manual_name,
            temperature=0.2,
            max_tokens=16384,
        )
        report = analyzer.analyze(engineering_json)
        return {
            "success": True,
            "model": analyzer.model_id,
            "manual_used": manual_name,
            "report": report,
        }

    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Maintenance prediction failed: {exc}",
        ) from exc


@app.post("/aircraft/ask")
def ask_followup_question(
    payload: dict[str, Any],
    x_gemini_api_key: str | None = Header(default=None),
) -> dict[str, Any]:
    """
    Answer follow-up engineering questions grounded in the maintenance manual PDF,
    current aircraft analytics, and (optionally) the generated AI summary report.
    """
    load_dotenv(override=True)
    if not isinstance(payload, dict) or not payload:
        raise HTTPException(status_code=400, detail="Request payload is required.")

    question = str(payload.get("question") or "").strip()
    if not question:
        raise HTTPException(status_code=400, detail="Please enter a follow-up question.")

    engineering_json = _extract_engineering_json(payload)
    report = payload.get("report") if isinstance(payload.get("report"), dict) else None
    history = payload.get("history") if isinstance(payload.get("history"), list) else []

    manual_path, manual_bytes, manual_name = _resolve_manual_source(payload)
    model_id = (
        str(payload.get("model") or os.getenv("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL).strip()
    )

    try:
        analyzer = AircraftMaintenanceAnalyzer(
            api_key=x_gemini_api_key,
            model_id=model_id,
            manual_pdf_path=manual_path,
            manual_bytes=manual_bytes,
            manual_filename=manual_name,
            temperature=0.3,
            max_tokens=8192,
        )
        result = analyzer.answer_followup(
            question=question,
            engineering_analytics=engineering_json,
            report=report,
            history=history,
        )
        return {
            "success": True,
            "model": analyzer.model_id,
            "manual_used": manual_name,
            **result,
        }

    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Follow-up Q&A failed: {exc}",
        ) from exc


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app:app", host="0.0.0.0", port=8000, reload=True)
