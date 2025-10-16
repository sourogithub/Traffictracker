// Make socket globally available
let socket;
let sessionCheckInterval;

// Enhanced error logging function
function logError(context, error) {
  const timestamp = new Date().toISOString();
  console.error(`[${timestamp}] ${context}:`, error);
}

// UI Helper Functions
function showMessage(message, isError = false) {
  const msgElement = document.getElementById('msg');
  msgElement.innerText = message;
  msgElement.style.background = isError ? 'rgba(231, 76, 60, 0.2)' : 'rgba(46, 204, 113, 0.2)';
  msgElement.style.color = isError ? '#e74c3c' : '#2ecc71';
}

function setLoading(isLoading) {
  const buttons = document.querySelectorAll('button');
  buttons.forEach(button => {
    button.disabled = isLoading;
    if (isLoading) {
      button.innerHTML = '<i class="fas fa-spinner fa-spin"></i> ' + button.innerText;
    } else {
      button.innerHTML = button.innerHTML.replace('<i class="fas fa-spinner fa-spin"></i> ', '');
    }
  });
  
  const inputs = document.querySelectorAll('input, select');
  inputs.forEach(input => input.disabled = isLoading);
}

// Initialize socket connection
function initializeSocket() {
  socket = io('http://localhost:3000', {
    withCredentials: true
  });

  socket.on('connect', () => {
    console.log('Connected to server');
  });

  socket.on('disconnect', () => {
    console.log('Disconnected from server');
  });

  socket.on('error', (error) => {
    logError('Socket error', error);
    showMessage('Connection error. Please try again.', true);
  });

  socket.on('session-status', (data) => {
    if (data.valid && window.location.pathname.includes('index.html')) {
      window.location.href = 'app.html';
    }
  });
}

async function signup() {
  try {
    const mobile = document.getElementById('mobile').value;
    const password = document.getElementById('password').value;

    if (!mobile || !password) {
      showMessage('Please fill in all fields', true);
      return;
    }

    setLoading(true);
    
    socket.emit('signup', { mobile, password }, (response) => {
      showMessage(response.message, !response.success);
      
      if (response.success) {
        document.getElementById('mobile').value = '';
        document.getElementById('password').value = '';
      }
      setLoading(false);
    });
  } catch (error) {
    logError('Signup failed', error);
    showMessage('Signup failed. Please try again.', true);
    setLoading(false);
  }
}

async function login() {
  try {
    const mobile = document.getElementById('mobile').value;
    const password = document.getElementById('password').value;
    const device = document.getElementById('device').value;

    if (!mobile || !password) {
      showMessage('Please fill in all fields', true);
      return;
    }

    setLoading(true);
    showMessage('Initializing...');

    if (navigator.geolocation) {
      try {
        const getAccuratePosition = () => {
          return new Promise((resolve, reject) => {
            let bestAccuracy = Infinity;
            let bestPosition = null;
            let attempts = 0;
            const maxAttempts = 15;
            const minAccuracy = 5;
            const maxAccuracy = 30;
            const retryDelay = 1000;
            
            const tryGetPosition = () => {
              navigator.geolocation.getCurrentPosition(
                (position) => {
                  const { accuracy } = position.coords;
                  
                  if (accuracy < bestAccuracy) {
                    bestAccuracy = accuracy;
                    bestPosition = position;
                    showMessage(`Improving accuracy: ${accuracy.toFixed(1)}m`);
                  }
                  
                  if (accuracy <= minAccuracy) {
                    resolve(position);
                    return;
                  }
                  
                  attempts++;
                  if (attempts >= maxAttempts) {
                    if (bestPosition && bestPosition.coords.accuracy <= maxAccuracy) {
                      resolve(bestPosition);
                    } else {
                      resolve(bestPosition || position);
                    }
                    return;
                  }
                  
                  setTimeout(tryGetPosition, retryDelay);
                },
                (error) => {
                  if (attempts >= maxAttempts) {
                    resolve(null);
                  } else {
                    attempts++;
                    setTimeout(tryGetPosition, retryDelay);
                  }
                },
                {
                  enableHighAccuracy: true,
                  timeout: 10000,
                  maximumAge: 0
                }
              );
            };
            
            tryGetPosition();
          });
        };

        const position = await getAccuratePosition();
        
        const loginData = {
          mobile, 
          password, 
          device
        };

        if (position) {
          const { latitude, longitude, accuracy } = position.coords;
          Object.assign(loginData, { latitude, longitude, accuracy });
        }
        
        socket.emit('login', loginData, (response) => {
          showMessage(response.message, !response.success);
          
          if (response.success) {
            startSessionChecking();
            
            window.locationWatcher = navigator.geolocation.watchPosition(
              (newPosition) => {
                const { latitude, longitude, accuracy } = newPosition.coords;
                if (accuracy <= 30) {
                  socket.emit('update-location', {
                    latitude,
                    longitude,
                    accuracy,
                    timestamp: new Date().toISOString()
                  });
                }
              },
              (error) => logError('Location watching error', error),
              {
                enableHighAccuracy: true,
                timeout: 10000,
                maximumAge: 0
              }
            );

            window.location.href = 'app.html';
          }
          setLoading(false);
        });
      } catch (error) {
        logError('Login process error', error);
        showMessage('Login failed, please try again', true);
        setLoading(false);
      }
    } else {
      showMessage('GPS not supported', true);
      setLoading(false);
    }
  } catch (error) {
    logError('Login failed', error);
    showMessage('Login failed. Please try again.', true);
    setLoading(false);
  }
}

function startSessionChecking() {
  if (sessionCheckInterval) {
    clearInterval(sessionCheckInterval);
  }
  
  socket.emit('check-session');
  sessionCheckInterval = setInterval(() => {
    socket.emit('check-session');
  }, 30000);
}

// Initialize socket when the page loads
document.addEventListener('DOMContentLoaded', initializeSocket);

// Start session checking when page loads
document.addEventListener('DOMContentLoaded', () => {
  startSessionChecking();
  
  // Add input validation and real-time feedback
  const mobileInput = document.getElementById('mobile');
  mobileInput.addEventListener('input', () => {
    const isValid = /^\d{10}$/.test(mobileInput.value);
    mobileInput.style.borderColor = mobileInput.value ? (isValid ? '#2ecc71' : '#e74c3c') : '';
  });
  
  const passwordInput = document.getElementById('password');
  passwordInput.addEventListener('input', () => {
    const isValid = passwordInput.value.length >= 6;
    passwordInput.style.borderColor = passwordInput.value ? (isValid ? '#2ecc71' : '#e74c3c') : '';
  });
});

// Cleanup on page unload
window.addEventListener('beforeunload', () => {
  if (sessionCheckInterval) {
    clearInterval(sessionCheckInterval);
  }
  if (window.locationWatcher) {
    navigator.geolocation.clearWatch(window.locationWatcher);
  }
});
