import { SafeArea } from '@capacitor-community/safe-area';
import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { IoWarning, IoWifi } from "react-icons/io5";
import axios from 'axios'; // <--- THE FIX: Moved to the absolute top
import { App as CapacitorApp } from '@capacitor/app';

// === THE FIX: INJECT THE GLOBAL SOCKET ENGINE ===
import { socket } from './socket';

// ... (Keep all your existing component imports) ...
import IntroScreen from './components/IntroScreen';
import LoginScreen from './components/LoginScreen';
import ProfileScreen from './components/ProfileScreen';
import DashboardScreen from './components/DashboardScreen';
import SearchScreen from './components/SearchScreen';
import SavedPlacesScreen from './components/SavedPlacesScreen';
import HistoryScreen from './components/HistoryScreen';
import BookingConfirmScreen from './components/BookingConfirmScreen';
import SearchingDriverScreen from './components/SearchingDriverScreen';
import DriverFoundScreen from './components/DriverFoundScreen';
import TripCompletedScreen from './components/TripCompletedScreen';
import TermsScreen from './components/TermsScreen';
import SupportScreen from './components/SupportScreen';
import DriverDashboard from './components/DriverDashboard';
import DriverRideScreen from './components/DriverRideScreen';
import VerifyTricycleScreen from './components/VerifyTricycleScreen';
import ForgotPasswordScreen from './components/ForgotPasswordScreen';

// === THE NEW MOCK-SMS ONBOARDING IMPORTS ===
import MobileNumberScreen from './components/MobileNumberScreen';
import OtpScreen from './components/OtpScreen';
import CompleteProfileScreen from './components/CompleteProfileScreen';
import DriverOnboardingWizard from './components/DriverOnboardingWizard';
import DriverHoldingVault from './components/DriverHoldingVault';

// === IMPORT THE BOUNCER ===
import ProtectedRoute from './components/ProtectedRoute'; 

// === THE FIX: Activate dynamic hardware measurements for all phone brands ===
SafeArea.injectCSSVariables().catch(err => console.log("SafeArea bypassed: Running on web browser."));

