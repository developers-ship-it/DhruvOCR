# ==============================================================
# app/services/analyzer.py — Document Analysis via Agno Agent
# Uses the configured LLM (Ollama/OpenAI/Groq) to extract
# structured metadata from OCR text of Gujarati govt. documents.
# ==============================================================

import json
import asyncio

from loguru import logger
from agno.agent import Agent, RunResponse

from app.services.llm import build_model
from app.models.schemas import ExtractionResult


# ── System prompt (the "brain" of the extraction agent) ──────

EXTRACTION_SYSTEM_PROMPT = """You are an expert Data Extraction AI for the Gujarat State e-Sarkar Government Registry (e-Tappal).
Your sole task is to extract administrative data from the provided Gujarati/English OCR text and map it into the precise JSON structure provided.

CRITICAL RULES:
1. NO HALLUCINATION: If the information for a field is NOT present in the text and cannot be confidently inferred, you MUST return an empty string "". Do not guess dates or reference numbers.
2. LANGUAGE: Extract text exactly as it appears in the source. Retain Gujarati text in Gujarati script. Do NOT translate subjects, names, or reference text to English unless responding to an English document.

FIELD-BY-FIELD EXTRACTION GUIDE:

[Document Details]
- `documentName`: Provide a concise 3-5 word title representing the core document (e.g., "Transfer Order 2024"). Generate this based on the subject. MUST BE IN THE SAME LANGUAGE AS THE OCR TEXT (e.g. write it in Gujarati if the document is Gujarati).
- `confidential`: Extract as "Confidential" if terms like ગુપ્ત (Secret) or Confidential are present. Otherwise, default to "Normal".
- `receivedFromType`: Categorize the sender. MUST be exactly one of: "State Government Offices", "District / Taluka Offices", or "External Agencies / Sources / Citizens".

[Letter Details]
- `dateOfLetter`: The printed date on the letter (DD-MM-YYYY).
- `dateOfReceiving`: The stamped date of receipt (DD-MM-YYYY), if available.
- `receivingMode`: How it was delivered. MUST be "Courier/Post", "In-Person", or "Email". Infer from context or default to "Courier/Post".
- `referenceFrom`: The name/office of the entity sending the letter.
- `referenceNumber`: The exact dispatch/reference/outward number.
- `tappalSubject`: The exact verbatim Subject (વિષય) line from the document.
- `subjectSummary`: Provide a clear, AI-generated 1-to-2 sentence summary of the document's main intent or request. MUST BE IN THE SAME LANGUAGE AS THE OCR TEXT (e.g. write it in Gujarati if the document is Gujarati).

[Sender Details]
- `department`: The main government department sending the letter.
- `hod`: The Head of Department mentioned (if any).
- `senderName`: The specific person who signed or sent the letter.
- `designation`: The official title/post of the sender.

[Routing Recommendation]
Based on the subject and department, logically recommend:
- `toOffice`: Which office should receive this?
- `recommendedSection`: Which internal branch/section is responsible (e.g., Accounts, Establishment)?
- `recommendedUserRole`: The role of the person to handle it (e.g., Section Officer, Clerk).
- `reasoning`: A 1-sentence explanation of why it should be routed this way.

[Standard Subject Matching]
- `standardSubjectMatches`: Provide exactly 1 to 3 generalized administrative standard subject categories (e.g., "Leave Application", "Budget Request") and assign a `matchPercentage` (0-100) indicating how well the document fits that category.
- `selectedStandardSubject`: Choose the best matching subject from the list above.
- `overallConfidence`: Your confidence level in the overall extraction (0-100).

Return ONLY a valid JSON object matching the schema perfectly. No markdown fences, no explanation — just the JSON."""


async def analyze_document(ocr_text: str) -> ExtractionResult:
    """
    Run the Agno extraction agent against OCR text.

    The agent is configured with:
      - output_schema  → forces structured JSON matching ExtractionResult
      - use_json_mode  → fallback for providers without native structured output
      - No tools       → pure extraction, no external calls
    """
    model = build_model()

    agent = Agent(
        model=model,
        description=EXTRACTION_SYSTEM_PROMPT,
        output_schema=ExtractionResult,
        use_json_mode=True,       # ensures JSON output even if provider lacks structured output
        markdown=False,
    )

    user_message = (
        "Here is the OCR text from the document:\n\n"
        f"{ocr_text}"
    )

    logger.info("Starting Agno document analysis agent...")

    try:
        response: RunResponse = await asyncio.to_thread(
            agent.run, user_message
        )

        # Agno populates response.parsed_output when output_schema is set
        if response.parsed_output and isinstance(response.parsed_output, ExtractionResult):
            logger.info(
                f"Analysis complete — confidence: "
                f"{response.parsed_output.overallConfidence}%"
            )
            return response.parsed_output

        # Fallback: try to parse the raw content as JSON
        raw = response.content or ""
        # Strip markdown fences if present
        raw = raw.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
        parsed = json.loads(raw)
        result = ExtractionResult(**parsed)
        logger.info(f"Analysis complete (fallback parse) — confidence: {result.overallConfidence}%")
        return result

    except Exception as exc:
        logger.error(f"Document analysis failed: {exc}")
        raise
