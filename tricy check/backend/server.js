// === THE FIX: GLOBAL IPv4 NETWORK OVERRIDE ===
// Forces Node to resolve IPv4 first to prevent local network timeouts
const dns = require('dns');
dns.setDefaultResultOrder('ipv4first');

const express = require('express');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');
const dotenv = require('dotenv');

dotenv.config();
const connectDB = require('./config/db');

const app = express();
const bookingRoutes = require('./routes/bookingRoutes'); 
const authRoutes = require('./routes/authRoutes');
const Booking = require('./models/Booking'); 
const User = require('./models/User');

// === THE FIX: REQUIRE THE SHIELD ===
const rateLimit = require('express-rate-limit');

connectDB();

// Trust proxies if you are deploying on Render, Heroku, or Vercel
app.set('trust proxy', 1);

// === THE FIX: INTELLIGENT REGEX CORS FIREWALL ===
app.use(cors({ 
    origin: function (origin, callback) {
        // 1. Allow mobile apps (Capacitor/Android/iOS) which often have no origin or custom scheme
        if (!origin || origin.startsWith('capacitor://') || origin.startsWith('http://localhost') || origin.startsWith('https://localhost')) {
            return callback(null, true);
        }

        // 2. The Dynamic Rule Engine
        const isLocalhost = /^http:\/\/localhost:\d{4}$/.test(origin);
        const isLocalNetwork = /^http:\/\/192\.168\.\d{1,3}\.\d{1,3}:\d{4}$/.test(origin); // For testing on phone browser
        const isVercel = /\.vercel\.app$/.test(origin); // Allows ALL Vercel preview URLs
        const isOfficialDomain = /^https:\/\/(www\.)?tricycheck\.online$/.test(origin); // Your live Hostinger site

        // 3. The Gatekeeper Decision
        if (isLocalhost || isLocalNetwork || isVercel || isOfficialDomain) {
            return callback(null, true);
        }

        // 4. The Block
        var msg = `The CORS policy for this site does not allow access from the specified Origin: ${origin}`;
        return callback(new Error(msg), false);
    },
    methods: ["GET", "POST", "PUT", "DELETE"],
    credentials: true 
}));

// 1. Payload Size Cap (Prevents Memory Exhaustion / DoS Payload Bombs)
app.disable('x-powered-by');
app.use(express.json({ limit: '10mb' }));

// 2. Enterprise HTTP Security Headers (Anti-Clickjacking, Anti-MIME Sniffing, HSTS)
app.use((req, res, next) => {
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(self), microphone=()');
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
});

// 3. Recursive Zero-Dependency NoSQL Injection Sanitizer (Blocks Kali Linux $gt / $ne / $where Payloads)
const sanitizeNoSQL = (obj) => {
    if (!obj || typeof obj !== 'object') return obj;
    for (const key of Object.keys(obj)) {
        if (key.startsWith('$') || key.includes('.')) {
            console.warn(`🛡️ SECURITY BLOCKED NoSQL Injection Key: ${key}`);
            delete obj[key];
        } else if (typeof obj[key] === 'object') {
            sanitizeNoSQL(obj[key]);
        }
    }
    return obj;
};

app.use((req, res, next) => {
    if (req.body) sanitizeNoSQL(req.body);
    if (req.query) sanitizeNoSQL(req.query);
    if (req.params) sanitizeNoSQL(req.params);
    next();
});

// === THE FIX: OPERATION IRON DOME (DDoS & Brute Force Shields) ===

// 4. Global API Shield (Prevents Layer 7 DDoS while allowing smooth live polling)
const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 1200,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Network traffic anomaly detected. Temporary firewall active." }
});
app.use('/api/', globalLimiter);

// 5. Armed Brute-Force Login Shield (Blocks Kali Linux Hydra / Burp Intruder on Login Routes)
const loginBruteForceLimiter = rateLimit({
    windowMs: 10 * 60 * 1000, // 10 minutes
    max: 15, // Max 15 login attempts per IP in 10 minutes
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "SECURITY LOCKDOWN: Too many failed login attempts. Please wait 10 minutes." }
});

