# ---------- build the C++ server ----------
FROM debian:bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends g++ make && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY Makefile ./
COPY src ./src
RUN make CXXFLAGS="-std=c++17 -O2 -Wall -static-libstdc++ -static-libgcc"

# ---------- small runtime image ----------
FROM debian:bookworm-slim
WORKDIR /app
COPY --from=build /src/aero ./aero
COPY public ./public
RUN mkdir -p /app/data
ENV PORT=8080 \
    AERO_DATA_DIR=/app/data \
    AERO_PUBLIC_DIR=/app/public
EXPOSE 8080
CMD ["./aero"]
