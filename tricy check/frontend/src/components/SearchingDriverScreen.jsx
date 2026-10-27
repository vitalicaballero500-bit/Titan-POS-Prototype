import React, { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { IoCloseOutline, IoLocationSharp } from "react-icons/io5";
import axios from 'axios';
import { socket } from '../socket';
import CustomModal from './CustomModal';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { BackgroundMode } from '@awesome-cordova-plugins/background-mode';

// === ENTERPRISE GOOGLE MAPS IMPORTS ===
import { GoogleMap, useJsApiLoader } from '@react-google-maps/api';

const GOOGLE_LIBRARIES = ['places'];

function SearchingDriverScreen() {
  const { isLoaded } = useJsApiLoader({
    id: 'google-map-script',
    googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY,
    libraries: GOOGLE_LIBRARIES
  });

  const navigate = useNavigate();
  const bookingId = localStorage.getItem("currentBookingId");
  const hasNotifiedAcceptance = useRef(false);

  const [modalState, setModalState] = useState({
    isOpen: false, title: "", message: "", type: "warning", isConfirm: false, actionContext: null
  });

  const closeModal = () => setModalState(prev => ({ ...prev, isOpen: false }));

  // === HELPER: FIRE HEADS-UP ANDROID NOTIFICATION + SOUND + HAPTICS WHEN DRIVER ACCEPTS ===
  const triggerDriverFoundAlert = async (driverData = {}) => {
    if (hasNotifiedAcceptance.current) return;
    hasNotifiedAcceptance.current = true;

    try { await Haptics.impact({ style: ImpactStyle.Heavy }); } catch (e) {}

    if (Capacitor.isNativePlatform()) {
      try {
        await LocalNotifications.schedule({
          notifications: [
            {
              title: "🛺 Driver Found!",
              body: driverData.driverName 
                ? `${driverData.driverName} (Body #${driverData.driverBodyNo || 'N/A'}) is on the way to pick you up!`
                : "A POSO-verified tricycle driver has accepted your ride! Tap to track live.",
              id: Math.floor(Date.now() % 100000),
              channelId: 'passenger_ride_alerts',
              smallIcon: "ic_stat_icon_config_sample"
            }
          ]
        });
      } catch (err) {
        console.warn("Local Notification Error:", err);
      }
    }

    navigate('/driver-found', { replace: true });
  };

  useEffect(() => {
    if (!bookingId) {
      navigate('/dashboard');
      return;
    }

    // 1. Setup High-Priority Notification Channel & Foreground Multitasking Shield (TikTok / YouTube Safe)
    const initMultitaskShield = async () => {
      if (!Capacitor.isNativePlatform()) return;
      try {
        const perm = await LocalNotifications.checkPermissions();
        if (perm.display !== 'granted') {
          await LocalNotifications.requestPermissions();
        }
        await LocalNotifications.createChannel({
          id: 'passenger_ride_alerts',
          name: 'TricyCheck Passenger Ride Alerts',
          description: 'Instant sound and vibration alerts when your driver accepts or arrives',
          importance: 5,
          visibility: 1,
          vibration: true,
          sound: 'default'
        });
      } catch (e) {}

      try {
        BackgroundMode.enable();
        BackgroundMode.setDefaults({
          title: "TricyCheck • Finding Your Ride",
          text: "Broadcasting your pickup to nearby POSO drivers...",
          icon: 'icon',
          color: '00B14F',
          resume: true,
          hidden: false
        });
      } catch (e) {}
    };
    initMultitaskShield();

    // 2. Check Booking Status Function (Used by Interval & App Resume)
    const verifyRideState = async () => {
      try {
        const response = await axios.get(`https://tricycheck-api.onrender.com/api/bookings/${bookingId}`);
        const st = response.data?.status;
        if (['accepted', 'arrived', 'in_transit', 'in-transit', 'On Trip', 'in_progress'].includes(st)) {
          await triggerDriverFoundAlert(response.data);
        } else if (st === 'cancelled') {
          if (Capacitor.isNativePlatform()) {
            try { BackgroundMode.disable(); } catch (e) {}
          }
          localStorage.removeItem("currentBookingId");
          navigate('/dashboard', { replace: true });
        }
      } catch (error) {
        if (error.response && error.response.status === 404) {
          if (Capacitor.isNativePlatform()) {
            try { BackgroundMode.disable(); } catch (e) {}
          }
          localStorage.removeItem("currentBookingId");
          navigate('/dashboard', { replace: true });
        }
      }
    };

    const handleRideAcceptedSocket = (data) => {
      const incomingId = String(data.bookingId || data._id || '');
      if (incomingId === String(bookingId)) {
        triggerDriverFoundAlert(data);
      }
    };

    const handleTimeoutSocket = (data) => {
      if (String(data.bookingId) === String(bookingId)) {
        if (Capacitor.isNativePlatform()) {
          try { BackgroundMode.disable(); } catch (e) {}
        }
        localStorage.removeItem("currentBookingId");
        setModalState({
          isOpen: true, title: "All Drivers Busy",
          message: "No drivers are currently available. Please try again in a few minutes.",
          type: "warning", isConfirm: false, actionContext: "TIMEOUT_ACK" 
        });
      }
    };

    socket.on('ride_accepted', handleRideAcceptedSocket);
    socket.on('booking_timeout', handleTimeoutSocket);

    // 3. Instant Sync When Passenger Switches Back from TikTok / YouTube
    let appStateListener;
    if (Capacitor.isNativePlatform()) {
      App.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          socket.connect();
          verifyRideState();
        }
      }).then(listener => { appStateListener = listener; });
    }

    const handleOnline = () => verifyRideState();
    window.addEventListener('online', handleOnline);

    const checkStatus = setInterval(verifyRideState, 2500);

    return () => {
      clearInterval(checkStatus);
      window.removeEventListener('online', handleOnline);
      socket.off('ride_accepted', handleRideAcceptedSocket);
      socket.off('booking_timeout', handleTimeoutSocket);
      if (appStateListener && typeof appStateListener.remove === 'function') {
        appStateListener.remove();
      }
    };
  }, [navigate, bookingId]);

  const handleCancelClick = () => {
    setModalState({
      isOpen: true, title: "Cancel Request?",
      message: "Are you sure you want to stop searching for a driver?",
      type: "warning", isConfirm: true, actionContext: "CANCEL_RIDE"
    });
  };

  const executeCancel = async () => {
    closeModal();
    try {
      if (Capacitor.isNativePlatform()) {
        try { BackgroundMode.disable(); } catch (e) {}
      }
      await axios.delete(`https://tricycheck-api.onrender.com/api/bookings/delete/${bookingId}`);
      socket.emit('passenger_cancelled', { bookingId });
      
      localStorage.removeItem("currentBookingId");
      navigate('/dashboard');
    } catch (error) {
      setModalState({ isOpen: true, title: "Error", message: "Could not cancel. Please try again.", type: "warning", isConfirm: false });
    }
  };

  const handleModalConfirm = () => {
    if (modalState.actionContext === "CANCEL_RIDE") {
      executeCancel();
    } else if (modalState.actionContext === "TIMEOUT_ACK") {
      closeModal(); navigate('/dashboard');
    } else { closeModal(); }
  };

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full relative bg-slate-900 flex flex-col items-center justify-center">
      
      <style>{`
        @keyframes ripple {
          0% { transform: scale(0.8); opacity: 1; border-width: 4px; }
          100% { transform: scale(4.5); opacity: 0; border-width: 1px; }
        }
        @keyframes float {
          0%, 100% { transform: translateY(0px) scale(1); box-shadow: 0 0 30px rgba(0,177,79,0.3); }
          50% { transform: translateY(-12px) scale(1.02); box-shadow: 0 25px 50px rgba(0,177,79,0.6); }
        }
        .sonar-ripple {
          position: absolute; border-radius: 50%; border: solid rgba(0,177,79,0.8);
          background: rgba(0,177,79,0.1); animation: ripple 2.5s cubic-bezier(0.21, 0.53, 0.56, 1) infinite;
        }
      `}</style>

      {/* LIVE GOOGLE MAPS DARK-MODE RADAR BACKGROUND */}
      <div className="absolute inset-0 z-0 pointer-events-none">
        {isLoaded && (
            <GoogleMap
                mapContainerStyle={{ width: '100%', height: '100%' }}
                center={{ lat: 16.0089, lng: 120.3572 }}
                zoom={15}
                options={{
                    disableDefaultUI: true,
                    gestureHandling: 'none',
                    keyboardShortcuts: false,
                    styles: [
                        { elementType: "geometry", stylers: [{ color: "#212121" }] },
                        { elementType: "labels.icon", stylers: [{ visibility: "off" }] },
                        { elementType: "labels.text.fill", stylers: [{ color: "#757575" }] },
                        { elementType: "labels.text.stroke", stylers: [{ color: "#212121" }] },
                        { featureType: "administrative", elementType: "geometry", stylers: [{ color: "#757575" }] },
                        { featureType: "poi", elementType: "labels.text.fill", stylers: [{ color: "#757575" }] },
                        { featureType: "road", elementType: "geometry", stylers: [{ color: "#2c2c2c" }] },
                        { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#3c3c3c" }] },
                        { featureType: "water", elementType: "geometry", stylers: [{ color: "#000000" }] }
                    ]
                }}
            />
        )}
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_0%,rgba(15,23,42,0.95)_100%)]"></div>
      </div>

      <button 
        onClick={handleCancelClick} 
        className="absolute top-12 pt-safe right-6 bg-white/10 backdrop-blur-md w-12 h-12 flex items-center justify-center rounded-full z-20 text-white hover:bg-red-500/80 active:scale-90 transition-all shadow-lg border border-white/10"
      >
        <IoCloseOutline className="text-3xl" />
      </button>

      <div className="relative z-10 flex items-center justify-center w-full h-64 mt-[-10vh]">
        <div className="relative w-80 h-80 flex items-center justify-center">
            
            <div className="absolute inset-0 m-auto w-32 h-32 border border-emerald-400/50 rounded-full animate-ping"></div>
            <div className="absolute inset-0 m-auto w-56 h-56 bg-emerald-400/10 rounded-full animate-ping" style={{ animationDelay: '0.8s', animationDuration: '2s' }}></div>
            <div className="absolute inset-0 m-auto w-80 h-80 bg-emerald-400/5 rounded-full animate-ping" style={{ animationDelay: '1.2s', animationDuration: '3s' }}></div>
            
            <div className="absolute inset-0 m-auto w-80 h-80 rounded-full animate-spin overflow-hidden" style={{ animationDuration: '3s' }}>
                <div className="absolute top-0 right-0 w-40 h-40 bg-gradient-to-tr from-transparent via-emerald-500/10 to-emerald-500/40 rounded-tr-full border-r-2 border-emerald-400/50"></div>
            </div>

            <div className="absolute inset-0 m-auto w-56 h-56 animate-spin" style={{ animationDuration: '2s' }}>
                <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 w-10 h-10 bg-white rounded-full flex items-center justify-center shadow-[0_0_20px_rgba(0,177,79,0.5)] border-2 border-emerald-500 z-30 transform -rotate-90">
                    <span className="text-xl">🛺</span>
                </div>
                <div className="absolute top-0 left-1/2 -translate-x-full -translate-y-1/2 w-12 h-10 bg-gradient-to-r from-transparent to-emerald-400/40 rounded-full blur-sm"></div>
            </div>

            <div className="absolute inset-0 m-auto w-16 h-16 bg-white rounded-full flex items-center justify-center shadow-[0_0_30px_rgba(0,177,79,0.3)] border-4 border-emerald-100 z-20">
              <IoLocationSharp className="text-3xl text-emerald-500 animate-pulse" />
            </div>
        </div>
      </div>

      <div className="absolute bottom-20 z-10 text-center px-8 w-full animate-slide-up">
        <h2 className="text-white text-2xl font-black mb-3 tracking-wide drop-shadow-lg flex items-center justify-center">
            Finding a Driver
            <span className="flex space-x-1 ml-2">
               <span className="animate-bounce" style={{ animationDelay: '0s' }}>.</span>
               <span className="animate-bounce" style={{ animationDelay: '0.2s' }}>.</span>
               <span className="animate-bounce" style={{ animationDelay: '0.4s' }}>.</span>
            </span>
        </h2>
        <div className="bg-slate-800/80 backdrop-blur-md border border-slate-700 p-4 rounded-2xl shadow-xl space-y-1.5">
            <p className="text-slate-200 text-sm font-bold leading-relaxed">
                Broadcasting your location to verified POSO drivers in your area.
            </p>
            <p className="text-emerald-400 text-[11px] font-bold">
                🔔 Background Guard Active: You may switch to other apps—we will notify you with sound & vibration the moment a driver accepts!
            </p>
        </div>
      </div>

      <CustomModal 
        isOpen={modalState.isOpen}
        title={modalState.title}
        message={modalState.message}
        type={modalState.type}
        onConfirm={handleModalConfirm}
        onCancel={modalState.isConfirm ? closeModal : null}
      />
    </div>
  );
}

export default SearchingDriverScreen;