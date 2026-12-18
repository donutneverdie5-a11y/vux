FROM node:22-alpine
WORKDIR /app
COPY package.json pnpm-lock.yaml* ./
RUN corepack enable && pnpm install --prod --frozen-lockfile || npm install --omit=dev
COPY server.js ./
COPY lib ./lib
COPY public ./public
COPY scripts ./scripts
RUN mkdir -p /app/data
ENV PORT=3456
ENV HOST=0.0.0.0
EXPOSE 3456
CMD ["node", "server.js"]
