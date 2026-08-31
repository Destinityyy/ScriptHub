@echo off
echo Building OmniMapReader...
echo.

REM Check if cmake is installed
cmake --version >nul 2>&1
if %errorlevel% neq 0 (
    echo ERROR: CMake is not installed or not in PATH
    echo Please install CMake from https://cmake.org/download/
    pause
    exit /b 1
)

REM Create build directory
if not exist build mkdir build
cd build

REM Try Visual Studio first (most common on Windows)
echo Checking for Visual Studio...
where cl >nul 2>&1
if %errorlevel% equ 0 (
    echo Found Visual Studio compiler
    echo Configuring project with Visual Studio...
    cmake .. -G "Visual Studio 17 2022" -A x64
    if %errorlevel% neq 0 (
        echo Trying Visual Studio 16 2019...
        cmake .. -G "Visual Studio 16 2019" -A x64
    )
    if %errorlevel% neq 0 (
        echo Trying Visual Studio 18 2026...
        cmake .. -G "Visual Studio 18 2026" -A x64
    )
) else (
    echo Visual Studio not found in PATH, trying MinGW...
    where mingw32-make >nul 2>&1
    if %errorlevel% neq 0 (
        echo ERROR: No C++ compiler found in PATH
        echo.
        echo If you are in a Visual Studio Developer Command Prompt,
        echo the compiler should be available. Try running these commands directly:
        echo.
        echo   mkdir build
        echo   cd build
        echo   cmake .. -G "Visual Studio 18 2026" -A x64
        echo   cmake --build . --config Release
        echo.
        echo Otherwise, please install one of the following:
        echo 1. Visual Studio Build Tools (https://visualstudio.microsoft.com/downloads/)
        echo    Select "Desktop development with C++" during installation
        echo 2. MinGW-w64 (https://www.mingw-w64.org/)
        echo.
        pause
        exit /b 1
    )
    echo Configuring project with MinGW...
    cmake .. -G "MinGW Makefiles" -DCMAKE_BUILD_TYPE=Release
)

if %errorlevel% neq 0 (
    echo ERROR: CMake configuration failed
    pause
    exit /b 1
)

REM Build
echo Building project...
cmake --build . --config Release
if %errorlevel% neq 0 (
    echo ERROR: Build failed
    pause
    exit /b 1
)

echo.
echo Build successful! Executable is in build\Release\OmniMapReader.exe
echo Copying to memory_reader directory...
copy /Y Release\OmniMapReader.exe ..\OmniMapReader.exe

echo.
echo Done!
pause
