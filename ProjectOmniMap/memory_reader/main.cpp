#define WIN32_LEAN_AND_MEAN
#define _WINSOCK_DEPRECATED_NO_WARNINGS
#include <iostream>
#include <thread>
#include <chrono>
#include <vector>
#include <windows.h>
#include <winsock2.h>
#include <ws2tcpip.h>
#include <tlhelp32.h>
#include <nlohmann/json.hpp>
#include <mutex>
#include <fstream>
#include <regex>
#include <filesystem>

#include "offsets.h"
#include "websocket_server.h"

using json = nlohmann::json;

struct PlayerInfo {
    int id;
    float x, y, z;
    int health;
    int team;
    bool isEnemy;
};

class CS2Reader {
public:
    uintptr_t clientBase = 0;
    HANDLE hProcess = NULL;
    DWORD processId = 0;
    int loopCount = 0;

    bool attach() {
        processId = getProcessId(L"cs2.exe");
        if (processId == 0) return false;

        hProcess = OpenProcess(PROCESS_VM_READ, FALSE, processId);
        if (hProcess == NULL) return false;

        clientBase = getModuleBase(processId, L"client.dll");
        return clientBase != 0;
    }

    template <typename T>
    T read(uintptr_t address) {
        T buffer;
        ReadProcessMemory(hProcess, (LPCVOID)address, &buffer, sizeof(T), NULL);
        return buffer;
    }

    std::string readMapName(uintptr_t address) {
        char buffer[64]; // Map names are typically not very long
        ReadProcessMemory(hProcess, (LPCVOID)address, &buffer, sizeof(buffer), NULL);
        return std::string(buffer);
    }

    std::vector<PlayerInfo> getPlayers() {
        std::vector<PlayerInfo> players;
        
        uintptr_t entityList = read<uintptr_t>(clientBase + cs2_dumper::offsets::client_dll::dwEntityList);
        if (!entityList) {
            if (loopCount % 200 == 0) {
                std::cout << "[DEBUG] No entity list found" << std::endl;
            }
            return players;
        }

        // Try to get local player info from controller instead of pawn
        uintptr_t localPlayerController = read<uintptr_t>(clientBase + cs2_dumper::offsets::client_dll::dwLocalPlayerController);
        int localTeam = 0;
        uintptr_t localPlayerPawn = 0;
        
        if (localPlayerController) {
            int pawnHandle = read<int>(localPlayerController + cs2_dumper::schemas::client_dll::m_hPawn);
            if (pawnHandle > 0) {
                int pawnIndex = (pawnHandle & 0x7FFF) >> 9;
                uintptr_t pListEntry = read<uintptr_t>(entityList + 0x8 * pawnIndex + 16);
                if (pListEntry) {
                    localPlayerPawn = read<uintptr_t>(pListEntry + 120 * (pawnHandle & 0x1FF));
                    if (localPlayerPawn) {
                        localTeam = read<int>(localPlayerPawn + cs2_dumper::schemas::client_dll::m_iTeamNum);
                    }
                }
            }
        }

        int foundCount = 0;
        int skippedCount = 0;

        for (int i = 1; i < 64; i++) {
            // Read controller using the C# approach
            int entryIndex = (i & 0x7FFF) >> 9;
            uintptr_t listEntry = read<uintptr_t>(entityList + 8 * entryIndex + 16);
            if (!listEntry) continue;

            uintptr_t controller = read<uintptr_t>(listEntry + 120 * (i & 0x1FF));
            if (!controller) continue;

            // Read pawn handle and resolve to pawn address
            int pawnHandle = read<int>(controller + cs2_dumper::schemas::client_dll::m_hPawn);
            if (pawnHandle <= 0) continue;

            int pawnIndex = (pawnHandle & 0x7FFF) >> 9;
            uintptr_t pListEntry = read<uintptr_t>(entityList + 0x8 * pawnIndex + 16);
            if (!pListEntry) continue;

            uintptr_t pPawn = read<uintptr_t>(pListEntry + 120 * (pawnHandle & 0x1FF));
            if (!pPawn || pPawn == localPlayerPawn) continue;

            // Check life state (C# approach)
            bool lifeState = read<bool>(pPawn + cs2_dumper::schemas::client_dll::m_lifeState);
            if (!lifeState) {
                skippedCount++;
                continue;
            }

            int health = read<int>(pPawn + cs2_dumper::schemas::client_dll::m_iHealth);
            if (health <= 0 || health > 100) {
                skippedCount++;
                continue;
            }

            int team = read<int>(pPawn + cs2_dumper::schemas::client_dll::m_iTeamNum);
            // Allow all teams including spectators (1) for testing
            if (team < 1 || team > 3) {
                skippedCount++;
                continue;
            }

            struct Vector { float x, y, z; } origin = read<Vector>(pPawn + cs2_dumper::schemas::client_dll::m_vOldOrigin);
            
            // Validate position - be less strict for testing
            if (origin.x == 0 && origin.y == 0 && origin.z == 0) {
                skippedCount++;
                continue;
            }

            foundCount++;
            players.push_back({
                i,
                origin.x,
                origin.y,
                origin.z,
                health,
                team,
                localTeam > 0 ? team != localTeam : false
            });
        }

        if (loopCount % 200 == 0) {
            std::cout << "[DEBUG] Found " << foundCount << " players, skipped " << skippedCount << ", localTeam: " << localTeam << std::endl;
        }

        return players;
    }

private:
    DWORD getProcessId(const wchar_t* processName) {
        DWORD processId = 0;
        HANDLE hSnap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if (hSnap != INVALID_HANDLE_VALUE) {
            PROCESSENTRY32W pe;
            pe.dwSize = sizeof(pe);
            if (Process32FirstW(hSnap, &pe)) {
                do {
                    if (!_wcsicmp(pe.szExeFile, processName)) {
                        processId = pe.th32ProcessID;
                        break;
                    }
                } while (Process32NextW(hSnap, &pe));
            }
        }
        CloseHandle(hSnap);
        return processId;
    }

