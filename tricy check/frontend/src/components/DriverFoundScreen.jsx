import { Geolocation } from '@capacitor/geolocation';
import React, { useEffect, useState, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import axios from 'axios';
import api from '../api'; 
import CustomModal from './CustomModal'; 
import { IoCall, IoChatbubbleEllipses, IoShieldCheckmark, IoClose, IoSend, IoWarning } from "react-icons/io5";
import { socket } from '../socket';
import * as turf from '@turf/turf'; 
import QRCode from "react-qr-code"; 
// === THE FIX: KEYBOARD & CAPACITOR HARDWARE SCANNERS ===
import { Capacitor } from '@capacitor/core';
import { Keyboard } from '@capacitor/keyboard'; 
import { LocalNotifications } from '@capacitor/local-notifications';
import { BackgroundMode } from '@awesome-cordova-plugins/background-mode'; 

// === THE FIX: ENTERPRISE GOOGLE MAPS ENGINE ===
import { GoogleMap, PolylineF, OverlayView, useJsApiLoader } from '@react-google-maps/api';
const GOOGLE_LIBRARIES = ['places'];
// ============================================== 

function DriverFoundScreen() {
  // === THE FIX: BOOT ENGINE ===
  const { isLoaded } = useJsApiLoader({
    id: 'google-map-script',
    googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY,
    libraries: GOOGLE_LIBRARIES
  });

  const navigate = useNavigate();
  const mapRef = useRef(null); 
  const lastOsrmPing = useRef(0); // === THE FIX: DDoS SHIELD STATE ===
  const bookingId = localStorage.getItem("currentBookingId");

  const [rideDetails, setRideDetails] = useState(null);
  
  const [driverPos, setDriverPos] = useState(null);
  const [pickupPos, setPickupPos] = useState(null);
  const [dropoffPos, setDropoffPos] = useState(null);
  const [routeToPickup, setRouteToPickup] = useState([]);
  const [liveETA, setLiveETA] = useState("Calculating..."); 
  const [driverBearing, setDriverBearing] = useState(0);
  const [rideStatus, setRideStatus] = useState("accepted");
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [driverOnlineStatus, setDriverOnlineStatus] = useState('online');

  const [isChatOpen, setIsChatOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [messageInput, setMessageInput] = useState("");
  const messagesEndRef = useRef(null);
  
  // === THE FIX: DYNAMIC KEYBOARD HEIGHT TRACKER ===
  const [keyboardHeight, setKeyboardHeight] = useState(0);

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
  // ================================================

  const [modalState, setModalState] = useState({ isOpen: false, title: "", message: "", type: "warning", isConfirm: false });
  const closeModal = () => setModalState(prev => ({ ...prev, isOpen: false }));
  
  const [cancelPrompt, setCancelPrompt] = useState({ isOpen: false, reason: '', isSubmitting: false });
  const [sosLocked, setSosLocked] = useState(false);

  // === THE FIX: PHYSICS DRAWER STATE ===
  const [isSheetExpanded, setIsSheetExpanded] = useState(true);
  const [touchStart, setTouchStart] = useState(null);
  const [touchEnd, setTouchEnd] = useState(null);
  
  const handleTouchStart = (e) => setTouchStart(e.targetTouches[0].clientY);
  const handleTouchMove = (e) => setTouchEnd(e.targetTouches[0].clientY);
  const handleTouchEnd = () => {
      if (!touchStart || !touchEnd) return;
      const distance = touchStart - touchEnd;
      if (distance < -40) setIsSheetExpanded(false); 
      if (distance > 40) setIsSheetExpanded(true);    
      setTouchStart(null); setTouchEnd(null);
  };

  useEffect(() => {
    if (!bookingId) {
        navigate('/dashboard');
        return;
    }
    const fetchBookingData = async () => {
        try {
            const response = await axios.get(`https://tricycheck-api.onrender.com/api/bookings/${bookingId}`);
            const data = response.data;
            if (data.status === 'completed') {
                navigate('/completed', { replace: true });
                return;
            }
            if (data.status === 'cancelled') {
                localStorage.removeItem("currentBookingId");
                navigate('/dashboard', { replace: true });
                return;
            }
            if (['in_transit', 'in-transit', 'On Trip', 'in_progress'].includes(data.status)) {
                setRideStatus('in_transit');
            }
            setRideDetails(data);
            setPickupPos([data.pickupLat, data.pickupLng]);
            setDropoffPos([data.dropoffLat, data.dropoffLng]);
            setDriverPos(prev => prev || [data.pickupLat, data.pickupLng]);
        } catch (error) { console.error("Error fetching ride data:", error); }
    };
    fetchBookingData();

    const handleOnline = () => {
        setIsOffline(false);
        fetchBookingData();
        socket.emit('join_chat', { bookingId, role: 'passenger' });
    };
    const handleOffline = () => setIsOffline(true);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
    };
  }, [bookingId, navigate]);

  // === THE FIX: DYNAMIC TARGET SWITCHING (PASSENGER) ===
  useEffect(() => {
      if (driverPos && pickupPos && dropoffPos) {
        
        // 1. Dynamically determine where the blue line should point
        const targetPos = rideStatus === "in_transit" ? dropoffPos : pickupPos;

        try {
            const driverPt = turf.point([driverPos[1], driverPos[0]]);
            const targetPt = turf.point([targetPos[1], targetPos[0]]);
            const distanceKm = turf.distance(driverPt, targetPt);
            const timeMins = Math.ceil((distanceKm / 15) * 60);
            
            if (timeMins <= 1) setLiveETA(rideStatus === "in_transit" ? "Dropping off soon!" : "Arriving soon!");
            else setLiveETA(rideStatus === "in_transit" ? `Dropoff in ${timeMins} mins` : `Arriving in ${timeMins} mins`);
        } catch (e) { setLiveETA("Calculating..."); }

        const fetchRoute = async () => {
            try {
              const distKm = turf.distance(
                  turf.point([driverPos[1], driverPos[0]]), 
                  turf.point([targetPos[1], targetPos[0]])
              );
              
              // === THE FIX: 1-METER KILL SWITCH & DDOS SHIELD ===
              if (distKm < 0.001) {
                  setRouteToPickup([]);
                  return;
              }

              // The DDoS Shield: Prevent HTTP 429 IP Bans
              const now = Date.now();
              if (now - lastOsrmPing.current < 10000) return; // Must wait 10 seconds between pings
              lastOsrmPing.current = now;
              // ==================================================

              // === THE FIX: NATIVE FETCH (BYPASSES AXIOS INTERCEPTORS) ===
              // === THE FIX: MAPBOX CURVED ROUTING ENGINE FOR PASSENGER ===
              const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_API_KEY || "pk.eyJ1IjoiY2FiYWxsZXJvdml0YWxpIiwiYSI6ImNtb2tzcXgxZzAweGgycHEwcjkzZmQ3eWkifQ.gx60wWeSd89NMvsnVF13Sw";
              const url = `https://api.mapbox.com/directions/v5/mapbox/driving/${driverPos[1]},${driverPos[0]};${targetPos[1]},${targetPos[0]}?geometries=geojson&access_token=${MAPBOX_TOKEN}`;
              
              const response = await fetch(url);
              const data = await response.json();
              
              // === THE FIX: MATH TO GOOGLE ENGINE FORMAT ===
              const googleFormattedRoute = data.routes[0].geometry.coordinates.map(coord => ({
                  lat: coord[1], 
                  lng: coord[0]
              }));
              setRouteToPickup(googleFormattedRoute);

              // Update the ETA Badge with exact math
              const routeDistKm = data.routes[0].distance / 1000; // <--- Changed name to prevent collision
              const timeMins = Math.ceil((routeDistKm / 20) * 60); // <--- Updated variable here too
              setLiveETA(timeMins <= 1 ? (rideStatus === "in_transit" ? "Dropping off soon!" : "Arriving soon!") : (rideStatus === "in_transit" ? `Dropoff in ${timeMins} mins` : `Arriving in ${timeMins} mins`));
              // ==================================================
            } catch (error) { 
               setRouteToPickup([]); 
            }
          };
          fetchRoute();
      }
  // 3. Dependency array now listens to the rideStatus
  }, [driverPos?.[0], driverPos?.[1], rideStatus, pickupPos?.[0], dropoffPos?.[0]]);

  useEffect(() => {
      if (mapRef.current && pickupPos && dropoffPos && driverPos) {
          try {
              const line = turf.lineString([
                  [pickupPos[1], pickupPos[0]],
                  [dropoffPos[1], dropoffPos[0]],
                  [driverPos[1], driverPos[0]]
              ]);
              // === THE FIX: GOOGLE MAPS DYNAMIC CAMERA FRAMING ===
              if (window.google) {
                  const bounds = new window.google.maps.LatLngBounds();
                  bounds.extend({ lat: pickupPos[0], lng: pickupPos[1] });
                  bounds.extend({ lat: dropoffPos[0], lng: dropoffPos[1] });
                  bounds.extend({ lat: driverPos[0], lng: driverPos[1] });
                  // Heavy bottom padding ensures the UI drawer doesn't cover the pins
                  mapRef.current.fitBounds(bounds, { top: 80, bottom: 400, left: 60, right: 60 });
              }
          } catch (e) { console.warn("FitBounds Error"); }
      }
  }, [pickupPos, dropoffPos, driverPos]);

  useEffect(() => {
    if (!bookingId) return;

    // Ensure Notification Channel & Background Multitasking Shield stay active while Passenger is on TikTok/YouTube
    if (Capacitor.isNativePlatform()) {
      LocalNotifications.createChannel({
        id: 'passenger_ride_alerts',
        name: 'TricyCheck Passenger Ride Alerts',
        description: 'Instant sound and vibration alerts for driver chat, arrival, and trip updates',
        importance: 5,
        visibility: 1,
        vibration: true,
        sound: 'default'
      }).catch(() => {});

      try {
        BackgroundMode.enable();
        BackgroundMode.setDefaults({
          title: "TricyCheck • Ride in Progress",
          text: "Connected to your POSO-verified driver. You will be alerted on chat or arrival.",
          icon: 'icon',
          color: '00B14F',
          resume: true,
          hidden: false
        });
      } catch (e) {}
    }

    const handleReconnect = () => { 
        setIsOffline(false);
        socket.emit('join_chat', { bookingId, role: 'passenger' }); 
    };
    
    socket.on('connect', handleReconnect); 
    socket.emit('join_chat', { bookingId, role: 'passenger' });

    const heartbeat = setInterval(() => { 
        if (navigator.onLine) {
            socket.emit('ride_heartbeat', { bookingId, role: 'passenger' }); 
        }
    }, 10000);

    socket.on('driver_location_update', (data) => {
        if (data.bookingId === bookingId) {
            setDriverOnlineStatus('online');
            setDriverPos(prev => {
                if (prev && (prev[0] !== data.lat || prev[1] !== data.lng)) {
                    const bearing = turf.bearing(turf.point([prev[1], prev[0]]), turf.point([data.lng, data.lat]));
                    setDriverBearing(bearing);
                }
                return [data.lat, data.lng];
            });
        }
    });

    socket.on('participant_presence', (data) => {
        if (data.bookingId === bookingId && data.role === 'driver') {
            setDriverOnlineStatus(data.status);
        }
    });

    socket.on('ride_in_transit', (data) => {
        if (data.bookingId === bookingId) {
            setRideStatus('in_transit');
        }
    });

    socket.on('trip_completed', (data) => {
      if (data.bookingId === bookingId) {
        if (Capacitor.isNativePlatform()) {
          try { BackgroundMode.disable(); } catch (e) {}
          LocalNotifications.schedule({
            notifications: [{
              title: "✅ Trip Completed!",
              body: "You have arrived at your destination. Thank you for riding with TricyCheck!",
              id: Math.floor(Date.now() % 100000),
              channelId: 'passenger_ride_alerts',
              smallIcon: "ic_stat_icon_config_sample"
            }]
          }).catch(() => {});
        }
        navigate('/completed');
      }
    });

    socket.on('chat_history', (history) => {
        if (Array.isArray(history)) setMessages(history);
    });

    socket.on('receive_message', (data) => { 
        setMessages(prev => [...prev, data]); 
        if (data.sender === 'driver' && Capacitor.isNativePlatform()) {
            LocalNotifications.schedule({
                notifications: [{
                    title: "💬 New Message from Your Driver",
                    body: data.text,
                    id: Math.floor(Date.now() % 100000),
                    channelId: 'passenger_ride_alerts',
                    smallIcon: "ic_stat_icon_config_sample"
                }]
            }).catch(() => {});
        }
    });

    socket.on('driver_arrived', async (data) => {
        if (data.bookingId === bookingId) {
            try { 
                const { Haptics, ImpactStyle } = await import('@capacitor/haptics');
                await Haptics.impact({ style: ImpactStyle.Heavy }); 
            } catch (e) { }

            if (Capacitor.isNativePlatform()) {
                LocalNotifications.schedule({
                    notifications: [{
                        title: "📍 Your Driver Has Arrived!",
                        body: "Your POSO-verified tricycle is outside at the pickup point. Show your Boarding QR/PIN to begin the trip.",
                        id: Math.floor(Date.now() % 100000),
                        channelId: 'passenger_ride_alerts',
                        smallIcon: "ic_stat_icon_config_sample"
                    }]
                }).catch(() => {});
            }
            
            setIsSheetExpanded(true);
            setModalState({
                isOpen: true, title: "Driver is Outside! 🛺",
                message: "Your POSO-verified driver has arrived at the pickup location. Please proceed to the vehicle.",
                type: "success", isConfirm: false
            });
        }
    });

    socket.on('sos_dispatched', (data) => {
        if (data.bookingId === bookingId) {
            setModalState({ 
                isOpen: true, title: "🚓 HELP IS ON THE WAY!", 
                message: `POSO Dispatch has received your emergency. ${data.unitName} is currently en route to your exact GPS coordinates. Help is coming.`, 
                type: "success", isConfirm: false 
            });
        }
    });

    socket.on('driver_cancelled', (data) => {
        if (data.bookingId === bookingId) {
            setModalState({ 
                isOpen: true, title: "Ride Cancelled ⚠️", 
                message: `The driver had to cancel the ride due to: ${data.reason || 'Operational issues'}. Please book a new ride.`, 
                type: "warning", isConfirm: false,
                onOk: () => {
                     localStorage.removeItem("currentBookingId");
                     navigate('/dashboard');
                }
            });
        }
    });

    return () => {
      clearInterval(heartbeat); 
      socket.off('connect', handleReconnect);
      socket.off('driver_location_update');
      socket.off('participant_presence');
      socket.off('ride_in_transit');
      socket.off('trip_completed'); 
      socket.off('chat_history');
      socket.off('receive_message');
      socket.off('sos_dispatched');
      socket.off('driver_cancelled');
    };
  }, [bookingId, navigate]);

  useEffect(() => {
    if (!bookingId) return;
    const statusChecker = setInterval(async () => {
        try {
            const response = await axios.get(`https://tricycheck-api.onrender.com/api/bookings/${bookingId}`);
            
            // === THE FIX: SYNC RIDE STATUS IN BACKGROUND ===
            if (response.data.status === 'in_transit') setRideStatus('in_transit');
            
            if (response.data.status === 'completed') {
                clearInterval(statusChecker); navigate('/completed'); 
            }
            if (response.data.status === 'cancelled') {
                clearInterval(statusChecker);
                setModalState({ 
                    isOpen: true, title: "Ride Cancelled ⚠️", 
                    message: "The driver had to cancel this ride due to operational issues. Please book a new ride.", 
                    type: "warning", isConfirm: false,
                    onOk: () => {
                         localStorage.removeItem("currentBookingId");
                         navigate('/dashboard');
                    }
                });
            }
        } catch (error) { console.error("Silent status check failed"); }
    }, 5000); 

    return () => clearInterval(statusChecker);
  }, [bookingId, navigate]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isChatOpen]);

  const handleSendMessage = () => {
      if (messageInput.trim() === "") return;
      const newMsg = {
          bookingId: bookingId, sender: 'passenger', text: messageInput,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };
      socket.emit('send_message', newMsg);
      setMessageInput("");
  };

  const handleSOS = () => {
    setModalState({
      isOpen: true, title: "🚨 EMERGENCY SOS 🚨",
      message: "Are you in immediate danger? Clicking Confirm will instantly alert POSO Dispatch and send your live location.",
      type: "warning", isConfirm: true
    });
  };

  const executeSOS = async () => {
    closeModal(); 
    if (sosLocked) return; 
    setSosLocked(true);
    
    try {
         const permStatus = await Geolocation.checkPermissions();
         if (permStatus.location !== 'granted') {
             const requestStatus = await Geolocation.requestPermissions();
             if (requestStatus.location !== 'granted') {
                 setSosLocked(false);
                 return setModalState({ isOpen: true, title: "Location Blocked", message: "GPS is hard-denied. Enable Location to use SOS.", type: "warning", isConfirm: false });
             }
         }

         const position = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 10000 });
         const liveLat = position.coords.latitude;
         const liveLng = position.coords.longitude;
         const passengerId = JSON.parse(localStorage.getItem('user'))?.id;

         await api.post('/tickets', {
             passengerId: passengerId, bookingId: bookingId, type: 'SOS', priority: 'CRITICAL',
             description: '🚨 PASSENGER TRIGGERED IN-APP SOS (LIVE GPS) 🚨',
             location: { lat: liveLat, lng: liveLng } 
         });

         socket.emit('trigger_admin_sos', { type: 'SOS', priority: 'CRITICAL', passengerId, bookingId, lat: liveLat, lng: liveLng, timestamp: new Date().toISOString() });

         setModalState({ isOpen: true, title: "SOS SENT!", message: "POSO Dispatch is tracking your exact location.", type: "success", isConfirm: false });
         setTimeout(() => setSosLocked(false), 180000); 
    } catch (error) {
         setSosLocked(false);
         setModalState({ isOpen: true, title: "SOS Failed", message: "Failed to send SOS. Check connection.", type: "warning", isConfirm: false });
    }
  };

  const handleCancelRide = () => {
      setCancelPrompt({ isOpen: true, reason: '', isSubmitting: false });
  };

