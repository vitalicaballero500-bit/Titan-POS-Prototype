const express = require('express');
const router = express.Router();
const Ticket = require('../models/Ticket');
const Booking = require('../models/Booking');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');

const { verifyToken, requireRole } = require('../middleware/authMiddleware');

const logActivity = async (adminId, moduleName, action, details) => {
    try {
        if (!adminId) return;
        const admin = await User.findById(adminId);
        if (!admin) return;
        await AuditLog.create({
            adminId: admin._id,
            adminName: `${admin.firstName} ${admin.lastName}`,
            role: admin.role,
            module: moduleName,
            action: action,
            details: details
        });
    } catch (error) { console.error("❌ Audit Logging Error:", error); }
};

// 1. CREATE A NEW TICKET 
router.post('/', async (req, res) => {
  try {
    const { passengerId, bookingId, type, priority, description, location } = req.body;
    let driverId = null;

    if (bookingId) {
      const booking = await Booking.findById(bookingId);
      if (booking && booking.driverId) { driverId = booking.driverId; }
    }

    const newTicket = new Ticket({ passengerId, driverId, bookingId, type, priority, description, location });
    await newTicket.save();
    res.status(201).json({ message: "Ticket submitted successfully.", ticket: newTicket });
  } catch (error) {
    res.status(500).json({ error: "Failed to submit ticket." });
  }
});

// 2. GET ALL TICKETS 
router.get('/', verifyToken, requireRole('superadmin', 'dispatcher', 'secretary'), async (req, res) => {
  try {
    const tickets = await Ticket.find()
      .populate('passengerId', 'firstName lastName phone')
      .populate('driverId', 'firstName lastName bodyNo plateNo phone')
      .populate('handledBy', 'firstName lastName role') 
      .sort({ createdAt: -1 }); 
      
    res.json(tickets);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch tickets." });
  }
});

// 3. UPDATE TICKET STATUS 
router.put('/:id', verifyToken, requireRole('superadmin', 'dispatcher'), async (req, res) => {
  try {
    const { status, adminId, dispatchUnit } = req.body; 

    const updateData = { status: status };
    if (adminId) { updateData.handledBy = adminId; }

    const ticket = await Ticket.findByIdAndUpdate(req.params.id, updateData, { new: true });
    if (!ticket) return res.status(404).json({ error: "Ticket not found" });

    let logDetails = `Ticket Type: ${ticket.type} | Priority: ${ticket.priority}`;
    if (dispatchUnit) logDetails += ` | Dispatched Unit: ${dispatchUnit}`; 
    await logActivity(adminId, 'reports', `Support Ticket marked as ${status}`, logDetails);

    // === 🚀 PART 1: THE WEBSOCKET DISPATCH PING 🚀 ===
    if (status === 'In Progress' && ticket.bookingId) {
        const io = req.app.get('io'); 
        if (io) {
            io.emit('sos_dispatched', {
                bookingId: ticket.bookingId,
                unitName: dispatchUnit || 'POSO Mobile Patrol'
            });
        }
    }

    // === 🚀 PART 2: THE INBOX RESOLUTION PING 🚀 ===
    if (status === 'Resolved' && ticket.passengerId) {
        await User.findByIdAndUpdate(ticket.passengerId, {
            $push: {
                notifications: {
                    title: "Emergency Resolved",
                    message: `Ticket ID: ${ticket._id.toString().slice(-6)}\nPOSO has officially closed your emergency report. Local authorities have been notified if applicable.`,
                    type: "success"
                }
            }
        });
    }

    res.json(ticket);
  } catch (error) {
    res.status(500).json({ error: "Failed to update ticket." });
  }
});

// === 4. GET PASSENGER NOTIFICATIONS ===
router.get('/notifications/:userId', async (req, res) => {
    try {
        const user = await User.findById(req.params.userId).select('notifications');
        if (!user) return res.status(404).json({ error: "User not found" });
        const sorted = user.notifications.sort((a,b) => b.createdAt - a.createdAt); // Newest first
        res.json(sorted);
    } catch (error) { res.status(500).json({ error: "Failed to fetch notifications" }); }
});

// === 5. MARK NOTIFICATIONS AS READ ===
router.put('/notifications/:userId/read', async (req, res) => {
    try {
        await User.updateOne(
            { _id: req.params.userId },
            { $set: { "notifications.$[].isRead": true } }
        );
        res.json({ success: true });
    } catch (error) { res.status(500).json({ error: "Failed to mark as read" }); }
});

module.exports = router;