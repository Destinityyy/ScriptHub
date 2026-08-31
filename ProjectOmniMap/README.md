# Project OmniMap – CS2 External Radar

Project OmniMap is a high-performance external radar for Counter-Strike 2. It reads game data from your PC and displays it on a web-based radar that you can share with teammates.

## 🚀 How to Use (Simple Guide)

### Step 1: Start CS2
Launch Counter-Strike 2 and join a server (or be in the main menu).

### Step 2: Run OmniMapReader
1. Navigate to: `C:\Users\pc\ScriptHub2\ProjectOmniMap\memory_reader`
2. Right-click `OmniMapReader.exe` and select "Run as Administrator"
3. The program will:
   - Show a welcome screen
   - Attach to CS2 automatically
   - Wait for you to join a match
   - Start the WebSocket server on port 8081

### Step 3: Access the Radar (Local Use Only)

**Option A: Use on your own computer (Easiest)**
1. Navigate to: `C:\Users\pc\ScriptHub2\ProjectOmniMap\web`
2. Double-click `index.html` to open it in your browser
3. Enter password: `destinity`
4. The radar will show your position and enemies
5. No additional setup needed!

**Option B: Share with teammates (Requires Cloudflare Tunnel)**
If you want to share the radar with teammates:

1. **Download Cloudflare Tunnel:**
   - Go to: https://developers.cloudflare.com/cloudflare-one/connections/connect-apps/install-and-setup/installation/
   - Download for Windows
   - Install it

2. **Start the tunnel:**
   - Open a new command prompt
   - Run: `cloudflared tunnel --url http://localhost:8081`
   - Wait for it to show a URL like: `https://random-words.trycloudflare.com`

3. **Share the link:**
   - Copy that URL
   - Send it to your teammates
   - They can open it in their browser to see the radar
   - Password: `destinity`

### Step 4: Using the Radar
- The radar automatically detects which map you're playing
- Shows your position (blue) and enemies (red)
- Updates in real-time (200Hz)
- Works on any device with a web browser

---

## 🛠️ Building from Source

If you need to rebuild the project:

### Prerequisites
- Visual Studio Build Tools (Desktop development with C++)
- CMake

### Build Commands
```batch
cd C:\Users\pc\ScriptHub2\ProjectOmniMap\memory_reader
mkdir build
cd build
cmake .. -G "Visual Studio 18 2026" -A x64
cmake --build . --config Release
copy Release\OmniMapReader.exe ..\OmniMapReader.exe
```

---

## ⚠️ Important Notes

- **Run as Administrator**: Required for memory reading
- **Port 8081**: The radar uses port 8081 (not 8080)
- **Local Use**: You can use it locally without Cloudflare Tunnel
- **Sharing**: Cloudflare Tunnel is only needed to share with teammates
- **VAC Risk**: Using this in official matchmaking may result in a ban. Use responsibly.