const executeCancel = async () => {
      if (!cancelPrompt.reason) return; 
      setCancelPrompt({ ...cancelPrompt, isSubmitting: true });
      
      try {
          // === THE FIX: INJECT JWT TOKEN FOR CANCELLATION ===
          const token = localStorage.getItem('token');
          const headers = { Authorization: `Bearer ${token}` };

          await axios.put(`https://tricycheck-api.onrender.com/api/bookings/${bookingId}`, 
              { status: 'cancelled' },
              { headers }
          );

          const user = JSON.parse(localStorage.getItem('user') || '{}');
          await axios.post('https://tricycheck-api.onrender.com/api/tickets', {
              passengerId: user.id || user._id, bookingId: bookingId, type: 'Feedback', priority: 'Medium',
              description: `En-Route Passenger Cancellation. Reason: "${cancelPrompt.reason}"`
          }, { headers });
          // ==================================================

          socket.emit('passenger_cancelled', { bookingId });
          localStorage.removeItem("currentBookingId");
          navigate('/dashboard');
      } catch (error) {
          setCancelPrompt({ isOpen: false, reason: '', isSubmitting: false });
          setModalState({ isOpen: true, title: "Error", message: "Failed to cancel ride. Check connection.", type: "warning", isConfirm: false });
      }
  };

  if (!rideDetails || !driverPos || !pickupPos) {
      return <div className="h-[100dvh] pb-safe overflow-hidden w-full flex items-center justify-center bg-gray-50 text-gray-400 font-bold">Connecting to Driver...</div>;
  }

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-gray-50 flex flex-col relative">
      
      {!isChatOpen && (
        <div className="absolute top-0 w-full p-4 pt-safe flex justify-between items-start z-[600] pointer-events-none">
          <div>
            {isOffline ? (
              <div className="bg-amber-500 text-slate-950 px-3.5 py-2 rounded-full shadow-lg text-[11px] font-black uppercase tracking-wider flex items-center space-x-1.5 animate-pulse border-2 border-white">
                <span>📡 Offline • Ride Saved (Reconnecting...)</span>
              </div>
            ) : driverOnlineStatus === 'offline' ? (
              <div className="bg-slate-900/90 text-amber-400 px-3.5 py-2 rounded-full shadow-lg text-[11px] font-black uppercase tracking-wider flex items-center space-x-1.5 border border-amber-400/40">
                <span>🟠 Driver Signal Weak • Re-syncing GPS...</span>
              </div>
            ) : (
              <div className="bg-emerald-950/85 text-emerald-300 px-3 py-1.5 rounded-full shadow text-[10px] font-black uppercase tracking-wider flex items-center space-x-1.5 border border-emerald-500/30">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
                <span>{rideStatus === 'in_transit' ? 'On Trip • Live GPS' : 'Driver Connected'}</span>
              </div>
            )}
          </div>
          <button onClick={handleSOS} className="bg-red-500 hover:bg-red-600 px-4 py-2 rounded-full shadow-lg flex items-center space-x-2 pointer-events-auto cursor-pointer transition-colors animate-pulse border-2 border-white">
             <IoWarning className="text-white text-base" />
             <span className="text-xs font-black text-white uppercase tracking-widest">SOS</span>
          </button>
        </div>
      )}

      {/* === MAPBOX ENGINE (ABSOLUTE FILL) === */}
      <div className="absolute inset-0 z-0">
         {/* === THE FIX: GOOGLE MAPS PASSENGER TRACKING ENGINE === */}
         {isLoaded ? (
             <GoogleMap
                 mapContainerStyle={{ width: '100%', height: '100%' }}
                 center={{ lat: pickupPos[0], lng: pickupPos[1] }}
                 zoom={15}
                 options={{
                     disableDefaultUI: true,
                     keyboardShortcuts: false,
                     styles: [{ featureType: "poi", stylers: [{ visibility: "off" }] }]
                 }}
                 onLoad={(map) => { mapRef.current = map; }}
             >
                 {routeToPickup.length > 0 && (
                     <PolylineF path={routeToPickup} options={{ strokeColor: '#00AEEF', strokeWeight: 6, strokeOpacity: 0.9 }} />
                 )}

                 {/* Destination Marker */}
                 <OverlayView position={{ lat: dropoffPos[0], lng: dropoffPos[1] }} mapPaneName={OverlayView.OVERLAY_MOUSE_TARGET}>
                     <div className="w-8 h-8 bg-red-500 rounded-full flex items-center justify-center shadow-[0_4px_10px_rgba(0,0,0,0.4)] border-2 border-white text-lg" style={{ transform: 'translate(-50%, -100%)' }}>📍</div>
                 </OverlayView>

                 {/* Passenger Marker */}
                 <OverlayView position={{ lat: pickupPos[0], lng: pickupPos[1] }} mapPaneName={OverlayView.OVERLAY_MOUSE_TARGET}>
                     <div className="w-8 h-8 bg-angkasBlue rounded-full flex items-center justify-center shadow-[0_4px_10px_rgba(0,0,0,0.4)] border-2 border-white text-lg" style={{ transform: 'translate(-50%, -100%)' }}>👤</div>
                 </OverlayView>

                 {/* Tricycle Live Tracking Marker (Rotates dynamically) */}
                 <OverlayView position={{ lat: driverPos[0], lng: driverPos[1] }} mapPaneName={OverlayView.OVERLAY_MOUSE_TARGET}>
                     <div className="w-10 h-10 bg-white rounded-full flex items-center justify-center shadow-[0_4px_15px_rgba(0,0,0,0.5)] border-2 border-emerald-500 text-2xl transition-transform duration-300" style={{ transform: `translate(-50%, -50%) rotate(${driverBearing}deg)` }}>
                         🛺
                     </div>
                 </OverlayView>
             </GoogleMap>
         ) : (
             <div className="w-full h-full flex items-center justify-center text-slate-500 font-bold bg-gray-100">
                 Loading Radar...
             </div>
         )}
         {/* ======================================================== */}

         {/* Top Scrim */}
         <div className="absolute top-0 left-0 right-0 h-32 bg-gradient-to-b from-slate-900/60 via-slate-900/20 to-transparent z-[500] pointer-events-none"></div>

         <div className="absolute top-[20%] left-1/2 -translate-x-1/2 z-[400] flex flex-col items-center">
            <div className="bg-angkasBlue text-white px-5 py-2.5 rounded-full font-bold text-sm shadow-xl animate-bounce whitespace-nowrap">
              {liveETA}
            </div>
         </div>
      </div>

      {/* === THE FIX: PHYSICS-BASED COLLAPSIBLE BOTTOM SHEET === */}
      <div 
         className="absolute bottom-0 left-0 right-0 bg-white rounded-t-[32px] p-6 z-20 shadow-[0_-15px_40px_rgba(0,0,0,0.25)] flex flex-col transition-transform duration-500 ease-in-out"
         style={{ 
             transform: isSheetExpanded ? 'translateY(0)' : 'translateY(calc(100% - 150px))', 
             paddingBottom: 'max(env(safe-area-inset-bottom), 24px)'
         }}
         onTouchStart={handleTouchStart}
         onTouchMove={handleTouchMove}
         onTouchEnd={handleTouchEnd}
      >
        <div className="w-full flex justify-center py-2 -mt-4 mb-2 cursor-pointer touch-none active:scale-95 transition-transform" onClick={() => setIsSheetExpanded(!isSheetExpanded)}>
           <div className={`w-14 h-1.5 rounded-full transition-colors ${isSheetExpanded ? 'bg-slate-200' : 'bg-angkasBlue/50'}`}></div>
        </div>
        
        {/* HEADER: ALWAYS VISIBLE EVEN WHEN COLLAPSED */}
        <div className="flex items-center justify-between mb-4 mt-2 shrink-0">
          <div className="flex items-center space-x-3">
             <div className="relative">
                 <div className="w-12 h-12 bg-gray-100 rounded-full flex items-center justify-center border-2 border-white shadow-sm overflow-hidden shrink-0">
                    {rideDetails.driverId?.profilePic ? (
                        <img src={rideDetails.driverId.profilePic} alt="Driver" className="w-full h-full object-cover" />
                    ) : (
                        <span className="text-2xl text-gray-400">👤</span>
                    )}
                 </div>
                 {/* <div className="absolute -bottom-1 -right-1 bg-yellow-400 text-[9px] font-bold px-1.5 py-0.5 rounded-full border border-white z-10 shadow-sm">4.9</div> */}
             </div>
             
             <div>
                <h3 className="font-bold text-gray-900 text-base leading-tight truncate max-w-[150px]">
                    {rideDetails.driverId?.firstName ? `${rideDetails.driverId.firstName} ${rideDetails.driverId.lastName}` : (rideDetails.driverName || 'Verified Driver')}
                </h3>
                <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider mt-0.5">
                    Body No. {rideDetails.driverId?.bodyNo || rideDetails.driverBodyNo || 'N/A'} • Trike
                </p>
             </div>
          </div>
          
          <div className="bg-slate-50 px-3 py-2 rounded-lg border border-slate-100 shrink-0">
             <p className="font-mono font-bold text-slate-700 text-sm tracking-widest">{rideDetails.driverId?.plateNo || rideDetails.driverPlateNo || 'N/A'}</p>
          </div>
        </div>

        {/* === THE FIX: REMOVED "h-0" CRASH TRAP === */}
        <div className={`transition-opacity duration-300 ease-in-out flex-1 flex flex-col ${isSheetExpanded ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`}>
            {rideDetails?.boardingPin && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-3xl p-5 mb-5 flex flex-col items-center justify-center shadow-sm animate-fade-in text-center mt-2">
                    <p className="text-xs font-black text-emerald-600 uppercase tracking-widest mb-1">Boarding Pass</p>
                    <p className="text-xs font-bold text-slate-500 mb-4">Show this QR code to your driver to begin the ride</p>
                    
                    <div className="bg-white p-3 rounded-2xl shadow-sm border border-emerald-100 mb-4">
                        <QRCode value={rideDetails.boardingPin} size={120} fgColor="#064e3b" />
                    </div>
                    
                    <div className="bg-white px-6 py-2 rounded-xl shadow-inner border border-emerald-100 flex items-center justify-center">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mr-3">Manual PIN:</span>
                        <span className="font-mono text-2xl font-black text-slate-800 tracking-[0.2em]">{rideDetails.boardingPin}</span>
                    </div>
                </div>
            )}

            <div className="flex space-x-2 mb-6">
              <button onClick={() => setIsChatOpen(true)} className="flex-1 bg-emerald-50 text-angkasBlue py-3 rounded-xl font-bold text-sm flex items-center justify-center space-x-2 hover:bg-emerald-100 active:scale-95 transition-transform shadow-sm">
                <IoChatbubbleEllipses className="text-lg" />
                <span>Message</span>
              </button>
              
              {/* === THE FIX: NATIVE CAPACITOR OS DIALER BYPASS === */}
              <button onClick={() => window.open(`tel:${rideDetails.driverId?.phone || rideDetails.driverPhone || '000'}`, '_system')} className="flex-1 bg-green-50 text-green-600 py-3 rounded-xl font-bold text-sm flex items-center justify-center space-x-2 hover:bg-green-100 active:scale-95 transition-transform shadow-sm">
                <IoCall className="text-lg" />
                <span>Call</span>
              </button>

              <button onClick={handleCancelRide} className="flex-1 bg-red-50 text-red-600 py-3 rounded-xl font-bold text-sm flex items-center justify-center space-x-2 hover:bg-red-100 active:scale-95 transition-transform shadow-sm">
                <IoClose className="text-lg" />
                <span>Cancel</span>
              </button>
            </div>

            {rideDetails.passengerNote && (
               <div className="mb-4 bg-blue-50/50 border border-blue-100 rounded-xl p-3 flex items-start space-x-3">
                   <div className="text-angkasBlue mt-0.5">📝</div>
                   <div>
                       <p className="text-[10px] text-angkasBlue font-bold uppercase tracking-wider mb-0.5">Your Note to Driver</p>
                       <p className="text-sm font-medium text-slate-700 italic">"{rideDetails.passengerNote}"</p>
                   </div>
               </div>
            )}

            <div className="border-t border-gray-100 pt-4 flex items-center justify-between">
               <div className="flex items-center space-x-3">
                  <div className="w-9 h-9 rounded-full bg-orange-100 flex items-center justify-center text-orange-600 font-bold text-xs">₱{rideDetails.fare}</div>
                  <div className="max-w-[200px]">
                     <p className="text-[9px] text-gray-400 font-bold uppercase leading-none mb-1">Destination</p>
                     <p className="font-bold text-gray-800 text-xs truncate">{rideDetails.dropoffLocation}</p>
                  </div>
               </div>
            </div>
        </div>
      </div>

      {/* === THE FIX: IRONCLAD CHAT VIEWPORT & Z-INDEX SHIELD === */}
      {isChatOpen && (
        <div className="fixed inset-0 z-[9999] bg-slate-900 flex flex-col animate-slide-up overflow-hidden h-[100dvh] w-[100vw]">
          <div className="bg-slate-800 p-4 pt-10 border-b border-slate-700 flex items-center justify-between shadow-sm shrink-0">
            <div className="flex items-center space-x-3">
               <div className="w-10 h-10 bg-slate-700 rounded-full flex items-center justify-center text-xl overflow-hidden">
                   {rideDetails.driverId?.profilePic ? (
                        <img src={rideDetails.driverId.profilePic} alt="Driver" className="w-full h-full object-cover" />
                    ) : (
                        <span className="text-xl">👤</span>
                    )}
               </div>
               <div>
                 <h2 className="font-bold text-white leading-tight">{rideDetails.driverName || 'Driver'}</h2>
                 <p className="text-[10px] text-green-400 font-bold tracking-wider uppercase">● Driver Online</p>
               </div>
            </div>
            <button onClick={() => setIsChatOpen(false)} className="p-2 bg-slate-700 hover:bg-slate-600 rounded-full text-white transition-colors">
              <IoClose className="text-xl" />
            </button>
          </div>
          
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <p className="text-center text-xs text-gray-500 font-bold uppercase tracking-wider mb-4">Chat Started</p>
            {messages.map((msg, i) => (
               <div key={i} className={`flex ${msg.sender === 'passenger' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[75%] px-4 py-2 rounded-2xl shadow-sm ${msg.sender === 'passenger' ? 'bg-angkasBlue text-white rounded-br-sm' : 'bg-slate-700 text-white rounded-bl-sm'}`}>
                     <p className="text-sm">{msg.text}</p>
                     <p className={`text-[9px] mt-1 text-right ${msg.sender === 'passenger' ? 'text-emerald-200' : 'text-gray-400'}`}>{msg.time}</p>
                  </div>
               </div>
            ))}
            <div ref={messagesEndRef} />
          </div>

          <div 
            className="p-4 bg-slate-800 border-t border-slate-700 flex items-center space-x-3 shrink-0 transition-all duration-300 ease-out"
            style={{ paddingBottom: keyboardHeight > 0 ? `${keyboardHeight + 10}px` : 'max(env(safe-area-inset-bottom), 24px)' }}
          >
            <input 
              value={messageInput}
              onChange={e => setMessageInput(e.target.value)}
              onKeyPress={e => e.key === 'Enter' && handleSendMessage()}
              placeholder="Message your driver..."
              className="flex-1 bg-slate-700 border border-slate-600 rounded-full px-5 py-3 outline-none text-sm font-medium text-white placeholder-gray-400 focus:border-angkasBlue transition-colors"
            />
            <button 
              onClick={handleSendMessage} 
              disabled={messageInput.trim() === ""}
              className={`w-12 h-12 rounded-full flex items-center justify-center shadow-md transition-transform active:scale-90 shrink-0 ${messageInput.trim() === "" ? 'bg-slate-600 text-slate-400' : 'bg-angkasBlue text-white'}`}
            >
              <IoSend />
            </button>
          </div>
        </div>
      )}

      {cancelPrompt.isOpen && (
        <div className="absolute inset-0 z-[600] flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => !cancelPrompt.isSubmitting && setCancelPrompt({ isOpen: false, reason: '', isSubmitting: false })}></div>
          <div className="relative bg-white w-full max-w-md rounded-t-[32px] sm:rounded-3xl p-6 shadow-2xl animate-slide-up pb-safe">
            <div className="w-14 h-1.5 bg-slate-200 rounded-full mx-auto mb-5 sm:hidden"></div>
            
            <div className="flex items-center space-x-3 mb-6">
              <div className="w-12 h-12 bg-red-100 text-red-500 rounded-full flex items-center justify-center text-2xl shrink-0"><IoWarning /></div>
              <div>
                <h3 className="text-xl font-black text-slate-800 tracking-tight">Cancel Ride</h3>
                <p className="text-xs font-bold text-slate-500 mt-1">Please select a reason. This helps protect our drivers.</p>
              </div>
            </div>

            <div className="space-y-3 mb-6">
              {['Driver is taking too long', 'Driver asked me to cancel', 'I booked by mistake', 'Found another ride'].map((reason) => (
                <label key={reason} className={`flex items-center p-4 border rounded-2xl cursor-pointer transition-all ${cancelPrompt.reason === reason ? 'border-red-500 bg-red-50 shadow-sm' : 'border-slate-200 bg-white hover:bg-slate-50'}`}>
                  <input type="radio" name="cancelReason" value={reason} className="hidden" onChange={(e) => setCancelPrompt({...cancelPrompt, reason: e.target.value})} disabled={cancelPrompt.isSubmitting} />
                  <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center mr-3 ${cancelPrompt.reason === reason ? 'border-red-500' : 'border-slate-300'}`}>
                    {cancelPrompt.reason === reason && <div className="w-2.5 h-2.5 bg-red-500 rounded-full"></div>}
                  </div>
                  <span className={`font-bold text-sm ${cancelPrompt.reason === reason ? 'text-red-700' : 'text-slate-700'}`}>{reason}</span>
                </label>
              ))}
            </div>

            <div className="flex space-x-3">
              <button onClick={() => setCancelPrompt({ isOpen: false, reason: '', isSubmitting: false })} disabled={cancelPrompt.isSubmitting} className="flex-1 py-4 rounded-xl font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 active:scale-95 transition-all text-sm disabled:opacity-50">Keep Ride</button>
              <button onClick={executeCancel} disabled={!cancelPrompt.reason || cancelPrompt.isSubmitting} className="flex-[1.5] py-4 rounded-xl font-black bg-red-500 text-white hover:bg-red-600 shadow-lg shadow-red-500/30 active:scale-95 transition-all disabled:bg-red-300 disabled:shadow-none text-sm">
                {cancelPrompt.isSubmitting ? "Canceling..." : "Confirm Cancel"}
              </button>
            </div>
          </div>
        </div>
      )}

      <CustomModal 
        isOpen={modalState.isOpen}
        title={modalState.title}
        message={modalState.message}
        type={modalState.type}
        onConfirm={modalState.isConfirm ? executeSOS : (modalState.onOk || closeModal)}
        onCancel={modalState.isConfirm ? closeModal : null}
      />

    </div> 
  );
}

export default DriverFoundScreen;