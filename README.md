# SynTwin

SynTwin is the student workspace for classroom and seat reservations. The deployment builds the Vue frontend and serves it from FastAPI with persistent SQLite storage.

- [Deploy with Coolify or Docker Compose](docs/SYNTWIN-DEPLOYMENT.md)
- [Environment template](.env.example)
- [Local development and admin configuration](backend/README-SYNTWIN.md)

The container listens on port **4175**. Use `compose.yaml` in Coolify or add `compose.prod.yaml` for a server with host Nginx.
