// === THE FIX: GLOBAL IPv4 NETWORK OVERRIDE ===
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
const User = require('./models/User'); // === THE FIX: INJECT USER MODEL FOR AUTO-PURGE ===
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

app.use(express.json());

// === THE FIX: OPERATION IRON DOME (DDoS & Brute Force Shields) ===

// 1. Global API Shield (Prevents basic spam and Layer 7 DDoS)
const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 500, // Limit each IP to 500 general requests per window
    message: { error: "Network traffic anomaly detected. Temporary firewall active." }
});
app.use('/api/', globalLimiter);

// 2. Strict Auth Shield (Prevents Brute Force & Nodemailer Exhaustion)
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 10, // Limit each IP to 10 login/reset attempts per window
    message: { error: "SECURITY LOCKDOWN: Too many authentication attempts. Your IP has been temporarily flagged. Please try again in 15 minutes." }
});

// === THE FIX: INTELLIGENT FIREWALL BYPASS ===
// Apply strict shield ONLY to sensitive auth routes, BUT allow the public fare-matrix!
app.use('/api/auth/', (req, res, next) => {
    if (req.path === '/fare-matrix') {
        return next(); // Bypass the 10-request ban! Let them read the public fares.
    }
    return authLimiter(req, res, next); // Shield everything else!
});
app.use('/api/admin/forgot-password', authLimiter);

app.use((req, res, next) => {
  console.log(`📡 REQUEST: [${req.method}] ${req.url}`);
  next();
});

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
app.set('io', io); // <--- THIS IS THE MISSING LINK

// 🛡️ THE FIX: Added rejectedSocketId parameter to prevent the "Phantom Shift"
const bounceToNextDriver = (bookingId, rejectedSocketId = null) => {
    const dispatch = activeDispatches[bookingId];
    if (!dispatch) return;

    const { terminal, data } = dispatch;
    const queue = terminalQueues[terminal];

    if (!queue || queue.length === 0) {
        console.log(`❌ Queue exhausted/empty for ${terminal}. Parking ride.`);
        if (!pendingRides[terminal]) pendingRides[terminal] = [];
        pendingRides[terminal].push(data);
        delete activeDispatches[bookingId].timer; 
        return;
    }

    // 🛡️ THE FIX: Identify exactly who is supposed to be holding the ride
    const targetSocket = rejectedSocketId || dispatch.currentDriverSocket;

    // Only kick them to the back if they are actually STILL at the front of the line
    if (queue[0] && queue[0].socketId === targetSocket) {
        const missedDriver = queue.shift(); 
        queue.push(missedDriver); 
        io.to(terminal).emit('queue_updated', queue); 
        io.to(missedDriver.socketId).emit('missed_booking', { bookingId });
        console.log(`⚠️ Driver ${missedDriver.driverName} missed/rejected. Kicked to back.`);
    }

    // 🛡️ THE FIX: If there is only 1 driver left, AND they are the one who just rejected it... Park it.
    // (If targetSocket disconnected and someone new joined making length 1, it will safely skip this and give it to the new guy!)
    if (queue.length === 1 && queue[0].socketId === targetSocket) {
        console.log(`🛑 Only 1 driver in ${terminal}. Parking ride to prevent infinite spam.`);
        if (!pendingRides[terminal]) pendingRides[terminal] = [];
        pendingRides[terminal].push(data);
        delete activeDispatches[bookingId].timer;
        return;
    }

    const nextDriver = queue[0];
    console.log(`👉 Forwarding to new Driver #1: ${nextDriver.driverName}`);
    
    // 🛡️ THE FIX: Update the dispatch vault with the NEW driver's socket ID
    dispatch.currentDriverSocket = nextDriver.socketId;

    io.to(nextDriver.socketId).emit('receive_booking', data);

    dispatch.timer = setTimeout(() => {
        console.log(`⏰ 15s Timeout! Auto-Bouncing...`);
        bounceToNextDriver(bookingId, nextDriver.socketId);
    }, 15000);
};

