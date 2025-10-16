const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  mobile: { type: String, required: true, unique: true },
  password: { type: String, required: true }
});

const locationSchema = new mongoose.Schema({
  mobile: { type: String, required: true },
  location: {
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    accuracy: { type: Number },
    timestamp: { type: Date, default: Date.now }
  }
}, { timestamps: true });

// Drop any existing indexes
locationSchema.indexes().forEach(index => {
  locationSchema.index(index.fields, { background: true, unique: false });
});

// Create a compound index for efficient querying without uniqueness constraint
locationSchema.index({ mobile: 1, 'location.timestamp': -1 }, { background: true });

const sessionSchema = new mongoose.Schema({
  sessionId: String,
  mobile: String,
  device: String,
  createdAt: Date,
  expiresAt: Date
});

const User = mongoose.model('User', userSchema);
const Location = mongoose.model('Location', locationSchema);
const Session = mongoose.model('Session', sessionSchema);

module.exports = { User, Location, Session };