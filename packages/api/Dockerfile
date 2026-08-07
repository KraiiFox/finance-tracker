FROM node:20-alpine AS base
WORKDIR /app

FROM base AS deps
COPY package.json ./
RUN npm install --only=production --ignore-scripts
# Rebuild native modules
RUN apk add --no-cache python3 make g++ && \
    cd node_modules/better-sqlite3 && npm rebuild && \
    cd ../../node_modules/argon2 && npm rebuild

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
RUN npm install --ignore-scripts
COPY . .
RUN npm run build

FROM base AS prod
ENV NODE_ENV=production
WORKDIR /app
RUN addgroup -g 1001 -S nodejs && adduser -S nodejs -u 1001
COPY --from=build --chown=nodejs:nodejs /app/dist ./dist
COPY --from=deps --chown=nodejs:nodejs /app/node_modules ./node_modules
RUN mkdir -p /data && chown nodejs:nodejs /data
USER nodejs
EXPOSE 3001
CMD ["node", "dist/index.js"]
