import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { IoNavigate, IoCheckmarkDoneCircle, IoCall, IoPlay, IoEye, IoChatbubbleEllipses, IoClose, IoSend, IoArrowForward, IoCheckmarkCircle, IoWarning } from "react-icons/io5";
import { socket } from '../socket';
import CustomModal from './CustomModal';
import { Keyboard } from '@capacitor/keyboard'; 
import { Geolocation } from '@capacitor/geolocation'; 
import { CapacitorBarcodeScanner } from '@capacitor/barcode-scanner'; 
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import * as turf from '@turf/turf';

// === THE FIX: ENTERPRISE GOOGLE MAPS ENGINE ===
import { GoogleMap, PolylineF, OverlayView, useJsApiLoader } from '@react-google-maps/api';
const GOOGLE_LIBRARIES = ['places'];
// ==============================================

const SwipeButton = ({ text, onAction, colorClass = "bg-green-500", trackClass = "bg-green-50", resetTrigger }) => {
    const [sliderPos, setSliderPos] = useState(0);
    const [isDragging, setIsDragging] = useState(false);
    const [isComplete, setIsComplete] = useState(false);
    const trackRef = useRef(null);
    const lastHapticPos = useRef(0); // === THE FIX: HAPTIC MEMORY VAULT ===

    useEffect(() => {
        setIsComplete(false);
        setSliderPos(0);
        lastHapticPos.current = 0;
    }, [resetTrigger]);

    // 1. Light click when grabbing the slider
    const handleStart = async (e) => { 
        if (isComplete) return; 
        setIsDragging(true); 
        if (Capacitor.isNativePlatform()) {
            try { await Haptics.impact({ style: ImpactStyle.Light }); } catch(err){}
        }
    };

    const handleMove = async (e) => {
        if (!isDragging || isComplete || !trackRef.current) return;
        let clientX = e.touches && e.touches.length > 0 ? e.touches[0].clientX : e.clientX;
        const trackRect = trackRef.current.getBoundingClientRect();
        const maxOffset = trackRect.width - 56;
        let newPos = clientX - trackRect.left - 28;
        if (newPos < 0) newPos = 0;
        if (newPos > maxOffset) newPos = maxOffset;
        setSliderPos(newPos);

        // 2. The Mechanical Tick: Vibrate every 15 pixels of movement
        if (Capacitor.isNativePlatform() && Math.abs(newPos - lastHapticPos.current) > 15) {
            try { await Haptics.selectionChanged(); } catch(err){}
            lastHapticPos.current = newPos;
        }

        if (newPos >= maxOffset * 0.9) {
            setIsDragging(false);
            setIsComplete(true);
            setSliderPos(maxOffset);
            // 3. Heavy Thud on completion
            if (Capacitor.isNativePlatform()) {
                try { await Haptics.impact({ style: ImpactStyle.Heavy }); } catch(err){}
            }
            onAction(); 
        }
    };

    const handleEnd = () => { if (isComplete) return; setIsDragging(false); setSliderPos(0); lastHapticPos.current = 0; };

    return (
        <div ref={trackRef} className={`relative w-full h-14 rounded-2xl flex items-center justify-center overflow-hidden shadow-inner ${trackClass}`} onMouseMove={handleMove} onMouseUp={handleEnd} onMouseLeave={handleEnd} onTouchMove={handleMove} onTouchEnd={handleEnd} onTouchCancel={handleEnd}>
            <span className={`font-black tracking-wide text-sm z-0 ${isComplete ? 'text-white' : 'text-slate-600'}`} style={{ opacity: isComplete ? 1 : 1 - (sliderPos / 100), transition: isDragging ? 'none' : 'opacity 0.3s' }}>
                {isComplete ? "Processing..." : text}
            </span>
            <div className={`absolute left-0 top-0 h-14 flex items-center justify-center rounded-2xl shadow-lg z-10 ${colorClass}`} style={{ width: isComplete ? '100%' : '56px', transform: isComplete ? 'translateX(0)' : `translateX(${sliderPos}px)`, transition: isDragging ? 'none' : 'all 0.3s ease-out' }} onMouseDown={handleStart} onTouchStart={handleStart}>
                {!isComplete && <IoArrowForward className="text-white text-2xl animate-pulse" />}
                {isComplete && <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin absolute right-4"></div>}
            </div>
        </div>
    );
};

function DriverRideScreen() {
  // === THE FIX: BOOT ENGINE ===
  const { isLoaded } = useJsApiLoader({
    id: 'google-map-script',
    googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY,
    libraries: GOOGLE_LIBRARIES
  });

  const navigate = useNavigate();
  const location = useLocation();
  const mapRef = useRef(null); 
  const lastOsrmPing = useRef(0); // === THE FIX: DDoS SHIELD STATE === 
  
  const [modalConfig, setModalConfig] = useState({ isOpen: false, type: 'info', title: '', message: '', onConfirm: null });
  const closeModal = () => setModalConfig({ ...modalConfig, isOpen: false });
  const showModal = (type, title, message, onConfirm = closeModal) => {
    setModalConfig({ isOpen: true, type, title, message, onConfirm });
  };

  const savedRide = JSON.parse(localStorage.getItem("currentRideData") || '{}');
  
  const bookingId = location.state?.bookingId || savedRide._id;
  const passengerName = location.state?.passengerName || savedRide.passengerName;
  const pickup = location.state?.pickup || savedRide.pickupLocation;
  const dropoff = location.state?.dropoff || savedRide.dropoffLocation;
  const fare = location.state?.fare || savedRide.fare;

  const [status, setStatus] = useState(() => {
    if (['in_transit', 'in-transit', 'On Trip', 'in_progress'].includes(savedRide.status)) return "In Transit";
    if (savedRide.status === 'arrived') return "Arrived at Pickup";
    return "Navigate to Pickup";
  });
  const [passengerSignal, setPassengerSignal] = useState('online'); // 'online' | 'offline'
  const [isDriverOffline, setIsDriverOffline] = useState(!navigator.onLine);
  
  // === THE FIX: STALE CLOSURE BYPASS FOR HARDWARE GPS ===
  const statusRef = useRef(status);
  useEffect(() => { statusRef.current = status; }, [status]);

  // === HYDRATE LIVE RIDE STAGE ON MOUNT OR RECONNECT ===
  useEffect(() => {
    if (!bookingId) return;
    const syncRideStage = async () => {
      try {
        const res = await axios.get(`https://tricycheck-api.onrender.com/api/bookings/${bookingId}`);
        if (res.data) {
          localStorage.setItem("currentRideData", JSON.stringify(res.data));
          if (['in_transit', 'in-transit', 'On Trip', 'in_progress'].includes(res.data.status)) {
            setStatus("In Transit");
          } else if (res.data.status === 'arrived') {
            setStatus("Arrived at Pickup");
          }
        }
      } catch (e) {}
    };
    syncRideStage();

    const onOnline = () => {
      setIsDriverOffline(false);
      syncRideStage();
      socket.emit('join_chat', { bookingId, role: 'driver' });
    };
    const onOffline = () => setIsDriverOffline(true);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [bookingId]);

  const [swipeReset, setSwipeReset] = useState(false);
  const [applyDiscount, setApplyDiscount] = useState(false); 

  const [showPadlock, setShowPadlock] = useState(false);
  const [enteredPin, setEnteredPin] = useState("");
  const [isVerifyingPin, setIsVerifyingPin] = useState(false);

  const [driverCancelPrompt, setDriverCancelPrompt] = useState({ isOpen: false, reason: '', isSubmitting: false });
  const [isSheetExpanded, setIsSheetExpanded] = useState(true);
  const [touchStart, setTouchStart] = useState(null);
  const [touchEnd, setTouchEnd] = useState(null);
  
  // === THE FIX: HARDWARE TRACKING & KILL SWITCH REFERENCE ===
  const gpsWatchIdRef = useRef(null);
  const isTeardown = useRef(false);

  const handleTouchStart = (e) => setTouchStart(e.targetTouches[0].clientY);
  const handleTouchMove = (e) => setTouchEnd(e.targetTouches[0].clientY);
  const handleTouchEnd = () => {
      if (!touchStart || !touchEnd) return;
      const distance = touchStart - touchEnd;
      if (distance < -40) setIsSheetExpanded(false); 
      if (distance > 40) setIsSheetExpanded(true);    
      setTouchStart(null); setTouchEnd(null);
  };

  const executeDriverCancel = async () => {
      if (!driverCancelPrompt.reason) return;
      setDriverCancelPrompt({ ...driverCancelPrompt, isSubmitting: true });
      
      try {
          const token = localStorage.getItem('token');
          const headers = { Authorization: `Bearer ${token}` };

          await axios.put(`https://tricycheck-api.onrender.com/api/bookings/${bookingId}`, { 
              status: 'cancelled',
              cancelReason: driverCancelPrompt.reason 
          }, { headers });
          
          const user = JSON.parse(localStorage.getItem('user') || '{}');
          await axios.post('https://tricycheck-api.onrender.com/api/tickets', {
              driverId: user.id || user._id, 
              bookingId: bookingId,
              type: 'Feedback', 
              priority: 'High',
              description: `Driver En-Route Cancellation. Reason: "${driverCancelPrompt.reason}"`
          }, { headers });

          socket.emit('driver_cancelled', { bookingId, reason: driverCancelPrompt.reason });
          
          if (gpsWatchIdRef.current !== null) {
              Geolocation.clearWatch({ id: gpsWatchIdRef.current });
              gpsWatchIdRef.current = null;
          }
          await axios.put('https://tricycheck-api.onrender.com/api/auth/status', { driverId: user.id || user._id, driverStatus: 'Active' });

          localStorage.removeItem("currentBookingId");
          localStorage.removeItem("currentRideData");
          navigate('/driver'); 
      } catch (error) {
          setDriverCancelPrompt({ isOpen: false, reason: '', isSubmitting: false });
          showModal('error', 'Error', 'Failed to cancel ride. Check connection.');
      }
  };

  const startQRScan = async () => {
      try {
          const result = await CapacitorBarcodeScanner.scanBarcode({ hint: 0 });
          if (result && result.ScanResult) {
              setEnteredPin(result.ScanResult); 
              handleVerifyPin(result.ScanResult); 
          }
      } catch (error) {
          showModal('error', 'Scanner Error', 'Failed to initialize the camera. Ensure permissions are granted.');
      }
  };

  // === THE FIX: THE "IN TRANSIT" HANDSHAKE WITH JWT HEADER & STORAGE SYNC ===
  const handleVerifyPin = async (pinAttempt) => {
      setIsVerifyingPin(true);
      try {
          const token = localStorage.getItem('token');
          const res = await axios.get(`https://tricycheck-api.onrender.com/api/bookings/${bookingId}`);
          if (res.data.boardingPin && res.data.boardingPin === pinAttempt) {
              
              const updatedRes = await axios.put(
                `https://tricycheck-api.onrender.com/api/bookings/${bookingId}`, 
                { status: 'in_transit' },
                { headers: { Authorization: `Bearer ${token}` } }
              );
              
              localStorage.setItem("currentRideData", JSON.stringify(updatedRes.data));
              socket.emit('ride_in_transit', { bookingId });

              setStatus("In Transit");
              setShowPadlock(false);
              setEnteredPin("");
              setIsSheetExpanded(true); 
          } else {
              showModal('error', 'Security Alert', 'Invalid PIN. Please ask the passenger for the correct 4-digit code.');
              setEnteredPin("");
          }
      } catch (error) {
          showModal('error', 'Network Error', 'Could not verify PIN. Check your connection.');
          setEnteredPin("");
      } finally {
          setIsVerifyingPin(false);
      }
  };
  
  const pLat = location.state?.pickupLat || savedRide.pickupLat || 16.0089;
  const pLng = location.state?.pickupLng || savedRide.pickupLng || 120.3572;
  const dLat = location.state?.dropoffLat || savedRide.dropoffLat || 16.0100;
  const dLng = location.state?.dropoffLng || savedRide.dropoffLng || 120.3550;

  const pickupPos = [pLng, pLat]; 
  const dropoffPos = [dLng, dLat]; 
  
  // === THE FIX: NATIVE GPS ENGINE (ZERO RE-RENDERS) ===
  const driverPosRef = useRef([pLng, pLat]); 
  const driverBearingRef = useRef(0);
  const tricycleMarkerRef = useRef(null);

  // Temporary bridge to prevent crashes before Phase B
  const driverPos = driverPosRef.current;
  const driverBearing = driverBearingRef.current;

  const [routeToPickup, setRouteToPickup] = useState([]);
  const [routeToDropoff, setRouteToDropoff] = useState([]);

  const [isChatOpen, setIsChatOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [messageInput, setMessageInput] = useState("");
  const messagesEndRef = useRef(null);

  const [keyboardHeight, setKeyboardHeight] = useState(0);

  // === THE FIX: NATIVE PLATFORM SHIELD (PREVENTS WEB CRASH) ===
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      Keyboard.addListener('keyboardWillShow', info => setKeyboardHeight(info.keyboardHeight));
      Keyboard.addListener('keyboardWillHide', () => setKeyboardHeight(0));
    }
    
    return () => {
      if (Capacitor.isNativePlatform()) {
        Keyboard.removeAllListeners();
      }
    };
  }, []);

  const storedUser = JSON.parse(localStorage.getItem('user') || '{}');
  const driverId = storedUser.id || storedUser._id;

  const [liveDistance, setLiveDistance] = useState("Calculating...");
  const [liveETA, setLiveETA] = useState("..."); // === THE FIX: LIVE ETA STATE ===

  useEffect(() => {
    if (!bookingId || !driverId) return;

    const startTracking = async () => {
      try {
        const isAuthorized = await Geolocation.checkPermissions();
        if (isAuthorized.location !== 'granted') await Geolocation.requestPermissions();

        // === THE FIX: DIRECT HARDWARE-TO-MAP INJECTION ===
        gpsWatchIdRef.current = await Geolocation.watchPosition(
          { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 },
          (position, err) => {
            if (position) {
              const { latitude, longitude } = position.coords;
              const newPos = [longitude, latitude];
              
              // 1. Calculate Bearing manually
              const newBearing = turf.bearing(turf.point(driverPosRef.current), turf.point(newPos));
              
              // 2. Update Memory Quietly (NO REACT RE-RENDERS)
              driverPosRef.current = newPos;
              driverBearingRef.current = newBearing;
              
              // 3. Command the Google Maps Engine Directly
              if (window.google && tricycleMarkerRef.current && mapRef.current) {
                  const googlePos = new window.google.maps.LatLng(latitude, longitude);
                  tricycleMarkerRef.current.setPosition(googlePos);
                  
                  // Rotate icon
                  const icon = tricycleMarkerRef.current.getIcon();
                  icon.rotation = newBearing;
                  tricycleMarkerRef.current.setIcon(icon);

                  // Waze-Style 3D Camera Follow
                  if (status === "In Transit") {
                      mapRef.current.panTo(googlePos);
                      mapRef.current.setHeading(newBearing);
                  }
              }

              // 4. Update the Route Polylines Quietly
              if (statusRef.current === "Navigate to Pickup") {
                  fetchRoute(newPos, pickupPos, setRouteToPickup);
              } else if (statusRef.current === "In Transit") {
                  fetchRoute(newPos, dropoffPos, setRouteToDropoff);
              }

              socket.emit('driver_location_update', { bookingId, lat: latitude, lng: longitude });
            }
          }
        );
      } catch (error) { console.error("GPS Hardware Error:", error); }
    };

    startTracking();

    return () => {
      if (gpsWatchIdRef.current !== null) Geolocation.clearWatch({ id: gpsWatchIdRef.current });
    };
  }, [bookingId, driverId]);

  // === THE FIX: MICRO-PROXIMITY FILTER V2 (5 METERS) ===
  const fetchRoute = async (start, end, setRoute) => {
    try {
      // 1. Calculate absolute straight-line distance
      const distKm = turf.distance(turf.point(start), turf.point(end));
      
      // === THE FIX: 1-METER KILL SWITCH & DDOS SHIELD ===
      if (distKm < 0.001) { 
          setRoute([]); // Clears visual garbage
          setLiveDistance("Arrived");
          return;
      }

      // The DDoS Shield: Prevent HTTP 429 IP Bans
      const now = Date.now();
      if (now - lastOsrmPing.current < 10000) return; // Must wait 10 seconds between pings
      lastOsrmPing.current = now;
      // ==================================================

      // === THE FIX: NATIVE FETCH FOR MAPBOX (BYPASSES AXIOS INTERCEPTORS) ===
      const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_API_KEY || "pk.eyJ1IjoiY2FiYWxsZXJvdml0YWxpIiwiYSI6ImNtb2tzcXgxZzAweGgycHEwcjkzZmQ3eWkifQ.gx60wWeSd89NMvsnVF13Sw";
      const url = `https://api.mapbox.com/directions/v5/mapbox/driving/${start[0]},${start[1]};${end[0]},${end[1]}?geometries=geojson&access_token=${MAPBOX_TOKEN}`;
      
      const response = await fetch(url);
      const data = await response.json();
      
      // === THE FIX: MATH TO GOOGLE ENGINE FORMAT ===
      const googleFormattedRoute = data.routes[0].geometry.coordinates.map(coord => ({
          lat: coord[1], 
          lng: coord[0]
      }));
      setRoute(googleFormattedRoute);
      // ==================================================
      
      const distanceKm = (data.routes[0].distance / 1000).toFixed(1);
      
      // === THE FIX: LIVE ETA CALCULATION (Based on 20km/h Tricycle Speed) ===
      const timeMins = Math.ceil((data.routes[0].distance / 1000 / 20) * 60);
      setLiveETA(timeMins <= 1 ? "1 min" : `${timeMins} mins`);
      
      setLiveDistance(`${distanceKm} km away • ${timeMins <= 1 ? "1 min" : `${timeMins} mins`}`);
      
    } catch (error) { 
        setRoute([]); // Ensure fallback is also clean
        setLiveDistance("Unknown distance"); 
    }
  };
  useEffect(() => {
    if (!bookingId) return;
    
    const handleReconnect = () => { 
        setIsDriverOffline(false);
        socket.emit('join_chat', { bookingId, role: 'driver' }); 
    };
    
    socket.on('connect', handleReconnect);
    socket.emit('join_chat', { bookingId, role: 'driver' });

    const heartbeat = setInterval(() => {
        if (navigator.onLine) {
            socket.emit('ride_heartbeat', { bookingId, role: 'driver' });
        }
    }, 10000);
    
    socket.on('chat_history', (history) => {
        if (Array.isArray(history)) setMessages(history);
    });

    socket.on('receive_message', (data) => {
        setMessages(prev => [...prev, data]);
        if (data.sender === 'passenger' && Capacitor.isNativePlatform()) {
            LocalNotifications.schedule({
                notifications: [{
                    title: `💬 Message from ${passengerName || 'Passenger'}`,
                    body: data.text,
                    id: Math.floor(Date.now() % 100000),
                    channelId: 'ride_requests',
                    smallIcon: "ic_stat_icon_config_sample"
                }]
            }).catch(() => {});
        }
    });

    socket.on('participant_presence', (data) => {
        if (data.bookingId === bookingId && data.role === 'passenger') {
            setPassengerSignal(data.status);
        }
    });

    socket.on('passenger_cancelled', (data) => {
        if (data.bookingId === bookingId) {
            if (isTeardown.current) return;
            isTeardown.current = true;
            showModal('warning', 'Ride Cancelled 🚨', 'The passenger has cancelled this booking. You are being routed back to the Radar.', async () => {
                closeModal();
                
                if (gpsWatchIdRef.current !== null) {
                    Geolocation.clearWatch({ id: gpsWatchIdRef.current });
                    gpsWatchIdRef.current = null;
                }
                const user = JSON.parse(localStorage.getItem('user') || '{}');
                await axios.put('https://tricycheck-api.onrender.com/api/auth/status', { driverId: user.id || user._id, driverStatus: 'Active' });

                localStorage.removeItem("currentBookingId");
                localStorage.removeItem("currentRideData");
                navigate('/driver'); 
            });
        }
    });
    
    return () => {
        clearInterval(heartbeat);
        socket.off('connect', handleReconnect);
        socket.off('chat_history');
        socket.off('receive_message');
        socket.off('participant_presence');
        socket.off('passenger_cancelled'); 
    };
  }, [bookingId, navigate]);

  // === THE FIX: SILENT STATUS CHECKER (THE MONGODB FAILSAFE) ===
  useEffect(() => {
    if (!bookingId) return;
    const statusChecker = setInterval(async () => {
        try {
            const response = await axios.get(`https://tricycheck-api.onrender.com/api/bookings/${bookingId}`);
            
            if (response.data.status === 'cancelled') {
                // === THE FIX: PREVENT DOUBLE-FIRE TRAP ===
                if (isTeardown.current) return;
                isTeardown.current = true;
                // =========================================
                clearInterval(statusChecker);
                showModal('warning', 'Ride Cancelled 🚨', 'The passenger has cancelled this booking. You are being routed back to the Radar.', async () => {
                    closeModal();
                    
                    // Hardware Teardown
                    if (gpsWatchIdRef.current !== null) {
                        Geolocation.clearWatch({ id: gpsWatchIdRef.current });
                        gpsWatchIdRef.current = null;
                    }
                    const user = JSON.parse(localStorage.getItem('user') || '{}');
                    await axios.put('https://tricycheck-api.onrender.com/api/auth/status', { driverId: user.id || user._id, driverStatus: 'Active' });

                    // Clear the Hydration Locks
                    localStorage.removeItem("currentBookingId");
                    localStorage.removeItem("currentRideData");
                    navigate('/driver'); 
                });
            }
        } catch (error) { console.error("Silent status check failed"); }
    }, 5000); 

    return () => clearInterval(statusChecker);
  }, [bookingId, navigate]);
  // =============================================================

  useEffect(() => {
    if (isChatOpen) {
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 310);
    }
  }, [messages, isChatOpen]);

  // === THE FIX: HARDWARE SIMULATOR UPDATE ===
  const simulateMovement = () => {
    const targetPos = status === "Navigate to Pickup" ? pickupPos : dropoffPos;
    const newLng = driverPosRef.current[0] + (targetPos[0] - driverPosRef.current[0]) * 0.15;
    const newLat = driverPosRef.current[1] + (targetPos[1] - driverPosRef.current[1]) * 0.15;
    const newPos = [newLng, newLat];

    const newBearing = turf.bearing(turf.point(driverPosRef.current), turf.point(newPos));
    driverPosRef.current = newPos;
    driverBearingRef.current = newBearing;

    if (window.google && tricycleMarkerRef.current && mapRef.current) {
        const googlePos = new window.google.maps.LatLng(newLat, newLng);
        tricycleMarkerRef.current.setPosition(googlePos);
        const icon = tricycleMarkerRef.current.getIcon();
        icon.rotation = newBearing;
        tricycleMarkerRef.current.setIcon(icon);

        if (status === "In Transit") {
            mapRef.current.panTo(googlePos);
            mapRef.current.setHeading(newBearing);
        }
    }

    fetchRoute(newPos, targetPos, status === "Navigate to Pickup" ? setRouteToPickup : setRouteToDropoff);
    socket.emit('driver_location_update', { bookingId, lat: newLat, lng: newLng });
  };

  // === THE FIX: HARD TEARDOWN PROTOCOL (WITH JWT HEADER) ===
  const handleCompleteTrip = async () => {
    try {
      if (!bookingId) {
          setSwipeReset(prev => !prev);
          return showModal('error', 'Missing Ride Data', 'Could not find the booking ID. Please return to the dashboard.');
      }

      const token = localStorage.getItem('token');
      const finalFare = applyDiscount ? Math.floor(fare * 0.8) : fare;
      await axios.put(`https://tricycheck-api.onrender.com/api/bookings/${bookingId}`, { 
          status: "completed", driverId: driverId, fare: finalFare, discountApplied: applyDiscount
      }, {
          headers: { Authorization: `Bearer ${token}` }
      });
      
      socket.emit('trip_completed', { bookingId });
      
      showModal('success', 'Trip Completed!', `Fare Collected: ₱${finalFare}`, async () => {
        closeModal(); 
        
        // 1. Assassinate the GPS Watcher
        if (gpsWatchIdRef.current !== null) {
            Geolocation.clearWatch({ id: gpsWatchIdRef.current });
            gpsWatchIdRef.current = null;
        }

        // 2. Force status back to Active in Backend
        try {
            await axios.put('https://tricycheck-api.onrender.com/api/auth/status', { driverId: driverId, driverStatus: 'Active' });
        } catch (e) { console.error("Status reset failed"); }

        // === THE FIX: CLEAR STORAGE ONLY ON EXIT ===
        localStorage.removeItem("currentBookingId");
        localStorage.removeItem("currentRideData");
        
        navigate('/driver');
      });

    } catch (error) { 
        console.error("Complete Trip Error:", error);
        setSwipeReset(prev => !prev);
        showModal('error', 'Update Failed', 'Failed to complete trip. Please check your connection and try again.');
    }
  };

  const handleSendMessage = () => {
      if (messageInput.trim() === "") return;
      const newMsg = { bookingId: bookingId, sender: 'driver', text: messageInput, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) };
      socket.emit('send_message', newMsg);
      setMessageInput("");
  };

  if (!bookingId) return <div className="p-10 text-center font-bold text-gray-500">No active ride detected.</div>;

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-gray-900 relative text-white">
      
      <div className="absolute inset-0 z-0">
         {/* === THE FIX: GOOGLE MAPS DRIVER NAVIGATION ENGINE === */}
         {isLoaded ? (
             <GoogleMap
                 mapContainerStyle={{ width: '100%', height: '100%' }}
                 center={{ lat: driverPos[1], lng: driverPos[0] }}
                 zoom={15}
                 options={{
                     disableDefaultUI: true,
                     keyboardShortcuts: false,
                     styles: [{ featureType: "poi", stylers: [{ visibility: "off" }] }]
                 }}
                 onLoad={(map) => { 
                     mapRef.current = map; 
                     // === THE FIX: NATIVE MARKER INJECTION ===
                     tricycleMarkerRef.current = new window.google.maps.Marker({
                         position: { lat: driverPosRef.current[1], lng: driverPosRef.current[0] },
                         map: map,
                         icon: {
                             path: window.google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
                             scale: 6,
                             fillColor: "#00B14F",
                             fillOpacity: 1,
                             strokeWeight: 2,
                             strokeColor: "#ffffff",
                             rotation: driverBearingRef.current
                         }
                     });
                 }}
             >
                 {status === "Navigate to Pickup" && routeToPickup.length > 0 && (
                     <PolylineF path={routeToPickup} options={{ strokeColor: '#00AEEF', strokeWeight: 6, strokeOpacity: 0.9 }} />
                 )}
                 {status !== "Navigate to Pickup" && routeToDropoff.length > 0 && (
                     <PolylineF path={routeToDropoff} options={{ strokeColor: '#00AEEF', strokeWeight: 6, strokeOpacity: 0.9 }} />
                 )}

                 {/* Destination Marker */}
                 <OverlayView position={{ lat: dropoffPos[1], lng: dropoffPos[0] }} mapPaneName={OverlayView.OVERLAY_MOUSE_TARGET}>
                     <div className="w-8 h-8 bg-red-500 rounded-full flex items-center justify-center shadow-[0_4px_10px_rgba(0,0,0,0.4)] border-2 border-white text-lg" style={{ transform: 'translate(-50%, -100%)' }}>📍</div>
                 </OverlayView>

                 {/* Passenger Marker */}
                 {status === "Navigate to Pickup" && (
                     <OverlayView position={{ lat: pickupPos[1], lng: pickupPos[0] }} mapPaneName={OverlayView.OVERLAY_MOUSE_TARGET}>
                         <div className="w-8 h-8 bg-angkasBlue rounded-full flex items-center justify-center shadow-[0_4px_10px_rgba(0,0,0,0.4)] border-2 border-white text-lg" style={{ transform: 'translate(-50%, -100%)' }}>👤</div>
                     </OverlayView>
                 )}
                 
                 {/* THE REACT OVERLAYVIEW MARKER HAS BEEN PURGED FOR PERFORMANCE */}
             </GoogleMap>
         ) : (
             <div className="w-full h-full flex items-center justify-center text-slate-500 font-bold bg-slate-100">
                 Booting Satellite Navigation...
             </div>
         )}
         {/* ===================================================== */}

         {/* === THE FIX: UNMOUNT MAP WIDGETS WHEN CHAT IS OPEN === */}
         {!isChatOpen && (
             <>
                 <div className="absolute top-0 left-0 right-0 h-32 bg-gradient-to-b from-slate-900/60 via-slate-900/20 to-transparent z-[500] pointer-events-none"></div>

                 <button onClick={simulateMovement} className="absolute top-safe-4 right-4 bg-yellow-400 text-black px-4 py-2 rounded-full font-bold text-xs shadow-xl z-[400] flex items-center space-x-1 hover:bg-yellow-300 active:scale-95">
                    <IoPlay /> <span>Simulate Drive</span>
                 </button>
                 
                 <div className="absolute top-safe-8 left-1/2 -translate-x-1/2 bg-slate-900/95 backdrop-blur-md px-6 py-3 rounded-full font-black shadow-xl whitespace-nowrap z-[400] border border-slate-700/50 tracking-wide flex flex-col items-center">
                    {status === "Navigate to Pickup" ? (
                        <>
                            <span className="text-orange-400 text-sm flex items-center"><div className="w-2 h-2 rounded-full bg-orange-500 animate-pulse mr-2"></div> Proceed to Pickup</span>
                            <span className="text-white text-[10px] uppercase tracking-widest mt-0.5 opacity-80">{liveDistance}</span>
                        </>
                    ) : (
                        <>
                            <span className="text-angkasBlue text-sm flex items-center"><div className="w-2 h-2 rounded-full bg-angkasBlue animate-pulse mr-2"></div> Head to Dropoff</span>
                            <span className="text-white text-[10px] uppercase tracking-widest mt-0.5 opacity-80">{liveDistance}</span>
                        </>
                    )}
                 </div>
             </>
         )}
         {/* ====================================================== */}
      </div>

      {/* === THE FIX: NATIVE PHYSICS SLIDE ENGINE === */}
      <div 
         className="absolute bottom-0 left-0 right-0 bg-white text-slate-900 rounded-t-[32px] p-6 z-20 shadow-[0_-15px_40px_rgba(0,0,0,0.25)] flex flex-col transition-transform duration-500 ease-in-out"
         style={{ 
             transform: isSheetExpanded ? 'translateY(0)' : 'translateY(calc(100% - 145px))', 
             paddingBottom: 'max(env(safe-area-inset-bottom), 24px)'
         }}
         onTouchStart={handleTouchStart}
         onTouchMove={handleTouchMove}
         onTouchEnd={handleTouchEnd}
      >
        <div className="w-full flex justify-center py-2 -mt-4 mb-4 cursor-pointer touch-none active:scale-95 transition-transform" onClick={() => setIsSheetExpanded(!isSheetExpanded)}>
           <div className={`w-14 h-1.5 rounded-full transition-colors ${isSheetExpanded ? 'bg-slate-200' : 'bg-angkasBlue/50'}`}></div>
        </div>
        
        <div className="flex justify-between items-center mb-2 border-b border-slate-100 pb-4 shrink-0">
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-2xl font-black text-slate-900">{passengerName}</h2>
              {passengerSignal === 'offline' ? (
                <span className="bg-amber-100 text-amber-800 border border-amber-300 text-[9px] font-black uppercase px-2 py-0.5 rounded-full animate-pulse">
                  🟠 Signal Lost / App Closed
                </span>
              ) : (
                <span className="bg-emerald-100 text-emerald-700 border border-emerald-200 text-[9px] font-black uppercase px-2 py-0.5 rounded-full">
                  🟢 Connected
                </span>
              )}
            </div>
            <div className="flex items-center space-x-2 mt-1 mb-2">
                <span className="font-mono font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded text-xs border border-slate-200">
                    📞 {savedRide.passengerPhone || savedRide.passengerId?.phone || '000'}
                </span>
            </div>
            <div className="flex items-center space-x-2 text-slate-500 text-xs mt-1">
               <span className="bg-green-100 text-green-700 px-2.5 py-1 rounded-full font-bold shadow-sm uppercase tracking-wider text-[9px]">Cash Fare</span>
               <span className="font-bold">• ₱{fare}</span>
            </div>
          </div>
          
          {/* === NEW FEATURE: DRIVER-TO-PASSENGER CALL BUTTON === */}
          <div className="flex space-x-2">
            <button onClick={() => {
                const targetLat = status === "Navigate to Pickup" ? pLat : dLat;
                const targetLng = status === "Navigate to Pickup" ? pLng : dLng;
                window.open(`https://www.google.com/maps/dir/?api=1&destination=${targetLat},${targetLng}`, '_blank');
            }} className="w-11 h-11 flex items-center justify-center bg-blue-50 text-blue-600 rounded-full hover:bg-blue-100 active:scale-90 transition-transform shadow-sm border border-blue-100">
              <IoNavigate className="text-lg" />
            </button>

            <button onClick={() => setIsChatOpen(true)} className="w-11 h-11 flex items-center justify-center bg-emerald-50 text-angkasBlue rounded-full hover:bg-emerald-100 active:scale-90 transition-transform shadow-sm border border-emerald-100">
              <IoChatbubbleEllipses className="text-lg" />
            </button>

            {/* === THE FIX: NATIVE CAPACITOR OS DIALER BYPASS === */}
            <button onClick={() => window.open(`tel:${savedRide.passengerPhone || savedRide.passengerId?.phone || '000'}`, '_system')} className="w-11 h-11 flex items-center justify-center bg-green-50 text-green-600 rounded-full hover:bg-green-100 active:scale-90 transition-transform shadow-sm border border-green-100">
              <IoCall className="text-lg" />
            </button>

            <button onClick={() => setDriverCancelPrompt({ isOpen: true, reason: '', isSubmitting: false })} className="w-11 h-11 flex items-center justify-center bg-red-50 text-red-600 rounded-full hover:bg-red-100 active:scale-90 transition-transform shadow-sm border border-red-100">
              <IoClose className="text-xl" />
            </button>
          </div>
          {/* ==================================================== */}
        </div>

        {/* === THE FIX: REMOVED "h-0" CRASH TRAP === */}
        <div className={`transition-opacity duration-300 ease-in-out mt-4 flex-1 flex flex-col ${isSheetExpanded ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`}>
            <div className="space-y-5 mb-8">
               <div className="flex items-start space-x-3">
                  <div className="flex flex-col items-center mt-1">
                     <div className={`w-3.5 h-3.5 rounded-full border-[3px] border-white shadow-sm ${status === "Navigate to Pickup" ? "bg-red-500" : "bg-slate-300"}`}></div>
                     <div className="w-0.5 h-6 bg-slate-200 my-1"></div>
                  </div>
                  <div className="flex-1">
                    <div className="flex justify-between items-start">
                      <div className="flex-1 pr-2">
                        <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-0.5">Pickup</p>
                        <p className={`font-bold text-sm leading-tight truncate ${status === "Navigate to Pickup" ? "text-slate-800" : "text-slate-400 line-through"}`}>{pickup}</p>
                      </div>
                    </div>
                  </div>
               </div>
               
               <div className="flex items-start space-x-3">
                  <div className={`w-3.5 h-3.5 rounded-full mt-1 border-[3px] border-white shadow-sm ${status === "Navigate to Pickup" ? "bg-slate-300" : "bg-angkasBlue"}`}></div>
                  <div className="flex-1">
                    <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-0.5">Dropoff</p>
                    <p className={`font-bold text-sm leading-tight truncate ${status === "Navigate to Pickup" ? "text-slate-600" : "text-angkasBlue"}`}>{dropoff}</p>
                  </div>
               </div>
               
               {(location.state?.passengerNote || savedRide.passengerNote) && (
                   <div className="mt-4 bg-blue-50/50 border border-blue-100 rounded-xl p-4 flex items-start space-x-3">
                       <div className="text-angkasBlue mt-0.5">📝</div>
                       <div>
                           <p className="text-[10px] text-angkasBlue font-bold uppercase tracking-wider mb-1">Notes from Passenger</p>
                           <p className="text-sm font-medium text-slate-700 italic">"{location.state?.passengerNote || savedRide.passengerNote}"</p>
                       </div>
                   </div>
               )}
            </div>

            {status === "Navigate to Pickup" ? (
              <SwipeButton 
                 text="Swipe to Confirm Pickup" 
                 onAction={() => {
                     setStatus("Arrived at Pickup");
                     socket.emit('driver_arrived', { bookingId });
                 }} 
                 colorClass="bg-angkasBlue" 
                 trackClass="bg-emerald-50" 
              />
            ) : status === "Arrived at Pickup" ? (
              <div className="flex space-x-3 w-full">
                  <button 
                     onClick={startQRScan}
                     className="flex-1 bg-angkasBlue text-white font-black py-4 rounded-2xl shadow-[0_8px_25px_rgba(0,177,79,0.3)] hover:bg-emerald-500 active:scale-[0.98] transition-all flex flex-col items-center justify-center"
                  >
                     <span className="text-2xl mb-1">📷</span>
                     <span className="text-xs tracking-wider">SCAN QR</span>
                  </button>
                  <button 
                     onClick={() => setShowPadlock(true)}
                     className="flex-[1.5] bg-slate-900 text-white font-black py-4 rounded-2xl shadow-[0_8px_25px_rgba(0,0,0,0.3)] hover:bg-slate-800 active:scale-[0.98] transition-all flex flex-col items-center justify-center"
                  >
                     <span className="text-2xl text-yellow-400 mb-1">🔒</span>
                     <span className="text-xs tracking-wider">MANUAL PIN</span>
                  </button>
              </div>
            ) : (
              <div className="w-full flex flex-col space-y-3 animate-fade-in">
                 <div className="flex items-center justify-between bg-orange-50 border border-orange-100 p-4 rounded-2xl shadow-sm">
                     <div>
                         <p className="text-[11px] font-black text-orange-600 uppercase tracking-widest">Apply 20% Discount</p>
                         <p className="text-[10px] font-bold text-orange-400 mt-0.5">For Student, Senior, or PWD</p>
                     </div>
                     <label className="relative inline-flex items-center cursor-pointer">
                         <input type="checkbox" className="sr-only peer" checked={applyDiscount} onChange={e => setApplyDiscount(e.target.checked)} />
                         <div className="w-11 h-6 bg-orange-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-orange-500"></div>
                     </label>
                 </div>
                 <SwipeButton 
                    text={applyDiscount ? `Complete Trip (₱${Math.floor(fare * 0.8)})` : `Swipe to Complete (₱${fare})`} 
                    onAction={handleCompleteTrip} 
                    resetTrigger={swipeReset} 
                    colorClass="bg-green-500" 
                    trackClass="bg-green-50" 
                 />
              </div>
            )}
        </div>
      </div>

      {/* === THE FIX: IRONCLAD CHAT VIEWPORT & Z-INDEX SHIELD === */}
      {isChatOpen && (
        <div className="fixed inset-0 z-[9999] bg-slate-900 flex flex-col animate-slide-up overflow-hidden h-[100dvh] w-full">
          <div className="bg-slate-800 p-4 pt-10 border-b border-slate-700 flex items-center justify-between shadow-sm shrink-0">
            <div className="flex items-center space-x-3">
               <div className="w-10 h-10 bg-slate-700 rounded-full flex items-center justify-center text-xl shadow-inner overflow-hidden">
                   <span className="text-xl">👤</span>
               </div>
               <div>
                 <h2 className="font-bold text-white leading-tight">{passengerName}</h2>
                 <p className="text-[10px] text-green-400 font-bold uppercase tracking-wider">● Passenger Online</p>
               </div>
            </div>
            <button onClick={() => setIsChatOpen(false)} className="w-10 h-10 flex items-center justify-center bg-slate-700 hover:bg-slate-600 rounded-full text-white transition-colors active:scale-90 z-[10000]">
              <IoClose className="text-xl" />
            </button>
          </div>
          
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <p className="text-center text-[10px] text-slate-500 font-bold uppercase tracking-wider mb-4 bg-slate-800/50 py-1 rounded-full mx-auto w-max px-4">Chat Started</p>
            {messages.map((msg, i) => (
               <div key={i} className={`flex ${msg.sender === 'driver' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[75%] px-4 py-2 rounded-2xl shadow-sm ${msg.sender === 'driver' ? 'bg-angkasBlue text-white rounded-br-sm' : 'bg-slate-700 text-white rounded-bl-sm border border-slate-600'}`}>
                     <p className="text-sm font-medium">{msg.text}</p>
                     <p className={`text-[9px] mt-1 text-right font-bold ${msg.sender === 'driver' ? 'text-emerald-200' : 'text-slate-400'}`}>{msg.time}</p>
                  </div>
               </div>
            ))}
            <div ref={messagesEndRef} />
          </div>

          <div 
            className="p-4 bg-slate-800 border-t border-slate-700 flex items-center space-x-3 shrink-0 transition-all duration-300 ease-out"
            style={{ paddingBottom: keyboardHeight > 0 ? `${keyboardHeight + 10}px` : 'max(env(safe-area-inset-bottom), 16px)' }}
          >
            <input 
              value={messageInput}
              onChange={e => setMessageInput(e.target.value)}
              onKeyPress={e => e.key === 'Enter' && handleSendMessage()}
              placeholder="Message passenger..."
              className="flex-1 bg-slate-700 border border-slate-600 rounded-full px-5 py-4 outline-none text-base font-bold text-white placeholder-slate-400 focus:border-angkasBlue focus:ring-2 focus:ring-emerald-500/50 transition-all shadow-inner"
            />
            <button 
              onClick={handleSendMessage} 
              disabled={messageInput.trim() === ""}
              className={`w-12 h-12 rounded-full flex items-center justify-center shadow-lg transition-transform active:scale-90 shrink-0 ${messageInput.trim() === "" ? 'bg-slate-700 text-slate-500' : 'bg-angkasBlue text-white hover:bg-emerald-500'}`}
            >
              <IoSend className="text-lg ml-1" />
            </button>
          </div>
        </div>
      )}

      {showPadlock && (
        <div className="absolute inset-0 z-[600] flex flex-col justify-end bg-slate-900/80 backdrop-blur-md animate-fade-in">
          <div className="bg-white rounded-t-[32px] p-6 pb-safe shadow-2xl animate-slide-up relative">
             <button onClick={() => setShowPadlock(false)} className="absolute top-6 right-6 w-10 h-10 bg-slate-100 text-slate-500 rounded-full flex items-center justify-center active:scale-90 transition-transform">
                <IoClose className="text-xl" />
             </button>
             
             <div className="text-center mb-6 mt-2">
                <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center text-3xl mx-auto mb-3 border-4 border-white shadow-sm">🔒</div>
                <h3 className="text-xl font-black text-slate-800">Enter Boarding PIN</h3>
                <p className="text-xs font-bold text-slate-500 mt-1">Ask the passenger for their 4-digit code</p>
             </div>

             <div className="flex justify-center space-x-3 mb-8">
                {[0, 1, 2, 3].map(i => (
                   <div key={i} className={`w-14 h-16 rounded-2xl flex items-center justify-center text-2xl font-black ${enteredPin[i] ? 'bg-angkasBlue text-white border-none shadow-lg' : 'bg-slate-50 border-2 border-slate-200 text-slate-300'}`}>
                      {enteredPin[i] || "•"}
                   </div>
                ))}
             </div>

             <div className="grid grid-cols-3 gap-3 mb-2 max-w-sm mx-auto">
                {[1,2,3,4,5,6,7,8,9].map(num => (
                   <button key={num} onClick={() => {
                      if (enteredPin.length < 4) {
                         const newPin = enteredPin + num;
                         setEnteredPin(newPin);
                         if (newPin.length === 4) handleVerifyPin(newPin);
                      }
                   }} className="bg-slate-50 hover:bg-slate-100 py-4 rounded-2xl text-xl font-black text-slate-700 active:scale-95 transition-all">
                      {num}
                   </button>
                ))}
                <div className="bg-transparent"></div>
                <button onClick={() => {
                   if (enteredPin.length < 4) {
                      const newPin = enteredPin + "0";
                      setEnteredPin(newPin);
                      if (newPin.length === 4) handleVerifyPin(newPin);
                   }
                }} className="bg-slate-50 hover:bg-slate-100 py-4 rounded-2xl text-xl font-black text-slate-700 active:scale-95 transition-all">0</button>
                <button onClick={() => setEnteredPin(prev => prev.slice(0, -1))} className="bg-red-50 hover:bg-red-100 py-4 rounded-2xl flex items-center justify-center text-red-500 active:scale-95 transition-all text-sm font-bold tracking-widest">
                   DEL
                </button>
             </div>
             
             {isVerifyingPin && (
                 <div className="absolute inset-0 bg-white/80 backdrop-blur-sm z-10 flex items-center justify-center rounded-t-[32px]">
                     <div className="w-12 h-12 border-4 border-angkasBlue border-t-transparent rounded-full animate-spin"></div>
                 </div>
             )}
          </div>
        </div>
      )}

      {driverCancelPrompt.isOpen && (
        <div className="absolute inset-0 z-[600] flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => !driverCancelPrompt.isSubmitting && setDriverCancelPrompt({ isOpen: false, reason: '', isSubmitting: false })}></div>
          <div className="relative bg-white w-full max-w-md rounded-t-[32px] sm:rounded-3xl p-6 shadow-2xl animate-slide-up pb-safe">
            <div className="w-14 h-1.5 bg-slate-200 rounded-full mx-auto mb-5 sm:hidden"></div>
            
            <div className="flex items-center space-x-3 mb-6">
              <div className="w-12 h-12 bg-red-100 text-red-500 rounded-full flex items-center justify-center text-2xl shrink-0"><IoWarning /></div>
              <div>
                <h3 className="text-xl font-black text-slate-800 tracking-tight">Abort Mission</h3>
                <p className="text-xs font-bold text-slate-500 mt-1">Select an official reason for POSO dispatch.</p>
              </div>
            </div>

            <div className="space-y-3 mb-6">
              {['Tricycle Breakdown / Flat Tire', 'Passenger is Unreachable', 'Road is Blocked / Flooded', 'Passenger Requested Cancel'].map((reason) => (
                <label key={reason} className={`flex items-center p-4 border rounded-2xl cursor-pointer transition-all ${driverCancelPrompt.reason === reason ? 'border-red-500 bg-red-50 shadow-sm' : 'border-slate-200 bg-white hover:bg-slate-50'}`}>
                  <input type="radio" name="cancelReason" value={reason} className="hidden" onChange={(e) => setDriverCancelPrompt({...driverCancelPrompt, reason: e.target.value})} disabled={driverCancelPrompt.isSubmitting} />
                  <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center mr-3 ${driverCancelPrompt.reason === reason ? 'border-red-500' : 'border-slate-300'}`}>
                    {driverCancelPrompt.reason === reason && <div className="w-2.5 h-2.5 bg-red-500 rounded-full"></div>}
                  </div>
                  <span className={`font-bold text-sm ${driverCancelPrompt.reason === reason ? 'text-red-700' : 'text-slate-700'}`}>{reason}</span>
                </label>
              ))}
            </div>

            <div className="flex space-x-3">
              <button onClick={() => setDriverCancelPrompt({ isOpen: false, reason: '', isSubmitting: false })} disabled={driverCancelPrompt.isSubmitting} className="flex-1 py-4 rounded-xl font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 active:scale-95 transition-all text-sm disabled:opacity-50">Back</button>
              <button onClick={executeDriverCancel} disabled={!driverCancelPrompt.reason || driverCancelPrompt.isSubmitting} className="flex-[1.5] py-4 rounded-xl font-black bg-red-500 text-white hover:bg-red-600 shadow-lg shadow-red-500/30 active:scale-95 transition-all disabled:bg-red-300 disabled:shadow-none text-sm">
                {driverCancelPrompt.isSubmitting ? "Aborting..." : "Confirm Cancel"}
              </button>
            </div>
          </div>
        </div>
      )}
      <CustomModal isOpen={modalConfig.isOpen} type={modalConfig.type} title={modalConfig.title} message={modalConfig.message} onConfirm={modalConfig.onConfirm} />
    </div>
  );
}

export default DriverRideScreen;