    uintptr_t getModuleBase(DWORD processId, const wchar_t* moduleName) {
        uintptr_t moduleBase = 0;
        HANDLE hSnap = CreateToolhelp32Snapshot(TH32CS_SNAPMODULE | TH32CS_SNAPMODULE32, processId);
        if (hSnap != INVALID_HANDLE_VALUE) {
            MODULEENTRY32W me;
            me.dwSize = sizeof(me);
            if (Module32FirstW(hSnap, &me)) {
                do {
                    if (!_wcsicmp(me.szModule, moduleName)) {
                        moduleBase = (uintptr_t)me.modBaseAddr;
                        break;
                    }
                } while (Module32NextW(hSnap, &me));
            }
        }
        CloseHandle(hSnap);
        return moduleBase;
    }
};

std::string getCloudflareURL() {
    std::string metricsUrl = "http://localhost:49321/metrics"; // Default metrics port for cloudflared
    // We'll use a more reliable way by checking the cloudflared log file if it exists, 
    // or by executing a command to find the process and its output.
    // However, for a portable EXE, the best way is to ask the user to provide it once 
    // or try to find it in the environment.
    
    // For this implementation, we will look for a 'tunnel_url.txt' file that a small 
    // companion script or the user can create, or we'll try to parse the cloudflared output.
    
    std::ifstream file("tunnel_url.txt");
    std::string url;
    if (file.is_open()) {
        std::getline(file, url);
        file.close();
    }
    return url;
}

void displayWelcomeScreen() {
    std::cout << R"(
  _______           __         _ ____  __  ___
 |__   __|         / _|       | |___ \/_ |/ _ \
    | | __ _ _ __ | |_ ___  __| | __) | | | | | |
    | |/ _` | '_ \|  _/ _ \/ _` ||__ <| | | | | |
    | | (_| | | | | ||  __/ (_| |___) | | | |_| |
    |_|\__,_|_| |_|_| \___|\__,_|____/|_|  \___/

==========================================
   Project OmniMap - CS2 External Radar   
==========================================
)";
    std::cout << "\n[*] Initializing Project OmniMap..." << std::endl;
    std::this_thread::sleep_for(std::chrono::seconds(2));
}

