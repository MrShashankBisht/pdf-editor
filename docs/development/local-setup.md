# Local Development Setup

## Prerequisites

- Node.js 20+ and npm
- Python 3.12+ (or `uv`)
- Docker & Docker Compose (optional for full Postgres stack)

## Backend (FastAPI)

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000
```

## Frontend (Vite + React)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173/pdfeditor/`. The Vite dev server proxies `/pdfeditor/api/*` to `http://127.0.0.1:8000/api/*`.

## Full Stack via Docker Compose

```bash
cp .env.example .env
docker compose up --build
```
