// Initialize variables for location tracking
let map, currentLocationMarker, accuracyCircle;
let isTracking = false;

// Constants for GPS tracking
const TARGET_ACCURACY = 10; // Target accuracy in meters
const MAX_ACCEPTABLE_ACCURACY = 30; // Maximum acceptable accuracy
const GPS_TIMEOUT = 30000; // 30 seconds timeout
const GPS_OPTIONS = {
    enableHighAccuracy: true,
    timeout: GPS_TIMEOUT,
    maximumAge: 0
};

// session check to protect the app page
fetch('http://localhost:5000/session-check', {
  method: 'GET',
  credentials: 'include'
})
.then(res => {
  if (!res.ok) {
    window.location.href = '/index.html'; // redirect to login if session is invalid
  }
});

// Initialize map when page loads
document.addEventListener('DOMContentLoaded', () => {
    console.log('DOM Content Loaded - Initializing map...');
    initMap();
    initLocationTracking();
});

// Initialize the map
function initMap() {
    try {
        console.log('Creating map...');
        // Create map centered at default location (will update when we get user's position)
        map = L.map('map').setView([0, 0], 2);
        
        console.log('Adding tile layer...');
        // Add OpenStreetMap tiles
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap contributors',
            maxZoom: 19
        }).addTo(map);

        console.log('Map initialization complete');
    } catch (error) {
        console.error('Error initializing map:', error);
        updateStatus('Error initializing map: ' + error.message, true);
    }
}

// Initialize location tracking
function initLocationTracking() {
    console.log('Initializing location tracking...');
    
    if (!navigator.geolocation) {
        const errorMsg = 'Geolocation is not supported by your browser';
        console.error(errorMsg);
        updateStatus(errorMsg, true);
        return;
    }

    // Check for geolocation permission
    if (navigator.permissions && navigator.permissions.query) {
        navigator.permissions.query({ name: 'geolocation' })
            .then((permissionStatus) => {
                console.log('Geolocation permission status:', permissionStatus.state);
                if (permissionStatus.state === 'granted') {
                    startLocationTracking();
                } else if (permissionStatus.state === 'prompt') {
                    updateStatus('Please allow location access when prompted', false);
                    // Try to get location anyway to trigger the permission prompt
                    startLocationTracking();
                } else {
                    updateStatus('Location permission denied', true);
                }
            })
            .catch(error => {
                console.error('Error checking geolocation permission:', error);
                // Try to get location anyway
                startLocationTracking();
            });
    } else {
        console.log('Permissions API not supported, trying location directly');
        startLocationTracking();
    }
}

// Start continuous location tracking
function startLocationTracking() {
    if (isTracking) {
        console.log('Already tracking location');
        return;
    }
    
    console.log('Starting location tracking...');
    isTracking = true;
    updateStatus('Getting your location...', false);

    // First try to get a single position fix
    navigator.geolocation.getCurrentPosition(
        (position) => {
            console.log('Initial position obtained:', position);
            handlePositionUpdate(position);
            
            // Then start watching position
            console.log('Starting continuous position watching...');
            navigator.geolocation.watchPosition(
                handlePositionUpdate,
                handlePositionError,
                GPS_OPTIONS
            );
        },
        (error) => {
            console.error('Error getting initial position:', error);
            handlePositionError(error);
            
            // Try watching anyway
            navigator.geolocation.watchPosition(
                handlePositionUpdate,
                handlePositionError,
                GPS_OPTIONS
            );
        },
        GPS_OPTIONS
    );
}

// Handle successful position update
function handlePositionUpdate(position) {
    console.log('Position update received:', position);
    
    const { latitude, longitude, accuracy } = position.coords;
    const latlng = [latitude, longitude];

    // Update accuracy display
    document.getElementById('accuracy-value').textContent = `${accuracy.toFixed(1)}m`;
    document.getElementById('last-update').textContent = new Date().toLocaleTimeString();

    try {
        // Create or update location marker
        if (!currentLocationMarker) {
            console.log('Creating new location marker');
            currentLocationMarker = L.marker(latlng, {
                icon: L.divIcon({
                    className: 'current-location-marker',
                    html: '<div style="background-color: #4285f4; width: 16px; height: 16px; border-radius: 50%; border: 3px solid white; box-shadow: 0 0 3px rgba(0,0,0,0.3);"></div>'
                })
            }).addTo(map);

            // Create accuracy circle
            accuracyCircle = L.circle(latlng, {
                radius: accuracy,
                color: '#4285f4',
                fillColor: '#4285f4',
                fillOpacity: 0.15,
                weight: 1
            }).addTo(map);

            // Set initial view
            map.setView(latlng, 17);
        } else {
            // Update existing marker and circle
            currentLocationMarker.setLatLng(latlng);
            accuracyCircle.setLatLng(latlng);
            accuracyCircle.setRadius(accuracy);
        }

        // Update marker popup
        currentLocationMarker.bindPopup(`
            <strong>Location Details</strong><br>
            Accuracy: ${accuracy.toFixed(1)}m<br>
            Lat: ${latitude.toFixed(6)}<br>
            Lng: ${longitude.toFixed(6)}
        `);

        // Update status based on accuracy
        if (accuracy <= TARGET_ACCURACY) {
            updateStatus(`GPS Lock: ${accuracy.toFixed(1)}m`, false);
        } else if (accuracy <= MAX_ACCEPTABLE_ACCURACY) {
            updateStatus(`GPS Signal: ${accuracy.toFixed(1)}m`, false);
        } else {
            updateStatus(`Poor GPS Accuracy: ${accuracy.toFixed(1)}m`, true);
        }

    } catch (error) {
        console.error('Error updating map with new position:', error);
        updateStatus('Error updating location on map', true);
    }
}

// Handle position errors
function handlePositionError(error) {
    console.error('Position error:', error);
    
    let message;
    switch (error.code) {
        case error.PERMISSION_DENIED:
            message = "Location access denied. Please enable location services in your browser settings.";
            break;
        case error.POSITION_UNAVAILABLE:
            message = "Location information unavailable. Please check your device's GPS settings.";
            break;
        case error.TIMEOUT:
            message = "Location request timed out. Please try again.";
            break;
        default:
            message = "An unknown error occurred while getting location.";
    }
    
    updateStatus(message, true);
    console.error('GPS Error:', error);
}

// Update status display
function updateStatus(message, isError = false) {
    console.log('Status update:', { message, isError });
    
    const display = document.getElementById('display');
    if (!display) {
        console.error('Display element not found');
        return;
    }

    display.textContent = message;
    display.className = 'display-overlay' + (isError ? ' error' : '');
    display.style.display = 'block';

    // Hide after 5 seconds unless it's an error
    if (!isError) {
        setTimeout(() => {
            display.style.display = 'none';
        }, 5000);
    }
}

// Save location to server (implement as needed)
function saveLocation(coords) {
    // Implement your server communication here
    console.log('Location saved:', coords);
}

// Add custom styles
const styles = `
    .custom-map-control-button {
        background-color: #fff;
        border: 0;
        border-radius: 2px;
        box-shadow: 0 1px 4px rgba(0,0,0,0.3);
        margin: 10px;
        padding: 0 0.5em;
        font: 400 18px Roboto, Arial, sans-serif;
        overflow: hidden;
        height: 40px;
        cursor: pointer;
    }
    .custom-map-control-button:hover {
        background: #ebebeb;
    }
`;

const styleSheet = document.createElement('style');
styleSheet.textContent = styles;
document.head.appendChild(styleSheet);


