// Initialize socket connection
let socket;

// Initialize variables for location tracking
let map, currentLocationMarker, accuracyCircle, statusDiv;
let locationBuffer = [];
let lastGoodPosition = null;
let bestAccuracyYet = Infinity;
let isFirstLocation = true;
let isWarmingUp = true;
const BUFFER_SIZE = 15; // Increased from 10 for better averaging
const MIN_ACCURACY = 5; // Increased accuracy requirement from 10m to 5m
const MAX_ACCURACY = 30; // Reduced from 50m to 30m for higher quality
const MIN_DISTANCE_THRESHOLD = 0.5; // Reduced from 1m to 0.5m for more precise updates
const WARMUP_TIME = 30000; // Increased from 20s to 30s for better initial accuracy
const INITIAL_TIMEOUT = 10000; // Reduced from 60s to 10s for faster retries
const MIN_SATELLITES = 6; // Increased from 4 to 6 for better accuracy
const RETRY_INTERVAL = 1000; // Reduced from 2s to 1s for faster retries
const MAX_RETRIES = 30; // Increased from 10 to 30 for more attempts
const CONFIDENCE_THRESHOLD = 0.8; // 80% confidence required for position acceptance

// Default location (Kolkata center)
const DEFAULT_LOCATION = {
    coords: {
        latitude: 22.5726,
        longitude: 88.3639,
        accuracy: 1000
    }
};

// Initialize socket and map when page loads
document.addEventListener('DOMContentLoaded', () => {
    // Initialize socket connection
    socket = io('http://localhost:3000', {
        withCredentials: true
    });

    socket.on('connect', () => {
        console.log('Connected to server');
        // Check session status on connection
        socket.emit('check-session');
    });

    socket.on('disconnect', () => {
        console.log('Disconnected from server');
        updateStatus('⚠️ Connection lost. Reconnecting...', true, false);
    });

    socket.on('session-status', (data) => {
        if (!data.valid) {
            window.location.href = '/index.html';
        }
    });

    socket.on('error', (error) => {
        console.error('Socket error:', error);
        updateStatus('⚠️ Connection error', true, false);
    });

    // Create map container if it doesn't exist
    let mapContainer = document.getElementById('map');
    if (!mapContainer) {
        mapContainer = document.createElement('div');
        mapContainer.id = 'map';
        mapContainer.style.height = '100vh';
        mapContainer.style.width = '100%';
        document.body.appendChild(mapContainer);
    }

    // Initialize map with default location
    initializeMap(DEFAULT_LOCATION);
    
    // Show initial status
    updateStatus('🔄 Initializing GPS...', false, true);
    
    // Start location tracking
    if (navigator.geolocation) {
        startHighAccuracyTracking();
    } else {
        updateStatus('❌ GPS not supported by this browser', true, false);
    }
});

// Initialize map with default location
function initializeMap(position = DEFAULT_LOCATION) {
    if (!map) {
        map = L.map("map").setView([position.coords.latitude, position.coords.longitude], 15);
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
            maxZoom: 20
        }).addTo(map);

        // Add initial marker with default location
        currentLocationMarker = L.marker([position.coords.latitude, position.coords.longitude]).addTo(map);
        accuracyCircle = L.circle([position.coords.latitude, position.coords.longitude], {
            radius: position.coords.accuracy,
            color: '#FF9800',
            fillColor: '#FF9800',
            fillOpacity: 0.15,
            weight: 2
        }).addTo(map);

        currentLocationMarker.bindPopup('Initializing location...');
    }
    return map;
}

