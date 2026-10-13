const express = require('express');
const router = express.Router();
const Ticket = require('../models/Ticket');
const Booking = require('../models/Booking');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const axios = require('axios'); // <-- INJECTED HTTP CLIENT FOR BYPASS

// === THE FIX: ENTERPRISE TICKET AUTOMAILER ENGINE ===
const transporter = {
    sendMail: async (mailOptions) => {
        const resendApiKey = process.env.RESEND_API_KEY;
        if (!resendApiKey) return console.log("Missing RESEND_API_KEY, skipping ticket dispatch email.");

        try {
            await axios.post('https://api.resend.com/emails', {
                from: "POSO Command Center <no-reply@tricycheck.online>",
                to: [mailOptions.to],
                subject: mailOptions.subject,
                html: mailOptions.html
            }, {
                headers: { 'Authorization': `Bearer ${resendApiKey}`, 'Content-Type': 'application/json' }
            });
            console.log(`✅ TICKET AUTOMAILER: Official Notice sent to ${mailOptions.to}`);
        } catch (error) {
            console.error("🚨 AUTOMAILER ERROR:", error.response?.data || error.message);
        }
    }
};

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

// === THE FIX: ROLE-AGNOSTIC TICKET CONTROLLER ===
router.post('/', async (req, res) => {
  try {
    // We now explicitly accept driverId from the frontend payload
    const { passengerId, driverId, bookingId, type, priority, description, location } = req.body;
    let linkedDriverId = driverId || null;

    // If a passenger reports a specific booking, auto-link the driver to the ticket
    if (bookingId && !linkedDriverId) {
      const booking = await Booking.findById(bookingId);
      if (booking && booking.driverId) { linkedDriverId = booking.driverId; }
    }

    // Security Check: At least ONE ID must exist
    if (!passengerId && !linkedDriverId) {
        return res.status(400).json({ error: "A Passenger ID or Driver ID is required to submit a report." });
    }

    const newTicket = new Ticket({ 
        passengerId, 
        driverId: linkedDriverId, 
        bookingId, 
        type, 
        priority, 
        description, 
        location // This saves the F1 GPS snapshot we added to the frontend!
    });
    
    await newTicket.save();
    res.status(201).json({ message: "Ticket submitted successfully.", ticket: newTicket });
  } catch (error) {
    console.error("🚨 Ticket Creation Error:", error);
    // Unmask Mongoose validation errors so they show up in your terminal logs
    if (error.name === 'ValidationError') {
        return res.status(400).json({ error: error.message });
    }
    res.status(500).json({ error: "Failed to submit ticket." });
  }
});

