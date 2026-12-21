FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json iniciar.mjs LICENSE ./
COPY src/ ./src/
COPY web/ ./web/
RUN mkdir /app/.marus && chown node:node /app/.marus && chmod 700 /app/.marus
USER node
EXPOSE 4411
HEALTHCHECK --interval=30s --timeout=6s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:4411/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "iniciar.mjs", "--container"]
