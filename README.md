# e-Tappal Assist API

Production-ready OCR + AI extraction backend for Gujarat State e-Sarkar Government Registry documents. Processes Gujarati/English PDF documents through a 3-phase pipeline: Upload → OCR → AI Analysis.

## Architecture

```
┌──────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  Frontend    │────▶│  FastAPI Backend  │────▶│  LLM Provider   │
│  (React)     │◀────│                  │◀────│  (Ollama/OpenAI) │
└──────────────┘ SSE └──────────────────┘     └─────────────────┘
                           │
                     ┌─────┴──────┐
                     │  Tesseract │
                     │  OCR Engine│
                     └────────────┘
```

**Pipeline Flow:**

1. **Upload** — Client sends PDF + DPI setting → gets `job_id`
2. **OCR Stream** — Client connects to SSE endpoint → receives page-by-page progress → gets raw text
3. **Analyze** — Client sends verified OCR text → Agno agent extracts structured metadata via configured LLM

## Project Structure

```
etappal-backend/
├── app/
│   ├── main.py              # FastAPI app factory + lifespan
│   ├── config.py            # Pydantic Settings (reads .env)
│   ├── api/
│   │   └── routes.py        # All HTTP endpoints
│   ├── models/
│   │   └── schemas.py       # Pydantic request/response models
│   ├── services/
│   │   ├── llm.py           # LLM provider factory (Ollama/OpenAI/Groq)
│   │   ├── ocr.py           # PDF → Image → Tesseract pipeline
│   │   └── analyzer.py      # Agno agent for document extraction
│   └── utils/
│       └── helpers.py        # Text cleanup, token estimation
├── .env.example             # All config variables
├── requirements.txt
├── Dockerfile
├── docker-compose.yml
├── run.py                   # Dev server launcher
└── README.md
```

## Quick Start

### Local Development

```bash
# 1. Clone and setup
git clone <repo-url> && cd etappal-backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

# 2. Configure
cp .env.example .env
# Edit .env with your LLM provider settings

# 3. Install Tesseract + Gujarati language pack
# Ubuntu/Debian:
sudo apt install tesseract-ocr tesseract-ocr-guj
# macOS:
brew install tesseract && brew install tesseract-lang
# Windows: download from https://github.com/UB-Mannheim/tesseract/wiki

# 4. Start Ollama (if using local LLM)
ollama pull mistral:7b

# 5. Run
python run.py
```

### Docker

```bash
cp .env.example .env
docker-compose up --build

# Pull model into Ollama container
docker exec -it etappal-ollama ollama pull mistral:7b
```

## LLM Provider Configuration

Switch providers by changing just 3-4 env vars:

### Ollama (Local / Free)
```env
DEFAULT_LLM_PROVIDER=ollama
DEFAULT_LLM_MODEL=mistral:7b
DEFAULT_LLM_BASE_URL=http://localhost:11434
DEFAULT_LLM_API_KEY=localhost
```

### OpenAI
```env
DEFAULT_LLM_PROVIDER=openai
DEFAULT_LLM_MODEL=gpt-4o
DEFAULT_LLM_BASE_URL=
DEFAULT_LLM_API_KEY=sk-your-key-here
```

### Groq (Fast Inference)
```env
DEFAULT_LLM_PROVIDER=groq
DEFAULT_LLM_MODEL=llama-3.1-70b-versatile
DEFAULT_LLM_BASE_URL=
DEFAULT_LLM_API_KEY=gsk_your-key-here
```

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/health` | Health check + active LLM info |
| `POST` | `/api/upload` | Upload PDF (multipart form) |
| `GET` | `/api/stream/ocr/{job_id}` | SSE stream of OCR progress |
| `POST` | `/api/analyze` | AI extraction from OCR text |
| `GET` | `/api/job/{job_id}` | Check job status |

### Upload Example

```bash
curl -X POST http://localhost:8000/api/upload \
  -F "file=@document.pdf" \
  -F "dpi=300"
```

### SSE Stream Example (JavaScript)

```javascript
const source = new EventSource(`/api/stream/ocr/${jobId}`);
source.onmessage = (event) => {
  const data = JSON.parse(event.data);
  if (data.step === 'ocr') {
    console.log(`Page ${data.page}/${data.total_pages}`);
  }
  if (data.step === 'ocr_complete') {
    source.close();
    setOcrText(data.raw_text);
  }
};
```

### Analyze Example

```bash
curl -X POST http://localhost:8000/api/analyze \
  -H "Content-Type: application/json" \
  -d '{"ocr_text": "--- Page 1 ---\nવિષય: બદલી હુકમ..."}'
```

## Production Deployment

```bash
# With gunicorn (recommended for production)
gunicorn app.main:app -w 4 -k uvicorn.workers.UvicornWorker --bind 0.0.0.0:8000

# Or via Docker
docker-compose -f docker-compose.yml up -d
```

## Interactive Docs

Once running, visit:
- **Swagger UI**: http://localhost:8000/docs
- **ReDoc**: http://localhost:8000/redoc
