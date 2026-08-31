cmake_minimum_required(VERSION 3.10)
project(OmniMapReader CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED TRUE)

include(FetchContent)

# Fetch ixwebsocket
FetchContent_Declare(
  ixwebsocket
  URL https://github.com/machinezone/IXWebSocket/archive/refs/tags/v11.4.5.tar.gz
)
set(USE_ZLIB OFF CACHE BOOL "" FORCE)
set(USE_TLS OFF CACHE BOOL "" FORCE)
FetchContent_MakeAvailable(ixwebsocket)

# Fetch nlohmann/json
FetchContent_Declare(
  nlohmann_json
  URL https://github.com/nlohmann/json/releases/download/v3.11.3/json.tar.xz
)
FetchContent_MakeAvailable(nlohmann_json)

# Add source files
add_executable(OmniMapReader main.cpp)

# Link libraries
target_link_libraries(OmniMapReader PRIVATE ixwebsocket::ixwebsocket ws2_32 crypt32 shlwapi)

# Add preprocessor definitions for Windows
if(WIN32)
    target_compile_definitions(OmniMapReader PRIVATE WIN32_LEAN_AND_MEAN _WINSOCK_DEPRECATED_NO_WARNINGS)
endif()

if(MINGW)
    target_link_options(OmniMapReader PRIVATE -static -static-libgcc -static-libstdc++)
endif()
target_include_directories(OmniMapReader PRIVATE ${nlohmann_json_SOURCE_DIR}/include)
