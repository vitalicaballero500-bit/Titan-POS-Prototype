const express = require('express');
const router = express.Router();
const Ticket = require('../models/Ticket');
const Booking = require('../models/Booking');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const axios = require('axios');
const { upload } = require('../config/cloudinary');

// === ENTERPRISE TICKET AUTOMAILER ENGINE ===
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

// 1. CREATE TICKET (WITH AUTO-DRIVER LINKING & DUE-PROCESS NOTICE)
router.post('/', async (req, res) => {
  try {
    const { passengerId, driverId, bookingId, type, priority, description, location } = req.body;
    let linkedDriverId = driverId || null;
    let finalBookingId = bookingId || null;
    let linkedBooking = null;

    if (finalBookingId) {
      linkedBooking = await Booking.findById(finalBookingId);
      if (linkedBooking && linkedBooking.driverId && !linkedDriverId) {
        linkedDriverId = linkedBooking.driverId;
      }
    } else if (passengerId && !linkedDriverId && type !== 'App Bug' && type !== 'General Inquiry') {
      linkedBooking = await Booking.findOne({ 
        passengerId, 
        driverId: { $ne: null } 
      }).sort({ createdAt: -1 });

      if (linkedBooking) {
        finalBookingId = linkedBooking._id;
        linkedDriverId = linkedBooking.driverId;
      }
    }

    if (!passengerId && !linkedDriverId) {
      return res.status(400).json({ error: "A Passenger ID or Driver ID is required to submit a report." });
    }

    const isDriverComplainant = Boolean(driverId && !passengerId);
    const creatorId = isDriverComplainant ? driverId : passengerId;
    const creatorUser = await User.findById(creatorId);

    const newTicket = new Ticket({ 
      passengerId: passengerId || undefined, 
      driverId: linkedDriverId || undefined, 
      bookingId: finalBookingId || undefined, 
      type, 
      priority: priority || 'Normal', 
      description, 
      location,
      messages: [{
        senderId: creatorId,
        senderRole: isDriverComplainant ? 'driver' : 'passenger',
        senderName: creatorUser ? `${creatorUser.firstName} ${creatorUser.lastName}` : (isDriverComplainant ? 'Driver' : 'Passenger'),
        targetChannel: isDriverComplainant ? 'driver' : 'passenger',
        message: description,
        createdAt: new Date()
      }]
    });
    
    await newTicket.save();

    const io = req.app.get('io');

    if (creatorUser) {
      creatorUser.notifications.push({
        title: `Ticket Logged: ${type} (#${newTicket._id.toString().slice(-6)})`,
        message: `Your report ("${description}") has been received by the POSO Command Switchboard. Tap below to view updates or send additional details to POSO.`,
        type: "info",
        ticketId: newTicket._id,
        targetChannel: isDriverComplainant ? 'driver' : 'passenger'
      });
      await creatorUser.save();
      if (io) {
        io.emit(isDriverComplainant ? 'driver_notification' : 'passenger_notification', { userId: creatorUser._id.toString() });
      }
    }

    if (passengerId && linkedDriverId) {
      const driver = await User.findById(linkedDriverId);
      if (driver) {
        const routeText = linkedBooking 
          ? `Route: ${linkedBooking.pickupLocation} ➔ ${linkedBooking.dropoffLocation} (Fare: ₱${linkedBooking.fare})`
          : 'Recent commuter trip telemetry attached to file.';

        driver.notifications.push({
          title: `POSO Incident Inquiry: ${type}`,
          message: `A commuter report was logged regarding your trip.\n\n${routeText}\n\nComplainant identity is redacted under POSO privacy protocols. Tap below to inspect the inquiry and submit your official statement to POSO.`,
          type: "warning",
          ticketId: newTicket._id,
          targetChannel: 'driver'
        });
        await driver.save();

        if (io) {
          io.emit('driver_notification', { userId: driver._id.toString() });
        }
      }
    }

    if (io) {
      io.emit('ticket_updated', { ticketId: newTicket._id });
    }

    res.status(201).json({ message: "Ticket submitted successfully.", ticket: newTicket });
  } catch (error) {
    console.error("🚨 Ticket Creation Error:", error);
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
      .populate('passengerId', 'firstName lastName phone email')
      .populate('driverId', 'firstName lastName bodyNo plateNo phone email')
      .populate('bookingId', 'pickupLocation dropoffLocation fare passengerCount createdAt')
      .populate('handledBy', 'firstName lastName role') 
      .sort({ createdAt: -1 }); 
      
    res.json(tickets);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch tickets." });
  }
});

