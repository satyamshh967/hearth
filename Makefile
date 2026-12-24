.PHONY: app dev dev-backend dev-frontend test eval build docker-build docker-up clean help

help:
	@echo "Hearth — Private live captions on this computer"
	@echo "Commands:"
	@echo "  make app          Single-command launcher (builds, starts backend, opens browser)"
	@echo "  make dev          Start backend API and Vite web dev server"
	@echo "  make test         Run backend and web tests"
	@echo "  make eval         Run the WER and streaming latency benchmarks, 5 runs each (about 15 minutes in total)"
	@echo "  make build        Build frontend PWA bundle"
	@echo "  make docker-build Build Docker container"
	@echo "  make docker-up    Run via docker-compose"
	@echo "  make clean        Remove cache and temporary files"

app:
	python scripts/launch_hearth.py

build:
	cd apps/web && npm run build

test:
	python -m pytest tests/ -v
	cd apps/web && npm test

eval:
	python eval/run_eval.py --runs 5
	python scripts/streaming_replay_harness.py --runs 5

dev-backend:
	uvicorn services.core.api.main:app --reload --port 8000

dev-frontend:
	cd apps/web && npm run dev

dev:
	@echo "Starting Hearth dev servers..."
	@echo "Run 'make dev-backend' and 'make dev-frontend' in separate terminals."

docker-build:
	docker build -t hearth:latest .

docker-up:
	docker compose up -d

clean:
	find . -type d -name "__pycache__" -exec rm -rf {} +
	find . -type d -name ".pytest_cache" -exec rm -rf {} +
	rm -rf apps/web/dist
