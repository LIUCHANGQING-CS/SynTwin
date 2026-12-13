FROM node:22-bookworm-slim AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.14-slim-bookworm AS runtime
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 \
    SYNTWIN_ENV=production SYNTWIN_HOST=0.0.0.0 SYNTWIN_PORT=4175 \
    SYNTWIN_DB=/data/syntwin_accounts.sqlite3
RUN groupadd --system --gid 10001 syntwin \
    && useradd --system --uid 10001 --gid syntwin --no-create-home syntwin \
    && install -d -m 0750 -o syntwin -g syntwin /data
WORKDIR /app/backend
COPY backend/requirements-syntwin.txt ./
RUN pip install --no-cache-dir -r requirements-syntwin.txt
COPY backend/syntwin_demo.py backend/syntwin_server.py ./
COPY --from=frontend /build/dist /app/frontend/dist
USER syntwin
EXPOSE 4175
CMD ["python", "-m", "syntwin_server"]
