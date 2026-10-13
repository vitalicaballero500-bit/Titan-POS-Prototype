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
  IoLogOut, IoWarning, IoLockClosed, IoArrowForward, IoEye, IoEyeOff, IoClose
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

  // === THE FIX: DYNAMIC GEOFENCE SYNC (Same as Passenger screens) ===
  const [boundaryGeoJSON, setBoundaryGeoJSON] = useState(null);

  const getComplianceStatus = (dateString) => {
    if (!dateString) return { text: 'Missing Data', color: 'text-slate-400', icon: <IoWarning className="text-slate-400 text-xl" /> };
    const today = new Date();
    const expiry = new Date(dateString);
    const daysLeft = Math.ceil((expiry - today) / (1000 * 60 * 60 * 24));
    if (daysLeft < 0) return { text: 'Expired', color: 'text-red-500 font-bold', icon: <IoWarning className="text-red-500 text-xl animate-pulse" /> };
    if (daysLeft <= 30) return { text: `Expiring in ${daysLeft} days`, color: 'text-orange-500 font-bold', icon: <IoWarning className="text-orange-500 text-xl animate-pulse" /> };
    return { text: 'Valid', color: 'text-slate-400', icon: <IoCheckmarkCircle className="text-green-500 text-xl" /> };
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
              id: 'ride_requests', // The critical ID we will call later
              name: 'TricyCheck Ride Requests',
              description: 'High priority alerts for new passengers',
              importance: 5, // 5 = MAX PRIORITY (Rings & Vibrates)
              visibility: 1, // 1 = PUBLIC (Shows on lock screen)
              vibration: true,
              sound: 'default' 
          });
          console.log("🔔 Vibration Channel Successfully Forged.");
      } catch (error) {
          console.error("Failed to build notification channel", error);
      }
  };
  setupNotificationChannel();
  // ===============================================

  const activeBooking = localStorage.getItem("currentBookingId");
  if (activeBooking) {
      axios.get(`https://tricycheck-api.onrender.com/api/bookings/${activeBooking}`)
          .then(res => {
              const activeStatuses = ['accepted', 'in-transit', 'On Trip', 'in_progress'];
              if (activeStatuses.includes(res.data.status)) {
                  navigate('/driver-ride', { replace: true });
              } else {
                  localStorage.removeItem("currentBookingId");
              }
          })
          .catch(() => localStorage.removeItem("currentBookingId"));
  }

  const fetchUserData = async () => {
      const storedUser = JSON.parse(localStorage.getItem('user') || '{}');
      if (storedUser.id || storedUser._id) {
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
                      socket.emit('driver_location_update', {
                          driverId: driverUser?.id || driverUser?._id,
                          driverName: `${driverUser?.firstName} ${driverUser?.lastName}`,
                          bodyNo: driverUser?.bodyNo,
                          homeToda: driverUser?.homeToda,
                          lat: position.coords.latitude,
                          lng: position.coords.longitude,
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
      if (!driverReport.type) return showModal('warning', 'Missing Category', 'Please select a violation category.');
      if (!driverReport.text.trim()) return showModal('warning', 'Empty Report', 'Please describe the issue.');
      try {
          await axios.post('https://tricycheck-api.onrender.com/api/tickets', {
              driverId: driverUser.id || driverUser._id,
              bookingId: driverReport.bookingId,
              type: driverReport.type,
              priority: 'High',
              description: `Report against passenger [${driverReport.passengerName}]: ${driverReport.text}`
          });
          setDriverReport({ isOpen: false, bookingId: null, passengerName: '', type: '', text: '' });
          showModal('success', 'Report Submitted', 'POSO has received your report and will investigate the passenger.');
      } catch (error) {
          showModal('error', 'Report Failed', 'Failed to submit the report. Check connection.');
      }
  };

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-slate-50 flex flex-col overflow-hidden shadow-2xl relative">
      
      <div className={`pt-12 pb-6 px-6 shadow-md z-10 shrink-0 transition-colors duration-500 rounded-b-[30px] ${ activeTab === 'radar' ? (isOnline ? 'bg-angkasBlue text-white' : 'bg-slate-800 text-white') : 'bg-white text-slate-800 border-b border-slate-200' }`}>
        <div className="flex justify-between items-center pt-safe">
          <div>
              <h1 className="font-black text-2xl tracking-tight">{activeTab === 'radar' && 'Booking Radar'}{activeTab === 'history' && 'Earnings & History'}{activeTab === 'profile' && 'Driver Profile'}</h1>
              {activeTab === 'radar' && (
                <div className="flex items-center space-x-2 mt-2">
                  {isOnline ? (<><div className="relative flex h-3 w-3"><span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span><span className="relative inline-flex rounded-full h-3 w-3 bg-green-500"></span></div><p className="text-emerald-100 text-sm font-medium">Live • {bookings.length} Request(s)</p></>) : (<><div className="w-3 h-3 rounded-full bg-slate-500"></div><p className="text-slate-400 text-sm font-medium">Offline</p></>)}
                </div>
              )}
              {activeTab !== 'radar' && <p onClick={handleSecretClick} className="text-sm font-medium text-slate-500 mt-1 select-none cursor-pointer hover:text-angkasBlue transition-colors">POSO Calasiao Regulated</p>}
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto pb-24 relative">
        {activeTab === 'radar' && (
          <div className="p-4 space-y-4 animate-fade-in">
              <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 flex flex-col space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3"><div className="w-10 h-10 bg-emerald-50 text-emerald-500 rounded-full flex items-center justify-center text-xl shrink-0"><IoNavigate /></div><div className="truncate pr-2"><p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Status</p><p className="text-sm font-black text-slate-800 truncate">Boundaryless Mode</p></div></div>
                  <div className="text-right shrink-0"><p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Region</p><p className={`text-xl font-black text-angkasBlue`}>Calasiao</p></div>
                </div>
                {isOnline ? (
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
              <h3 className="text-xs font-black text-slate-500 uppercase tracking-widest mb-4 ml-1">POSO Compliance Vault</h3>
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
                <div className="p-4 flex justify-between items-center"><div className="flex items-center space-x-3"><IoDocumentText className="text-slate-400 text-xl" /><div><p className="font-bold text-sm text-slate-800">Driver's License</p><p className={`text-xs ${getComplianceStatus(driverUser?.licenseExpiry).color}`}>{getComplianceStatus(driverUser?.licenseExpiry).text}</p></div></div>{getComplianceStatus(driverUser?.licenseExpiry).icon}</div>
                <div className="p-4 flex justify-between items-center"><div className="flex items-center space-x-3"><IoDocumentText className="text-slate-400 text-xl" /><div><p className="font-bold text-sm text-slate-800">Tricycle OR/CR</p><p className={`text-xs ${getComplianceStatus(driverUser?.orCrExpiry).color}`}>{getComplianceStatus(driverUser?.orCrExpiry).text}</p></div></div>{getComplianceStatus(driverUser?.orCrExpiry).icon}</div>
                <div className="p-4 flex justify-between items-center"><div className="flex items-center space-x-3"><IoDocumentText className="text-slate-400 text-xl" /><div><p className="font-bold text-sm text-slate-800">Franchise Permit</p><p className={`text-xs ${getComplianceStatus(driverUser?.franchisePermitExpiry).color}`}>{getComplianceStatus(driverUser?.franchisePermitExpiry).text}</p></div></div>{getComplianceStatus(driverUser?.franchisePermitExpiry).icon}</div>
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
         <div className="absolute inset-0 bg-slate-900/60 z-[500] flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in">
             <div className="bg-white w-full rounded-3xl p-6 shadow-2xl animate-slide-up">
                <div className="flex items-center space-x-2 mb-2">
                    <IoWarning className="text-red-500 text-3xl" />
                    <h3 className="font-black text-xl text-slate-900">Report Passenger</h3>
                </div>
                <p className="text-xs text-slate-500 mb-4 font-medium">Was {driverReport.passengerName} abusive, aggressive, or attempting a scam? Submit a formal report to POSO.</p>
                
                <select 
                   className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-4 text-sm font-bold text-slate-800 mb-3 outline-none focus:border-red-500 focus:ring-4 focus:ring-red-100 transition-all appearance-none cursor-pointer"
                   value={driverReport.type}
                   onChange={(e) => setDriverReport({...driverReport, type: e.target.value})}
                >
                   <option value="" disabled>-- Select Violation Type --</option>
                   <option value="Unpaid / Shortchanged Fare">Unpaid / Shortchanged Fare</option>
                   <option value="Rude / Aggressive Passenger">Rude / Aggressive Passenger</option>
                   <option value="Damaged Tricycle">Damaged Tricycle</option>
                   <option value="No Show / Scam Booking">No Show / Scam Booking</option>
                   <option value="Other">Other</option>
                </select>

                <textarea 
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-4 text-sm font-medium text-slate-800 mb-6 outline-none focus:border-red-500 focus:ring-4 focus:ring-red-100 transition-all resize-none" 
                    rows="4" 
                    placeholder="Describe the incident here..." 
                    value={driverReport.text}
                    onChange={(e) => setDriverReport({...driverReport, text: e.target.value})}
                ></textarea>
                
                <div className="flex space-x-3">
                    <button onClick={() => setDriverReport({ isOpen: false, bookingId: null, passengerName: '', text: '' })} className="flex-1 py-3.5 text-slate-600 font-bold bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors">Cancel</button>
                    <button onClick={submitDriverReport} className="flex-1 py-3.5 text-white font-bold bg-red-500 hover:bg-red-600 active:scale-95 shadow-lg shadow-red-500/30 rounded-xl transition-all">Submit Report</button>
                </div>
             </div>
         </div>
      )}

      {selectedReceipt && (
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

      <CustomModal isOpen={modalConfig.isOpen} type={modalConfig.type} title={modalConfig.title} message={modalConfig.message} onConfirm={modalConfig.onConfirm} onCancel={modalConfig.onCancel} confirmText={modalConfig.confirmText} />
    </div>
  );
}

export default DriverDashboard;