FROM node:26.10.0-bookworm-slim AS base
WORKDIR /app
ENV NODE_ENV=production
USER 1000:1000
CMD ["node","dist/main.js"]

FROM base AS build
USER root
ENV NODE_ENV=development HUSKY=0 CI=true TURBO_TELEMETRY_DISABLED=1
RUN npm install --global pnpm@12.25.1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch --frozen-lockfile
COPY . .
RUN pnpm install --offline --frozen-lockfile
ARG PUBLIC_ISSUER
ARG WEB_UPLOAD_ORIGIN
RUN AUTH_ISSUER="$PUBLIC_ISSUER" pnpm build
RUN for app in api background processing-api media-job; do pnpm --filter "@elearn/$app" deploy --prod --legacy "/out/$app" || exit 1; done

FROM node:26.10.0-alpine@sha256:0b36e8c136b94cd4fcf02188228e76c31ad5872eef3fec8cbd2eee500cfd9e80 AS runtime
RUN apk --no-cache upgrade && apk add --no-cache ca-certificates && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
WORKDIR /app
ENV NODE_ENV=production
USER 1000:1000
CMD ["node","dist/main.js"]

FROM runtime AS api
COPY --from=build /out/api .

FROM runtime AS background
COPY --from=build /out/background .

FROM runtime AS processing-api
COPY --from=build /out/processing-api .

FROM runtime AS media-job
USER root
RUN apk add --no-cache ffmpeg && ffmpeg -hide_banner -encoders | grep libx264 && ffprobe -version
USER 1000:1000
COPY --from=build /out/media-job .

FROM alpine:3.24@sha256:f59abe656b692d901e184be3445e084786602108599d2a51d229c0f5a48c71bf AS web
RUN apk --no-cache upgrade && apk add --no-cache nginx
COPY infra/docker/web.conf /etc/nginx/web.conf
RUN printf '%s\n' 'pid /tmp/nginx.pid;' 'error_log /dev/stderr warn;' 'events {}' 'http {' 'include /etc/nginx/mime.types;' 'client_body_temp_path /tmp/client;' 'proxy_temp_path /tmp/proxy;' 'fastcgi_temp_path /tmp/fastcgi;' 'uwsgi_temp_path /tmp/uwsgi;' 'scgi_temp_path /tmp/scgi;' 'include /etc/nginx/web.conf;' '}' > /etc/nginx/nginx.conf
COPY --from=build /app/apps/web/dist/ /usr/share/nginx/html/
USER 101:101
ENTRYPOINT ["nginx","-e","stderr"]
CMD ["-g","daemon off;"]

FROM runtime AS scanner
USER root
RUN apk add --no-cache clamav-daemon && clamd --version
USER 1000:1000
ENTRYPOINT ["clamd","--foreground","--config-file=/config/clamd.conf"]
