# Production Server Deployment Guide (`shashankbishtserver`)

## Infrastructure Layout

On `shashankbishtserver` (`103.158.239.152`, Ubuntu 26.04 LTS), PDF Editor runs as an isolated Docker Compose stack bound strictly to `127.0.0.1` loopback ports:

- **Directory:** `/home/shashankbisht/deployments/pdf-editor/prod`
- **Services (`pdf-editor-prod`):**
  - `postgres` (`postgres:16-alpine` on internal Docker bridge `pdfeditor_net`)
  - `backend` (`FastAPI + PyMuPDF + pikepdf` bound to `127.0.0.1:8402->8000`)
  - `frontend` (`nginx-unprivileged` serving Vite `/pdfeditor/` bundle bound to `127.0.0.1:8401->8080`)
- **Persistent Volumes:** `pdf_editor_pgdata`, `pdf_editor_storage`

## Deployment & Rollback Procedure

```bash
# Deploy latest main or specific commit SHA
cd /home/shashankbisht/deployments/pdf-editor/prod
bash infrastructure/scripts/deploy.sh prod

# Rollback to previous known good SHA
GOOD_SHA=$(cat /home/shashankbisht/deployments/pdf-editor/prod/.last_good_sha)
bash infrastructure/scripts/deploy.sh prod "$GOOD_SHA"
```

Every deployment:
1. Records `.last_good_sha`.
2. Creates a gzipped PostgreSQL backup under `backups/`.
3. Builds updated containers with BuildKit.
4. Waits for Postgres healthcheck, then starts backend & frontend.
5. Verifies `/api/v1/health`, `/api/v1/health/ready`, and `/pdfeditor/` HTTP 200 before marking success; automatically rolls back on failure.
