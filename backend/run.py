#!/usr/bin/env python3
"""
run.py — Local development server launcher.
Usage:  python run.py
"""

import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))


import uvicorn
from app.config import get_settings


def main():
    settings = get_settings()
    uvicorn.run(
        "app.main:app",
        host=settings.HOST,
        port=settings.PORT,
        reload=settings.DEBUG,
        log_level="debug" if settings.DEBUG else "info",
    )


if __name__ == "__main__":
    main()
