FROM node:24-alpine
WORKDIR /app
COPY package.json ./
COPY src ./src
COPY public ./public
ENV NODE_ENV=production NODE_NO_WARNINGS=1 HOST=0.0.0.0 JOB_SEARCH_DIR=/data
EXPOSE 4300
CMD ["node", "src/server.js"]
