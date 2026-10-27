import React, { useEffect, useState, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { IoLocationSharp, IoTime, IoCash, IoArrowBack } from "react-icons/io5";
import { socket } from '../socket'; 
import CustomModal from './CustomModal'; 
import { Haptics, ImpactStyle } from '@capacitor/haptics'; 
import * as turf from '@turf/turf'; 

// === THE FIX: ENTERPRISE GOOGLE MAPS IMPORTS ===
import { GoogleMap, MarkerF, PolylineF, useJsApiLoader } from '@react-google-maps/api';

// === THE FIX: SYNCHRONIZE ENGINE PARAMETERS ===
const GOOGLE_LIBRARIES = ['places'];

const calculateDistance = (lat1, lon1, lat2, lon2) => {
  const R = 6371; 
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a = 
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) * Math.sin(dLon / 2) * Math.sin(dLon / 2); 
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)); 
  return R * c; 
};

function BookingConfirmScreen() {
  // === THE FIX: BOOT ENGINE ===
  const { isLoaded } = useJsApiLoader({
    id: 'google-map-script',
    googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY,
    libraries: GOOGLE_LIBRARIES // <-- THIS PREVENTS THE FATAL CRASH
  });

  const location = useLocation();
  const navigate = useNavigate();
  const mapRef = useRef(null); // === THE FIX: Direct Camera Hardware Hook ===
  
  const [modalConfig, setModalConfig] = useState({ isOpen: false, type: 'info', title: '', message: '', onConfirm: null });
  const closeModal = () => setModalConfig({ ...modalConfig, isOpen: false });
  const showModal = (type, title, message, onConfirm = closeModal) => setModalConfig({ isOpen: true, type, title, message, onConfirm });

  const { destination, price, duration, pickupLat, pickupLng, dropoffLat, dropoffLng, pickupAddress, passengerCount } = location.state || {};
  const [user, setUser] = useState(null);
  
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [passengerNote, setPassengerNote] = useState("");

  const [fareMatrix, setFareMatrix] = useState({ baseFare: 12, perKmRate: 1 });
  const [computedPrice, setComputedPrice] = useState(price || 50);

  useEffect(() => {
    const computePakyawFare = (matrix) => {
      if (!pickupLat || !pickupLng || !dropoffLat || !dropoffLng) return;
      const distKm = calculateDistance(pickupLat, pickupLng, dropoffLat, dropoffLng);
      const pakyawCapacity = 4; // 4-Seat Special Trip Charter
      const appliedBase = (Number(matrix.baseFare) || 20) * pakyawCapacity;
      const appliedPerKm = (Number(matrix.perKmRate) || 1) * pakyawCapacity;

      let newFare = appliedBase;
      if (distKm > 1) {
        const excessDistance = Math.ceil(distKm - 1);
        newFare = appliedBase + (excessDistance * appliedPerKm);
      }
      setComputedPrice(Math.floor(newFare));
    };

    const fetchLiveMatrix = async () => {
      try {
        const res = await axios.get(`https://tricycheck-api.onrender.com/api/auth/fare-matrix?timestamp=${new Date().getTime()}`);
        if (res.data) {
          const matrix = { baseFare: Number(res.data.baseFare) || 20, perKmRate: Number(res.data.perKmRate) || 1 };
          setFareMatrix(matrix);
          localStorage.setItem('fareMatrixCache', JSON.stringify(matrix));
          computePakyawFare(matrix);
        }
      } catch (error) { 
        const oldCache = localStorage.getItem('fareMatrixCache');
        if (oldCache) {
          const parsedCache = JSON.parse(oldCache);
          setFareMatrix(parsedCache);
          computePakyawFare(parsedCache);
        }
      }
    };
    fetchLiveMatrix();
  }, [pickupLat, pickupLng, dropoffLat, dropoffLng]);

  // === THE FIX: DRAWER STATE & TOUCH LOGIC ===
  const [isSheetExpanded, setIsSheetExpanded] = useState(true);
  const [touchStart, setTouchStart] = useState(null);
  const [touchEnd, setTouchEnd] = useState(null);

  const handleTouchStart = (e) => setTouchStart(e.targetTouches[0].clientY);
  const handleTouchMove = (e) => setTouchEnd(e.targetTouches[0].clientY);
  const handleTouchEnd = () => {
      if (!touchStart || !touchEnd) return;
      const distance = touchStart - touchEnd;
      if (distance < -40) setIsSheetExpanded(false); // Swiped down
      if (distance > 40) setIsSheetExpanded(true);   // Swiped up
      setTouchStart(null); setTouchEnd(null);
  };
  // ============================================

  useEffect(() => {
    if (!destination || !pickupLat || !dropoffLat) {
        showModal('error', 'Session Expired', 'Missing location data. Returning to dashboard.', () => {
            closeModal();
            navigate('/dashboard');
        });
        return;
    }
    const storedUser = localStorage.getItem("user");
    if (storedUser) setUser(JSON.parse(storedUser));
    else navigate('/login');
  }, [destination, pickupLat, dropoffLat, navigate]);

  const handleConfirm = async () => {
    if (!user || !destination || isSubmitting) return; 
    
    setIsSubmitting(true); 
    
    try { await Haptics.impact({ style: ImpactStyle.Heavy }); } catch (e) { }

    let realLocationName = typeof destination === 'string' ? destination : (destination.name || "Selected Destination");

    const bookingPayload = {
      passengerId: user.id || user._id, // === THE FIX: MONGODB ID FALLBACK ===
      passengerName: `${user.firstName} ${user.lastName}`,
      passengerCount: passengerCount || 1, // <-- THE FINAL FIX: INJECTED PAX COUNT
      pickupLocation: pickupAddress || "Pinned Location", 
      dropoffLocation: realLocationName, 
      passengerNote: passengerNote, 
      pickupLat: pickupLat, pickupLng: pickupLng, dropoffLat: dropoffLat, dropoffLng: dropoffLng,
      fare: computedPrice, status: "pending"
    };

    try {
      // === THE FIX: INJECT THE JWT SECURITY ID BADGE ===
      // Without this, the backend 'verifyToken' middleware violently rejects the request with a 403 error.
      const token = localStorage.getItem('token');
      
      const response = await axios.post('https://tricycheck-api.onrender.com/api/bookings/create', bookingPayload, {
          headers: {
              Authorization: `Bearer ${token}`
          }
      });
      // =================================================

      if (response.data.success) {
        localStorage.setItem("currentBookingId", response.data.bookingId);
        socket.emit('new_booking', response.data.booking); 
        navigate('/searching', { state: { bookingId: response.data.bookingId, destination: destination } });
      }
    } catch (error) {
      console.error("Booking Error:", error);
      const serverMessage = error.response?.data?.message || 'Failed to communicate with dispatch. Please check your network.';
      showModal('error', 'Dispatch Alert', serverMessage);
      setIsSubmitting(false); 
    }
  };

  // === THE FIX: OSRM Route Data (Native Mapbox Format) ===
  const [routeCoords, setRouteCoords] = useState([]);
  
  // Notice Mapbox requires coordinates in [Lng, Lat] format!
  const pPos = [pickupLng, pickupLat];
  const dPos = [dropoffLng, dropoffLat];

  useEffect(() => {
    if (pickupLat && dropoffLat) {
        const fetchRoute = async () => {
            try {
                const url = `https://router.project-osrm.org/route/v1/driving/${pickupLng},${pickupLat};${dropoffLng},${dropoffLat}?overview=full&geometries=geojson`;
                const response = await axios.get(url);
                // === THE FIX: CONVERT MATH FOR GOOGLE MAPS ENGINE ===
                const googleFormattedRoute = response.data.routes[0].geometry.coordinates.map(coord => ({
                    lat: coord[1], 
                    lng: coord[0]
                }));
                setRouteCoords(googleFormattedRoute);
            } catch (error) { 
                // === THE FIX: GOOGLE MAPS STRICT FALLBACK FORMAT ===
                // If routing fails, draw a straight line using Google's strict object format
                setRouteCoords([
                    { lat: pickupLat, lng: pickupLng }, 
                    { lat: dropoffLat, lng: dropoffLng }
                ]); 
            }
        };
        fetchRoute();
    }
  }, [pickupLat, pickupLng, dropoffLat, dropoffLng]);
  if (!destination || !pickupLat) {
    return (
      <div className="h-[100dvh] pb-safe overflow-hidden bg-gray-900 flex items-center justify-center">
        <CustomModal isOpen={modalConfig.isOpen} type={modalConfig.type} title={modalConfig.title} message={modalConfig.message} onConfirm={modalConfig.onConfirm} />
      </div>
    );
  }

  const displayDestName = typeof destination === 'string' ? destination : (destination.name || "Selected Destination");

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-gray-50 flex flex-col relative">
      
      {/* === THE FIX: DYNAMIC MAP RESIZING === */}
      <div className={`${isSheetExpanded ? 'h-[45%]' : 'h-[72%]'} bg-gray-200 relative z-0 transition-all duration-500 ease-in-out`}>
         <div className="absolute top-0 left-0 right-0 h-32 bg-gradient-to-b from-slate-900/60 via-slate-900/20 to-transparent z-[500] pointer-events-none"></div>

         <div className="absolute top-0 left-0 w-full pt-safe z-[1000] pointer-events-none">
             <button onClick={() => navigate(-1)} className="ml-4 mt-2 pointer-events-auto bg-white p-3 rounded-full shadow-xl hover:bg-gray-100 transition-colors active:scale-90">
              <IoArrowBack className="text-2xl text-gray-800" />
            </button>
         </div>

         {isLoaded ? (
             <GoogleMap
                 mapContainerStyle={{ width: '100%', height: '100%' }}
                 center={{ lat: pickupLat, lng: pickupLng }}
                 zoom={14}
                 options={{
                     disableDefaultUI: true, // Hide UI
                     gestureHandling: 'greedy', // <-- THE FIX: Fully unlocks mobile touch panning/zooming
                     keyboardShortcuts: false,
                     // We also removed the 'visibility: off' here so the map doesn't look dead
                     clickableIcons: false
                 }}
                 onLoad={(map) => {
                     mapRef.current = map;
                     // Auto-frame the camera to show both pickup and dropoff
                     if (window.google && pickupLat && dropoffLat) {
                         const bounds = new window.google.maps.LatLngBounds();
                         bounds.extend({ lat: pickupLat, lng: pickupLng });
                         bounds.extend({ lat: dropoffLat, lng: dropoffLng });
                         map.fitBounds(bounds, { top: 80, bottom: 80, left: 60, right: 60 });
                     }
                 }}
             >
                 {/* OSRM Route Polyline (Emerald Green) */}
                 {routeCoords.length > 0 && (
                     <PolylineF 
                         path={routeCoords}
                         options={{ strokeColor: '#00B14F', strokeWeight: 5, strokeOpacity: 0.9 }}
                     />
                 )}

                 {/* Destination Pin */}
                 <MarkerF 
                     position={{ lat: dropoffLat, lng: dropoffLng }}
                     icon={{ url: "https://cdn-icons-png.flaticon.com/512/447/447031.png", scaledSize: new window.google.maps.Size(30, 30) }}
                 />

                 {/* Passenger Pin */}
                 <MarkerF 
                     position={{ lat: pickupLat, lng: pickupLng }}
                     icon={{ url: "https://cdn-icons-png.flaticon.com/512/9356/9356230.png", scaledSize: new window.google.maps.Size(35, 35) }}
                 />
             </GoogleMap>
         ) : (
             <div className="w-full h-full flex items-center justify-center bg-gray-200 animate-pulse text-gray-500 font-bold">
                 Loading Secure Route...
             </div>
         )}
      </div>

      {/* === THE FIX: INTERACTIVE BOTTOM SHEET === */}
      <div 
        className="flex-1 bg-white rounded-t-3xl -mt-6 p-6 flex flex-col shadow-[0_-10px_30px_rgba(0,0,0,0.1)] relative z-[1001]"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {/* Clickable Handle */}
        <div 
          className="w-full flex justify-center py-2 -mt-4 mb-4 cursor-pointer active:scale-95 transition-transform shrink-0"
          onClick={() => setIsSheetExpanded(!isSheetExpanded)}
        >
          <div className={`w-14 h-1.5 rounded-full transition-colors ${isSheetExpanded ? 'bg-gray-200' : 'bg-angkasBlue/50'}`}></div>
        </div>

        <h2 className="text-2xl font-extrabold text-gray-900 mb-5 flex items-center shrink-0">
           Confirm Booking
           <span className="ml-2 bg-angkasBlue/10 text-angkasBlue text-[10px] px-2 py-1 rounded-md uppercase font-black tracking-wider shadow-sm border border-angkasBlue/20">
               👤 {passengerCount || 1} Pax
           </span>
        </h2>

        <div className={`transition-all duration-500 ease-in-out flex flex-col overflow-hidden ${isSheetExpanded ? 'flex-1 opacity-100 max-h-[400px] mb-6' : 'opacity-0 max-h-0 mb-0'}`}>
            <div className="space-y-4 flex-1 overflow-y-auto pr-2">
                <div className="flex items-start space-x-4">
                    <div className="flex flex-col items-center mt-1">
                        <div className="w-4 h-4 rounded-full bg-emerald-500 border-2 border-white shadow-sm"></div>
                        <div className="w-0.5 h-10 bg-gray-200 my-1"></div>
                        <IoLocationSharp className="text-red-500 text-xl" />
                    </div>
                    <div className="flex-1 space-y-6 overflow-hidden">
                        <div>
                            <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Pickup</p>
                            <p className="font-semibold text-gray-900 leading-tight truncate">{pickupAddress || "Pinned Location"}</p>
                        </div>
                        <div>
                            <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Dropoff</p>
                            <p className="font-semibold text-gray-900 leading-tight truncate">{displayDestName}</p>
                        </div>
                    </div>
                </div>
                
                <div className="mt-4 pt-4 border-t border-gray-100">
                   <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider mb-2">Note to Driver (Optional)</p>
                   <input 
                      type="text" 
                      value={passengerNote}
                      onChange={(e) => setPassengerNote(e.target.value)}
                      placeholder="e.g. Waiting near the blue gate..." 
                      maxLength={60}
                      className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm font-medium text-gray-800 placeholder-gray-400 focus:border-angkasBlue focus:ring-1 focus:ring-angkasBlue outline-none transition-all"
                   />
                </div>
            </div>
        </div>

        {(() => {
          const rawDistKm = (pickupLat && dropoffLat)
            ? calculateDistance(pickupLat, pickupLng, dropoffLat, dropoffLng)
            : 1.0;
          const exactMeters = Math.max(100, Math.round(rawDistKm * 1000));
          const extraMeters = Math.max(0, exactMeters - 1000);
          const tripDistKm = (exactMeters / 1000).toFixed(2);
          const extraKm = rawDistKm > 1 ? Math.ceil(rawDistKm - 1) : 0;
          const basePakyaw = (Number(fareMatrix.baseFare) || 20) * 4;
          const perKmPakyaw = (Number(fareMatrix.perKmRate) || 1) * 4;
          const extraFare = extraKm * perKmPakyaw;
          const tripEtaMin = duration || Math.max(3, Math.ceil(rawDistKm * 3.5));

          return (
            <div className="mb-5 space-y-2 shrink-0">
              <div className="grid grid-cols-3 gap-2.5">
                <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-2xl text-center shadow-sm">
                  <p className="text-[9px] font-black text-emerald-700 uppercase tracking-widest">Total Fare</p>
                  <p className="text-lg font-black text-angkasBlue mt-0.5">₱{computedPrice}.00</p>
                  <p className="text-[9px] font-bold text-emerald-600">Base ₱{basePakyaw} + ₱{perKmPakyaw}/km</p>
                </div>
                <div className="bg-slate-50 border border-slate-200 p-3 rounded-2xl text-center shadow-sm">
                  <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Exact Distance</p>
                  <p className="text-base font-black text-slate-800 mt-0.5">{tripDistKm} km</p>
                  <p className="text-[9px] font-bold text-emerald-600">{exactMeters.toLocaleString()} meters</p>
                </div>
                <div className="bg-slate-50 border border-slate-200 p-3 rounded-2xl text-center shadow-sm">
                  <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Est. Time</p>
                  <p className="text-lg font-black text-slate-800 mt-0.5">~{tripEtaMin} min</p>
                  <p className="text-[9px] font-bold text-emerald-600">Instant Dispatch</p>
                </div>
              </div>
              <div className="bg-slate-900 text-white px-3.5 py-2 rounded-xl flex items-center justify-between text-[10px] font-bold">
                <span>1st 1,000m: <b className="text-emerald-400">₱{basePakyaw}</b> (₱{fareMatrix.baseFare}×4)</span>
                <span>•</span>
                <span>
                  {extraMeters > 0
                    ? `Extra ${extraMeters.toLocaleString()}m (${extraKm}km): +₱${extraFare} (₱${fareMatrix.perKmRate}×4/km)`
                    : 'Within 1,000m Base Zone (+₱0)'}
                </span>
              </div>
            </div>
          );
        })()}

        <button 
           onClick={handleConfirm} 
           disabled={isSubmitting}
           className={`w-full text-white font-bold py-4 rounded-xl shadow-[0_5px_15px_rgba(0,177,79,0.3)] transition-all text-lg shrink-0 flex items-center justify-center space-x-2 ${isSubmitting ? 'bg-emerald-400 scale-[0.98]' : 'bg-angkasBlue active:scale-95'}`}
        >
          {isSubmitting ? (
             <>
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                <span>Connecting to Fleet...</span>
             </>
          ) : (
             <span>Confirm Request</span>
          )}
        </button>
      </div>

      <CustomModal 
        isOpen={modalConfig.isOpen} 
        type={modalConfig.type} 
        title={modalConfig.title} 
        message={modalConfig.message} 
        onConfirm={modalConfig.onConfirm} 
      />
    </div>
  );
}

export default BookingConfirmScreen;