// 2.5. GET SINGLE TICKET BY ID
router.get('/:id', async (req, res) => {
  try {
    const ticket = await Ticket.findById(req.params.id)
      .populate('passengerId', 'firstName lastName phone email')
      .populate('driverId', 'firstName lastName bodyNo plateNo phone email')
      .populate('bookingId', 'pickupLocation dropoffLocation fare passengerCount createdAt');
      
    if (!ticket) return res.status(404).json({ error: "Ticket not found." });
    res.json(ticket);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch ticket." });
  }
});

// 2.55. LINK DRIVER BY BODY NO. TO AN UNLINKED TICKET
router.put('/:id/link-driver', verifyToken, requireRole('superadmin', 'dispatcher', 'secretary'), async (req, res) => {
  try {
    const { bodyNo } = req.body;
    if (!bodyNo || !bodyNo.trim()) {
      return res.status(400).json({ error: "Please enter a valid Tricycle Body Number." });
    }

    const driver = await User.findOne({ 
      role: 'driver', 
      bodyNo: { $regex: new RegExp(`^${bodyNo.trim()}$`, 'i') } 
    });

    if (!driver) {
      return res.status(404).json({ error: `No registered driver found with Body No. "${bodyNo.trim()}".` });
    }

    const ticket = await Ticket.findById(req.params.id);
    if (!ticket) return res.status(404).json({ error: "Ticket not found." });

    ticket.driverId = driver._id;
    await ticket.save();

    driver.notifications.push({
      title: `POSO Incident Inquiry: ${ticket.type}`,
      message: `POSO has linked your unit (Body #${driver.bodyNo}) to Ticket #${ticket._id.toString().slice(-6)} regarding "${ticket.type}". Tap below to open the POSO Messenger and submit your statement.`,
      type: "warning",
      ticketId: ticket._id,
      targetChannel: 'driver'
    });
    await driver.save();

    const io = req.app.get('io');
    if (io) {
      io.emit('driver_notification', { userId: driver._id.toString() });
      io.emit('ticket_updated', { ticketId: ticket._id });
    }

    const populated = await Ticket.findById(ticket._id)
      .populate('passengerId', 'firstName lastName phone email')
      .populate('driverId', 'firstName lastName bodyNo plateNo phone email')
      .populate('bookingId', 'pickupLocation dropoffLocation fare passengerCount createdAt');

    res.json({ message: `Driver ${driver.firstName} ${driver.lastName} (Body #${driver.bodyNo}) linked and notified.`, ticket: populated });
  } catch (error) {
    console.error("Link Driver Error:", error);
    res.status(500).json({ error: "Failed to link driver to ticket." });
  }
});