app.use('/api/auth/admin-login', loginBruteForceLimiter);
app.use('/api/auth/login', loginBruteForceLimiter);
app.use('/api/auth/forgot-password', loginBruteForceLimiter);
app.use('/api/admin/forgot-password', loginBruteForceLimiter);

// API Traffic Logger
app.use((req, res, next) => {
  console.log(`📡 REQUEST: [${req.method}] ${req.url}`);
  next();
});

// Route Injections
app.use('/api/bookings', bookingRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/admin', require('./routes/adminRoutes')); 
app.use('/api/tickets', require('./routes/ticketRoutes')); 
app.use('/uploads', express.static('uploads'));
app.use('/api/upload', require('./routes/uploadRoutes'));

// === THE DISPATCH MEMORY VAULTS ===
const terminalQueues = {
  "Calasiao Plaza TODA": [], 
  "Bued TODA": [],
  "San Miguel TODA": [],
  "Robinsons TODA": [],
  "Unassigned": []
};

// === GHOST BOOKING HYDRATION VAULT ===
// Holds rides that were booked while drivers were offline
const pendingRides = {
  "Calasiao Plaza TODA": [], 
  "Bued TODA": [],
  "San Miguel TODA": [],
  "Robinsons TODA": [],
  "Unassigned": []
};

const activeDispatches = {}; 

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });
app.set('io', io); // Bridge for Express routes to emit socket events

// === THE FIX: ROUND-ROBIN DISPATCH ENGINE ===
const bounceToNextDriver = (bookingId, rejectedSocketId = null) => {
    const dispatch = activeDispatches[bookingId];
    if (!dispatch) return;

    const { terminal, data } = dispatch;
    const queue = terminalQueues[terminal];

    // If no one is left to take the ride
    if (!queue || queue.length === 0) {
        console.log(`❌ Queue exhausted/empty for ${terminal}. Parking ride.`);
        if (!pendingRides[terminal]) pendingRides[terminal] = [];
        pendingRides[terminal].push(data);
        delete activeDispatches[bookingId].timer; 
        return;
    }

    const targetSocket = rejectedSocketId || dispatch.currentDriverSocket;

    // Move the rejecting driver to the back of the line
    if (queue[0] && queue[0].socketId === targetSocket) {
        const missedDriver = queue.shift(); 
        queue.push(missedDriver); 
        io.to(terminal).emit('queue_updated', queue); 
        io.to(missedDriver.socketId).emit('missed_booking', { bookingId });
        console.log(`⚠️ Driver ${missedDriver.driverName} missed/rejected. Kicked to back.`);
    }

    // If there's only 1 driver left, park the ride to stop an infinite loop
    if (queue.length === 1 && queue[0].socketId === targetSocket) {
        console.log(`🛑 Only 1 driver in ${terminal}. Parking ride to prevent infinite spam.`);
        if (!pendingRides[terminal]) pendingRides[terminal] = [];
        pendingRides[terminal].push(data);
        delete activeDispatches[bookingId].timer;
        return;
    }

    // Forward to the next driver in line
    const nextDriver = queue[0];
    console.log(`👉 Forwarding to new Driver #1: ${nextDriver.driverName}`);
    
    dispatch.currentDriverSocket = nextDriver.socketId;
    io.to(nextDriver.socketId).emit('receive_booking', data);

    dispatch.timer = setTimeout(() => {
        console.log(`⏰ 15s Timeout! Auto-Bouncing...`);
        bounceToNextDriver(bookingId, nextDriver.socketId);
    }, 15000);
};

