# Build Instructions for OmniMapReader

## Changes Made

The following improvements were made to fix the crash and improve game reading:

1. **Fixed WebSocket Port Conflict**: Changed from port 8080 to 8081 to avoid conflicts
2. **Improved Entity Reading Logic**: Ported robust C# entity reading approach from FullyExternalCS2-1.7.13
   - Better handle-based entity resolution
   - Added life state validation
   - Added team validation (only CT and T teams)
   - Added position validation
3. **Added m_lifeState Offset**: Added to offsets.h for proper entity validation

## Prerequisites

To rebuild the project, you need:

1. **CMake** (https://cmake.org/download/)
2. **Visual Studio Build Tools** (RECOMMENDED - easiest option) OR
   - **MinGW-w64** (alternative)

### Option 1: Visual Studio Build Tools (RECOMMENDED - Easiest)

1. Download from: https://visualstudio.microsoft.com/downloads/
2. Scroll down to "Tools for Visual Studio" section
3. Click "Build Tools for Visual Studio 2022"
4. Run the installer
5. Check "Desktop development with C++" workload
6. Click Install
7. After installation, run `build.bat` in this folder

### Option 2: MinGW-w64 (Alternative)

**Easiest download method:**
1. Go to: https://github.com/niXman/mingw-builds-binaries/releases
2. Download the latest "x86_64-posix-seh" version (e.g., `13.2.0-rt_v11-rev0.7z`)
3. Extract to `C:\mingw64`
4. Add `C:\mingw64\bin` to your PATH:
   - Search "Environment Variables" in Windows
   - Click "Edit the system environment variables"
   - Click "Environment Variables"
   - Under "System variables", find "Path" and click Edit
   - Click New and add `C:\mingw64\bin`
   - Click OK on all dialogs
5. Restart your command prompt
6. Verify with: `g++ --version`

## Building

### Option 1: Using the provided batch script (MinGW)

```batch
cd C:\Users\pc\ScriptHub2\ProjectOmniMap\memory_reader
build.bat
```

### Option 2: Manual build with CMake

```batch
cd C:\Users\pc\ScriptHub2\ProjectOmniMap\memory_reader
mkdir build
cd build
cmake .. -G "MinGW Makefiles" -DCMAKE_BUILD_TYPE=Release
cmake --build . --config Release
```

### Option 3: Using Visual Studio

```batch
cd C:\Users\pc\ScriptHub2\ProjectOmniMap\memory_reader
mkdir build
cd build
cmake .. -G "Visual Studio 17 2022" -A x64
cmake --build . --config Release
```

## Running

After building, run:

```batch
.\OmniMapReader.exe
```

Make sure to run as Administrator for proper memory access.

## Troubleshooting

- If CMake can't find the compiler, ensure it's in your PATH
- If port 8081 is also in use, change the port in main.cpp line 205
- If the game isn't detected, ensure CS2 is running before starting
