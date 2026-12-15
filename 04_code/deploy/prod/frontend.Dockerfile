# Frontend Next.js 14 (App Router, build standalone). Contexte de build = 04_code/web/.
# Debian (glibc) plutôt qu'Alpine (musl) : sur la VM ARM d'Oracle, npm n'installait pas la variante
# musl du compilateur SWC de Next et le build échouait (premier déploiement, 2026-12-15).
FROM node:20-bookworm-slim AS deps
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json* ./
RUN npm ci

FROM node:20-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# Runtime minimal : la sortie "standalone" embarque le serveur Node + deps nécessaires.
FROM node:20-bookworm-slim AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
RUN groupadd -g 10002 atlas && useradd -u 10002 -g atlas -r -M -s /usr/sbin/nologin atlas
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
USER atlas
EXPOSE 3000
ENV PORT=3000 HOSTNAME=0.0.0.0
CMD ["node", "server.js"]
