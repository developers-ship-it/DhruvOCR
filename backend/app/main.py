# ==============================================================
# app/main.py — FastAPI Application Entry Point
# Configures CORS, logging, lifespan events, and mounts routes.
# ==============================================================

import sys
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from loguru import logger

from app.config import get_settings
from app.api.routes import router as api_router


# ── Logging Setup ──────────────────────────────────────────────

def _setup_logging():
    """Configure loguru with structured, colored output."""
    logger.remove()  # remove default handler

    settings = get_settings()
    level = "DEBUG" if settings.DEBUG else "INFO"

    # Console output
    logger.add(
        sys.stdout,
        level=level,
        format=(
            "<green>{time:YYYY-MM-DD HH:mm:ss}</green> | "
            "<level>{level: <8}</level> | "
            "<cyan>{name}</cyan>:<cyan>{function}</cyan>:<cyan>{line}</cyan> — "
            "<level>{message}</level>"
        ),
        colorize=True,
    )

    # File output (rotated daily, kept for 7 days)
    logger.add(
        "logs/etappal_{time:YYYY-MM-DD}.log",
        level="DEBUG",
        rotation="00:00",
        retention="7 days",
        compression="zip",
        format="{time:YYYY-MM-DD HH:mm:ss} | {level: <8} | {name}:{function}:{line} — {message}",
    )


# ── Lifespan (startup / shutdown) ─────────────────────────────

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Runs on startup and shutdown."""
    settings = get_settings()
    _setup_logging()

    logger.info("=" * 60)
    logger.info(f"  {settings.APP_NAME} v{settings.APP_VERSION}")
    logger.info(f"  LLM Provider : {settings.DEFAULT_LLM_PROVIDER}")
    logger.info(f"  LLM Model    : {settings.DEFAULT_LLM_MODEL}")
    logger.info(f"  LLM Base URL : {settings.llm_base_url}")
    logger.info(f"  Tesseract    : {settings.tesseract_path}")
    logger.info(f"  OCR Languages: {settings.OCR_LANGUAGES}")
    logger.info(f"  Debug Mode   : {settings.DEBUG}")
    logger.info("=" * 60)

    # Validate LLM provider at startup (fail fast)
    try:
        from app.services.llm import build_model
        model = build_model()
        logger.info(f"LLM model initialized: {type(model).__name__}")
    except Exception as exc:
        logger.warning(f"LLM init check failed (will retry on first request): {exc}")

    yield  # ← app is running

    logger.info("Shutting down e-Tappal API...")


# ── App Factory ────────────────────────────────────────────────

def create_app() -> FastAPI:
    """Build and configure the FastAPI application."""
    settings = get_settings()

    app = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        description="OCR + AI extraction pipeline for Gujarat e-Sarkar government documents.",
        docs_url="/docs",
        redoc_url="/redoc",
        lifespan=lifespan,
    )

    # CORS
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Mount API routes
    app.include_router(api_router)

    return app


# Singleton app instance (used by uvicorn / gunicorn)
app = create_app()