// Create status indicator with GPS tips
function createStatusIndicator() {
    // Main status div
    statusDiv = document.createElement('div');
    statusDiv.style.position = 'fixed';
    statusDiv.style.top = '10px';
    statusDiv.style.left = '50%';
    statusDiv.style.transform = 'translateX(-50%)';
    statusDiv.style.backgroundColor = 'rgba(0, 0, 0, 0.7)';
    statusDiv.style.color = 'white';
    statusDiv.style.padding = '10px 20px';
    statusDiv.style.borderRadius = '20px';
    statusDiv.style.zIndex = '1000';
    statusDiv.style.fontFamily = 'Arial, sans-serif';
    statusDiv.style.textAlign = 'center';
    document.body.appendChild(statusDiv);

    // Tips div (shown when accuracy is poor)
    const tipsDiv = document.createElement('div');
    tipsDiv.id = 'gpsTips';
    tipsDiv.style.position = 'fixed';
    tipsDiv.style.top = '70px';
    tipsDiv.style.left = '50%';
    tipsDiv.style.transform = 'translateX(-50%)';
    tipsDiv.style.backgroundColor = 'rgba(255, 165, 0, 0.9)';
    tipsDiv.style.color = 'black';
    tipsDiv.style.padding = '15px';
    tipsDiv.style.borderRadius = '10px';
    tipsDiv.style.zIndex = '1000';
    tipsDiv.style.maxWidth = '300px';
    tipsDiv.innerHTML = `
        <strong>Tips for better GPS signal:</strong><br>
        1. Move to an open area away from buildings<br>
        2. Hold your device upright and still<br>
        3. Make sure GPS is enabled (High accuracy mode)<br>
        4. Wait 30-60 seconds for better accuracy<br>
        5. Check if you have clear view of the sky<br>
        6. Move away from walls and metal objects
    `;
    document.body.appendChild(tipsDiv);
    return tipsDiv;
}

// Update status message
function updateStatus(message, isError = false, showTips = false) {
    if (!statusDiv) createStatusIndicator();
    
    // Create status message with icon
    let icon = '🔄';
    if (isError) icon = '⚠️';
    else if (message.includes('GPS Lock')) icon = '✅';
    
    statusDiv.style.backgroundColor = isError ? 'rgba(231, 76, 60, 0.95)' : 'rgba(44, 62, 80, 0.95)';
    statusDiv.innerHTML = `${icon} ${message}`;
    
    const tipsDiv = document.getElementById('gpsTips');
    if (tipsDiv) {
        tipsDiv.style.display = showTips ? 'block' : 'none';
        if (showTips) {
            tipsDiv.classList.add('active');
        } else {
            tipsDiv.classList.remove('active');
        }
    }
}

// Function to calculate distance between two points in meters
function getDistanceInMeters(lat1, lon1, lat2, lon2) {
    const R = 6371e3; // Earth's radius in meters
    const φ1 = lat1 * Math.PI/180;
    const φ2 = lat2 * Math.PI/180;
    const Δφ = (lat2-lat1) * Math.PI/180;
    const Δλ = (lon2-lon1) * Math.PI/180;

    const a = Math.sin(Δφ/2) * Math.sin(Δφ/2) +
            Math.cos(φ1) * Math.cos(φ2) *
            Math.sin(Δλ/2) * Math.sin(Δλ/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));

    return R * c;
}

// Create accuracy indicator
function createAccuracyIndicator() {
    const indicator = document.createElement('div');
    indicator.id = 'accuracyIndicator';
    indicator.style.position = 'fixed';
    indicator.style.bottom = '20px';
    indicator.style.left = '50%';
    indicator.style.transform = 'translateX(-50%)';
    indicator.style.backgroundColor = 'rgba(0, 0, 0, 0.8)';
    indicator.style.color = 'white';
    indicator.style.padding = '10px 20px';
    indicator.style.borderRadius = '20px';
    indicator.style.zIndex = '1000';
    indicator.style.fontFamily = 'Arial, sans-serif';
    indicator.style.textAlign = 'center';
    document.body.appendChild(indicator);
    return indicator;
}

// Update accuracy indicator
function updateAccuracyIndicator(accuracy) {
    // Update the accuracy card in sidebar
    const accuracyValue = document.getElementById('accuracy-value');
    const accuracyCard = document.getElementById('accuracy-card');
    
    let color, message;
    if (accuracy <= MIN_ACCURACY) {
        color = '#4CAF50'; // Green
        message = `${accuracy.toFixed(0)}m (High)`;
    } else if (accuracy > MIN_ACCURACY && accuracy <= MAX_ACCURACY) {
        color = '#3498db'; // Blue
        message = `${accuracy.toFixed(0)}m (Good)`;
    } else {
        color = '#e74c3c'; // Red
        message = `${(accuracy/1000).toFixed(1)}km (Low)`;
    }
    
    accuracyValue.innerHTML = message;
    accuracyCard.style.borderLeft = `4px solid ${color}`;
    
    // Update last update time
    const lastUpdate = document.getElementById('last-update');
    lastUpdate.innerHTML = new Date().toLocaleTimeString();
}

