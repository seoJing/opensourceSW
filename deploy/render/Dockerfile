FROM node:24.22.2-alpine3.23 AS frontend
WORKDIR /app
COPY frontend/package.json frontend/pnpm-lock.yaml ./
RUN npm install --global "$(node -p "require('./package.json').packageManager")" \
    && pnpm install --frozen-lockfile
COPY frontend/index.html frontend/vite.config.js frontend/eslint.config.js frontend/tsconfig.json ./
COPY frontend/public ./public
COPY frontend/src ./src
RUN pnpm lint && pnpm typecheck && pnpm test && pnpm build

FROM maven:3.9.11-eclipse-temurin-21-alpine AS backend
WORKDIR /app
COPY backend/pom.xml ./
RUN mvn -B -ntp dependency:go-offline
COPY backend/src ./src
RUN mvn -B -ntp verify

FROM eclipse-temurin:21-jre-alpine-3.22
RUN apk add --no-cache bash nginx tini \
    && addgroup -S web && adduser -S web -G web \
    && mkdir -p /usr/share/nginx/html
WORKDIR /app
COPY --from=frontend /app/dist/ /usr/share/nginx/html/
COPY --from=backend /app/target/*.jar /app/app.jar
COPY backend/data/catalog/haenggung-2026-11-18.2/catalog.json /app/data/catalog.json
COPY backend/docs/examples/questionnaire-v0.1.0.json /app/data/questionnaire.json
COPY deploy/render/nginx.conf.template deploy/render/start.sh /app/
ENV PORT=10000 \
    APP_CATALOG_ENABLED=true APP_CATALOG_PATH=/app/data/catalog.json \
    APP_QUESTIONNAIRE_ENABLED=true APP_QUESTIONNAIRE_PATH=/app/data/questionnaire.json \
    SPRING_DATASOURCE_HIKARI_MAXIMUMPOOLSIZE=5 SPRING_DATASOURCE_HIKARI_MINIMUMIDLE=1 \
    SERVER_TOMCAT_THREADS_MAX=24 SERVER_TOMCAT_THREADS_MINSPARE=2 \
    JAVA_TOOL_OPTIONS="-Xms32m -Xmx192m -XX:ReservedCodeCacheSize=40m -XX:+UseSerialGC -XX:ActiveProcessorCount=1 -XX:TieredStopAtLevel=1 -XX:+ExitOnOutOfMemoryError"
USER web
EXPOSE 10000
ENTRYPOINT ["/sbin/tini", "--", "/bin/bash", "/app/start.sh"]
