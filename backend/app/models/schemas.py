# ==============================================================
# app/models/schemas.py — All Pydantic models in one place
# Covers: API payloads, OCR job tracking, AI extraction output
# ==============================================================

from pydantic import BaseModel, Field
from typing import List, Optional
from enum import Enum


# ── Enums for strict validation ────────────────────────────

class JobStatus(str, Enum):
    PENDING = "pending"
    PROCESSING = "processing"
    COMPLETED = "completed"
    FAILED = "failed"


class ConfidentialLevel(str, Enum):
    NORMAL = "Normal"
    CONFIDENTIAL = "Confidential"


class ReceivedFromType(str, Enum):
    STATE_GOV = "State Government Offices"
    DISTRICT = "District / Taluka Offices"
    EXTERNAL = "External Agencies / Sources / Citizens"


class ReceivingMode(str, Enum):
    COURIER = "Courier/Post"
    IN_PERSON = "In-Person"
    EMAIL = "Email"


# ── API Request/Response Models ────────────────────────────

class UploadResponse(BaseModel):
    job_id: str
    message: str = "File uploaded successfully"


class AnalyzeRequest(BaseModel):
    ocr_text: str = Field(..., min_length=10, description="The OCR-extracted text to analyze")


class ErrorResponse(BaseModel):
    detail: str
    error_code: Optional[str] = None


# ── AI Extraction Output Models ────────────────────────────

class DocumentDetails(BaseModel):
    confidential: str = ""
    documentName: str = ""
    receivedFromType: str = ""


class LetterDetails(BaseModel):
    dateOfLetter: str = ""
    dateOfReceiving: str = ""
    receivingMode: str = ""
    referenceFrom: str = ""
    referenceNumber: str = ""
    tappalSubject: str = ""
    subjectSummary: str = ""


class SenderDetails(BaseModel):
    department: str = ""
    hod: str = ""
    senderName: str = ""
    designation: str = ""


class RoutingRecommendation(BaseModel):
    toOffice: str = ""
    recommendedSection: str = ""
    recommendedUserRole: str = ""
    reasoning: str = ""


class StandardSubjectMatch(BaseModel):
    subject: str = ""
    matchPercentage: int = Field(default=0, ge=0, le=100)


class ExtractionResult(BaseModel):
    """Final structured output from the AI analysis agent."""
    documentDetails: DocumentDetails = Field(default_factory=DocumentDetails)
    letterDetails: LetterDetails = Field(default_factory=LetterDetails)
    senderDetails: SenderDetails = Field(default_factory=SenderDetails)
    routingRecommendation: RoutingRecommendation = Field(default_factory=RoutingRecommendation)
    standardSubjectMatches: List[StandardSubjectMatch] = Field(default_factory=list)
    selectedStandardSubject: str = ""
    overallConfidence: int = Field(default=0, ge=0, le=100)


# ── OCR Job Tracking ──────────────────────────────────────

class OCRJob(BaseModel):
    """Internal model to track upload → OCR → analysis lifecycle."""
    job_id: str
    status: JobStatus = JobStatus.PENDING
    file_path: str = ""
    dpi: int = 300
    raw_text: Optional[str] = None
    error: Optional[str] = None
