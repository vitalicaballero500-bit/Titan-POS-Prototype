import { BackgroundMode } from '@awesome-cordova-plugins/background-mode';
import { PushNotifications } from '@capacitor/push-notifications';
import { Geolocation } from '@capacitor/geolocation';
import { App } from '@capacitor/app'; 
import { LocalNotifications } from '@capacitor/local-notifications'; 
import { Capacitor } from '@capacitor/core'; 
// === THE FIX: BACKGROUND SHIELD PLUGIN ===
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { 
  IoNavigate, IoPerson, IoTrashOutline, IoPower, 
  IoTime, IoWallet, IoDocumentText, IoCheckmarkCircle, 
  IoLogOut, IoWarning, IoLockClosed, IoArrowForward, IoEye, IoEyeOff, IoClose, IoMail, IoCamera
} from "react-icons/io5"; 
import { socket } from '../socket'; 
import CustomModal from './CustomModal'; 
import * as turf from '@turf/turf'; 
import { Haptics, ImpactStyle } from '@capacitor/haptics';

const calculateDistance = (lat1, lon1, lat2, lon2) => {
    const R = 6371e3; 
    const φ1 = lat1 * Math.PI/180;
    const φ2 = lat2 * Math.PI/180;
    const Δφ = (lat2-lat1) * Math.PI/180;
    const Δλ = (lon2-lon1) * Math.PI/180;
    const a = Math.sin(Δφ/2) * Math.sin(Δφ/2) + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ/2) * Math.sin(Δλ/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c; 
};

const SwipeButton = ({ text, onAction, colorClass = "bg-angkasBlue", trackClass = "bg-emerald-50" }) => {
    const [sliderPos, setSliderPos] = useState(0);
    const [isDragging, setIsDragging] = useState(false);
    const [isComplete, setIsComplete] = useState(false);
    const trackRef = useRef(null);

    const handleStart = (e) => {
        if (isComplete) return;
        setIsDragging(true);
    };

    const handleMove = (e) => {
        if (!isDragging || isComplete || !trackRef.current) return;
        let clientX = e.touches && e.touches.length > 0 ? e.touches[0].clientX : e.clientX;
        const trackRect = trackRef.current.getBoundingClientRect();
        const maxOffset = trackRect.width - 56; 
        let newPos = clientX - trackRect.left - 28; 
        if (newPos < 0) newPos = 0;
        if (newPos > maxOffset) newPos = maxOffset;
        setSliderPos(newPos);
        if (newPos >= maxOffset * 0.9) {
            setIsDragging(false); setIsComplete(true); setSliderPos(maxOffset); onAction();
        }
    };

    const handleEnd = () => {
        if (isComplete) return;
        setIsDragging(false); setSliderPos(0); 
    };

    return (
        <div ref={trackRef} className={`relative w-full h-14 rounded-2xl flex items-center justify-center overflow-hidden shadow-inner ${trackClass}`} onMouseMove={handleMove} onMouseUp={handleEnd} onMouseLeave={handleEnd} onTouchMove={handleMove} onTouchEnd={handleEnd} onTouchCancel={handleEnd}>
            <span className={`font-black tracking-wide text-sm z-0 ${isComplete ? 'text-white' : 'text-slate-500'}`} style={{ opacity: isComplete ? 1 : 1 - (sliderPos / 100), transition: isDragging ? 'none' : 'opacity 0.3s' }}>
                {isComplete ? "Confirmed" : text}
            </span>
            <div className={`absolute left-0 top-0 h-14 flex items-center justify-center rounded-2xl shadow-lg z-10 ${colorClass}`} style={{ width: isComplete ? '100%' : '56px', transform: isComplete ? 'translateX(0)' : `translateX(${sliderPos}px)`, transition: isDragging ? 'none' : 'all 0.3s ease-out' }} onMouseDown={handleStart} onTouchStart={handleStart}>
                {!isComplete && <IoArrowForward className="text-white text-2xl animate-pulse" />}
                {isComplete && <IoCheckmarkCircle className="text-white text-2xl absolute right-4" />}
            </div>
        </div>
    );
};