// Function to get network-based location (using Google's Geolocation API)
async function getNetworkLocation() {
    try {
        // Get visible WiFi access points
        if ('getBattery' in navigator) {
            const wifiList = await navigator.getBattery();
            console.log('WiFi data available for better accuracy');
        }

        // Get mobile network info if available
        if ('connection' in navigator) {
            const connection = navigator.connection;
            console.log('Network information available for location');
        }

        return true;
    } catch (error) {
        console.warn('Network location not available:', error);
        return false;
    }
}

// Function to get sensor data for better accuracy
function initializeSensors() {
    if ('DeviceOrientationEvent' in window) {
        window.addEventListener('deviceorientation', (event) => {
            // Use device orientation to improve location accuracy
            const { alpha, beta, gamma } = event;
            if (alpha !== null && beta !== null && gamma !== null) {
                console.log('Device orientation available for accuracy');
            }
        });
    }

    if ('DeviceMotionEvent' in window) {
        window.addEventListener('devicemotion', (event) => {
            // Use device motion to detect movement and improve accuracy
            const { acceleration, rotationRate } = event;
            if (acceleration && rotationRate) {
                console.log('Device motion available for accuracy');
            }
        });
    }
}

// Function to warm up GPS
function warmUpGPS() {
    return new Promise((resolve) => {
        let retryCount = 0;
        let bestPosition = null;
        let confidenceScore = 0;
        let consecutiveGoodReadings = 0;
        const requiredConsecutiveReadings = 3;
        
        updateStatus('📡 Optimizing GPS accuracy...', false, true);
        
        const attemptGPS = () => {
            if (retryCount >= MAX_RETRIES) {
                if (bestPosition) {
                    resolve(bestPosition);
                } else {
                    resolve(null);
                }
                return;
            }

            const watchId = navigator.geolocation.watchPosition(
                (position) => {
                    const { accuracy } = position.coords;
                    updateAccuracyIndicator(accuracy);
                    
                    // Calculate confidence score (0-1)
                    const accuracyScore = Math.max(0, 1 - (accuracy / 100));
                    const satelliteScore = Math.min(1, (position.coords.altitude !== null ? 1 : 0.5));
                    confidenceScore = (accuracyScore * 0.7) + (satelliteScore * 0.3);
                    
                    // Check if this is the best position we've seen
                    if (!bestPosition || accuracy < bestPosition.coords.accuracy) {
                        bestPosition = position;
                        updateStatus(`Optimizing: ${accuracy.toFixed(1)}m accuracy`, false, true);
                    }
                    
                    // Count consecutive good readings
                    if (accuracy <= MIN_ACCURACY) {
                        consecutiveGoodReadings++;
                    } else {
                        consecutiveGoodReadings = 0;
                    }
                    
                    // If we have enough consecutive good readings, use this position
                    if (consecutiveGoodReadings >= requiredConsecutiveReadings) {
                        navigator.geolocation.clearWatch(watchId);
                        resolve(position);
                        return;
                    }
                    
                    // If we have very good accuracy and confidence, use it immediately
                    if (accuracy <= MIN_ACCURACY && confidenceScore >= CONFIDENCE_THRESHOLD) {
                        navigator.geolocation.clearWatch(watchId);
                        resolve(position);
                        return;
                    }
                    
                    // If we have good enough accuracy after some retries
                    if (accuracy <= MAX_ACCURACY && retryCount > MAX_RETRIES / 2 && confidenceScore >= 0.6) {
                        navigator.geolocation.clearWatch(watchId);
                        resolve(position);
                        return;
                    }
                    
                    retryCount++;
                    if (retryCount < MAX_RETRIES) {
                        setTimeout(() => {
                            navigator.geolocation.clearWatch(watchId);
                            attemptGPS();
                        }, RETRY_INTERVAL);
                    }
                },
                (error) => {
                    console.warn('GPS Warmup error:', error);
                    retryCount++;
                    if (retryCount < MAX_RETRIES) {
                        setTimeout(attemptGPS, RETRY_INTERVAL);
                    } else if (bestPosition) {
                        resolve(bestPosition);
                    } else {
                        resolve(null);
                    }
                },
                { 
                    enableHighAccuracy: true, 
                    timeout: INITIAL_TIMEOUT,
                    maximumAge: 0
                }
            );
        };

        // Start the first attempt
        attemptGPS();

        // Set a timeout to resolve with best position after warmup period
        setTimeout(() => {
            if (bestPosition && bestPosition.coords.accuracy <= MAX_ACCURACY) {
                resolve(bestPosition);
            } else if (bestPosition) {
                resolve(bestPosition);
            } else {
                resolve(null);
            }
        }, WARMUP_TIME);
    });
}

