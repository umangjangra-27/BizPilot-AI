FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY src ./src
COPY public ./public
COPY vite.config.ts tsconfig.json index.html ./
RUN npm run build

FROM node:24-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY accounts.mjs mail.mjs ai.mjs db.mjs server.mjs ./
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3000
CMD ["node","server.mjs"]