function DriverDashboard() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('radar'); 
  
  const [modalConfig, setModalConfig] = useState({ isOpen: false, type: 'info', title: '', message: '', onConfirm: null, onCancel: null, confirmText: 'OK' });
  const closeModal = () => setModalConfig({ ...modalConfig, isOpen: false });
  const showModal = (type, title, message, onConfirm = closeModal, onCancel = closeModal, confirmText = 'OK') => {
    setModalConfig({ isOpen: true, type, title, message, onConfirm, onCancel, confirmText });
  };

  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(false);
  const [isOnline, setIsOnline] = useState(false);
  
  const [driverUser, setDriverUser] = useState(null);
  const [completedHistory, setCompletedHistory] = useState([]);
  const [historyFilter, setHistoryFilter] = useState('Today'); 
  const [customDate, setCustomDate] = useState({ start: '', end: '' }); 
  const [totalEarnings, setTotalEarnings] = useState(0);
  const [selectedReceipt, setSelectedReceipt] = useState(null);

  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [pwdForm, setPwdForm] = useState({ current: '', new: '', confirm: '' });
  const [showPwd, setShowPwd] = useState(false);
  const [pwdLoading, setPwdLoading] = useState(false);
  const [forceChange, setForceChange] = useState(false);

  const [devModeBypass, setDevModeBypass] = useState(false);
  const [secretClicks, setSecretClicks] = useState(0);

  const [driverReport, setDriverReport] = useState({ isOpen: false, bookingId: null, passengerName: '', type: '', text: '' });

  // === POSO OFFICIAL INBOX & LIVE TICKET MESSENGER STATE (WITH PHOTO ATTACHMENT) ===
  const [notifications, setNotifications] = useState([]);
  const [isInboxOpen, setIsInboxOpen] = useState(false);
  const [ticketChat, setTicketChat] = useState({ isOpen: false, loading: false, ticket: null, replyText: '', imageFile: null, imagePreview: null, sending: false });

  const openDriverTicketChat = async (ticketId) => {
    setTicketChat({ isOpen: true, loading: true, ticket: null, replyText: '', imageFile: null, imagePreview: null, sending: false });
    try {
      const res = await axios.get(`https://tricycheck-api.onrender.com/api/tickets/${ticketId}`);
      setTicketChat({ isOpen: true, loading: false, ticket: res.data, replyText: '', imageFile: null, imagePreview: null, sending: false });
    } catch (err) {
      setTicketChat({ isOpen: false, loading: false, ticket: null, replyText: '', imageFile: null, imagePreview: null, sending: false });
      showModal('warning', 'Load Error', 'Could not load the POSO investigation thread.');
    }
  };

  const sendDriverTicketReply = async (e) => {
    if (e) e.preventDefault();
    if ((!ticketChat.replyText.trim() && !ticketChat.imageFile) || !ticketChat.ticket) return;
    setTicketChat(prev => ({ ...prev, sending: true }));
    try {
      const uid = driverUser.id || driverUser._id;
      const formData = new FormData();
      formData.append('senderId', uid);
      formData.append('senderRole', 'driver');
      formData.append('senderName', `${driverUser.firstName} ${driverUser.lastName} (Body #${driverUser.bodyNo || 'N/A'})`);
      formData.append('targetChannel', 'driver');
      formData.append('message', ticketChat.replyText.trim());
      formData.append('driverExplanation', ticketChat.replyText.trim());
      if (ticketChat.imageFile) formData.append('image', ticketChat.imageFile);

      const res = await axios.post(`https://tricycheck-api.onrender.com/api/tickets/${ticketChat.ticket._id}/reply`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setTicketChat(prev => ({ ...prev, ticket: res.data.ticket, replyText: '', imageFile: null, imagePreview: null, sending: false }));
      fetchNotifications(uid);
    } catch (err) {
      setTicketChat(prev => ({ ...prev, sending: false }));
      showModal('warning', 'Reply Failed', err.response?.data?.error || 'Could not send statement to POSO.');
    }
  };

  // === THE FIX: DYNAMIC GEOFENCE SYNC & LIVE BOUNDARY BREACH TRACKER ===
  const [boundaryGeoJSON, setBoundaryGeoJSON] = useState(null);
  const [isOutsideCalasiao, setIsOutsideCalasiao] = useState(false);

  // === IN-APP DOCUMENT RENEWAL MODAL STATE ===
  const [renewalModal, setRenewalModal] = useState({
    isOpen: false,
    docType: 'license', // 'license' | 'orcr' | 'franchise'
    newExpiry: '',
    file1: null,
    file2: null,
    submitting: false
  });

  const isDriverSuspended = 
    driverUser?.driverStatus === 'Suspended' || 
    driverUser?.status === 'Suspended' || 
    driverUser?.status === 'Banned';

  // === NEXT-DAY EXPIRATION ENGINE (Valid ON expiration day; Locks at 00:00:00 the next day) ===
  const isDocExpiredNextDay = (dateString) => {
    if (!dateString) return false;
    const d = new Date(dateString);
    const endOfExpDay = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59, 999);
    return new Date() > endOfExpDay;
  };

  const expiredDocNames = [];
  if (driverUser) {
    if (isDocExpiredNextDay(driverUser.licenseExpiry)) expiredDocNames.push("Driver's License");
    if (isDocExpiredNextDay(driverUser.orCrExpiry)) expiredDocNames.push("Tricycle OR/CR");
    if (isDocExpiredNextDay(driverUser.franchisePermitExpiry)) expiredDocNames.push("Franchise Permit");
  }
  const isDriverExpired = expiredDocNames.length > 0;

  const unreadCount = notifications.filter(n => !n.isRead).length;

  const fetchNotifications = async (userId) => {
    if (!userId) return;
    try {
      const res = await axios.get(`https://tricycheck-api.onrender.com/api/tickets/notifications/${userId}`);
      setNotifications(res.data || []);
    } catch (err) {
      console.error("Failed to fetch POSO inbox:", err);
    }
  };

  const handleOpenInbox = async () => {
    setIsInboxOpen(true);
    const uid = driverUser?.id || driverUser?._id;
    if (uid && unreadCount > 0) {
      try {
        await axios.put(`https://tricycheck-api.onrender.com/api/tickets/notifications/${uid}/read`);
        setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
      } catch (err) {}
    }
  };

  const getComplianceStatus = (dateString) => {
    if (!dateString) return { text: 'Missing Data', isExpired: false, color: 'text-slate-400', icon: <IoWarning className="text-slate-400 text-xl" /> };
    const now = new Date();
    const d = new Date(dateString);
    const endOfExpDay = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59, 999);
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const expDayStart = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0);
    const daysLeft = Math.round((expDayStart - startOfToday) / (1000 * 60 * 60 * 24));

    if (now > endOfExpDay) {
      return { text: `Expired (${d.toLocaleDateString()}) • Radar Locked`, isExpired: true, color: 'text-red-600 font-black', icon: <IoWarning className="text-red-500 text-xl animate-pulse" /> };
    }
    if (daysLeft === 0) {
      return { text: 'Expires Today (Locks Tomorrow)', isExpired: false, color: 'text-amber-600 font-black', icon: <IoWarning className="text-amber-500 text-xl animate-pulse" /> };
    }
    if (daysLeft <= 30) {
      return { text: `Expiring in ${daysLeft} day(s) (${d.toLocaleDateString()})`, isExpired: false, color: 'text-orange-500 font-bold', icon: <IoWarning className="text-orange-500 text-xl animate-pulse" /> };
    }
    return { text: `Valid until ${d.toLocaleDateString()}`, isExpired: false, color: 'text-emerald-600 font-bold', icon: <IoCheckmarkCircle className="text-green-500 text-xl" /> };
  };

  const openRenewalSheet = (docType) => {
    let currentExp = '';
    if (docType === 'license' && driverUser?.licenseExpiry) currentExp = String(driverUser.licenseExpiry).split('T')[0];
    if (docType === 'orcr' && driverUser?.orCrExpiry) currentExp = String(driverUser.orCrExpiry).split('T')[0];
    if (docType === 'franchise' && driverUser?.franchisePermitExpiry) currentExp = String(driverUser.franchisePermitExpiry).split('T')[0];

    setRenewalModal({
      isOpen: true,
      docType,
      newExpiry: currentExp,
      file1: null,
      file2: null,
      submitting: false
    });
  };

  const submitDocumentRenewal = async (e) => {
    if (e) e.preventDefault();
    if (!renewalModal.newExpiry) {
      return showModal('warning', 'Missing Expiration Date', 'Please select the new expiration date printed on your renewed document.');
    }
    const expYear = parseInt(String(renewalModal.newExpiry).split('-')[0], 10);
    const todayISO = new Date().toISOString().split('T')[0];
    const maxAllowedYear = renewalModal.docType === 'license' ? 2036 : 2029;
    if (renewalModal.newExpiry < todayISO || expYear < 2026 || expYear > maxAllowedYear) {
      return showModal(
        'warning',
        'Invalid Expiration Year',
        renewalModal.docType === 'license'
          ? 'LTO Driver\'s License expiration year must be between 2026 and 2036 (max 10-year validity).'
          : 'LTO OR/CR and MTOP Franchise Permit expiration year must be between 2026 and 2029 (1 to 3-year validity).'
      );
    }
    if (!renewalModal.file1) {
      return showModal('warning', 'Missing Document Photo', 'Please attach a clear photo of your renewed document for POSO verification.');
    }

    setRenewalModal(prev => ({ ...prev, submitting: true }));
    try {
      const uid = driverUser.id || driverUser._id;
      const token = localStorage.getItem('token');
      const formData = new FormData();

      if (renewalModal.docType === 'license') {
        formData.append('licenseExpiry', renewalModal.newExpiry);
        formData.append('licensePic', renewalModal.file1);
      } else if (renewalModal.docType === 'orcr') {
        formData.append('orCrExpiry', renewalModal.newExpiry);
        formData.append('orPic', renewalModal.file1);
        if (renewalModal.file2) formData.append('crPic', renewalModal.file2);
      } else if (renewalModal.docType === 'franchise') {
        formData.append('franchisePermitExpiry', renewalModal.newExpiry);
        formData.append('franchisePic', renewalModal.file1);
      }

      const res = await axios.post(`https://tricycheck-api.onrender.com/api/admin/drivers/${uid}/submit-renewal`, formData, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'multipart/form-data'
        }
      });

      const updated = { ...driverUser, ...(res.data?.driver || {}), renewalStatus: 'Pending' };
      setDriverUser(updated);
      localStorage.setItem('user', JSON.stringify(updated));
      setRenewalModal({ isOpen: false, docType: 'license', newExpiry: '', file1: null, file2: null, submitting: false });
      fetchNotifications(uid);
      showModal('success', 'Renewal Submitted to POSO', 'Your updated document photo and expiration date have been sent to the POSO Command Center. Once approved, your profile and Booking Radar will update automatically.');
    } catch (error) {
      setRenewalModal(prev => ({ ...prev, submitting: false }));
      showModal('error', 'Upload Failed', error.response?.data?.error || 'Could not upload renewal document. Check your connection.');
    }
  };

  const fetchDriverHistory = async (driverId) => {
    if (!driverId) return; 
    try {
      const response = await axios.get(`https://tricycheck-api.onrender.com/api/bookings/driver-history/${driverId}`);
      setCompletedHistory(response.data);
      const earnings = response.data.reduce((sum, ride) => sum + (Number(ride.fare) || 0), 0);
      setTotalEarnings(earnings);
    } catch (error) { console.error("Error fetching driver history:", error); }
  };

  useEffect(() => {
  // === THE FIX: FORGING THE VIBRATION CHANNEL ===
  const setupNotificationChannel = async () => {
      if (!Capacitor.isNativePlatform()) return;
      try {
          await LocalNotifications.createChannel({
              id: 'ride_requests',
              name: 'TricyCheck Ride Requests',
              description: 'High priority alerts for new passengers',
              importance: 5,
              visibility: 1,
              vibration: true,
              sound: 'default' 
          });
      } catch (error) {
          console.error("Failed to build notification channel", error);
      }
  };
  setupNotificationChannel();

  const recoverDriverActiveRide = async () => {
      const activeStatuses = ['accepted', 'arrived', 'in_transit', 'in-transit', 'On Trip', 'in_progress'];
      const activeBooking = localStorage.getItem("currentBookingId");

      if (activeBooking) {
          try {
              const res = await axios.get(`https://tricycheck-api.onrender.com/api/bookings/${activeBooking}`);
              if (activeStatuses.includes(res.data?.status)) {
                  localStorage.setItem("currentRideData", JSON.stringify(res.data));
                  navigate('/driver-ride', { replace: true });
                  return;
              } else if (res.data?.status === 'completed' || res.data?.status === 'cancelled') {
                  localStorage.removeItem("currentBookingId");
                  localStorage.removeItem("currentRideData");
              }
          } catch (err) {
              if (err.response && err.response.status === 404) {
                  localStorage.removeItem("currentBookingId");
                  localStorage.removeItem("currentRideData");
              }
          }
      }

      // Server-Side Failsafe if driver localStorage was cleared
      const storedDriver = JSON.parse(localStorage.getItem('user') || '{}');
      const did = storedDriver.id || storedDriver._id;
      if (did && navigator.onLine) {
          try {
              const sessionRes = await axios.get(`https://tricycheck-api.onrender.com/api/bookings/active-session/${did}`);
              if (sessionRes.data?.active && sessionRes.data?.booking && activeStatuses.includes(sessionRes.data.booking.status)) {
                  localStorage.setItem("currentBookingId", sessionRes.data.booking._id);
                  localStorage.setItem("currentRideData", JSON.stringify(sessionRes.data.booking));
                  navigate('/driver-ride', { replace: true });
              }
          } catch (e) {}
      }
  };
  recoverDriverActiveRide();
  window.addEventListener('online', recoverDriverActiveRide);

  const fetchUserData = async () => {
      const storedUser = JSON.parse(localStorage.getItem('user') || '{}');
      const uid = storedUser.id || storedUser._id;
      if (uid) {
          fetchNotifications(uid);
          try {
              const res = await axios.get(`https://tricycheck-api.onrender.com/api/auth/me`, {
                  headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
              });
              const safeUpdatedUser = { ...storedUser, ...res.data };
              setDriverUser(safeUpdatedUser);
              localStorage.setItem('user', JSON.stringify(safeUpdatedUser));
          } catch(e) { 
              setDriverUser(storedUser); 
          }
      }
  };
  fetchUserData();

  // Load Geofence Rules
  const fetchBoundary = async () => {
      try {
        const response = await axios.get('https://nominatim.openstreetmap.org/search', { params: { city: 'Calasiao', state: 'Pangasinan', country: 'Philippines', format: 'json', polygon_geojson: 1, limit: 1 } });
        if (response.data && response.data.length > 0) {
          setBoundaryGeoJSON(response.data[0].geojson);
        }
      } catch (error) { console.error("Boundary sync failed", error); }
    };
    fetchBoundary();
}, []);

  useEffect(() => {
    if (driverUser?.requiresPasswordChange) {
        setForceChange(true); setShowPasswordModal(true);
    }
  }, [driverUser]);

  useEffect(() => {
    if (activeTab === 'history' && driverUser) fetchDriverHistory(driverUser.id || driverUser._id);
  }, [activeTab, driverUser]);

  // === REAL-TIME POSO TRIBUNAL & INBOX WEBSOCKET LISTENERS ===
  useEffect(() => {
    const myId = driverUser?.id || driverUser?._id;
    if (!myId) return;

    const handleSuspended = (data) => {
      if (data.userId === String(myId)) {
        setIsOnline(false);
        socket.emit('leave_driver_room');
        setBookings([]);
        setDriverUser(prev => {
          const updated = {
            ...prev,
            status: data.status || 'Suspended',
            driverStatus: 'Suspended',
            suspensionReason: data.suspensionReason,
            suspensionLiftDate: data.suspensionLiftDate
          };
          localStorage.setItem('user', JSON.stringify(updated));
          return updated;
        });
        fetchNotifications(myId);
        showModal(
          'warning',
          'POSO Disciplinary Lock',
          `Your Booking Radar has been suspended by POSO.\n\nReason: "${data.suspensionReason}"\n\nCheck your POSO Inbox for full details.`
        );
      }
    };

    const handleUnbanned = (data) => {
      if (data.userId === String(myId)) {
        setDriverUser(prev => {
          const updated = {
            ...prev,
            status: 'Active',
            driverStatus: 'Offline',
            suspensionReason: '',
            suspensionLiftDate: null
          };
          localStorage.setItem('user', JSON.stringify(updated));
          return updated;
        });
        fetchNotifications(myId);
        showModal('success', 'Suspension Lifted', 'POSO has lifted your suspension. Your Booking Radar is now unlocked!');
      }
    };

    const handleNewNotif = (data) => {
      if (data.userId === String(myId)) {
        fetchNotifications(myId);
        if (Capacitor.isNativePlatform()) {
          LocalNotifications.schedule({
            notifications: [{
              title: "📩 New Official POSO Notice",
              body: "You have received a new compliance or mediation message in your POSO Inbox.",
              id: Math.floor(Date.now() % 100000),
              channelId: 'ride_requests',
              smallIcon: "ic_stat_icon_config_sample"
            }]
          }).catch(() => {});
        }
      }
    };

    const handleLiveTicketSync = (data) => {
      fetchNotifications(myId);
      if (data.targetChannel === 'driver' && data.senderRole !== 'driver' && Capacitor.isNativePlatform()) {
        LocalNotifications.schedule({
          notifications: [{
            title: "💬 New Message from POSO Desk",
            body: data.message || "POSO sent an update on your ticket.",
            id: Math.floor(Date.now() % 100000),
            channelId: 'ride_requests',
            smallIcon: "ic_stat_icon_config_sample"
          }]
        }).catch(() => {});
      }
      setTicketChat(prev => {
        if (prev.isOpen && prev.ticket && String(prev.ticket._id) === String(data.ticketId)) {
          openDriverTicketChat(data.ticketId);
        }
        return prev;
      });
    };

    const handleRenewalSync = (data) => {
      if (data.userId === String(myId) && data.driver) {
        setDriverUser(prev => {
          const merged = { ...prev, ...data.driver };
          localStorage.setItem('user', JSON.stringify(merged));
          return merged;
        });
        fetchNotifications(myId);
      }
    };

    socket.on('driver_suspended', handleSuspended);
    socket.on('driver_unbanned', handleUnbanned);
    socket.on('driver_notification', handleNewNotif);
    socket.on('ticket_message', handleLiveTicketSync);
    socket.on('ticket_updated', handleLiveTicketSync);
    socket.on('driver_renewal_updated', handleRenewalSync);

    return () => {
      socket.off('driver_suspended', handleSuspended);
      socket.off('driver_unbanned', handleUnbanned);
      socket.off('driver_notification', handleNewNotif);
      socket.off('ticket_message', handleLiveTicketSync);
      socket.off('ticket_updated', handleLiveTicketSync);
      socket.off('driver_renewal_updated', handleRenewalSync);
    };
  }, [driverUser?.id, driverUser?._id]);

  // === THE HANDSHAKE: REGISTER DEVICE FOR CLOUD PINGS ===
  const registerPushNotifications = async () => {
    if (!Capacitor.isNativePlatform()) return;
    try {
      let perm = await PushNotifications.checkPermissions();
      if (perm.receive !== 'granted') {
        perm = await PushNotifications.requestPermissions();
      }
      if (perm.receive !== 'granted') return;

      await PushNotifications.register();

      // The listener that catches the unique ID of the phone
      PushNotifications.addListener('registration', async (token) => {
        const fcmToken = token.value;
        console.log("📡 DEVICE HANDSHAKE SUCCESS. FCM TOKEN:", fcmToken);
        
        // SAVE TOKEN TO BACKEND: Link this phone to this driver ID
        if (driverUser?.id || driverUser?._id) {
          try {
            await axios.put('https://tricycheck-api.onrender.com/api/auth/update-fcm-token', {
              userId: driverUser.id || driverUser._id,
              fcmToken: fcmToken
            });
          } catch (e) { console.error("Vault Sync Error", e); }
        }
      });

      PushNotifications.addListener('registrationError', (err) => {
        console.error("Push Registration Failed:", err);
      });

    } catch (e) { console.warn("Push Not Supported on this hardware (Laptop/Web)"); }
  };

  useEffect(() => {
    let heartbeat;
    let appStateListener;
    let watchId; 

    if (isOnline) {
      setLoading(false); 
      socket.emit('join_driver_room');
      
      // FIRE THE HANDSHAKE
      registerPushNotifications();

      heartbeat = setInterval(() => {
          socket.emit('join_driver_room');
      }, 60000);

      const startGPSWatch = async () => {
          try {
              const currentPos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true });
              socket.emit('driver_location_update', {
                  driverId: driverUser?.id || driverUser?._id,
                  driverName: `${driverUser?.firstName} ${driverUser?.lastName}`,
                  bodyNo: driverUser?.bodyNo,
                  homeToda: driverUser?.homeToda,
                  lat: currentPos.coords.latitude,
                  lng: currentPos.coords.longitude,
                  status: 'Available'
              });
          } catch (err) { console.error("Initial Ping Failed", err); }

          watchId = await Geolocation.watchPosition(
              { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 },
              (position, err) => {
                  if (position) {
                      const lat = position.coords.latitude;
                      const lng = position.coords.longitude;

                      if (!devModeBypass) {
                          try {
                              const pt = turf.point([lng, lat]);
                              const poly = boundaryGeoJSON ? turf.feature(boundaryGeoJSON) : turf.bboxPolygon([120.3200, 15.9800, 120.3900, 16.0500]);
                              const inside = turf.booleanPointInPolygon(pt, poly);
                              setIsOutsideCalasiao(!inside);
                          } catch (e) {}
                      }

                      socket.emit('driver_location_update', {
                          driverId: driverUser?.id || driverUser?._id,
                          driverName: `${driverUser?.firstName} ${driverUser?.lastName}`,
                          bodyNo: driverUser?.bodyNo,
                          homeToda: driverUser?.homeToda,
                          lat,
                          lng,
                          status: 'Available'
                      });
                  }
              }
          );
      };
      startGPSWatch();

      App.addListener('appStateChange', ({ isActive }) => {
          if (isActive) {
              console.log("App Resumed: Waking up sockets...");
              socket.emit('join_driver_room');
          }
      }).then(listener => { appStateListener = listener; });

      // Listen for socket requests
      socket.on('new_ride_request', async (newBooking) => {
          try {
              const position = await Geolocation.getCurrentPosition({ enableHighAccuracy: true });
              const distMeters = calculateDistance(position.coords.latitude, position.coords.longitude, newBooking.pickupLat, newBooking.pickupLng);
              const allowedRadius = newBooking.searchRadius || 5; 
              
              if ((distMeters / 1000) <= allowedRadius) {
                  setBookings((prev) => {
                      if (prev.some(b => b._id === newBooking._id)) return prev;
                      
                      // === THE FIX: FIRE THE VIBRATION ENGINE ===
                      if (Capacitor.isNativePlatform()) {
                          LocalNotifications.schedule({
                              notifications: [
                                  {
                                      title: "🚨 RIDE REQUEST!",
                                      body: `${newBooking.pickupLocation} ➡️ ${newBooking.dropoffLocation}`,
                                      id: new Date().getTime(),
                                      channelId: 'ride_requests', // Must match the channel we built
                                      smallIcon: "ic_stat_icon_config_sample", // Android default icon
                                  }
                              ]
                          }).catch(err => console.error("Notification Fire Error:", err));
                      }
                      // ==========================================

                      return [newBooking, ...prev];
                  });
              }
          } catch (error) { console.error("GPS Error during Ripple catch", error); }
      });

      socket.on('passenger_cancelled', (data) => setBookings(prev => prev.filter(b => b._id !== data.bookingId)));
      socket.on('missed_booking', (data) => setBookings(prev => prev.filter(b => b._id !== data.bookingId)));
      
    } else {
      socket.emit('leave_driver_room');
      setBookings([]); 
      socket.off('new_ride_request'); // <-- FIXED
      socket.off('passenger_cancelled');
      socket.off('missed_booking');
    }
    return () => { 
        if (heartbeat) clearInterval(heartbeat);
        if (watchId) Geolocation.clearWatch({ id: watchId }); 
        if (appStateListener && typeof appStateListener.remove === 'function') appStateListener.remove();
        socket.off('new_ride_request'); // <-- FIXED
        socket.off('passenger_cancelled'); 
        socket.off('missed_booking'); 
        if (Capacitor.isNativePlatform()) {
            PushNotifications.removeAllListeners();
        }
    };
  }, [isOnline, driverUser]);
  const executePasswordChange = async () => {
    if (!pwdForm.current || !pwdForm.new || !pwdForm.confirm) return showModal('warning', 'Missing Fields', 'Please fill in all fields.');
    if (pwdForm.new !== pwdForm.confirm) return showModal('warning', 'Password Mismatch', 'New passwords do not match.');
    setPwdLoading(true);
    try {
      await axios.put(`https://tricycheck-api.onrender.com/api/auth/change-password`, {
        userId: driverUser.id || driverUser._id,
        currentPassword: pwdForm.current,
        newPassword: pwdForm.new
      });
      const updatedUser = { ...driverUser, requiresPasswordChange: false };
      setDriverUser(updatedUser);
      localStorage.setItem('user', JSON.stringify(updatedUser));
      setForceChange(false);
      setShowPasswordModal(false);
      setPwdForm({ current: '', new: '' });
      showModal('success', 'Security Updated', 'Your password has been changed successfully.');
    } catch (error) {
      showModal('error', 'Update Failed', error.response?.data?.error || "Failed to update password.");
    } finally {
      setPwdLoading(false);
    }
  };

  // === THE FIX BUG 1 v4.0: The MongoDB Failsafe ===
  const executeJoinQueue = async () => {
      const myId = driverUser.id || driverUser._id;
      
      try {
          await axios.put('https://tricycheck-api.onrender.com/api/auth/status', {
              driverId: myId, driverStatus: 'Active'
          });

          setIsOnline(true);
          
          // === THE FIX: RAISE FOREGROUND SHIELD ===
          try {
              if (Capacitor.isNativePlatform()) {
                  BackgroundMode.enable();
                  BackgroundMode.setDefaults({
                      title: "TricyCheck Active",
                      text: "Hunting for rides in the background...",
                      icon: 'icon', 
                      color: 'F14F4D', 
                      resume: true, 
                      hidden: false, 
                      bigText: true
                  });
                  // === THE FIX: PURGED CORDOVA WEBVIEW HOOK ===
                  // The plugin crashed trying to find a Cordova webview in a Capacitor app.
                  // BackgroundMode.disableWebViewOptimizations(); 
                  console.log("🛡️ Foreground Shield Raised. LMKD Assassin Blocked.");
              }
          } catch (error) {
              console.error("Failed to raise shield:", error);
          }

          // 1. Join the global driver radio channel
          socket.emit('join_driver_room');

          // 2. The Hard-Coded Database Failsafe
          // Ask MongoDB directly for any pending rides we missed while offline
          try {
              const res = await axios.get('https://tricycheck-api.onrender.com/api/bookings/pending');
              if (res.data && res.data.length > 0) {
                  console.log(`📡 Recovered ${res.data.length} pending rides from MongoDB`);
                  
                  // Filter out any rides we might already have to prevent duplicates
                  setBookings((prev) => {
                      const newBookings = [...prev];
                      res.data.forEach(ride => {
                          if (!newBookings.some(b => b._id === ride._id)) {
                              newBookings.push(ride);
                          }
                      });
                      return newBookings;
                  });
              }
          } catch (fetchErr) {
              console.error("Failed to fetch pending rides from MongoDB", fetchErr);
          }

      } catch (error) {
          setIsOnline(false);
          const errorMessage = error.response?.data?.error || "Failed to ignite radar. Check connection.";
          showModal('error', 'Access Denied', errorMessage);
      }
  };

  const handleLeaveQueue = async (isAcceptingRide = false) => {
      setIsOnline(false); 

      // === THE FIX: LOWER FOREGROUND SHIELD ===
      try {
          if (Capacitor.isNativePlatform()) {
              BackgroundMode.disable();
              console.log("🛡️ Foreground Shield Lowered. App can now sleep.");
          }
      } catch (error) {
          console.error("Failed to lower shield:", error);
      }

      if (!driverUser) return;
      socket.emit('leave_terminal', { terminalName: 'Calasiao Free Roam', driverId: driverUser.id || driverUser._id });
      if (!isAcceptingRide) {
          try {
              await axios.put('https://tricycheck-api.onrender.com/api/auth/status', {
                  driverId: driverUser.id || driverUser._id, driverStatus: 'Offline'
              });
          } catch (error) {}
      }
  };

  const handleToggleHunting = async () => {
      if (isOnline) return handleLeaveQueue();
      if (devModeBypass) return executeJoinQueue();

      setLoading(true);
      try {
          const position = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 10000 });
          setLoading(false);
          
          // === THE FIX: Use Dynamic Boundary, Fallback to Box if API failed ===
          let isInside = true;
          if (boundaryGeoJSON) {
              const currentPt = turf.point([position.coords.longitude, position.coords.latitude]);
              isInside = turf.booleanPointInPolygon(currentPt, boundaryGeoJSON);
          } else {
              // Failsafe box if boundary failed to load
              const calasiaoBounds = turf.bboxPolygon([120.3200, 15.9800, 120.3900, 16.0500]);
              const currentPt = turf.point([position.coords.longitude, position.coords.latitude]);
              isInside = turf.booleanPointInPolygon(currentPt, calasiaoBounds);
          }

          if (!isInside) {
             return showModal('error', 'Out of Jurisdiction', 'You have breached the Calasiao boundaries. You cannot accept rides outside POSO jurisdiction.');
          }

          executeJoinQueue(); 
      } catch (error) {
          setLoading(false);
          showModal('warning', 'GPS Signal Lost', 'Failed to secure satellite lock. Make sure location services are turned on, or tap the POSO text 3 times to use Dev Mode.');
      }
  };

  const handleReject = (bookingId) => {
    showModal('confirm', 'Skip Ride?', 'Pass this booking to the next driver in line?', () => {
      try {
        setBookings(prev => prev.filter(b => b._id !== bookingId));
        socket.emit('driver_rejected', { bookingId });
        closeModal();
      } catch (error) { closeModal(); }
    }, closeModal, 'Skip');
  };