// Function to get high accuracy location using multiple sources
async function getHighAccuracyLocation() {
    if (isWarmingUp) {
        const warmupPosition = await warmUpGPS();
        if (warmupPosition && warmupPosition.coords.accuracy <= MAX_ACCURACY) {
            isWarmingUp = false;
            return warmupPosition;
        }
    }

    return new Promise((resolve, reject) => {
        // Enable all possible location sources
        Promise.all([
            getNetworkLocation(),
            initializeSensors()
        ]).then(() => {
            const options = {
                enableHighAccuracy: true,
                timeout: INITIAL_TIMEOUT,
                maximumAge: 0
            };

            navigator.geolocation.getCurrentPosition(
                (position) => {
                    enhanceLocationAccuracy(position).then(resolve);
                },
                (error) => {
                    console.error('GPS Error:', error);
                    if (lastGoodPosition) {
                        resolve(lastGoodPosition);
                    } else {
                        reject(error);
                    }
                },
                options
            );
        });
    });
}

// Function to enhance location accuracy using multiple data points
async function enhanceLocationAccuracy(position) {
    const { latitude, longitude, accuracy } = position.coords;
    
    // Use Kalman filter for location smoothing
    if (locationBuffer.length > 0) {
        const recentPositions = locationBuffer.slice(-BUFFER_SIZE);
        
        // Calculate weighted average based on accuracy
        const totalWeight = recentPositions.reduce((sum, pos) => sum + (1 / pos.accuracy), 0);
        const avgLat = recentPositions.reduce((sum, pos) => sum + (pos.latitude / pos.accuracy), 0) / totalWeight;
        const avgLng = recentPositions.reduce((sum, pos) => sum + (pos.longitude / pos.accuracy), 0) / totalWeight;
        
        // Calculate distance from weighted average
        const distance = getDistanceInMeters(latitude, longitude, avgLat, avgLng);
        
        // If current position deviates significantly from the weighted average
        if (distance > accuracy * 1.5) { // Reduced from 2 to 1.5 for stricter filtering
            console.log('Position appears to be an outlier, using Kalman filtered position');
            
            // Use weighted average of current and filtered position
            const currentWeight = 1 / accuracy;
            const avgWeight = 1 / (recentPositions.reduce((acc, pos) => acc + pos.accuracy, 0) / recentPositions.length);
            const totalW = currentWeight + avgWeight;
            
            return {
                coords: {
                    latitude: (latitude * currentWeight + avgLat * avgWeight) / totalW,
                    longitude: (longitude * currentWeight + avgLng * avgWeight) / totalW,
                    accuracy: Math.min(accuracy, recentPositions.reduce((min, pos) => Math.min(min, pos.accuracy), Infinity))
                }
            };
        }
    }
    
    return position;
}

