FROM node:24-alpine
WORKDIR /demo
RUN npm install --ignore-scripts --no-audit --no-fund kafkajs@2.2.4
COPY service.mjs index.html ./
