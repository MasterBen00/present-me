# PPTX -> PDF converter used by the PptxConverter container class.
FROM debian:bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends libreoffice-impress fonts-dejavu fonts-liberation fonts-noto-core python3 \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY server.py .
ENV HOME=/tmp
EXPOSE 8080
CMD ["python3", "/app/server.py"]