// 2.6. MEDIATED MESSENGER REPLY ENDPOINT (WITH OPTIONAL PHOTO ATTACHMENT)
router.post('/:id/reply', upload.single('image'), async (req, res) => {
  try {
    const { senderId, senderRole, senderName, targetChannel, message, driverExplanation } = req.body;
    const uploadedImageUrl = req.file ? req.file.path : (req.body.attachmentUrl || "");
    const rawText = (message || driverExplanation || "").trim();
    
    if (!rawText && !uploadedImageUrl) {
      return res.status(400).json({ error: "Please enter a message or attach a photo." });
    }

    const ticket = await Ticket.findById(req.params.id)
      .populate('passengerId', 'firstName lastName phone email')
      .populate('driverId', 'firstName lastName bodyNo plateNo phone email')
      .populate('bookingId', 'pickupLocation dropoffLocation fare passengerCount createdAt');

    if (!ticket) return res.status(404).json({ error: "Ticket not found." });

    if (ticket.status === 'Resolved' || ticket.status === 'Dismissed') {
      return res.status(400).json({ error: `This ticket has already been marked as ${ticket.status} by POSO.` });
    }

    const isAdminSender = ['admin', 'superadmin', 'dispatcher', 'secretary'].includes(senderRole);
    const resolvedChannel = targetChannel || (senderRole === 'driver' ? 'driver' : 'passenger');

    if (isAdminSender && resolvedChannel === 'driver' && !ticket.driverId) {
      return res.status(400).json({ error: "No driver is linked to this ticket yet. Please link a Driver Body No. above before messaging the driver." });
    }
    if (isAdminSender && resolvedChannel === 'passenger' && !ticket.passengerId) {
      return res.status(400).json({ error: "No passenger is linked to this ticket." });
    }

    const finalMessageText = rawText || "📷 Attached a photo";

    if (driverExplanation || senderRole === 'driver') {
      ticket.driverExplanation = finalMessageText;
      ticket.driverExplanationSubmittedAt = new Date();
    }

    if (isAdminSender && ticket.status === 'Open') {
      ticket.status = 'In Progress';
    }

    const newMsg = {
      senderId: senderId || undefined,
      senderRole: senderRole || 'dispatcher',
      senderName: senderName || (isAdminSender ? 'POSO Officer' : 'User'),
      targetChannel: resolvedChannel,
      message: finalMessageText,
      attachmentUrl: uploadedImageUrl,
      createdAt: new Date()
    };
    ticket.messages.push(newMsg);
    await ticket.save();

    const io = req.app.get('io');

    if (isAdminSender) {
      const recipientId = resolvedChannel === 'driver' ? ticket.driverId?._id : ticket.passengerId?._id;
      if (recipientId) {
        await User.findByIdAndUpdate(recipientId, {
          $push: {
            notifications: {
              title: `POSO Message: ${ticket.type} (#${ticket._id.toString().slice(-6)})`,
              message: `POSO Officer: "${newMsg.message}"\n\nTap below to view conversation & reply.`,
              type: "info",
              ticketId: ticket._id,
              targetChannel: resolvedChannel
            }
          }
        });
        if (io) {
          io.emit(resolvedChannel === 'driver' ? 'driver_notification' : 'passenger_notification', { userId: recipientId.toString() });
        }
      }
    }

    if (io) {
      io.emit('ticket_updated', { ticketId: ticket._id.toString() });
      io.emit('ticket_message', { ticketId: ticket._id.toString(), message: newMsg });
    }

    res.status(201).json({ message: "Reply logged successfully.", ticket });
  } catch (error) {
    console.error("Reply Error:", error);
    res.status(500).json({ error: "Failed to dispatch reply." });
  }
});

