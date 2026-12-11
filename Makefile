# Aero: peer-to-peer car rental platform (C++17)
#
#   make              build the server (./aero)
#   make run          build and start it on http://localhost:8080
#   make test         build and run the unit and API tests
#   make smoke        start the real server and check it over HTTP
#   make wasm         rebuild public/wasm/aero.wasm (needs wasi-sdk)
#   make dist         package a release archive into dist/
#   make install      install to $(PREFIX) (default /usr/local)

VERSION  := $(shell cat VERSION 2>/dev/null || echo 0.0.0)
CXX      ?= g++
CXXFLAGS ?= -std=c++17 -O2 -Wall -Wextra
PREFIX   ?= /usr/local
DESTDIR  ?=

CORE     = src/http.cpp src/api.cpp src/store.cpp src/utils.cpp src/sha256.cpp
SRC      = src/main.cpp $(CORE)
HDR      = $(wildcard src/*.h)
TARGET   = aero
TESTBIN  = build/aero-tests

OS       := $(shell uname -s | tr '[:upper:]' '[:lower:]')
ARCH     := $(shell uname -m)
PKG      = aero-$(VERSION)-$(OS)-$(ARCH)

all: $(TARGET)

$(TARGET): $(SRC) $(HDR)
	$(CXX) $(CXXFLAGS) -o $@ $(SRC)

run: $(TARGET)
	./$(TARGET)

# ---------------------------------------------------------------- tests ----
$(TESTBIN): tests/test_main.cpp $(CORE) $(HDR)
	@mkdir -p build
	$(CXX) $(CXXFLAGS) -o $@ tests/test_main.cpp $(CORE)

test: $(TESTBIN)
	./$(TESTBIN)

smoke: $(TARGET)
	sh tests/smoke.sh ./$(TARGET)

check: test smoke

# ----------------------------------------------------------- WebAssembly ----
wasm:
	sh build-wasm.sh

# ------------------------------------------------------------- packaging ----
dist: $(TARGET)
	@rm -rf build/$(PKG) && mkdir -p build/$(PKG) dist
	cp $(TARGET) README.md LICENSE THIRD_PARTY_NOTICES.md VERSION build/$(PKG)/
	cp -R public build/$(PKG)/public
	tar -C build -czf dist/$(PKG).tar.gz $(PKG)
	@echo "Created dist/$(PKG).tar.gz"

install: $(TARGET)
	install -d $(DESTDIR)$(PREFIX)/bin $(DESTDIR)$(PREFIX)/libexec/aero $(DESTDIR)$(PREFIX)/share/aero
	install -m 755 $(TARGET) $(DESTDIR)$(PREFIX)/libexec/aero/aero
	cp -R public $(DESTDIR)$(PREFIX)/share/aero/
	printf '#!/bin/sh\n: "$${AERO_PUBLIC_DIR:=%s}"\nexport AERO_PUBLIC_DIR\nexec "%s" "$$@"\n' \
		"$(PREFIX)/share/aero/public" "$(PREFIX)/libexec/aero/aero" > $(DESTDIR)$(PREFIX)/bin/aero
	chmod 755 $(DESTDIR)$(PREFIX)/bin/aero
	@echo "Installed. Run: aero   (data is kept in ./data, or set AERO_DATA_DIR)"

uninstall:
	rm -f $(DESTDIR)$(PREFIX)/bin/aero
	rm -rf $(DESTDIR)$(PREFIX)/libexec/aero $(DESTDIR)$(PREFIX)/share/aero

clean:
	rm -rf $(TARGET) build dist

.PHONY: all run test smoke check wasm dist install uninstall clean
