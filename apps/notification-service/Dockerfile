FROM node:18-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --only=production

COPY src ./src
COPY public ./public

EXPOSE 3001

CMD ["node", "src/server.js"]
