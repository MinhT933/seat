FROM node:22-slim
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Install first, so this layer is reused when only the source code changes.
# Dev dependencies are needed too: the build uses TypeScript and the seed uses tsx.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# Run as the non-root "node" user, which must be able to write the SQLite file.
RUN mkdir -p data && chown -R node:node data .next
USER node

EXPOSE 3000
# The seed only adds demo data when the database is empty.
CMD ["sh", "-c", "node_modules/.bin/tsx scripts/seed.ts && exec node_modules/.bin/next start -H 0.0.0.0 -p 3000"]
