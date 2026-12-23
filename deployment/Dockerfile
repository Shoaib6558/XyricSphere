FROM node:24-bookworm-slim
WORKDIR /workspace
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/package.json
COPY backend/package.json backend/package.json
COPY database/package.json database/package.json
RUN npm ci --no-audit --no-fund
COPY tsconfig.server.json ./
COPY frontend frontend
COPY backend backend
COPY database database
ARG XYRIC_API_ORIGIN=http://backend:4100
RUN npm run build:api && npm run build:web
USER node
