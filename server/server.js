//.\ngrok.exe http --domain=pleased-select-heron.ngrok-free.app 3000 --host-header=rewrite
const express = require('express');
const session = require('express-session');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const cors = require('cors');
const { createServer } = require('http');
const { Server } = require('socket.io');
const { User, Location, Session } = require('./models/User');

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: ["http://localhost:5500", "https://pleased-select-heron.ngrok-free.app"],
    credentials: true
  }
});

const PORT = 3000;

mongoose.connect('mongodb://localhost:27017/loginApp', {
  useNewUrlParser: true,
  useUnifiedTopology: true,
});

app.set('trust proxy', 1);

app.use(cors({
  origin: ["http://localhost:5500", "https://pleased-select-heron.ngrok-free.app"],
  credentials: true
}));

app.use(express.json());
app.use(session({
  secret: 'session_secret_key',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: true,
    sameSite: 'none',
    maxAge: 1800000,
    httpOnly: true
  }
}));

// Socket.IO connection handling
io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);

  socket.on('check-session', async () => {
    try {
      const sessionId = socket.handshake.auth.sessionId;
      if (!sessionId) {
        socket.emit('session-status', { valid: false });
        return;
      }

      const session = await Session.findOne({ 
        sessionId: sessionId,
        expiresAt: { $gt: new Date() }
      });

      if (!session) {
        socket.emit('session-status', { valid: false });
        return;
      }

      const now = Date.now();
      const maxAge = session.isRegisteredDevice ? 1800000 : 600000;
      const inactiveTime = now - session.lastActive;

      if (inactiveTime > maxAge) {
        await Session.deleteOne({ sessionId: sessionId });
        socket.emit('session-status', { valid: false });
        return;
      }

      await Session.updateOne(
        { sessionId: sessionId },
        { $set: { lastActive: new Date() }}
      );

      socket.emit('session-status', { valid: true });
    } catch (error) {
      console.error('Session check error:', error);
      socket.emit('session-status', { valid: false });
    }
  });

  socket.on('login', async (data) => {
    try {
      const { mobile, password } = data;
      const user = await User.findOne({ mobile });
      
      if (!user) {
        socket.emit('login-response', { success: false, message: 'User not found' });
        return;
      }

      const valid = await bcrypt.compare(password, user.password);
      if (!valid) {
        socket.emit('login-response', { success: false, message: 'Invalid password' });
        return;
      }

      const sessionId = socket.id;
      const session = new Session({
        sessionId,
        userId: user._id,
        mobile: user.mobile,
        lastActive: new Date(),
        expiresAt: new Date(Date.now() + 1800000)
      });
      await session.save();

      socket.emit('login-response', { 
        success: true, 
        message: 'Login successful',
        sessionId: sessionId
      });
    } catch (error) {
      console.error('Login error:', error);
      socket.emit('login-response', { success: false, message: 'Server error' });
    }
  });

  socket.on('signup', async (data) => {
    try {
      const { mobile, password } = data;
      const existing = await User.findOne({ mobile });
      
      if (existing) {
        socket.emit('signup-response', { success: false, message: 'Mobile already registered' });
        return;
      }

      const hashed = await bcrypt.hash(password, 10);
      const user = new User({ mobile, password: hashed });
      await user.save();

      socket.emit('signup-response', { success: true, message: 'Signup successful' });
    } catch (error) {
      console.error('Signup error:', error);
      socket.emit('signup-response', { success: false, message: 'Server error' });
    }
  });

  socket.on('update-location', async (data) => {
    try {
      const sessionId = socket.handshake.auth.sessionId;
      if (!sessionId) {
        socket.emit('location-update-response', { success: false, message: 'Not authenticated' });
        return;
      }

      const session = await Session.findOne({ sessionId });
      if (!session) {
        socket.emit('location-update-response', { success: false, message: 'Invalid session' });
        return;
      }

      const location = new Location({
        mobile: session.mobile,
        location: {
          latitude: data.latitude,
          longitude: data.longitude,
          accuracy: data.accuracy,
          timestamp: new Date()
        }
      });
      await location.save();

      socket.emit('location-update-response', { success: true });
    } catch (error) {
      console.error('Location update error:', error);
      socket.emit('location-update-response', { success: false, message: 'Server error' });
    }
  });

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

// Keep the HTTP endpoints for compatibility
app.post('/signup', async (req, res) => {
  const { mobile, password } = req.body;
  const existing = await User.findOne({ mobile });
  if (existing) {
    console.log(`Mobile Already registered`);
    return res.status(400).send('Mobile already registered');
  }
  const hashed = await bcrypt.hash(password, 10);
  const user = new User({ mobile, password: hashed });
  await user.save();
  console.log('Signup successful');
  res.send('Signup successful');
});

app.post('/login', async (req, res) => {
  const { mobile, password } = req.body;
  const user = await User.findOne({ mobile });
  if (!user) {
    return res.status(400).send('User not found');
  }
  const valid = await bcrypt.compare(password, user.password);
  if (!valid) {
    return res.status(400).send('Invalid password');
  }
  req.session.userId = user._id;
  req.session.mobile = user.mobile;
  req.session.lastActive = Date.now();
  res.send('Login successful');
});

httpServer.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));

