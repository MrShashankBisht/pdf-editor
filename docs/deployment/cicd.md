# CI/CD Pipeline

## Pipeline Architecture

```mermaid
flowchart LR
    PR["Pull Request / Push"] --> FECI["frontend-ci.yml (Typecheck, Lint, Vitest, Vite Build, Docker Build)"]
    PR --> BECI["backend-ci.yml (Ruff, Pytest + Visual Regression, Docker Build)"]
    PR --> SEC["security-scan.yml (npm audit, pip-audit/safety, Secret Check)"]
    FECI -->|main branch| CD["deploy-production.yml"]
    BECI -->|main branch| CD
    CD -->|SSH + Health Gate| Prod["shashankbishtserver (/deployments/pdf-editor/prod)"]
```

## Workflows

- `.github/workflows/frontend-ci.yml`: Installs npm deps, runs `tsc --noEmit`, `eslint`, `vitest`, `vite build`, and validates `frontend.Dockerfile`.
- `.github/workflows/backend-ci.yml`: Installs Python 3.12 deps, runs `ruff check`, full `pytest` (unit + API integration + 9 visual regression fixtures), and validates `backend.Dockerfile`.
- `.github/workflows/security-scan.yml`: Runs dependency audits and checks for hardcoded secrets.
- `.github/workflows/deploy-production.yml`: Runs on `main` pushes (or manual dispatch), builds/pushes tagged Docker images (`ghcr.io/mrshashankbisht/pdf-editor-{frontend,backend}:<sha>`) when GHCR is enabled, and runs `infrastructure/scripts/deploy.sh prod <sha>` over SSH with automated health verification and rollback.
