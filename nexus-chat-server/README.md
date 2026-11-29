# NEXUS Chat API

Node.js API for NEXUS Chat accounts, user discovery, direct conversations, persistent messages, and Socket.IO real-time delivery.

Authentication for the first test build uses a unique username and password (no SMS provider required). Phone-number verification is not enabled yet.

Required environment variables: `DATABASE_URL`, `JWT_SECRET`. Health check: `/health`.

The free Render PostgreSQL instance is temporary and expires after 30 days; do not treat it as permanent production storage.
