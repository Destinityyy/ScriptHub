import config from './config.js';

const passwordModal = document.getElementById('password-modal');
const passwordInput = document.getElementById('password-input');
const passwordSubmit = document.getElementById('password-submit');
const passwordError = document.getElementById('password-error');
const radarContainer = document.getElementById('radar-container');
const radarCanvas = document.getElementById('radarCanvas');
const ctx = radarCanvas.getContext('2d');
const mapDropdown = document.getElementById('map-dropdown');

let ws = null;
let currentMap = 'Dust 2';
let latestSnapshot = null;
let previousSnapshot = null;
let lastUpdateTime = 0;
let mapImage = new Image();
let mapConfig = {};

// Load map config
fetch('./map_config.json')
    .then(response => response.json())
    .then(data => {
        mapConfig = data;
        populateMapDropdown();
        loadMapImage();
    });

// --- Password Handling ---
passwordSubmit.addEventListener('click', () => {
    if (passwordInput.value === config.password) {
        passwordModal.style.display = 'none';
        radarContainer.style.display = 'block';
        initializeRadar();
    } else {
        passwordError.textContent = 'Incorrect password.';
    }
});

// --- Map Selection ---
function populateMapDropdown() {
    mapDropdown.innerHTML = '';
    for (const mapName in mapConfig) {
        const option = document.createElement('option');
        option.value = mapName;
        option.textContent = mapName;
        mapDropdown.appendChild(option);
    }
    mapDropdown.value = currentMap;
}

function loadMapImage() {
    if (mapConfig[currentMap]) {
        mapImage.src = mapConfig[currentMap].MapImageURL;
    }
}

mapDropdown.addEventListener('change', (event) => {
    currentMap = event.target.value;
    loadMapImage();
});

// --- WebSocket Connection ---
function connectWebSocket() {
    const urlParams = new URLSearchParams(window.location.search);
    const wsUrl = urlParams.get('ws') || config.defaultWebSocketUrl;

    console.log(`Connecting to WebSocket: ${wsUrl}`);
    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
        console.log('WebSocket connected');
    };

    ws.onmessage = (event) => {
        previousSnapshot = latestSnapshot;
        latestSnapshot = JSON.parse(event.data);
        lastUpdateTime = performance.now();

        // Handle automatic map selection from backend
        if (latestSnapshot.mapName && latestSnapshot.mapName !== currentMap) {
            // Find if the map exists in our config
            const mapKeys = Object.keys(mapConfig);
            const matchedMap = mapKeys.find(key => 
                latestSnapshot.mapName.toLowerCase().includes(key.toLowerCase()) ||
                key.toLowerCase().includes(latestSnapshot.mapName.toLowerCase())
            );

            if (matchedMap && matchedMap !== currentMap) {
                console.log(`Auto-switching map to: ${matchedMap}`);
                currentMap = matchedMap;
                mapDropdown.value = currentMap;
                loadMapImage();
            }
        }
    };

    ws.onclose = () => {
        console.log('WebSocket disconnected. Reconnecting in 3s...');
        setTimeout(connectWebSocket, 3000);
    };

    ws.onerror = (error) => {
        console.error('WebSocket error:', error);
    };
}

// --- Canvas Drawing ---
function resizeCanvas() {
    const size = Math.min(window.innerWidth, window.innerHeight - 100);
    radarCanvas.width = size;
    radarCanvas.height = size;
}

function lerp(a, b, t) {
    return a + (b - a) * t;
}

function drawRadar() {
    ctx.clearRect(0, 0, radarCanvas.width, radarCanvas.height);

    const map = mapConfig[currentMap];
    if (!map) {
        requestAnimationFrame(drawRadar);
        return;
    }

    // Draw Map
    if (mapImage.complete) {
        ctx.drawImage(mapImage, 0, 0, radarCanvas.width, radarCanvas.height);
    } else {
        ctx.fillStyle = '#1a1a1a';
        ctx.fillRect(0, 0, radarCanvas.width, radarCanvas.height);
        ctx.fillStyle = 'white';
        ctx.textAlign = 'center';
        ctx.fillText(`Loading ${currentMap}...`, radarCanvas.width / 2, radarCanvas.height / 2);
    }

    if (!latestSnapshot) {
        requestAnimationFrame(drawRadar);
        return;
    }

    const currentTime = performance.now();
    const interpolationFactor = Math.min(1, (currentTime - lastUpdateTime) / 5);

    for (const player of latestSnapshot.players) {
        let x = player.x;
        let y = player.y;

        if (previousSnapshot) {
            const prev = previousSnapshot.players.find(p => p.id === player.id);
            if (prev) {
                x = lerp(prev.x, player.x, interpolationFactor);
                y = lerp(prev.y, player.y, interpolationFactor);
            }
        }

        // Convert world to radar coordinates
        // radarX = (worldX / scale) + offsetX
        // radarY = (worldY / scale) + offsetY
        const radarX = (x / map.WorldScale) + map.OffsetX;
        const radarY = (y / map.WorldScale) + map.OffsetY;

        // Scale coordinates to canvas size
        const finalX = (radarX / 2000) * radarCanvas.width;
        const finalY = (radarY / 2000) * radarCanvas.height;

        // Health-based opacity
        let opacity = 1.0;
        if (player.health <= 0) {
            if (!player.deathTime) player.deathTime = currentTime;
            opacity = Math.max(0, 1 - (currentTime - player.deathTime) / 600);
        }

        if (opacity > 0) {
            ctx.globalAlpha = opacity;
            ctx.beginPath();
            ctx.arc(finalX, finalY, 6, 0, Math.PI * 2);
            ctx.fillStyle = player.isEnemy ? '#ff4d4d' : '#4dff4d';
            ctx.shadowBlur = 10;
            ctx.shadowColor = ctx.fillStyle;
            ctx.fill();
            
            // Health bar
            ctx.fillStyle = 'white';
            ctx.fillRect(finalX - 10, finalY - 15, 20, 3);
            ctx.fillStyle = player.isEnemy ? '#ff4d4d' : '#4dff4d';
            ctx.fillRect(finalX - 10, finalY - 15, (player.health / 100) * 20, 3);
            
            ctx.closePath();
            ctx.globalAlpha = 1.0;
            ctx.shadowBlur = 0;
        }
    }

    requestAnimationFrame(drawRadar);
}

function initializeRadar() {
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    connectWebSocket();
    requestAnimationFrame(drawRadar);
}