int main() {
    displayWelcomeScreen();

    CS2Reader reader;
    std::cout << "[*] Waiting for CS2..." << std::endl;
    while (!reader.attach()) {
        std::cout << "[*] Waiting for CS2..." << std::endl;
        std::this_thread::sleep_for(std::chrono::seconds(1));
        // Clear the previous line for a dynamic waiting message
        std::cout << "\033[A\033[2K"; 
    }
    std::cout << "[+] Attached to CS2 (PID: " << reader.processId << ")" << std::endl;
    std::cout << "[+] client.dll: 0x" << std::hex << reader.clientBase << std::dec << std::endl;

    std::string currentMapName = "";
    std::string tunnelUrl = "";

    std::cout << "[*] Attempting to read map name..." << std::endl;
    // Try to read map name, but don't wait for it
    try {
        uintptr_t globalVars = reader.read<uintptr_t>(reader.clientBase + cs2_dumper::offsets::client_dll::dwGlobalVars);
        if (globalVars != 0) {
            currentMapName = reader.readMapName(globalVars + 0x188);
        }
    } catch (...) {
        std::cout << "[*] Could not read map name, will detect automatically" << std::endl;
    }

    if (!currentMapName.empty()) {
        std::cout << "[+] Match found on map: " << currentMapName << std::endl;
    } else {
        std::cout << "[*] No match detected, will detect automatically when you join" << std::endl;
    }

    std::cout << "[*] Starting WebSocket server on port 8081..." << std::endl;
    WebSocketServer server(8081);
    if (!server.start()) {
        std::cerr << "[-] Failed to start WebSocket server on port 8081." << std::endl;
        std::cerr << "[!] Make sure port 8081 is not in use" << std::endl;
        std::cerr << "[!] Continuing without WebSocket server..." << std::endl;
    } else {
        std::cout << "[+] WebSocket server started successfully" << std::endl;
    }

    std::cout << "\n[!] LOCAL USE MODE:" << std::endl;
    std::cout << "Open the radar by double-clicking: C:\\Users\\pc\\ScriptHub2\\ProjectOmniMap\\web\\index.html" << std::endl;
    std::cout << "Password: destinity" << std::endl;

    std::cout << "[*] Entering main loop..." << std::endl;
    int loopCount = 0;
    while (true) {
        loopCount++;
        reader.loopCount = loopCount;
        try {
            auto players = reader.getPlayers();
            
            // Broadcast to WebSocket if available
            if (server._server) {
                json j;
                j["mapName"] = currentMapName;
                j["players"] = json::array();
                for (const auto& p : players) {
                    j["players"].push_back({
                        {"id", p.id},
                        {"x", p.x},
                        {"y", p.y},
                        {"z", p.z},
                        {"health", p.health},
                        {"team", p.team},
                        {"isEnemy", p.isEnemy}
                    });
                }
                server.broadcast(j.dump());
            }
            
            // Check for map changes
            uintptr_t globalVars = reader.read<uintptr_t>(reader.clientBase + cs2_dumper::offsets::client_dll::dwGlobalVars);
            if (globalVars != 0) {
                std::string newMapName = reader.readMapName(globalVars + 0x188);
                if (newMapName != currentMapName && !newMapName.empty()) {
                    currentMapName = newMapName;
                    std::cout << "\n[!] New match detected on map: " << currentMapName << std::endl;
                }
            }

            if (loopCount % 200 == 0) { // Print every second
                std::cout << "[*] Running... Loop: " << loopCount << " Players: " << players.size() << std::endl;
                if (!players.empty()) {
                    std::cout << "    First player: ID=" << players[0].id << " Health=" << players[0].health << " Team=" << players[0].team << std::endl;
                }
            }
        } catch (const std::exception& e) {
            std::cerr << "[!] Error in main loop: " << e.what() << std::endl;
        } catch (...) {
            std::cerr << "[!] Unknown error in main loop at iteration " << loopCount << std::endl;
        }

        std::this_thread::sleep_for(std::chrono::milliseconds(5)); // 200Hz / 5ms delay
    }

    return 0;
}