const handleAccept = async (booking) => {
    try { await Haptics.impact({ style: ImpactStyle.Heavy }); } catch (e) { }

    try {
      const token = localStorage.getItem('token');
      const response = await axios.put(`https://tricycheck-api.onrender.com/api/bookings/${booking._id}`, {
        status: 'accepted', driverId: driverUser.id || driverUser._id,
        driverName: `${driverUser.firstName} ${driverUser.lastName}`, driverPhone: driverUser.phone,
        driverBodyNo: driverUser.bodyNo, driverPlateNo: driverUser.plateNo
      }, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });

      socket.emit('accept_booking', {
        bookingId: booking._id, driverId: driverUser.id || driverUser._id,
        driverName: `${driverUser.firstName} ${driverUser.lastName}`, driverPhone: driverUser.phone,
        driverBodyNo: driverUser.bodyNo, driverPlateNo: driverUser.plateNo
      });
      
      handleLeaveQueue(true);
      localStorage.setItem("currentBookingId", response.data._id);
      localStorage.setItem("currentRideData", JSON.stringify(response.data));
      navigate('/driver-ride', { 
        state: { bookingId: response.data._id, passengerName: response.data.passengerName, pickup: response.data.pickupLocation, dropoff: response.data.dropoffLocation, fare: response.data.fare, pickupLat: response.data.pickupLat, pickupLng: response.data.pickupLng, dropoffLat: response.data.dropoffLat, dropoffLng: response.data.dropoffLng, passengerNote: response.data.passengerNote || booking.passengerNote }
      });
    } catch (error) { 
      console.error("Accept Ride Error:", error);
      showModal('error', 'Ride Taken', error.response?.data?.error || 'Failed to accept ride. Someone else might have taken it!'); 
    }
  };

  const handleLogout = () => {
    showModal('confirm', 'Sign Out?', 'Are you sure you want to log out of your vehicle?', () => {
      handleLeaveQueue(); setIsOnline(false); localStorage.removeItem('token'); localStorage.removeItem('user');
      closeModal(); navigate('/login');
    }, closeModal, 'Sign Out');
  };

  const handleSecretClick = () => {
      if (secretClicks >= 2) {
          setDevModeBypass(true);
          showModal('success', 'Dev Mode Enabled', 'GPS Geofence physically bypassed for laptop testing.');
          setSecretClicks(0);
      } else { setSecretClicks(prev => prev + 1); }
  };

  const submitDriverReport = async () => {
      if (!driverReport.type) return showModal('warning', 'Missing Category', 'Please select an issue category.');
      if (!driverReport.text.trim()) return showModal('warning', 'Empty Report', 'Please describe the issue.');
      try {
          const uid = driverUser.id || driverUser._id;
          const isPassengerReport = Boolean(driverReport.bookingId);
          let gpsSnapshot = undefined;

          try {
              const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 5000 });
              gpsSnapshot = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          } catch (geoErr) {}

          await axios.post('https://tricycheck-api.onrender.com/api/tickets', {
              driverId: uid,
              bookingId: driverReport.bookingId || undefined,
              type: driverReport.type,
              priority: isPassengerReport || driverReport.type === 'Safety Issue' ? 'High' : 'Normal',
              description: isPassengerReport 
                ? `Report against passenger [${driverReport.passengerName}]: ${driverReport.text.trim()}`
                : driverReport.text.trim(),
              location: gpsSnapshot
          });
          setDriverReport({ isOpen: false, bookingId: null, passengerName: '', type: '', text: '' });
          fetchNotifications(uid);
          showModal('success', 'Ticket Logged', 'POSO has received your report. You can view updates and chat with POSO inside your POSO Inbox.');
      } catch (error) {
          showModal('error', 'Report Failed', error.response?.data?.error || 'Failed to submit the report. Check connection.');
      }
  };

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-slate-50 flex flex-col overflow-hidden shadow-2xl relative">
      
      <div className={`pt-12 pb-6 px-6 shadow-md z-10 shrink-0 transition-colors duration-500 rounded-b-[30px] ${ activeTab === 'radar' ? (isDriverSuspended ? 'bg-red-950 text-white' : isOnline ? 'bg-angkasBlue text-white' : 'bg-slate-800 text-white') : 'bg-white text-slate-800 border-b border-slate-200' }`}>
        <div className="flex justify-between items-center pt-safe">
          <div>
              <h1 className="font-black text-2xl tracking-tight">{activeTab === 'radar' && 'Booking Radar'}{activeTab === 'history' && 'Earnings & History'}{activeTab === 'profile' && 'Driver Profile'}</h1>
              {activeTab === 'radar' && (
                <div className="flex items-center space-x-2 mt-2">
                  {isDriverSuspended ? (
                    <><div className="w-3 h-3 rounded-full bg-red-500 animate-pulse"></div><p className="text-red-300 text-sm font-bold">Suspended by POSO</p></>
                  ) : isOnline ? (
                    <><div className="relative flex h-3 w-3"><span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span><span className="relative inline-flex rounded-full h-3 w-3 bg-green-500"></span></div><p className="text-emerald-100 text-sm font-medium">Live • {bookings.length} Request(s)</p></>
                  ) : (
                    <><div className="w-3 h-3 rounded-full bg-slate-500"></div><p className="text-slate-400 text-sm font-medium">Offline</p></>
                  )}
                </div>
              )}
              {activeTab !== 'radar' && <p onClick={handleSecretClick} className="text-sm font-medium text-slate-500 mt-1 select-none cursor-pointer hover:text-angkasBlue transition-colors">POSO Calasiao Regulated</p>}
          </div>

          {/* === POSO OFFICIAL INBOX MAIL BUTTON (48px Touch Target) === */}
          <button 
            type="button"
            onClick={handleOpenInbox}
            className={`relative w-12 h-12 rounded-2xl flex items-center justify-center transition-all active:scale-90 shadow-sm ${
              activeTab === 'radar' 
                ? 'bg-white/10 text-white hover:bg-white/20 border border-white/15' 
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200'
            }`}
            title="POSO Official Inbox"
          >
            <IoMail className="text-2xl" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 bg-red-500 text-white text-[10px] font-black rounded-full flex items-center justify-center border-2 border-slate-900 animate-bounce">
                {unreadCount}
              </span>
            )}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto pb-24 relative">
        {activeTab === 'radar' && (
          <div className="p-4 space-y-4 animate-fade-in">
              <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 flex flex-col space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center text-xl shrink-0 ${isDriverSuspended ? 'bg-red-100 text-red-600' : 'bg-emerald-50 text-emerald-500'}`}>
                      {isDriverSuspended ? <IoWarning /> : <IoNavigate />}
                    </div>
                    <div className="truncate pr-2">
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Status</p>
                      <p className={`text-sm font-black truncate ${isDriverSuspended ? 'text-red-600' : 'text-slate-800'}`}>
                        {isDriverSuspended ? (driverUser?.status === 'Banned' ? 'Permanently Banned' : 'Dispatch Suspended') : 'Boundaryless Mode'}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0"><p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Region</p><p className="text-xl font-black text-angkasBlue">Calasiao</p></div>
                </div>

                {/* === OUTSIDE CALASIAO BOUNDARY WARNING BANNER === */}
                {isOnline && isOutsideCalasiao && (
                  <div className="bg-amber-50 border-2 border-amber-400 rounded-2xl p-3.5 flex items-start space-x-3 animate-pulse">
                    <IoWarning className="text-amber-600 text-2xl shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-black text-amber-900 uppercase tracking-wider">Outside Calasiao Jurisdiction</p>
                      <p className="text-[11px] font-bold text-amber-800 mt-0.5">
                        Your GPS indicates you have crossed outside Calasiao borders. Please return inside Calasiao to receive nearby passenger bookings.
                      </p>
                    </div>
                  </div>
                )}

                {/* === SUSPENDED OR EXPIRED RADAR LOCKOUT VS NORMAL HUNTING BUTTON === */}
                {isDriverSuspended ? (
                  <div className="bg-red-50 border-2 border-red-200 rounded-2xl p-4 space-y-3">
                    <div className="flex items-start space-x-2.5">
                      <IoWarning className="text-red-600 text-xl shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs font-black text-red-900 uppercase tracking-wider">
                          {driverUser?.status === 'Banned' ? 'Permanent Dispatch Revocation' : 'Temporary Dispatch Suspension'}
                        </p>
                        <p className="text-xs font-bold text-red-700 mt-1">
                          Reason: "{driverUser?.suspensionReason || 'POSO Administrative Violation'}"
                        </p>
                        <p className="text-[11px] font-bold text-red-600/80 mt-1">
                          Unlock Schedule: {driverUser?.status === 'Banned' || !driverUser?.suspensionLiftDate 
                            ? 'Indefinite — Report to POSO Office' 
                            : new Date(driverUser.suspensionLiftDate).toLocaleString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </div>
                    </div>
                    <button 
                      type="button"
                      disabled
                      className="w-full bg-slate-200 text-slate-500 py-4 rounded-xl font-black text-sm uppercase tracking-wider cursor-not-allowed border border-slate-300"
                    >
                      🔒 Start Finding Rides (Locked)
                    </button>
                    <button 
                      type="button"
                      onClick={handleOpenInbox}
                      className="w-full bg-red-600 text-white py-3.5 rounded-xl font-black text-xs uppercase tracking-wider active:scale-95 transition-all flex items-center justify-center space-x-2 shadow-md"
                    >
                      <IoMail className="text-base" />
                      <span>Read Official POSO Notice in Inbox</span>
                    </button>
                  </div>
                ) : isDriverExpired ? (
                  <div className="bg-red-50 border-2 border-red-300 rounded-2xl p-4 space-y-3">
                    <div className="flex items-start space-x-2.5">
                      <IoWarning className="text-red-600 text-2xl shrink-0 mt-0.5 animate-pulse" />
                      <div>
                        <p className="text-xs font-black text-red-900 uppercase tracking-wider">
                          Credential Expired • Dispatch Locked
                        </p>
                        <p className="text-xs font-bold text-red-700 mt-1">
                          Expired Document(s): <b>{expiredDocNames.join(', ')}</b>
                        </p>
                        <p className="text-[11px] font-medium text-red-800 mt-1">
                          {driverUser?.renewalStatus === 'Pending'
                            ? '🟡 Your renewal photo is currently awaiting POSO verification. Your radar will unlock automatically once approved.'
                            : 'Upload your renewed document and new expiration date in your Profile Vault to unlock your Booking Radar.'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('profile')}
                      className="w-full bg-emerald-600 text-white py-3.5 rounded-xl font-black text-xs uppercase tracking-wider active:scale-95 transition-all shadow-md"
                    >
                      {driverUser?.renewalStatus === 'Pending' ? 'View Pending Renewal in Profile' : '📷 Upload Renewed Document Now'}
                    </button>
                  </div>
                ) : isOnline ? (
                  <button onClick={handleToggleHunting} className="w-full bg-red-50 text-red-600 py-4 rounded-2xl font-black text-base border border-red-200 active:scale-[0.98] transition-all shadow-sm">
                    Stop Finding (Go Offline)
                  </button>
                ) : (
                  <button onClick={handleToggleHunting} className="w-full bg-angkasBlue text-white py-4 rounded-2xl font-black text-lg shadow-[0_8px_25px_rgba(0,177,79,0.3)] hover:bg-emerald-500 active:scale-[0.98] transition-all">
                    {loading ? "Verifying GPS..." : "Start Finding Rides"}
                  </button>
                )}
              </div>
            {!isOnline ? ( <div className="flex flex-col items-center justify-center h-[50vh] text-slate-400"><IoPower className="text-6xl text-slate-300 mb-4" /><h2 className="text-xl font-bold text-slate-600 mb-2">You are Offline</h2><p className="text-sm text-center px-8">Tap the power button above to connect to the POSO dispatch network.</p></div> ) : loading ? ( 
    <div className="space-y-4">
      {[1, 2, 3].map(n => (
         <div key={n} className="bg-white p-5 rounded-3xl shadow-sm border border-slate-100 shrink-0 relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-full -translate-x-full animate-[shimmer_1.5s_infinite] bg-gradient-to-r from-transparent via-white/80 to-transparent z-10" style={{ willChange: 'transform' }}></div>
            <div className="flex items-center justify-between mb-4 relative z-0">
               <div className="h-4 w-1/3 bg-slate-200 rounded-full"></div>
               <div className="h-4 w-1/4 bg-slate-200 rounded-full"></div>
            </div>
            <div className="flex items-center space-x-4 mb-4 relative z-0">
               <div className="w-12 h-12 rounded-full bg-slate-200 shrink-0"></div>
               <div className="flex-1 space-y-3">
                  <div className="h-4 w-full bg-slate-200 rounded-full"></div>
                  <div className="h-3 w-2/3 bg-slate-200 rounded-full"></div>
               </div>
            </div>
            <div className="h-12 w-full bg-slate-200 rounded-2xl mt-2 relative z-0"></div>
         </div>
      ))}
    </div>
) : bookings.length === 0 ? ( <div className="flex flex-col items-center justify-center h-[50vh] text-slate-400"><div className="relative w-24 h-24 bg-emerald-50 rounded-full flex items-center justify-center mb-4"><div className="absolute w-full h-full border-4 border-angkasBlue rounded-full border-t-transparent animate-spin"></div><span className="text-3xl">🛺</span></div><h2 className="text-lg font-bold text-slate-700">Listening for passengers...</h2><p className="text-xs mt-1">Make sure your phone volume is up.</p></div> ) : (
              bookings.map((booking) => (
                <div key={booking._id} className="bg-white rounded-2xl p-5 shadow-lg border border-slate-100 relative overflow-hidden animate-slide-up">
                  <div className="absolute top-0 right-0 bg-orange-100 text-orange-600 px-3 py-1 rounded-bl-xl text-[10px] font-bold uppercase tracking-wider">{booking.status}</div>
                  <div className="flex items-center space-x-3 mb-5">
                      <div className="w-12 h-12 bg-slate-100 rounded-full flex items-center justify-center text-slate-500 border border-slate-200">
                          <IoPerson className="text-xl" />
                      </div>
                      <div>
                          <h3 className="font-bold text-slate-800 text-lg blur-[3px] select-none leading-none">Verified Passenger</h3>
                          <div className="flex items-center space-x-2 mt-1">
                              <span className="bg-slate-100 text-slate-700 text-[10px] font-bold px-1.5 py-0.5 rounded border border-slate-200">
                                👥 {booking.passengerCount || 1} PAX
                              </span>
                              <span className="bg-green-100 text-green-700 text-[10px] font-bold px-1.5 py-0.5 rounded">CASH</span>
                          </div>
                      </div>
                  </div>
                  <div className="relative pl-4 border-l-2 border-dashed border-slate-200 ml-2 mb-6 space-y-6"><div className="relative"><div className="absolute -left-[25px] top-0 w-6 h-6 bg-emerald-50 rounded-full flex items-center justify-center border border-emerald-100"><div className="w-2.5 h-2.5 bg-angkasBlue rounded-full"></div></div><div><p className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Pickup</p><p className="text-sm font-semibold text-slate-800 leading-tight">{booking.pickupLocation}</p></div></div><div className="relative"><div className="absolute -left-[25px] top-0 w-6 h-6 bg-orange-50 rounded-full flex items-center justify-center border border-orange-100"><div className="w-2.5 h-2.5 bg-orange-500 rounded-full"></div></div><div><p className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Dropoff</p><p className="text-sm font-semibold text-angkasBlue leading-tight">{booking.dropoffLocation}</p></div></div>
                  
                  {booking.passengerNote && (
                     <div className="relative mt-4">
                        <div className="absolute -left-[25px] top-0 w-6 h-6 bg-blue-50 rounded-full flex items-center justify-center border border-blue-100"><span className="text-[10px]">📝</span></div>
                        <div><p className="text-[10px] text-angkasBlue uppercase font-bold tracking-wider">Passenger Note</p><p className="text-sm font-medium text-slate-600 italic">"{booking.passengerNote}"</p></div>
                     </div>
                  )}
</div>
                  
                  <div className="pt-4 border-t border-slate-100">
                    <div className="flex items-center justify-between mb-4">
                        <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Total Fare</p>
                        <p className="text-3xl font-black text-angkasBlue">₱ {booking.fare}</p>
                    </div>
                    <div className="flex items-center space-x-3">
                        <button onClick={() => handleReject(booking._id)} className="w-14 h-14 shrink-0 bg-red-50 text-red-500 rounded-2xl hover:bg-red-100 active:scale-95 transition-colors flex items-center justify-center"><IoTrashOutline className="text-2xl" /></button>
                        <div className="flex-1">
                           <SwipeButton text="Swipe to Accept" onAction={() => handleAccept(booking)} colorClass="bg-angkasBlue" trackClass="bg-emerald-50" />
                        </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'history' && (() => {
            const now = new Date();
            const filteredHistory = completedHistory.filter(ride => {
                if (!ride.createdAt) return false; // === THE FIX: Ignore corrupted DB entries ===
                const rideDate = new Date(ride.createdAt);
                
                if (historyFilter === 'Today') return rideDate.toDateString() === now.toDateString();
                if (historyFilter === 'Week') {
                    // === THE FIX: Prevent 'now' mutation which crashes the loop ===
                    const firstDay = new Date(now.getTime());
                    firstDay.setDate(now.getDate() - now.getDay());
                    return rideDate >= firstDay;
                }
                if (historyFilter === 'Month') return rideDate.getMonth() === now.getMonth() && rideDate.getFullYear() === now.getFullYear();
                if (historyFilter === 'Custom' && customDate.start && customDate.end) {
                    const startDate = new Date(customDate.start);
                    startDate.setHours(0, 0, 0, 0);
                    const endDate = new Date(customDate.end);
                    endDate.setHours(23, 59, 59, 999);
                    return rideDate >= startDate && rideDate <= endDate;
                }
                return true; 
            });
            const filteredEarnings = filteredHistory.reduce((sum, ride) => sum + (Number(ride.fare) || 0), 0);

            return (
          <div className="p-4 space-y-6 animate-fade-in">
            <div className="flex justify-between items-center bg-white p-3 rounded-xl border border-slate-200 shadow-sm">
               <h3 className="text-xs font-black text-slate-500 uppercase tracking-widest ml-1 flex items-center"><IoTime className="mr-1 text-angkasBlue"/> Report Filter</h3>
               <select value={historyFilter} onChange={(e) => setHistoryFilter(e.target.value)} className="bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold rounded-lg px-3 py-1.5 outline-none focus:border-angkasBlue cursor-pointer">
                  <option value="Today">Today</option>
                  <option value="Week">This Week</option>
                  <option value="Month">This Month</option>
                  <option value="Custom">Custom Range</option>
                  <option value="All">All Time</option>
               </select>
            </div>

            {historyFilter === 'Custom' && (
                <div className="flex space-x-2 bg-white p-3 rounded-xl border border-slate-200 shadow-sm animate-fade-in mb-4">
                    <div className="flex-1">
                        <label className="block text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">Start Date</label>
                        <input type="date" value={customDate.start} onChange={e => setCustomDate({...customDate, start: e.target.value})} className="w-full bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold rounded-lg p-2 outline-none focus:border-angkasBlue" />
                    </div>
                    <div className="flex-1">
                        <label className="block text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">End Date</label>
                        <input type="date" value={customDate.end} onChange={e => setCustomDate({...customDate, end: e.target.value})} className="w-full bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold rounded-lg p-2 outline-none focus:border-angkasBlue" />
                    </div>
                </div>
            )}

            <div className="grid grid-cols-2 gap-4"><div className="bg-angkasBlue text-white p-5 rounded-2xl shadow-lg relative overflow-hidden"><IoWallet className="absolute -bottom-4 -right-4 text-7xl text-white/10" /><p className="text-[10px] font-bold text-slate-300 uppercase tracking-wider mb-1">Filtered Earnings</p><h2 className="text-3xl font-black">₱ {filteredEarnings}</h2></div><div className="bg-white border border-slate-200 p-5 rounded-2xl shadow-sm"><p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Filtered Rides</p><h2 className="text-3xl font-black text-slate-800">{filteredHistory.length}</h2></div></div>
            <div>
              <div className="flex justify-between items-end mb-4"><h3 className="text-xs font-black text-slate-500 uppercase tracking-widest ml-1">Activity Log</h3><button onClick={() => fetchDriverHistory(driverUser?.id || driverUser?._id)} className="text-angkasBlue text-[10px] font-bold uppercase tracking-wider bg-emerald-50 px-3 py-1 rounded-full active:scale-95 transition-transform">Sync Database</button></div>
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
                {filteredHistory.length === 0 ? ( 
                   <div className="p-8 text-center text-slate-400"><IoTime className="text-4xl mx-auto mb-2 opacity-50" /><p className="font-bold">No rides found for this time period.</p></div> 
                ) : ( 
                   filteredHistory.map((ride) => ( 
                   <div key={ride._id} className="p-4 flex flex-col hover:bg-slate-50 transition-colors cursor-pointer" onClick={() => setSelectedReceipt(ride)}>
                      <div className="flex justify-between items-start w-full">
                          <div className="flex items-center space-x-3">
                             <div className="w-10 h-10 bg-green-50 text-green-600 rounded-full flex items-center justify-center shrink-0"><IoCheckmarkCircle className="text-xl" /></div>
                             <div className="truncate pr-2">
                                <p className="font-bold text-sm text-slate-800 truncate">{ride.dropoffLocation}</p>
                                <p className="text-[10px] text-slate-400">{ride.createdAt ? new Date(ride.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Unknown Time'} • {ride.passengerName}</p>
                             </div>
                          </div>
                          <div className="flex flex-col items-end shrink-0">
                             <span className="font-black text-angkasBlue">₱ {ride.fare}</span>
                             <button 
                                onClick={(e) => { e.stopPropagation(); setDriverReport({ isOpen: true, bookingId: ride._id, passengerName: ride.passengerName, type: '', text: '' }); }} 
                                className="bg-red-50 text-red-500 p-2 rounded-lg hover:bg-red-100 transition-colors mt-2"
                                title="Report Passenger"
                             >
                                <IoWarning />
                             </button>
                          </div>
                      </div>
                   </div> 
                   )) 
                )}
              </div>
            </div>
          </div>
          );
        })()}

        {activeTab === 'profile' && (
          <div className="p-4 space-y-6 animate-fade-in">
            <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-200 text-center relative overflow-hidden">
              <div className="w-24 h-24 bg-slate-100 rounded-full mx-auto mb-4 border-4 border-white shadow-lg flex items-center justify-center text-4xl text-slate-400 overflow-hidden">{driverUser?.profilePic ? ( <img src={driverUser.profilePic} alt="Driver" className="w-full h-full object-cover" /> ) : ( driverUser?.firstName?.charAt(0) || <IoPerson /> )}</div>
              <h2 className="text-2xl font-black text-slate-800">{driverUser?.firstName} {driverUser?.lastName}</h2>
              <p className="text-sm font-bold text-angkasBlue tracking-wider mt-1">BODY NO: {driverUser?.bodyNo || 'N/A'}</p>
              <div className="mt-4 inline-block bg-green-100 text-green-700 px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider">{driverUser?.driverStatus || 'Account Active'}</div>
            </div>

            <div>
              <div className="flex justify-between items-center mb-3 ml-1">
                <h3 className="text-xs font-black text-slate-500 uppercase tracking-widest">POSO Compliance & Renewal Vault</h3>
                {driverUser?.renewalStatus === 'Pending' && (
                  <span className="bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase">
                    🟡 Renewal Under POSO Audit
                  </span>
                )}
              </div>

              {driverUser?.renewalStatus === 'Rejected' && driverUser?.renewalRejectionReason && (
                <div className="mb-3 bg-red-50 border border-red-200 p-3.5 rounded-2xl text-xs font-bold text-red-800">
                  ⚠️ Renewal Returned by POSO: "{driverUser.renewalRejectionReason}" — Please re-upload a clear photo below.
                </div>
              )}

              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
                {[
                  { 
                    key: 'license', 
                    title: "Driver's License", 
                    exp: driverUser?.licenseExpiry, 
                    url: driverUser?.pendingRenewal?.licensePic || driverUser?.licensePic,
                    secondUrl: null
                  },
                  { 
                    key: 'orcr', 
                    title: "Tricycle OR/CR", 
                    exp: driverUser?.orCrExpiry, 
                    url: driverUser?.pendingRenewal?.orPic || driverUser?.orPic || driverUser?.orcrPic,
                    secondUrl: driverUser?.pendingRenewal?.crPic || driverUser?.crPic || driverUser?.orcrPic
                  },
                  { 
                    key: 'franchise', 
                    title: "Calasiao MTOP Franchise Permit", 
                    exp: driverUser?.franchisePermitExpiry, 
                    url: driverUser?.pendingRenewal?.franchisePic || driverUser?.franchisePic,
                    secondUrl: null
                  }
                ].map(doc => {
                  const st = getComplianceStatus(doc.exp);
                  return (
                    <div key={doc.key} className="p-4 flex justify-between items-center gap-2">
                      <div className="flex items-center space-x-3 min-w-0">
                        <IoDocumentText className={`text-xl shrink-0 ${st.isExpired ? 'text-red-500 animate-pulse' : 'text-slate-400'}`} />
                        <div className="truncate">
                          <p className="font-black text-sm text-slate-800 truncate">{doc.title}</p>
                          <p className={`text-xs ${st.color}`}>{st.text}</p>
                        </div>
                      </div>
                      <div className="flex items-center space-x-1.5 shrink-0">
                        {(doc.url || doc.secondUrl) && (
                          <button
                            type="button"
                            onClick={() => setSelectedReceipt({ 
                              isDocPreview: true, 
                              title: doc.title, 
                              url: doc.url || doc.secondUrl,
                              orUrl: doc.url,
                              crUrl: doc.secondUrl,
                              activeSubTab: 'or'
                            })}
                            className="px-2.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-xl active:scale-95 transition-all flex items-center space-x-1 text-[11px] font-black"
                            title="View Uploaded Document Photo"
                          >
                            <IoEye className="text-sm text-angkasBlue" />
                            <span>View</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openRenewalSheet(doc.key)}
                          className="px-3 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl font-black text-[11px] uppercase tracking-wider active:scale-95 transition-all"
                        >
                          Renew
                        </button>
                        {st.icon}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <button onClick={() => setShowPasswordModal(true)} className="w-full bg-slate-50 text-slate-600 font-bold py-3.5 rounded-xl border border-slate-200 hover:bg-slate-100 active:scale-95 transition-all flex items-center justify-center space-x-2">
              <IoLockClosed className="text-lg" /> <span>Change Security Password</span>
            </button>

            <button onClick={handleLogout} className="w-full bg-red-50 text-red-600 py-4 rounded-2xl font-bold flex items-center justify-center space-x-2 border border-red-100 hover:bg-red-100 transition-colors">
              <IoLogOut className="text-xl" /> <span>Sign Out of Vehicle</span>
            </button>
          </div>
        )}
      </div>

      <div className="absolute bottom-0 w-full max-w-md bg-white border-t border-slate-200 pb-safe pt-2 px-6 shadow-[0_-10px_40px_rgba(0,0,0,0.05)] z-50">
        <div className="flex justify-between items-center pb-2">
          <button onClick={() => setActiveTab('history')} className={`flex flex-col items-center p-2 transition-colors ${activeTab === 'history' ? 'text-angkasBlue' : 'text-slate-400 hover:text-slate-600'}`}><IoTime className="text-2xl mb-1" /><span className="text-[10px] font-bold tracking-wide">History</span></button>
          <button onClick={() => setActiveTab('radar')} className="relative -top-6 flex flex-col items-center"><div className={`w-16 h-16 rounded-full flex items-center justify-center text-3xl text-white shadow-xl transition-transform active:scale-95 ${activeTab === 'radar' ? 'bg-angkasBlue shadow-blue-500/40' : 'bg-slate-800 shadow-slate-900/40'}`}><IoNavigate /></div><span className={`text-[10px] font-bold tracking-wide mt-2 ${activeTab === 'radar' ? 'text-angkasBlue' : 'text-slate-400'}`}>Radar</span></button>
          <button onClick={() => setActiveTab('profile')} className={`flex flex-col items-center p-2 transition-colors ${activeTab === 'profile' ? 'text-angkasBlue' : 'text-slate-400 hover:text-slate-600'}`}><IoPerson className="text-2xl mb-1" /><span className="text-[10px] font-bold tracking-wide">Profile</span></button>
        </div>
      </div>

      {driverReport.isOpen && (
         <div className="absolute inset-0 bg-slate-900/60 z-[700] flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in">
             <div className="bg-white w-full rounded-3xl p-6 shadow-2xl animate-slide-up">
                <div className="flex items-center space-x-2 mb-2">
                    <IoWarning className="text-red-500 text-3xl" />
                    <h3 className="font-black text-xl text-slate-900">
                      {driverReport.bookingId ? 'Report Passenger' : 'Report Issue to POSO'}
                    </h3>
                </div>
                <p className="text-xs text-slate-500 mb-4 font-medium">
                  {driverReport.bookingId 
                    ? `Was ${driverReport.passengerName} abusive, aggressive, or attempting a scam? Submit a formal report to POSO.`
                    : 'Submit an official support ticket, lost item report, or safety concern directly to the POSO Command Center.'}
                </p>
                
                <select 
                   className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-4 text-sm font-bold text-slate-800 mb-3 outline-none focus:border-red-500 focus:ring-4 focus:ring-red-100 transition-all appearance-none cursor-pointer"
                   value={driverReport.type}
                   onChange={(e) => setDriverReport({...driverReport, type: e.target.value})}
                >
                   <option value="" disabled>-- Select Category --</option>
                   {driverReport.bookingId ? (
                     <>
                       <option value="Unpaid / Shortchanged Fare">Unpaid / Shortchanged Fare</option>
                       <option value="Rude / Aggressive Passenger">Rude / Aggressive Passenger</option>
                       <option value="Damaged Tricycle">Damaged Tricycle</option>
                       <option value="No Show / Scam Booking">No Show / Scam Booking</option>
                       <option value="Lost Item">Passenger Left Item Behind</option>
                       <option value="Other">Other</option>
                     </>
                   ) : (
                     <>
                       <option value="General Inquiry">General LGU Inquiry</option>
                       <option value="Lost Item">Found Passenger Item (Surrender to POSO)</option>
                       <option value="Safety Issue">Road Hazard / Safety Incident</option>
                       <option value="App Bug">App Glitch / Technical Issue</option>
                       <option value="Other">Other Concern</option>
                     </>
                   )}
                </select>

                <textarea 
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-4 text-sm font-medium text-slate-800 mb-6 outline-none focus:border-red-500 focus:ring-4 focus:ring-red-100 transition-all resize-none" 
                    rows="4" 
                    placeholder="Provide clear details for the POSO desk officer..." 
                    value={driverReport.text}
                    onChange={(e) => setDriverReport({...driverReport, text: e.target.value})}
                ></textarea>
                
                <div className="flex space-x-3">
                    <button onClick={() => setDriverReport({ isOpen: false, bookingId: null, passengerName: '', type: '', text: '' })} className="flex-1 py-3.5 text-slate-600 font-bold bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors">Cancel</button>
                    <button onClick={submitDriverReport} className="flex-1 py-3.5 text-white font-bold bg-red-500 hover:bg-red-600 active:scale-95 shadow-lg shadow-red-500/30 rounded-xl transition-all">Submit Ticket</button>
                </div>
             </div>
         </div>
      )}

      {selectedReceipt && selectedReceipt.isDocPreview && (
        <div className="fixed inset-0 bg-slate-950/95 z-[850] flex flex-col justify-between p-6 pt-14 pb-10 backdrop-blur-md animate-fade-in" onClick={() => setSelectedReceipt(null)}>
          <div className="space-y-3" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center text-white">
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400 block">Uploaded KYC Credential</span>
                <h3 className="text-lg font-black">{selectedReceipt.title}</h3>
              </div>
              <button onClick={() => setSelectedReceipt(null)} className="p-2.5 bg-white/10 rounded-full text-white">
                <IoClose className="text-2xl" />
              </button>
            </div>

            {/* OR / CR SWITCHER TABS WHEN VIEWING TRICYCLE OR/CR */}
            {selectedReceipt.orUrl && selectedReceipt.crUrl && (
              <div className="flex bg-slate-800 p-1.5 rounded-2xl space-x-2 border border-slate-700">
                <button
                  type="button"
                  onClick={() => setSelectedReceipt(prev => ({ ...prev, activeSubTab: 'or', url: prev.orUrl }))}
                  className={`flex-1 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider transition-all ${
                    selectedReceipt.activeSubTab === 'or' ? 'bg-angkasBlue text-white shadow' : 'text-slate-400'
                  }`}
                >
                  1. Official Receipt (OR)
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedReceipt(prev => ({ ...prev, activeSubTab: 'cr', url: prev.crUrl }))}
                  className={`flex-1 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider transition-all ${
                    selectedReceipt.activeSubTab === 'cr' ? 'bg-angkasBlue text-white shadow' : 'text-slate-400'
                  }`}
                >
                  2. Cert. of Reg. (CR)
                </button>
              </div>
            )}
          </div>

          <div className="flex-1 flex items-center justify-center overflow-auto my-4" onClick={e => e.stopPropagation()}>
            {selectedReceipt.url?.toLowerCase().endsWith('.pdf') ? (
              <iframe src={selectedReceipt.url} title={selectedReceipt.title} className="w-full h-full bg-white rounded-2xl" />
            ) : (
              <img src={selectedReceipt.url} alt={selectedReceipt.title} className="max-w-full max-h-[72vh] object-contain rounded-2xl shadow-2xl border border-white/15" />
            )}
          </div>

          <button onClick={() => setSelectedReceipt(null)} className="w-full py-4 bg-angkasBlue text-white font-black rounded-2xl">
            Close Preview
          </button>
        </div>
      )}

      {selectedReceipt && !selectedReceipt.isDocPreview && (
         <div className="absolute inset-0 bg-slate-900/60 z-[500] flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in" onClick={() => setSelectedReceipt(null)}>
             <div className="bg-white w-full max-w-sm rounded-3xl p-6 shadow-2xl animate-slide-up relative" onClick={e => e.stopPropagation()}>
                <button onClick={() => setSelectedReceipt(null)} className="absolute top-4 right-4 w-8 h-8 bg-slate-100 text-slate-500 rounded-full flex items-center justify-center hover:bg-slate-200 transition-colors">
                    <IoClose className="text-lg" />
                </button>
                <div className="text-center mb-6">
                    <div className="w-16 h-16 bg-green-50 text-green-500 rounded-full flex items-center justify-center text-3xl mx-auto mb-3 shadow-inner border-2 border-white">
                        <IoCheckmarkCircle />
                    </div>
                    <h3 className="font-black text-xl text-slate-900 tracking-tight">Digital Receipt</h3>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">
                        {new Date(selectedReceipt.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </p>
                </div>
                
                <div className="bg-slate-50 border border-slate-100 rounded-2xl p-5 space-y-4 mb-6 relative overflow-hidden">
                    <div className="absolute -left-2 top-1/2 -translate-y-1/2 w-4 h-4 bg-white rounded-full shadow-inner"></div>
                    <div className="absolute -right-2 top-1/2 -translate-y-1/2 w-4 h-4 bg-white rounded-full shadow-inner"></div>
                    
                    <div>
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Passenger</p>
                        <p className="font-black text-slate-800">{selectedReceipt.passengerName}</p>
                    </div>
                    <div className="border-t border-dashed border-slate-200"></div>
                    <div>
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Route</p>
                        <p className="text-sm font-bold text-slate-700 leading-tight mb-2"><span className="text-emerald-500 mr-1">●</span> {selectedReceipt.pickupLocation}</p>
                        <p className="text-sm font-bold text-angkasBlue leading-tight"><span className="text-angkasBlue mr-1">📍</span> {selectedReceipt.dropoffLocation}</p>
                    </div>
                    {selectedReceipt.feedback && (
                        <>
                            <div className="border-t border-dashed border-slate-200"></div>
                            <div>
                                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Passenger Comment</p>
                                <p className="text-sm font-medium text-slate-600 italic">"{selectedReceipt.feedback}"</p>
                            </div>
                        </>
                    )}
                </div>
                
                <div className="flex justify-between items-center bg-emerald-50 border border-emerald-100 p-4 rounded-xl shadow-sm">
                    <span className="font-bold text-emerald-800 text-sm">Cash Collected</span>
                    <span className="text-3xl font-black text-angkasBlue">₱{selectedReceipt.fare}</span>
                </div>
             </div>
         </div>
      )}

      {showPasswordModal && (
        <div className="absolute inset-0 z-[500] flex flex-col justify-end">
          <div className={`absolute inset-0 bg-slate-900/80 backdrop-blur-md ${forceChange ? '' : 'cursor-pointer'}`} onClick={() => !forceChange && setShowPasswordModal(false)}></div>
          <div className="bg-white rounded-t-3xl shadow-2xl w-full p-6 animate-slide-up z-10 relative pb-safe">
             {forceChange && (
               <div className="absolute -top-12 left-1/2 -translate-x-1/2 bg-red-500 text-white w-16 h-16 rounded-full flex items-center justify-center border-4 border-white shadow-lg animate-pulse">
                 <IoWarning className="text-3xl" />
               </div>
             )}
             
             <h3 className="text-xl font-black text-slate-800 mb-2 mt-2">
               {forceChange ? "Security Alert" : "Update Password"}
             </h3>
             <p className="text-xs font-medium text-slate-500 mb-6">
               {forceChange ? "You are using a temporary POSO password. Please create a new secure password to unlock your dashboard." : "Create a new secure password for your account."}
             </p>
             
             <div className="relative mb-4">
                 <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Current Password</label>
                 <input type={showPwd ? "text" : "password"} placeholder="••••••••" value={pwdForm.current} onChange={e => setPwdForm({...pwdForm, current: e.target.value})} className="w-full p-3.5 pr-12 bg-gray-50 border border-slate-200 rounded-xl font-bold outline-none focus:border-angkasBlue" />
                 <button type="button" onClick={() => setShowPwd(!showPwd)} className="absolute right-4 top-[30px] text-xl text-slate-400 hover:text-angkasBlue">
                     {showPwd ? <IoEyeOff /> : <IoEye />}
                 </button>
             </div>

             <div className="relative mb-4">
                 <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">New Password</label>
                 <input type={showPwd ? "text" : "password"} placeholder="••••••••" value={pwdForm.new} onChange={e => setPwdForm({...pwdForm, new: e.target.value})} className="w-full p-3.5 bg-gray-50 border border-slate-200 rounded-xl font-bold outline-none focus:border-angkasBlue" />
             </div>

             <div className="relative mb-6">
                 <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Confirm New Password</label>
                 <input type={showPwd ? "text" : "password"} placeholder="••••••••" value={pwdForm.confirm} onChange={e => setPwdForm({...pwdForm, confirm: e.target.value})} className="w-full p-3.5 bg-gray-50 border border-slate-200 rounded-xl font-bold outline-none focus:border-angkasBlue" />
             </div>
             
             <div className="flex space-x-3">
               {!forceChange && (
                   <button onClick={() => setShowPasswordModal(false)} className="flex-1 py-3.5 rounded-xl font-bold bg-slate-100 text-slate-600 hover:bg-slate-200">Cancel</button>
               )}
               <button onClick={executePasswordChange} disabled={pwdLoading} className="flex-1 py-3.5 rounded-xl font-bold bg-angkasBlue text-white hover:bg-emerald-600 shadow-lg active:scale-95 transition-transform disabled:bg-gray-400">
                 {pwdLoading ? "Saving..." : "Save New Password"}
               </button>
             </div>
          </div>
        </div>
      )}

      {/* === POSO OFFICIAL INBOX BOTTOM SHEET MODAL === */}
      {isInboxOpen && (
        <div className="fixed inset-0 z-[600] flex flex-col justify-end animate-fade-in">
          <div className="absolute inset-0 bg-slate-900/70 backdrop-blur-sm" onClick={() => setIsInboxOpen(false)}></div>
          <div className="bg-white rounded-t-3xl shadow-2xl w-full max-h-[82dvh] flex flex-col z-10 relative pb-safe animate-slide-up overflow-hidden">
            <div className="p-5 bg-emerald-950 text-white flex justify-between items-center shrink-0">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-amber-400 text-emerald-950 flex items-center justify-center text-xl font-black">
                  <IoMail />
                </div>
                <div>
                  <h3 className="font-black text-base tracking-tight">POSO Official Inbox</h3>
                  <p className="text-[10px] font-bold text-emerald-300 uppercase tracking-widest">Disciplinary & Compliance Notices</p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setIsInboxOpen(false)} 
                className="w-11 h-11 rounded-full bg-white/10 flex items-center justify-center text-white active:scale-90 transition-transform"
              >
                <IoClose className="text-xl" />
              </button>
            </div>

            {/* INBOX ACTION BAR: REPORT ISSUE TO POSO */}
            <div className="bg-slate-100 p-3 px-5 flex justify-between items-center border-b border-slate-200 shrink-0">
               <span className="text-xs font-bold text-slate-600">Need LGU Assistance?</span>
               <button 
                  type="button"
                  onClick={() => {
                     setIsInboxOpen(false);
                     setDriverReport({ isOpen: true, bookingId: null, passengerName: 'POSO General Desk', type: 'General Inquiry', text: '' });
                  }}
                  className="bg-emerald-600 text-white text-xs font-black px-3.5 py-1.5 rounded-xl shadow-sm hover:bg-emerald-700 active:scale-95 transition-all"
               >
                  + Report Issue to POSO
               </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50">
              {notifications.length === 0 ? (
                <div className="py-16 text-center text-slate-400">
                  <IoMail className="text-5xl mx-auto mb-2 opacity-40" />
                  <p className="font-bold text-sm text-slate-600">No Official Notices</p>
                  <p className="text-xs text-slate-400 mt-1">Your POSO compliance and disciplinary inbox is clear.</p>
                </div>
              ) : (
                notifications.map((notif, idx) => (
                  <div 
                    key={notif._id || idx} 
                    className={`p-4 rounded-2xl border shadow-sm bg-white ${
                      notif.type === 'warning' 
                        ? 'border-l-4 border-l-red-500 border-slate-200' 
                        : notif.type === 'success'
                        ? 'border-l-4 border-l-emerald-500 border-slate-200'
                        : 'border-l-4 border-l-blue-500 border-slate-200'
                    }`}
                  >
                    <div className="flex justify-between items-start mb-1.5">
                      <span className={`text-xs font-black uppercase tracking-wider ${
                        notif.type === 'warning' ? 'text-red-600' : notif.type === 'success' ? 'text-emerald-600' : 'text-blue-600'
                      }`}>
                        {notif.title}
                      </span>
                      <span className="text-[10px] font-bold text-slate-400 whitespace-nowrap ml-2">
                        {notif.createdAt ? new Date(notif.createdAt).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-slate-700 whitespace-pre-line leading-relaxed">
                      {notif.message}
                    </p>

                    {/* DRIVER IN-APP POSO MESSENGER BUTTON (NO CLUNKY NATIVE PROMPT) */}
                    {notif.ticketId && (
                      <div className="mt-3 pt-2.5 border-t border-slate-100 flex justify-end">
                        <button
                          type="button"
                          onClick={() => openDriverTicketChat(notif.ticketId)}
                          className="bg-emerald-950 text-amber-400 font-black text-[11px] uppercase tracking-wider px-4 py-2.5 rounded-xl active:scale-95 transition-all shadow-sm flex items-center space-x-1.5"
                        >
                          <IoMail className="text-sm" />
                          <span>Open POSO Chat / Reply</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="p-4 bg-white border-t border-slate-200 shrink-0">
              <button 
                type="button"
                onClick={() => setIsInboxOpen(false)} 
                className="w-full py-3.5 bg-slate-900 text-white rounded-xl font-black text-xs uppercase tracking-wider active:scale-95 transition-transform"
              >
                Close Inbox
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === MOBILE-NATIVE POSO TICKET MESSENGER BOTTOM SHEET (DRIVER) === */}
      {ticketChat.isOpen && (
        <div className="fixed inset-0 z-[750] flex flex-col justify-end animate-fade-in">
          <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm" onClick={() => setTicketChat({ isOpen: false, loading: false, ticket: null, replyText: '', sending: false })}></div>
          <div className="bg-white rounded-t-3xl shadow-2xl w-full max-h-[88dvh] flex flex-col z-10 relative pb-safe animate-slide-up overflow-hidden">
            
            <div className="p-5 bg-slate-900 text-white flex justify-between items-center shrink-0">
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest text-amber-400">
                  POSO Investigation Desk • {ticketChat.ticket ? `Status: ${ticketChat.ticket.status}` : 'Loading...'}
                </span>
                <h3 className="font-black text-base tracking-tight mt-0.5">
                  {ticketChat.ticket?.type || 'Official Ticket Thread'}
                </h3>
              </div>
              <button 
                type="button"
                onClick={() => setTicketChat({ isOpen: false, loading: false, ticket: null, replyText: '', sending: false })}
                className="w-11 h-11 rounded-full bg-white/10 flex items-center justify-center text-white active:scale-90"
              >
                <IoClose className="text-xl" />
              </button>
            </div>

            {ticketChat.loading ? (
              <div className="p-12 text-center text-slate-400 font-bold animate-pulse">Loading encrypted POSO thread...</div>
            ) : ticketChat.ticket ? (
              <>
                {ticketChat.ticket.bookingId && (
                  <div className="bg-emerald-50 px-5 py-3 border-b border-emerald-100 flex justify-between items-center text-xs shrink-0">
                    <div className="truncate pr-2">
                      <span className="text-[10px] font-black text-emerald-700 uppercase block">Trip Route</span>
                      <span className="font-bold text-slate-800 truncate">
                        {ticketChat.ticket.bookingId.pickupLocation} ➔ {ticketChat.ticket.bookingId.dropoffLocation}
                      </span>
                    </div>
                    <span className="font-black text-emerald-800 shrink-0">₱{ticketChat.ticket.bookingId.fare}</span>
                  </div>
                )}

                <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50">
                  {(ticketChat.ticket.messages || [])
                    .filter(m => m.targetChannel === 'driver')
                    .map((m, idx) => {
                      const isMe = m.senderRole === 'driver';
                      return (
                        <div key={idx} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                          <span className="text-[9px] font-black text-slate-400 uppercase mb-1 px-1">
                            {isMe ? 'You (Driver Statement)' : `${m.senderName} (POSO)`} • {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                          <div className={`max-w-[85%] p-3.5 rounded-2xl text-xs font-medium leading-relaxed shadow-sm ${
                            isMe ? 'bg-angkasBlue text-white rounded-br-none' : 'bg-white border border-slate-200 text-slate-800 rounded-bl-none'
                          }`}>
                            <p>{m.message}</p>
                            {m.attachmentUrl && (
                              <a href={m.attachmentUrl} target="_blank" rel="noreferrer" className="block mt-2">
                                <img src={m.attachmentUrl} alt="Attachment" className="max-h-44 rounded-xl border border-white/20 object-cover" />
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })}

                  {(ticketChat.ticket.messages || []).filter(m => m.targetChannel === 'driver').length === 0 && (
                    <div className="py-10 text-center text-slate-400 text-xs font-bold">
                      Submit your official counter-statement or photo evidence below. It will be transmitted directly to the POSO Investigating Officer.
                    </div>
                  )}
                </div>

                {ticketChat.ticket.status === 'Resolved' || ticketChat.ticket.status === 'Dismissed' ? (
                  <div className="p-4 bg-slate-100 border-t border-slate-200 text-center text-xs font-bold text-slate-500">
                    🔒 This case has been marked as {ticketChat.ticket.status} by POSO.
                  </div>
                ) : (
                  <div className="bg-white border-t border-slate-200 p-3 shrink-0 space-y-2">
                    {ticketChat.imagePreview && (
                      <div className="flex items-center space-x-3 bg-slate-100 p-2 rounded-xl border border-slate-200 w-max">
                        <img src={ticketChat.imagePreview} alt="Preview" className="w-11 h-11 rounded-lg object-cover" />
                        <span className="text-[10px] font-black text-emerald-700">Photo Attached</span>
                        <button
                          type="button"
                          onClick={() => setTicketChat(prev => ({ ...prev, imageFile: null, imagePreview: null }))}
                          className="p-1 bg-slate-300 rounded-full text-slate-700"
                        >
                          <IoClose />
                        </button>
                      </div>
                    )}
                    <form onSubmit={sendDriverTicketReply} className="flex space-x-2">
                      <label className="w-11 h-11 bg-slate-100 border border-slate-200 rounded-xl flex items-center justify-center text-angkasBlue cursor-pointer active:scale-90 transition-transform shrink-0">
                        <IoCamera className="text-xl" />
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              setTicketChat(prev => ({ ...prev, imageFile: file, imagePreview: URL.createObjectURL(file) }));
                            }
                          }}
                        />
                      </label>
                      <input
                        type="text"
                        placeholder="Type statement or attach photo to POSO..."
                        value={ticketChat.replyText}
                        onChange={e => setTicketChat(prev => ({ ...prev, replyText: e.target.value }))}
                        className="flex-1 p-3.5 bg-slate-100 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-angkasBlue"
                      />
                      <button
                        type="submit"
                        disabled={ticketChat.sending || (!ticketChat.replyText.trim() && !ticketChat.imageFile)}
                        className="px-5 bg-angkasBlue text-white font-black text-xs uppercase rounded-xl active:scale-95 transition-all disabled:opacity-50"
                      >
                        {ticketChat.sending ? '...' : 'Send'}
                      </button>
                    </form>
                  </div>
                )}
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* === IN-APP DRIVER DOCUMENT RENEWAL BOTTOM SHEET MODAL === */}
      {renewalModal.isOpen && (
        <div className="fixed inset-0 z-[800] flex flex-col justify-end animate-fade-in">
          <div 
            className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm" 
            onClick={() => !renewalModal.submitting && setRenewalModal(prev => ({ ...prev, isOpen: false }))}
          ></div>
          <div className="bg-white rounded-t-3xl shadow-2xl w-full p-6 z-10 relative pb-safe animate-slide-up space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest text-emerald-600 block">
                  POSO Credential Renewal
                </span>
                <h3 className="text-lg font-black text-slate-900">
                  {renewalModal.docType === 'license' && "Renew LTO Driver's License"}
                  {renewalModal.docType === 'orcr' && "Renew Tricycle LTO OR/CR"}
                  {renewalModal.docType === 'franchise' && "Renew Calasiao MTOP Franchise Permit"}
                </h3>
              </div>
              <button
                type="button"
                disabled={renewalModal.submitting}
                onClick={() => setRenewalModal(prev => ({ ...prev, isOpen: false }))}
                className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center text-slate-500"
              >
                <IoClose className="text-xl" />
              </button>
            </div>

            <form onSubmit={submitDocumentRenewal} className="space-y-4">
              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">
                  1. New Expiration Date *
                </label>
                <input
                  required
                  type="date"
                  min={new Date().toISOString().split('T')[0]}
                  max="2036-12-31"
                  value={renewalModal.newExpiry}
                  onChange={e => setRenewalModal(prev => ({ ...prev, newExpiry: e.target.value }))}
                  className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-sm text-slate-800 outline-none focus:border-angkasBlue"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">
                  {renewalModal.docType === 'orcr' ? '2A. Upload New LTO Official Receipt (OR) Photo *' : '2. Upload Clear Photo of Renewed Document *'}
                </label>
                <label className="w-full p-4 bg-emerald-50/70 border-2 border-dashed border-emerald-300 rounded-2xl flex items-center justify-center space-x-2 cursor-pointer text-xs font-black text-emerald-800 active:scale-95 transition-transform">
                  <IoCamera className="text-xl text-angkasBlue" />
                  <span>{renewalModal.file1 ? `✔ ${renewalModal.file1.name}` : 'Tap to Take Photo or Upload Image'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={e => {
                      const f = e.target.files?.[0];
                      if (f) setRenewalModal(prev => ({ ...prev, file1: f }));
                    }}
                  />
                </label>
              </div>

              {renewalModal.docType === 'orcr' && (
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">
                    2B. Upload Certificate of Registration (CR) Photo (Optional)
                  </label>
                  <label className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-center space-x-2 cursor-pointer text-xs font-bold text-slate-600">
                    <IoCamera className="text-lg text-slate-500" />
                    <span>{renewalModal.file2 ? `✔ ${renewalModal.file2.name}` : 'Attach Updated CR Photo (If Changed)'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={e => {
                        const f = e.target.files?.[0];
                        if (f) setRenewalModal(prev => ({ ...prev, file2: f }));
                      }}
                    />
                  </label>
                </div>
              )}

              <div className="bg-amber-50 border border-amber-200 p-3 rounded-xl text-[11px] font-bold text-amber-900">
                🔒 Your uploaded renewal will be sent directly to the POSO KYC Auditor. Once verified by a POSO officer, your new expiration date will take effect immediately.
              </div>

              <button
                type="submit"
                disabled={renewalModal.submitting}
                className="w-full py-4 bg-angkasBlue text-white font-black text-sm uppercase tracking-wider rounded-2xl shadow-lg active:scale-95 transition-all disabled:opacity-50"
              >
                {renewalModal.submitting ? 'Uploading to POSO Vault...' : 'Submit Renewal for POSO Verification'}
              </button>
            </form>
          </div>
        </div>
      )}

      <CustomModal 
        isOpen={modalConfig.isOpen} 
        type={modalConfig.type} 
        title={modalConfig.title} 
        message={modalConfig.message} 
        onConfirm={modalConfig.onConfirm} 
        onCancel={modalConfig.onCancel} 
        confirmText={modalConfig.confirmText} 
      />
    </div>
  );
}

export default DriverDashboard;