// 2. GET ALL TICKETS 
router.get('/', verifyToken, requireRole('superadmin', 'dispatcher', 'secretary'), async (req, res) => {
  try {
    const tickets = await Ticket.find()
      .populate('passengerId', 'firstName lastName phone email') // <-- ADDED EMAIL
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
    if (adminId) updateData.handledBy = adminId;
    if (dispatchUnit !== undefined) updateData.dispatchUnit = dispatchUnit;

    // === THE FIX: Populate passenger data to acquire their email for the auto-mailer ===
    const ticket = await Ticket.findByIdAndUpdate(req.params.id, updateData, { new: true }).populate('passengerId', 'firstName lastName email');

    if (!ticket) return res.status(404).json({ error: "Ticket not found" });

    // === THE UPGRADED FEATURE: OMNI-STATE PASSENGER ASSURANCE ENGINE ===
    let notifTitle = "";
    let notifMessage = "";
    let notifType = "info";
    let emailSubject = "";
    let emailHeadline = "";
    let emailBody = "";

    if (status === 'In Progress') {
        notifTitle = "Investigation Started";
        notifMessage = `Ticket ID: ${ticket._id.toString().slice(-6)}\nPOSO has received your report and is currently investigating the situation.`;
        notifType = "info"; // Blue in UI
        emailSubject = "Official Notice: Investigation Started";
        emailHeadline = `Investigation Started: ${ticket.type}`;
        emailBody = "The Calasiao Public Order and Safety Office has reviewed your report and initiated an official investigation into the matter.";
    } else if (status === 'Resolved') {
        notifTitle = "Emergency Resolved";
        notifMessage = `Ticket ID: ${ticket._id.toString().slice(-6)}\nPOSO has officially closed your emergency report. Local authorities have been notified if applicable.`;
        notifType = "success"; // Green in UI
        emailSubject = "Official Notice: POSO Support Ticket Resolved";
        emailHeadline = `Case Resolved: ${ticket.type}`;
        emailBody = "Your recent emergency report or support ticket has been investigated and officially marked as <strong>RESOLVED</strong> by the Calasiao Public Order and Safety Office.";
    } else if (status === 'Dismissed') {
        notifTitle = "Ticket Dismissed";
        notifMessage = `Ticket ID: ${ticket._id.toString().slice(-6)}\nYour ticket has been reviewed and dismissed by the administration.`;
        notifType = "warning"; // Red in UI
        emailSubject = "Official Notice: POSO Support Ticket Dismissed";
        emailHeadline = `Case Dismissed: ${ticket.type}`;
        emailBody = "Your recent report has been reviewed by our administration and officially <strong>DISMISSED</strong>. If you believe this is an error, please visit the POSO LGU office.";
    }

    // Fire the Dual-Transmission Engine only if the status triggers an alert
    if (['In Progress', 'Resolved', 'Dismissed'].includes(status)) {
        
        // 1. Email Transmission (If passenger has an email on file)
        if (ticket.passengerId && ticket.passengerId.email) {
            await transporter.sendMail({
                to: ticket.passengerId.email,
                subject: emailSubject,
                html: `
                  <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 15px rgba(0,0,0,0.1); border: 1px solid #e2e8f0;">
                      <div style="background-color: #064e3b; padding: 30px 20px; text-align: center; border-bottom: 4px solid #fbbf24;">
                          <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 900; letter-spacing: 1px;">POSO COMMAND CENTER</h1>
                          <p style="color: #34d399; margin: 5px 0 0 0; font-size: 12px; text-transform: uppercase; letter-spacing: 2px;">Calasiao Local Government Unit</p>
                      </div>
                      <div style="padding: 40px 30px; background-color: #f8fafc;">
                          <h2 style="color: #0f172a; font-size: 20px; margin-top: 0;">${emailHeadline}</h2>
                          <p style="color: #475569; font-size: 15px; line-height: 1.6;">Dear <b>${ticket.passengerId.firstName}</b>,</p>
                          <p style="color: #475569; font-size: 15px; line-height: 1.6;">${emailBody}</p>
                          
                          ${ticket.dispatchUnit && status !== 'Dismissed' ? `
                          <div style="background-color: #ecfdf5; border-left: 4px solid #10b981; padding: 15px; margin: 25px 0;">
                              <p style="color: #065f46; margin: 0; font-size: 14px; font-weight: bold;">Responding Unit: <span style="font-family: monospace;">${ticket.dispatchUnit}</span></p>
                          </div>` : ''}
                          
                          <p style="color: #475569; font-size: 14px; line-height: 1.6; margin-bottom: 30px;">Thank you for helping us maintain a safe transportation environment in our municipality.</p>
                      </div>
                      <div style="background-color: #1e293b; padding: 20px; text-align: center;">
                          <p style="color: #475569; font-size: 10px; margin: 0; text-transform: uppercase;">© ${new Date().getFullYear()} Municipality of Calasiao • Automated Dispatch System</p>
                      </div>
                  </div>
                `
            });
        }

        // 2. In-App Notification Transmission
        if (ticket.passengerId) {
            await User.findByIdAndUpdate(ticket.passengerId._id, {
                $push: {
                    notifications: {
                        title: notifTitle,
                        message: notifMessage,
                        type: notifType
                    }
                }
            });
        }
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