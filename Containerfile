FROM docker.io/library/node:22-alpine
RUN apk add --no-cache tzdata
WORKDIR /app
COPY server.js push.js ./
COPY shared ./shared
COPY public ./public
USER node
CMD ["node", "server.js"]
