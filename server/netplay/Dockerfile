FROM node:24-bookworm-slim
WORKDIR /service
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY native-relay.mjs traffic-budget.mjs relay-ticket.mjs relay-service.mjs ./
USER node
CMD ["node", "--max-old-space-size=128", "relay-service.mjs"]
