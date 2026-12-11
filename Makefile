# Aero - build with:  make        run with:  make run
CXX      ?= g++
CXXFLAGS ?= -std=c++17 -O2 -Wall -Wextra
SRC      = src/main.cpp src/http.cpp src/api.cpp src/store.cpp src/utils.cpp src/sha256.cpp
TARGET   = aero

all: $(TARGET)

$(TARGET): $(SRC) src/*.h
	$(CXX) $(CXXFLAGS) -o $(TARGET) $(SRC)

run: $(TARGET)
	./$(TARGET)

clean:
	rm -f $(TARGET)

.PHONY: all run clean