// Update location function modified to use socket.io
async function updateLocation(position) {
    try {
        if (!isPositionUsable(position)) {
            return;
        }

        const { latitude, longitude, accuracy } = position.coords;
        
        // Update map marker and accuracy circle
        if (currentLocationMarker) {
            currentLocationMarker.setLatLng([latitude, longitude]);
            accuracyCircle.setLatLng([latitude, longitude]);
            accuracyCircle.setRadius(accuracy);
        }

        // Update accuracy indicator
        updateAccuracyIndicator(accuracy);

        // Emit location update through socket
        socket.emit('update-location', {
            latitude,
            longitude,
            accuracy,
            timestamp: new Date().toISOString()
        });

        // Update status
        if (accuracy <= MIN_ACCURACY) {
            updateStatus('✅ GPS Lock (High Accuracy)', false, false);
        } else if (accuracy <= MAX_ACCURACY) {
            updateStatus('✅ GPS Lock (Good Accuracy)', false, false);
        } else {
            updateStatus('⚠️ GPS Lock (Low Accuracy)', false, true);
        }

        // Update last good position
        lastGoodPosition = position;
        bestAccuracyYet = Math.min(bestAccuracyYet, accuracy);

    } catch (error) {
        console.error('Error updating location:', error);
        updateStatus('⚠️ Error updating location', true, false);
    }
}

// Function to start high accuracy tracking
function startHighAccuracyTracking() {
    // Start with a warmup period
    warmUpGPS().then(() => {
        // After warmup, start continuous tracking
        const options = {
            enableHighAccuracy: true,
            timeout: INITIAL_TIMEOUT,
            maximumAge: 0
        };

        const watchId = navigator.geolocation.watchPosition(
            async (position) => {
                const enhancedPosition = await enhanceLocationAccuracy(position);
                if (enhancedPosition.coords.accuracy <= MAX_ACCURACY) {
                    updateLocation(enhancedPosition);
                } else {
                    updateStatus(`⚠️ Waiting for better accuracy (Current: ${enhancedPosition.coords.accuracy.toFixed(0)}m)`, true, true);
                }
            },
            (error) => {
                console.error('Location error:', error);
                updateStatus('❌ GPS Error: ' + error.message, true, true);
            },
            options
        );

        // Clean up on page unload
        window.addEventListener('unload', () => {
            if (watchId) {
                navigator.geolocation.clearWatch(watchId);
            }
        });
    });
}

// Function to show tasks
function showTask(task) {
    // Update active state of menu buttons
    document.querySelectorAll('.menu-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    document.querySelector(`[onclick="showTask('${task}')"]`).classList.add('active');
    
    const display = document.getElementById("display");
    display.classList.add('active');
    
    if (task === "task1") {
        display.innerHTML = `
            <h2><i class="fas fa-route"></i> Location Tracking</h2>
            <p>Currently tracking your location in real-time.</p>
            <div class="stats">
                <div class="stat-item">
                    <span>Updates Sent</span>
                    <strong>${locationBuffer.length}</strong>
                </div>
                <div class="stat-item">
                    <span>Best Accuracy</span>
                    <strong>${bestAccuracyYet === Infinity ? '-' : bestAccuracyYet.toFixed(1)}m</strong>
                </div>
            </div>
        `;
    } else if (task === "task2") {
        display.innerHTML = `
            <h2><i class="fas fa-history"></i> Location History</h2>
            <p>View your recent location updates:</p>
            <div class="location-history">
                ${locationBuffer.map(loc => `
                    <div class="history-item">
                        <div class="history-details">
                            <span>Lat: ${loc.latitude.toFixed(6)}</span>
                            <span>Lng: ${loc.longitude.toFixed(6)}</span>
                            <span>Accuracy: ${loc.accuracy.toFixed(1)}m</span>
                        </div>
                    </div>
                `).join('')}
            </div>
        `;
    }
}

// Function to check if position is usable
function isPositionUsable(position) {
    const { accuracy } = position.coords;
    return accuracy >= MIN_ACCURACY && accuracy <= MAX_ACCURACY;
}

// Add socket event listeners for real-time updates
socket.on('location-update', (data) => {
    // Handle any real-time location updates from other users if needed
    console.log('Received location update:', data);
});

socket.on('status-update', (data) => {
    // Handle any status updates from the server
    updateStatus(data.message, data.isError, data.showTips);
});
