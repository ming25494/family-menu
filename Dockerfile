FROM python:3.12-slim
WORKDIR /app
COPY server.py index.html app.js style.css ./
ENV DATA_DIR=/data
ENV PORT=8765
VOLUME ["/data"]
EXPOSE 8765
CMD ["python3", "server.py", "--host", "0.0.0.0"]