// === WEB SOCKET ARCHITECTURE ===
io.on('connection', (socket) => {
  console.log(`⚡ Client Connected: ${socket.id}`);
  
  // === THE FIX: IDENTITY-BOUND RADAR REGISTRATION ===
  socket.on('join_driver_room', (data) => {
      socket.join('drivers');
      // Bind the specific driver ID to this specific socket instantly
      if (data && data.driverId) {
          socket.driverId = data.driverId;
          console.log(`📡 Driver [${data.driverId}] bound to Global Radar (Socket: ${socket.id})`);
      }
  });
  socket.on('leave_driver_room', () => {
      socket.leave('drivers');
      for (const terminal in terminalQueues) {
        terminalQueues[terminal] = terminalQueues[terminal].filter(d => d.socketId !== socket.id);
        io.to(terminal).emit('queue_updated', terminalQueues[terminal]);
      }
  });

  socket.on('join_terminal', (data) => {
      const { terminalName, driverId, driverName } = data;
      if (!terminalQueues[terminalName]) terminalQueues[terminalName] = [];
      
      const isAlreadyInQueue = terminalQueues[terminalName].some(d => d.driverId === driverId);
      if (!isAlreadyInQueue) {
          terminalQueues[terminalName].push({ driverId, driverName, socketId: socket.id });
          socket.join(terminalName); 
      }
      io.to(terminalName).emit('queue_updated', terminalQueues[terminalName]);

      // === HYDRATION PROTOCOL (Stage 1) ===
      if (pendingRides[terminalName] && pendingRides[terminalName].length > 0) {
          const rideData = pendingRides[terminalName].shift(); 
          const bookingId = rideData._id || rideData.bookingId;
          
          if (activeDispatches[bookingId]) {
              console.log(`💧 HYDRATION: Sending parked ride ${bookingId} to ${driverName}`);
              activeDispatches[bookingId].currentDriverSocket = socket.id;
              activeDispatches[bookingId].timer = setTimeout(() => bounceToNextDriver(bookingId, socket.id), 15000);
              io.to(socket.id).emit('receive_booking', rideData);
          }
      }
  });

  // === THE FIX BUG 1 v3.0: Global Hydration ===
  // Drivers are in "Free Roam" mode. We must merge ALL parked rides 
  // from ALL terminal vaults and send them to the driver.
  socket.on('request_missed_bookings', () => {
      let allPendingRides = [];

      // Loop through every single terminal vault and extract parked rides
      for (const terminal in pendingRides) {
          if (pendingRides[terminal] && pendingRides[terminal].length > 0) {
              allPendingRides.push(...pendingRides[terminal]);
          }
      }

      // If we found ANY rides across the entire network, send them to the driver
      if (allPendingRides.length > 0) {
          console.log(`📡 RECOVERY: Sending ${allPendingRides.length} global missed rides to ${socket.id}`);
          socket.emit('sync_missed_bookings', allPendingRides);
      }
  });

  socket.on('leave_terminal', (data) => {
      const { terminalName, driverId } = data;
      if (terminalQueues[terminalName]) {
          terminalQueues[terminalName] = terminalQueues[terminalName].filter(d => d.driverId !== driverId);
          socket.leave(terminalName);
          io.to(terminalName).emit('queue_updated', terminalQueues[terminalName]);
      }
  });

  socket.on('new_booking', (data) => {
      const pickupStr = String(data.pickupLocation).toLowerCase();
      let assignedTerminal = "Unassigned";

      if (pickupStr.includes('plaza')) assignedTerminal = "Calasiao Plaza TODA";
      else if (pickupStr.includes('bued')) assignedTerminal = "Bued TODA";
      else if (pickupStr.includes('miguel')) assignedTerminal = "San Miguel TODA";
      else if (pickupStr.includes('robinson')) assignedTerminal = "Robinsons TODA";

      // GLOBAL FLEET ROUTING
      if (assignedTerminal === "Unassigned" || !terminalQueues[assignedTerminal] || terminalQueues[assignedTerminal].length === 0) {
          const activeTerminals = Object.keys(terminalQueues).filter(t => terminalQueues[t].length > 0 && t !== "Unassigned");
          if (activeTerminals.length > 0) {
              assignedTerminal = activeTerminals[0];
              console.log(`🌍 Home Pickup detected! Rerouting dispatch to active fleet: ${assignedTerminal}`);
          }
      }

      const bookingId = data._id || data.bookingId;

      const executeGlobalTimeout = async () => {
          console.log(`⏳ 60s GLOBAL TIMEOUT! No one accepted Booking ${bookingId}.`);
          io.to('drivers').emit('passenger_cancelled', { bookingId }); 
          io.emit('booking_timeout', { bookingId }); 
          try { await Booking.findByIdAndDelete(bookingId); } catch(e) {}
          
          if (pendingRides[assignedTerminal]) {
              pendingRides[assignedTerminal] = pendingRides[assignedTerminal].filter(r => (r._id || r.bookingId) !== bookingId);
          }
          delete activeDispatches[bookingId];
      };

      if (terminalQueues[assignedTerminal] && terminalQueues[assignedTerminal].length > 0) {
          const queue = terminalQueues[assignedTerminal];
          const driver1 = queue[0];
          console.log(`🎯 DISPATCH: Routing directly to ${assignedTerminal} Driver #1: ${driver1.driverName}`);
          
          activeDispatches[bookingId] = {
              terminal: assignedTerminal,
              data: data,
              currentDriverSocket: driver1.socketId, 
              timer: setTimeout(() => bounceToNextDriver(bookingId, driver1.socketId), 15000), 
              globalTimer: setTimeout(executeGlobalTimeout, 60000) 
          };
          io.to(driver1.socketId).emit('receive_booking', data);

      } else {
          console.log(`📡 Queue empty for ${assignedTerminal}. Parking ride in Hydration Vault.`);
          if (!pendingRides[assignedTerminal]) pendingRides[assignedTerminal] = [];
          pendingRides[assignedTerminal].push(data);
          
          activeDispatches[bookingId] = {
              terminal: assignedTerminal,
              data: data,
              globalTimer: setTimeout(executeGlobalTimeout, 60000) 
          };
      }
  });

  socket.on('driver_rejected', (data) => {
      const dispatch = activeDispatches[data.bookingId];
      if (dispatch) {
          clearTimeout(dispatch.timer); 
          bounceToNextDriver(data.bookingId, socket.id); 
      }
  });

  socket.on('accept_booking', (data) => {
      const dispatch = activeDispatches[data.bookingId];
      if (dispatch) {
          clearTimeout(dispatch.timer);
          clearTimeout(dispatch.globalTimer); 
          delete activeDispatches[data.bookingId];
      }
      io.emit('ride_accepted', data);
  });

  socket.on('passenger_cancelled', (data) => {
      const dispatch = activeDispatches[data.bookingId];
      if (dispatch) {
          clearTimeout(dispatch.timer);
          clearTimeout(dispatch.globalTimer); 
          
          const terminal = dispatch.terminal;
          if (pendingRides[terminal]) {
              pendingRides[terminal] = pendingRides[terminal].filter(r => (r._id || r.bookingId) !== data.bookingId);
          }
          delete activeDispatches[data.bookingId];
      }
      io.to('drivers').emit('passenger_cancelled', data);
  });

// === BLEEDING-EDGE RIDE PRESENCE & CHAT PERSISTENCE VAULT ===
  if (!global.rideChatVault) global.rideChatVault = {};

  socket.on('join_chat', (data) => {
      if (!data || !data.bookingId) return;
      const bId = String(data.bookingId);
      socket.join(bId);
      socket.activeBookingId = bId;
      if (data.role) socket.bookingRole = data.role;

      // 1. Hydrate existing chat messages if app was closed/reopened
      if (global.rideChatVault[bId] && global.rideChatVault[bId].length > 0) {
          socket.emit('chat_history', global.rideChatVault[bId]);
      }

      // 2. Notify the other party (Driver or Passenger) that this device is ONLINE
      if (data.role) {
          socket.to(bId).emit('participant_presence', {
              bookingId: bId,
              role: data.role,
              status: 'online',
              timestamp: Date.now()
          });
      }
  });

  socket.on('ride_heartbeat', (data) => {
      if (!data || !data.bookingId) return;
      const bId = String(data.bookingId);
      socket.activeBookingId = bId;
      if (data.role) socket.bookingRole = data.role;
      socket.to(bId).emit('participant_presence', {
          bookingId: bId,
          role: data.role,
          status: 'online',
          timestamp: Date.now()
      });
  });

  socket.on('send_message', (data) => {
      if (!data || !data.bookingId) return;
      const bId = String(data.bookingId);
      if (!global.rideChatVault[bId]) global.rideChatVault[bId] = [];
      global.rideChatVault[bId].push(data);
      io.to(bId).emit('receive_message', data);
  });
  
  socket.on('driver_location_update', (data) => {
      socket.driverId = data.driverId; 
      io.emit('driver_location_update', data);
  });
  
  socket.on('driver_arrived', (data) => io.emit('driver_arrived', data));
  socket.on('ride_in_transit', (data) => io.emit('ride_in_transit', data));
  socket.on('trip_completed', (data) => {
      if (data?.bookingId && global.rideChatVault?.[data.bookingId]) {
          delete global.rideChatVault[data.bookingId];
      }
      io.emit('trip_completed', data);
  }); 

  // === THE FIX: THE GHOST SOCKET PURGE & PASSENGER/DRIVER SIGNAL DROP ALERT ===
  socket.on('disconnect', async () => {
    console.log(`❌ Device ${socket.id} disconnected`);

    // Alert the active ride partner if Passenger or Driver lost Wi-Fi / closed app
    if (socket.activeBookingId && socket.bookingRole) {
        io.to(socket.activeBookingId).emit('participant_presence', {
            bookingId: socket.activeBookingId,
            role: socket.bookingRole,
            status: 'offline',
            timestamp: Date.now()
        });
    }
    
    // 1. Clean terminal queues
    for (const terminal in terminalQueues) {
      terminalQueues[terminal] = terminalQueues[terminal].filter(d => {
         if (d.socketId === socket.id) socket.driverId = d.driverId; 
         return d.socketId !== socket.id;
      });
      io.to(terminal).emit('queue_updated', terminalQueues[terminal]);
    }

    // 2. The Delayed Overwrite Shield
    if (socket.driverId) {
        try {
            // Fetch all currently active sockets in the global 'drivers' room
            const activeSockets = await io.in('drivers').fetchSockets();
            
            // Check if this specific driver has already reconnected with a NEW socket ID
            const isAliveElsewhere = activeSockets.some(s => s.driverId === socket.driverId && s.id !== socket.id);

            if (!isAliveElsewhere) {
                // True Disconnect: The driver is completely gone. 
                console.log(`🔌 True Drop: Driver ${socket.driverId} is roaming in Background Mode.`);
                io.emit('driver_location_update', { driverId: socket.driverId, status: 'Background' });
            } else {
                // Ghost Disconnect: The old socket timed out, but their new socket is already alive!
                console.log(`👻 Ghost Purged: Ignored delayed drop for Driver ${socket.driverId} (Already reconnected).`);
            }
        } catch (error) {
            console.error("Socket Fetch Error during disconnect:", error);
        }
    }
  });
}); // <--- Ensures the main io.on('connection') block is properly closed

// === THE FIX: GLOBAL RADAR PURGE ON STARTUP ===
const runGlobalPurge = async () => {
    try {
        const result = await User.updateMany(
            { role: 'driver', driverStatus: 'Active' }, 
            { $set: { driverStatus: 'Offline' } }
        );
        console.log(`🧹 GLOBAL PURGE COMPLETE: Eradicated ${result.modifiedCount} ghost drivers from the matrix.`);
    } catch (error) {
        console.error("Global Purge Error:", error);
    }
};

const PORT = process.env.PORT || 5000;
server.listen(PORT, '0.0.0.0', async () => {
    console.log(`🚀 Server running on port ${PORT}`);
    await runGlobalPurge(); 
});