// 3. UPDATE TICKET STATUS 
router.put('/:id', verifyToken, requireRole('superadmin', 'dispatcher', 'secretary'), async (req, res) => {
  try {
    const { status, adminId, dispatchUnit } = req.body; 

    const updateData = { status: status };
    if (adminId) updateData.handledBy = adminId;
    if (dispatchUnit !== undefined) updateData.dispatchUnit = dispatchUnit;

    const ticket = await Ticket.findByIdAndUpdate(req.params.id, updateData, { new: true })
      .populate('passengerId', 'firstName lastName email')
      .populate('driverId', 'firstName lastName bodyNo email');

    if (!ticket) return res.status(404).json({ error: "Ticket not found" });

    let notifTitle = "";
    let notifMessage = "";
    let notifType = "info";
    let emailSubject = "";
    let emailHeadline = "";
    let emailBody = "";

    if (status === 'In Progress') {
        notifTitle = `Ticket Under Review (#${ticket._id.toString().slice(-6)})`;
        notifMessage = `POSO is currently reviewing your report regarding "${ticket.type}". Tap below to view messages or reply to the POSO Desk.`;
        notifType = "info";
        emailSubject = "Official Notice: Support Ticket Under Review";
        emailHeadline = `Ticket Under Review: ${ticket.type}`;
        emailBody = "The Calasiao Public Order and Safety Office is reviewing your submitted report. You may check your TricyCheck In-App Inbox to communicate with our desk officer.";
    } else if (status === 'Resolved') {
        notifTitle = `Ticket Resolved (#${ticket._id.toString().slice(-6)})`;
        notifMessage = `POSO has officially resolved and closed Case #${ticket._id.toString().slice(-6)} (${ticket.type}). Thank you for your cooperation.`;
        notifType = "success";
        emailSubject = "Official Notice: POSO Support Ticket Resolved";
        emailHeadline = `Case Resolved: ${ticket.type}`;
        emailBody = "Your support ticket has been reviewed and officially marked as <strong>RESOLVED</strong> by the Calasiao Public Order and Safety Office.";
    } else if (status === 'Dismissed') {
        notifTitle = `Ticket Closed / Dismissed (#${ticket._id.toString().slice(-6)})`;
        notifMessage = `Case #${ticket._id.toString().slice(-6)} (${ticket.type}) has been reviewed and closed by POSO administration.`;
        notifType = "warning";
        emailSubject = "Official Notice: POSO Support Ticket Closed";
        emailHeadline = `Case Closed: ${ticket.type}`;
        emailBody = "Your recent report has been reviewed by our administration and officially closed.";
    }

    const io = req.app.get('io');

    if (['In Progress', 'Resolved', 'Dismissed'].includes(status)) {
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
                          <p style="color: #475569; font-size: 14px; line-height: 1.6; margin-bottom: 30px;">Thank you for helping us maintain a safe transportation environment in our municipality.</p>
                      </div>
                      <div style="background-color: #1e293b; padding: 20px; text-align: center;">
                          <p style="color: #475569; font-size: 10px; margin: 0; text-transform: uppercase;">© ${new Date().getFullYear()} Municipality of Calasiao • Automated Dispatch System</p>
                      </div>
                  </div>
                `
            });
        }

        if (ticket.passengerId) {
            await User.findByIdAndUpdate(ticket.passengerId._id, {
                $push: {
                    notifications: {
                        title: notifTitle,
                        message: notifMessage,
                        type: notifType,
                        ticketId: ticket._id,
                        targetChannel: 'passenger'
                    }
                }
            });
            if (io) io.emit('passenger_notification', { userId: ticket.passengerId._id.toString() });
        }

        if (ticket.driverId) {
            await User.findByIdAndUpdate(ticket.driverId._id, {
                $push: {
                    notifications: {
                        title: notifTitle,
                        message: notifMessage,
                        type: notifType,
                        ticketId: ticket._id,
                        targetChannel: 'driver'
                    }
                }
            });
            if (io) io.emit('driver_notification', { userId: ticket.driverId._id.toString() });
        }
    }

    if (io) io.emit('ticket_updated', { ticketId: ticket._id.toString() });

    res.json(ticket);
  } catch (error) {
    res.status(500).json({ error: "Failed to update ticket." });
  }
});

// 4. GET NOTIFICATIONS
router.get('/notifications/:userId', async (req, res) => {
    try {
        const user = await User.findById(req.params.userId).select('notifications');
        if (!user) return res.status(404).json({ error: "User not found" });
        const sorted = user.notifications.sort((a,b) => b.createdAt - a.createdAt);
        res.json(sorted);
    } catch (error) { res.status(500).json({ error: "Failed to fetch notifications" }); }
});

// 5. MARK NOTIFICATIONS AS READ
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