io.on('connection', (socket) => {
  console.log(`⚡ Client Connected: ${socket.id}`);
  
  socket.on('join_driver_room', () => socket.join('drivers'));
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

      // === HYDRATION PROTOCOL ===
      if (pendingRides[terminalName] && pendingRides[terminalName].length > 0) {
          const rideData = pendingRides[terminalName].shift(); 
          const bookingId = rideData._id || rideData.bookingId;
          
          if (activeDispatches[bookingId]) {
              console.log(`💧 HYDRATION: Sending parked ride ${bookingId} to ${driverName}`);
              
              // 🛡️ THE FIX: Attach the newly joined driver's socket ID to the reactivated dispatch
              activeDispatches[bookingId].currentDriverSocket = socket.id;
              activeDispatches[bookingId].timer = setTimeout(() => bounceToNextDriver(bookingId, socket.id), 15000);
              io.to(socket.id).emit('receive_booking', rideData);
          }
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

      // 1. Strict Keyword Matching (For Terminal-to-Home trips)
      if (pickupStr.includes('plaza')) assignedTerminal = "Calasiao Plaza TODA";
      else if (pickupStr.includes('bued')) assignedTerminal = "Bued TODA";
      else if (pickupStr.includes('miguel')) assignedTerminal = "San Miguel TODA";
      else if (pickupStr.includes('robinson')) assignedTerminal = "Robinsons TODA";

      // === THE FIX: GLOBAL FLEET ROUTING (For Home-to-Anywhere trips) ===
      // If the passenger books from home (Unassigned), OR their local terminal has 0 drivers online:
      if (assignedTerminal === "Unassigned" || !terminalQueues[assignedTerminal] || terminalQueues[assignedTerminal].length === 0) {
          
          // Scan the matrix to find ANY terminal that currently has active drivers
          const activeTerminals = Object.keys(terminalQueues).filter(t => terminalQueues[t].length > 0 && t !== "Unassigned");
          
          if (activeTerminals.length > 0) {
              // Automatically route the Home Pickup to the first active fleet we find!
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
              currentDriverSocket: driver1.socketId, // 🛡️ THE FIX: Track who has the ride right now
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

  // 🛡️ THE FIX: Ensure manual rejects correctly pass the driver's socket ID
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

  socket.on('join_chat', (data) => socket.join(data.bookingId));
  socket.on('send_message', (data) => io.to(data.bookingId).emit('receive_message', data));
  // === THE FIX: AUTO-PURGE RADAR TRACKING ===
  socket.on('driver_location_update', (data) => {
      socket.driverId = data.driverId; // Bind ID to socket memory
      io.emit('driver_location_update', data);
  });
  
  socket.on('driver_arrived', (data) => io.emit('driver_arrived', data));
  socket.on('trip_completed', (data) => io.emit('trip_completed', data)); 

  socket.on('disconnect', async () => {
    // 1. Clean up Terminal Queues
    for (const terminal in terminalQueues) {
      terminalQueues[terminal] = terminalQueues[terminal].filter(d => {
         if (d.socketId === socket.id) socket.driverId = d.driverId; // Catch ID before deletion
         return d.socketId !== socket.id;
      });
      io.to(terminal).emit('queue_updated', terminalQueues[terminal]);
    }

    // 2. === THE FIX: AUTO-PURGE GHOST DRIVERS ===
    if (socket.driverId) {
        try {
            // Instantly force them offline in MongoDB
            await User.findByIdAndUpdate(socket.driverId, { driverStatus: 'Offline' });
            console.log(`🧹 AUTO-PURGE: Driver ${socket.driverId} socket dropped. Forced Offline.`);
            
            // Broadcast to Admin Map to instantly remove their dot
            io.emit('driver_location_update', { driverId: socket.driverId, status: 'Offline' });
        } catch (error) {
            console.error("Auto-Purge Error:", error);
        }
    }
  });
}); // === THE FIX: THIS MISSING BRACKET CRASHED RENDER ===

// === THE FIX: GLOBAL RADAR PURGE ON STARTUP ===
// Every time Render restarts or crashes, forcefully wipe all ghost drivers offline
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
    await runGlobalPurge(); // Execute the Nuke Protocol
});