// === THE FIX: GLOBAL AXIOS TOKEN INJECTOR (THE VIP PASS) ===
// Automatically attaches the JWT token ONLY to our backend, protecting public APIs from CORS errors.
axios.interceptors.request.use(
  (config) => {
    const isOurBackend = config.url.includes('tricycheck-api.onrender.com') || config.url.startsWith('/api');
    
    if (isOurBackend) {
        const token = localStorage.getItem('token');
        if (token) {
          config.headers['Authorization'] = `Bearer ${token}`;
        }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// === THE FIX: GLOBAL AXIOS INTERCEPTOR (SILENT ASSASSIN) ===
axios.interceptors.response.use(
  (response) => response,
  (error) => {
    // If the backend says the token is dead (401)
    if (error.response && error.response.status === 401) {
      console.warn("Session Expired (401). Executing Silent Assassin...");
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      window.location.href = "/login"; // Force kick to login screen
    }
    return Promise.reject(error);
  }
);
// === THE FIX: Persistent Login Bootloader & Vault Jailbreak Patch ===
const BootloaderRedirect = () => {
  const storedUser = localStorage.getItem("user");
  if (storedUser) {
    try {
      const user = JSON.parse(storedUser);
      if (user.role === 'driver') {
          if (user.driverStatus === 'Pending' || user.driverStatus === 'Rejected') {
              return <Navigate to="/driver-vault" replace />;
          }
          return <Navigate to="/driver" replace />;
      }
      return <Navigate to="/dashboard" replace />;
    } catch (e) {
      localStorage.removeItem("user");
    }
  }
  
  // Memory Flag Check: Skip intro if they already accepted the terms
  const hasAcceptedTerms = localStorage.getItem("hasAcceptedTerms");
  if (hasAcceptedTerms === "true") {
      return <Navigate to="/login" replace />;
  }
  
  return <IntroScreen />;
};

function App() {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [showBackOnline, setShowBackOnline] = useState(false);

  // === THE FIX: GLOBAL INSTA-BAN CATCHER ===
  useEffect(() => {
    socket.on('force_logout', (data) => {
      // Check if the laser was aimed at THIS specific phone
      const user = JSON.parse(localStorage.getItem('user') || '{}');
      const currentUserId = user.id || user._id;

      if (currentUserId === data.userId) {
         // Wipe the memory and violently eject them to the login screen
         localStorage.clear();
         alert("🚨 " + data.message); 
         window.location.href = '/login'; 
      }
    });

    return () => {
      socket.off('force_logout'); // Clean up listener to prevent leaks
    };
  }, []);

  // === THE FIX: F1 HARDWARE BACK-BUTTON SHIELD (MEMORY SAFE) ===
  useEffect(() => {
    let backListener;

    const setupListener = async () => {
      backListener = await CapacitorApp.addListener('backButton', ({ canGoBack }) => {
        const currentPath = window.location.pathname;
        
        // 1. Strict Lockdown Zones
        const lockedRoutes = ['/searching', '/driver-found', '/driver-ride', '/completed'];
        
        if (lockedRoutes.includes(currentPath)) {
          // Provide instant physical feedback instead of a silent freeze
          alert("POSO Safety Protocol: You have an active session. Please use the on-screen buttons to cancel or complete your ride.");
          return; 
        }

        // 2. Root Application Exits
        if (currentPath === '/dashboard' || currentPath === '/login' || currentPath === '/driver') {
          CapacitorApp.exitApp();
        } else if (canGoBack) {
          // 3. Normal React Router Navigation
          window.history.back();
        } else {
          CapacitorApp.exitApp();
        }
      });
    };

    setupListener();

    // Safely remove the asynchronous listener to prevent memory leaks
    return () => {
      if (backListener) {
        backListener.remove();
      }
    };
  }, []);

  // === THE FIX: BACKGROUND SOCKET RESURRECTION ENGINE ===
  useEffect(() => {
    let appStateListener;

    const setupAppState = async () => {
      appStateListener = await CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          console.log("🛡️ App Resumed: Forcing Socket Reconnection...");
          // Instantly revive the socket the millisecond the driver opens the app
          if (!socket.connected) {
            socket.connect();
          }
        } else {
          console.log("🛡️ App Backgrounded: OS Suspension Imminent.");
        }
      });
    };

    setupAppState();

    return () => {
      if (appStateListener) appStateListener.remove();
    };
  }, []);

  useEffect(() => {
    // When connection comes back
    const handleOnline = () => {
      setIsOnline(true);
      setShowBackOnline(true);
      // Hide the green success banner after 3 seconds
      setTimeout(() => setShowBackOnline(false), 3000);
    };

    // When connection drops
    const handleOffline = () => {
      setIsOnline(false);
      setShowBackOnline(false); // Instantly kill the green banner if it was showing
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Cleanup listeners
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return (
    <>
      {/* === GLOBAL NETWORK BANNERS (FLOATING PILLS) === */}
      {/* Offline Warning */}
      {!isOnline && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[9999] bg-slate-900 text-white px-5 py-3 rounded-full flex items-center justify-center space-x-2 shadow-2xl border border-slate-700 animate-slide-up">
          <IoWarning className="text-xl text-red-500 animate-pulse" />
          <span className="text-sm font-bold tracking-wide">Offline Mode Active</span>
        </div>
      )}
      
      {/* Back Online Success */}
      {showBackOnline && isOnline && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[9999] bg-emerald-500 text-white px-5 py-3 rounded-full flex items-center justify-center space-x-2 shadow-2xl border border-emerald-400 animate-slide-up">
          <IoWifi className="text-xl" />
          <span className="text-sm font-bold tracking-wide">Connection Restored</span>
        </div>
      )}

      {/* === APP ROUTER === */}
      <Router>
        <Routes>
          {/* === PUBLIC ROUTES (Anyone can see these) === */}
          {/* === THE FIX: Bypass Intro Screen if already logged in === */}
          <Route path="/" element={<BootloaderRedirect />} />
          <Route path="/login" element={<LoginScreen />} />
          <Route path="/terms" element={<TermsScreen />} />
          <Route path="/support" element={<SupportScreen />} />
          <Route path="/forgot-password" element={<ForgotPasswordScreen />} />
          
          
          {/* === THE NEW ONBOARDING FLOW === */}
          <Route path="/mobile-number" element={<MobileNumberScreen />} />
          <Route path="/otp" element={<OtpScreen />} />
          <Route path="/complete-profile" element={<CompleteProfileScreen />} />
          <Route path="/driver-onboard" element={<DriverOnboardingWizard />} />
          
          <Route path="/driver-vault" element={
            <ProtectedRoute allowedRoles={['driver']}>
              <DriverHoldingVault />
            </ProtectedRoute>
          } />
          

          {/* === PASSENGER ONLY ROUTES === */}
          <Route path="/dashboard" element={
            <ProtectedRoute allowedRoles={['passenger']}>
              <DashboardScreen />
            </ProtectedRoute>
          } />
          
          <Route path="/profile" element={
            <ProtectedRoute allowedRoles={['passenger', 'driver']}>
              <ProfileScreen />
            </ProtectedRoute>
          } />

          <Route path="/search" element={
            <ProtectedRoute allowedRoles={['passenger']}>
              <SearchScreen />
            </ProtectedRoute>
          } />

          <Route path="/saved-places" element={
            <ProtectedRoute allowedRoles={['passenger']}>
              <SavedPlacesScreen />
            </ProtectedRoute>
          } />

          <Route path="/history" element={
            <ProtectedRoute allowedRoles={['passenger']}>
              <HistoryScreen />
            </ProtectedRoute>
          } />

          <Route path="/confirm" element={
            <ProtectedRoute allowedRoles={['passenger']}>
              <BookingConfirmScreen />
            </ProtectedRoute>
          } />

          <Route path="/searching" element={
            <ProtectedRoute allowedRoles={['passenger']}>
              <SearchingDriverScreen />
            </ProtectedRoute>
          } />

          <Route path="/driver-found" element={
            <ProtectedRoute allowedRoles={['passenger']}>
              <DriverFoundScreen />
            </ProtectedRoute>
          } />

          <Route path="/completed" element={
            <ProtectedRoute allowedRoles={['passenger']}>
              <TripCompletedScreen />
            </ProtectedRoute>
          } />

          {/* === DRIVER ONLY ROUTES === */}
          <Route path="/driver" element={
            <ProtectedRoute allowedRoles={['driver']}>
              <DriverDashboard />
            </ProtectedRoute>
          } />
          
          <Route path="/driver-ride" element={
            <ProtectedRoute allowedRoles={['driver']}>
              <DriverRideScreen />
            </ProtectedRoute>
          } />
          <Route path="/verify" element={
            <ProtectedRoute allowedRoles={['passenger']}>
              <VerifyTricycleScreen />
            </ProtectedRoute>
          } />

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </Router>
    </>
  );
}

export default App;