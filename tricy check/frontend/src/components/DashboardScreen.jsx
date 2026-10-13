import Sidebar from './Sidebar';
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { POI_CATEGORIES } from '../poiDatabase'; 
import axios from 'axios';
import { Geolocation } from '@capacitor/geolocation'; 
import { IoMenu, IoLocationSharp, IoTime, IoHeart, IoWarning, IoLocate, IoNotifications, IoClose, IoCheckmarkCircle, IoMap, IoArrowBack, IoPerson } from "react-icons/io5";

// === THE FIX: ENTERPRISE GOOGLE MAPS ENGINE ===
import { GoogleMap, MarkerF, OverlayView, useJsApiLoader } from '@react-google-maps/api';
import * as turf from '@turf/turf';

// Pre-load the Places API for the search bar
const GOOGLE_LIBRARIES = ['places']; 
// ==============================================

function DashboardScreen() {
  const navigate = useNavigate();
  const mapRef = useRef(null); 
  // === THE FIX: GOOGLE MAPS BOOT SEQUENCE ===
  const { isLoaded } = useJsApiLoader({
    id: 'google-map-script',
    googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY,
    libraries: GOOGLE_LIBRARIES
  });
  // ==========================================

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mapReady, setMapReady] = useState(false); // === THE FIX: MAP BOOT TRACKER ===
  
  const [isSheetExpanded, setIsSheetExpanded] = useState(true);
  const [exploreMode, setExploreMode] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [activeMapPin, setActiveMapPin] = useState(null);
  const [explorePaxCount, setExplorePaxCount] = useState(1); // === THE FIX: PAX TRACKER ===
  // === THE FIX: LIVE RADAR LOADING STATE ===
  const [loadingCategory, setLoadingCategory] = useState(null);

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

  const defaultPos = [16.0089, 120.3572]; 
  const [pickupPos, setPickupPos] = useState(defaultPos); 
  
  // === THE FIX: GPS IRON GATE STATE ===
  const [gpsStatus, setGpsStatus] = useState('locating'); // 'locating', 'locked', 'error'

  const [flyToPos, setFlyToPos] = useState(null); 
  const [flyToZoom, setFlyToZoom] = useState(16); 
  
  const [boundaryGeoJSON, setBoundaryGeoJSON] = useState(null);   
  const [maskGeoJSON, setMaskGeoJSON] = useState(null);           
  const [isInsideCalasiao, setIsInsideCalasiao] = useState(true); 
  const [pickupAddress, setPickupAddress] = useState("Acquiring Satellite Lock...");
  
  const [user, setUser] = useState({ firstName: "Ka-Tricy", lastName: "", phone: "", email: "", role: "passenger" });
  const [notifications, setNotifications] = useState([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const unreadCount = notifications.filter(n => !n.isRead).length;

  useEffect(() => {
    if (navigator.onLine) {
      const syncGlobalVault = async () => {
        try {
          const res = await axios.get('https://tricycheck-api.onrender.com/api/auth/global-offline-vault');
          localStorage.setItem('poso_global_cache', JSON.stringify(res.data));
          localStorage.setItem('poso_global_cache_timestamp', Date.now().toString());
        } catch (e) { console.warn("Ghost Sync Failed"); }
      };
      syncGlobalVault();
    }
  }, []);

  useEffect(() => {
    const storedUser = localStorage.getItem("user");
    if (storedUser) setUser(JSON.parse(storedUser));

    const activeBooking = localStorage.getItem("currentBookingId");
    if (activeBooking) {
        axios.get(`https://tricycheck-api.onrender.com/api/bookings/${activeBooking}`)
            .then(res => {
                if (res.data.status === 'pending') navigate('/searching', { replace: true });
                else if (res.data.status === 'accepted' || res.data.status === 'arrived') navigate('/driver-found', { replace: true });
            })
            .catch(() => localStorage.removeItem("currentBookingId")); 
    }

    const fetchBoundary = async () => {
      try {
        const response = await axios.get('https://nominatim.openstreetmap.org/search', { params: { city: 'Calasiao', state: 'Pangasinan', country: 'Philippines', format: 'json', polygon_geojson: 1, limit: 1 } });
        if (response.data && response.data.length > 0) {
          const geo = response.data[0].geojson;
          const geoFeature = turf.feature(geo);
          setBoundaryGeoJSON(geoFeature);
          
          // === THE FIX: GOOGLE MAPS STRICT GEOMETRY PROTOCOL ===
          // 1. Shrink the bounding box to Pangasinan to prevent Google's earth-edge wrap bug
          const regionalWorld = turf.bboxPolygon([119.0, 15.0, 121.0, 17.0]); 
          
          // 2. Generate the mask
          let mask = turf.mask(geoFeature, regionalWorld);
          
          // 3. Force RFC 7946 strict Winding Order. Google Maps will invert the mask without this.
          mask = turf.rewind(mask, { mutate: true }); 
          
          setMaskGeoJSON(mask);
          // =====================================================
        }
      } catch (error) { console.error("Failed to load boundary:", error); }
    };
    fetchBoundary();

    lockHardwareGPS();
  }, []);

  // === THE FIX: ADVANCED GPS LOCK ACQUISITION & RE-RENDER PURGE ===
  const lockHardwareGPS = async () => {
      setGpsStatus('locating');
      try {
          const perm = await Geolocation.checkPermissions();
          if (perm.location !== 'granted') {
              const req = await Geolocation.requestPermissions();
              if (req.location !== 'granted') throw new Error("Permission Denied");
          }
          
          const position = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 10000 });
          const userLoc = [position.coords.latitude, position.coords.longitude];
          
          setPickupPos(userLoc); 
          setGpsStatus('locked');
          mapRef.current?.panTo({ lat: userLoc[0], lng: userLoc[1] });
          mapRef.current?.setZoom(16);

          // === THE FIX: GEOSPATIAL THROTTLE (BATTERY & API SAVER) ===
          Geolocation.watchPosition({ enableHighAccuracy: true }, (pos) => {
              if (pos) {
                  setPickupPos(prev => {
                      if (!prev) return [pos.coords.latitude, pos.coords.longitude];
                      
                      // Calculate physical distance moved in METERS
                      const dist = turf.distance(
                          turf.point([prev[1], prev[0]]), 
                          turf.point([pos.coords.longitude, pos.coords.latitude]), 
                          { units: 'meters' }
                      );
                      
                      // ONLY trigger a React Re-Render if the user physically moves more than 5 meters
                      if (dist > 5) {
                          return [pos.coords.latitude, pos.coords.longitude];
                      }
                      return prev; // Ignore micro-jitters (Stops API Spam & CPU Drain)
                  });
              }
          });
          // ===========================================================
      } catch (e) {
          setGpsStatus('error');
          setPickupPos(defaultPos); 
      }
  };
// === THE FIX: GOOGLE MAPS BOUNDARY & MASK RENDERER ===
  useEffect(() => {
      if (mapReady && mapRef.current && maskGeoJSON && boundaryGeoJSON) {
          // 1. Clear any existing shapes to prevent duplication on hot-reload
          mapRef.current.data.forEach((feature) => mapRef.current.data.remove(feature));

          // 2. Inject the Calasiao Border
          const border = mapRef.current.data.addGeoJson(boundaryGeoJSON);
          border.forEach(f => f.setProperty('layerType', 'border'));

          // 3. Inject the Dark Outside Mask
          const mask = mapRef.current.data.addGeoJson(maskGeoJSON);
          mask.forEach(f => f.setProperty('layerType', 'mask'));

          // 4. Apply Enterprise Styling (Darken outside, Blue outline inside)
          mapRef.current.data.setStyle((feature) => {
              if (feature.getProperty('layerType') === 'mask') {
                  return { fillColor: '#0f172a', fillOpacity: 0.5, strokeWeight: 0, clickable: false };
              }
              if (feature.getProperty('layerType') === 'border') {
                  return { fillColor: 'transparent', strokeColor: '#00AEEF', strokeWeight: 4, clickable: false };
              }
          });
      }
  }, [mapReady, maskGeoJSON, boundaryGeoJSON]);
  // =====================================================
  useEffect(() => {
     if (user && user.id) {
         const fetchNotifications = async () => {
             try {
                 const res = await axios.get(`https://tricycheck-api.onrender.com/api/tickets/notifications/${user.id}`);
                 if (res.data) setNotifications(res.data);
             } catch (e) { }
         };
         fetchNotifications();
         const interval = setInterval(fetchNotifications, 60000); 
         return () => clearInterval(interval);
     }
  }, [user]);

  const handleOpenNotifications = async () => {
      setShowNotifications(true);
      if (unreadCount > 0) {
          try {
              await axios.put(`https://tricycheck-api.onrender.com/api/tickets/notifications/${user.id}/read`);
              setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
          } catch (e) { console.error(e); }
      }
  };

  useEffect(() => {
    // === THE FIX: DO NOT GEOCODE IF GPS IS NOT LOCKED ===
    if (gpsStatus !== 'locked') {
        setPickupAddress(gpsStatus === 'locating' ? "Acquiring Satellite Lock..." : "GPS Signal Lost");
        setIsInsideCalasiao(true); // Prevent red warning from firing before lock
        return;
    }

    let currentlyInside = true;
    if (boundaryGeoJSON) {
      try {
        const pinLocation = turf.point([pickupPos[1], pickupPos[0]]);
        currentlyInside = turf.booleanPointInPolygon(pinLocation, boundaryGeoJSON);
        setIsInsideCalasiao(currentlyInside);
      } catch (e) { console.warn("Boundary check error", e); }
    }

    const fetchAddress = async () => {
      if (!currentlyInside) { setPickupAddress("Out of Service Area"); return; }
      
      // === THE FIX: STATE RACE CONDITION SHIELD ===
      // Only set to "Updating location..." if we don't already have a valid address.
      // This prevents "Nalsian" from suddenly flashing to "Acquiring Satellite Lock..."
      // and permanently saving the fallback string into the database.
      setPickupAddress(prev => 
          prev.includes("Acquiring") || prev === "GPS Signal Lost" 
          ? "Updating location..." 
          : prev
      );

      // (We also surgically removed the hardcoded 80m Calasiao Plaza TODA override here)

      try {
        const res = await axios.get(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${pickupPos[0]}&lon=${pickupPos[1]}&zoom=18&addressdetails=1`);
        if (res.data && res.data.address) {
          const addr = res.data.address;
          const landmark = addr.amenity || addr.shop || addr.building || addr.leisure || addr.tourism || addr.historic || res.data.name;
          const localArea = addr.road || addr.neighbourhood || addr.suburb || addr.village || addr.hamlet || "Pinned Location";
          if (landmark && landmark !== localArea) { setPickupAddress(`${landmark}, ${localArea}`); } 
          else { setPickupAddress(`${localArea}, Calasiao`); }
        } else { setPickupAddress("Calasiao, Pangasinan"); }
      } catch (err) { setPickupAddress("Pinned Location"); }
    };
    
    const timeoutId = setTimeout(fetchAddress, 800);
    return () => clearTimeout(timeoutId);
  }, [pickupPos, boundaryGeoJSON, gpsStatus]);

  // === THE FIX: GOOGLE MAPS CAMERA ENGINE ===
  useEffect(() => {
     if (flyToPos && mapRef.current) {
         // Google Maps takes objects {lat, lng}, whereas Mapbox took arrays [lat, lng]
         // Because flyToPos is an array [lat, lng], we map it to Google's format
         mapRef.current.panTo({ lat: flyToPos[0], lng: flyToPos[1] });
         mapRef.current.setZoom(flyToZoom);
     }
  }, [flyToPos, flyToZoom]);
// === THE FIX: ENTERPRISE GOOGLE PLACES API ENGINE ===
  const handleCategorySelect = async (cat) => {
      // 1. If category has Proprietary Data (like TODAs/LGU/Schools), load it instantly for $0.
      if (cat.places && cat.places.length > 0) {
          setSelectedCategory(cat);
          const avgLat = cat.places.reduce((sum, p) => sum + p.lat, 0) / cat.places.length;
          const avgLng = cat.places.reduce((sum, p) => sum + p.lng, 0) / cat.places.length;
          setFlyToPos([avgLat, avgLng]);
          setFlyToZoom(14.5); 
          return;
      }

      // 2. If it's empty (Commercial Data), fire the Google Places Radar.
      setLoadingCategory(cat.id);
      try {
          if (!window.google || !mapRef.current) {
              console.error("Google Navigation Engine not fully booted.");
              setLoadingCategory(null);
              return;
          }

          const service = new window.google.maps.places.PlacesService(mapRef.current);
          const searchTerm = cat.searchQuery || cat.name;

          // Search strictly around the user's current Calasiao coordinates
          const request = {
              location: new window.google.maps.LatLng(pickupPos[0], pickupPos[1]),
              radius: 4000, // Shrunk from 5km to 4km to limit outer city bleed
              query: `${searchTerm} in Calasiao, Pangasinan`
          };

          service.textSearch(request, (results, status) => {
              if (status === window.google.maps.places.PlacesServiceStatus.OK && results) {
                  
                  let livePlaces = results.map(feature => ({
                      id: feature.place_id,
                      name: feature.name,
                      lat: feature.geometry.location.lat(),
                      lng: feature.geometry.location.lng(),
                      label: feature.formatted_address || 'Calasiao, Pangasinan',
                      mapIcon: `${cat.icon} ${feature.name}` 
                  }));

                  // === THE FIX: STRICT TURF.JS BOUNDARY BOUNCER ===
                  // Mathematically destroy any Google result that is physically outside the Calasiao polygon
                  if (boundaryGeoJSON) {
                      livePlaces = livePlaces.filter(place => {
                          const pt = turf.point([place.lng, place.lat]);
                          return turf.booleanPointInPolygon(pt, boundaryGeoJSON);
                      });
                  }
                  
                  // Take the top 20 results that survived the boundary purge
                  livePlaces = livePlaces.slice(0, 20);
                  // ================================================

                  const populatedCategory = { ...cat, places: livePlaces };
                  setSelectedCategory(populatedCategory);

                  if (livePlaces.length > 0) {
                      setFlyToPos([livePlaces[0].lat, livePlaces[0].lng]);
                      setFlyToZoom(15.5);
                  } else {
                      alert(`No ${searchTerm.toLowerCase()} found strictly inside Calasiao borders.`);
                  }
              }
              setLoadingCategory(null);
          });
      } catch (error) {
          console.error("Google Places Radar Error:", error);
          setLoadingCategory(null);
      }
  };
  // ====================================================

  // === THE FIX: NATIVE POI CLICK INTERCEPTOR ===
  const handleMapClick = (event) => {
      // If the clicked element has a placeId, it is a Native Google Icon
      if (event.placeId) {
          // 1. Stop the default clunky Google InfoWindow from popping up
          event.stop();
          
          if (!window.google || !mapRef.current) return;
          const service = new window.google.maps.places.PlacesService(mapRef.current);
          
          // 2. Extract the hidden building data from Google's vault
          service.getDetails({
              placeId: event.placeId,
              fields: ['name', 'geometry', 'formatted_address']
          }, (place, status) => {
              if (status === window.google.maps.places.PlacesServiceStatus.OK && place.geometry) {
                  
                  // 3. Hijack the data and feed it into YOUR React Bottom Sheet
                  const hijackedPin = {
                      id: event.placeId,
                      name: place.name,
                      lat: place.geometry.location.lat(),
                      lng: place.geometry.location.lng(),
                      label: place.formatted_address || 'Calasiao, Pangasinan',
                      mapIcon: "📍" 
                  };
                  
                  setActiveMapPin(hijackedPin);
                  setFlyToPos([hijackedPin.lat, hijackedPin.lng]);
                  setIsSheetExpanded(false);
              }
          });
      }
  };
  // =============================================
  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-slate-50 relative shadow-2xl border-x border-slate-200">
      
      <div className="absolute inset-0 z-0 transition-transform duration-500 ease-in-out">
         {/* === THE FIX: RENDER GOOGLE MAPS ENGINE ONLY WHEN LOADED === */}
         {isLoaded ? (
             <GoogleMap
                 mapContainerStyle={{ width: '100%', height: '100%' }}
                 center={{ lat: flyToPos ? flyToPos[0] : pickupPos[0], lng: flyToPos ? flyToPos[1] : pickupPos[1] }}
                 zoom={flyToPos ? flyToZoom : 15}
                 options={{
                     disableDefaultUI: true,
                     zoomControl: false,
                     mapTypeControl: false,
                     streetViewControl: false,
                     // === THE FIX: RESTORE NATIVE POI (OPTION 2) ===
                     clickableIcons: true // We removed the 'visibility: off' style so the icons breathe again
                     // ==============================================
                 }}
                 // === THE FIX: INTERCEPT NATIVE CLICKS ===
                 onClick={handleMapClick}
                 // ========================================
                 // === THE FIX: FLIP THE READY SWITCH ===
                 onLoad={(map) => { 
                     mapRef.current = map; 
                     setMapReady(true); 
                 }}
             >
                 {/* === THE FIX: LIVE RADAR GPS HEARTBEAT === */}
                 {gpsStatus === 'locked' && (
                     <OverlayView
                         position={{ lat: pickupPos[0], lng: pickupPos[1] }}
                         mapPaneName={OverlayView.OVERLAY_MOUSE_TARGET}
                     >
                         <div className="relative flex items-center justify-center" style={{ transform: 'translate(-50%, -50%)' }}>
                             {/* Pulsing Sonar Rings */}
                             <div className="absolute w-14 h-14 bg-angkasBlue/30 rounded-full animate-ping" style={{ animationDuration: '2s' }}></div>
                             <div className="absolute w-8 h-8 bg-angkasBlue/40 rounded-full animate-ping" style={{ animationDuration: '2s', animationDelay: '0.5s' }}></div>
                             {/* Core Dot */}
                             <div className="relative w-5 h-5 bg-white rounded-full flex items-center justify-center shadow-[0_2px_10px_rgba(0,0,0,0.3)]">
                                 <div className="w-3.5 h-3.5 bg-angkasBlue rounded-full"></div>
                             </div>
                         </div>
                     </OverlayView>
                 )}
                 {/* ========================================= */}

                 {/* === THE FIX: BULLETPROOF OVERLAY ENGINE === */}
                 {selectedCategory && selectedCategory.places && selectedCategory.places.map((place) => {
                     const isActive = activeMapPin && activeMapPin.id === place.id;
                     return (
                         <OverlayView 
                             key={place.id} 
                             position={{ lat: place.lat, lng: place.lng }}
                             mapPaneName={OverlayView.OVERLAY_MOUSE_TARGET}
                         >
                             {/* The translate(-50%, -50%) perfectly centers the pin on the exact coordinate */}
                             <div 
                                className="relative w-[14px] h-[14px] cursor-pointer"
                                style={{ transform: 'translate(-50%, -50%)' }}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setActiveMapPin(place);
                                    setFlyToPos([place.lat, place.lng]); 
                                    setIsSheetExpanded(false); 
                                }}
                             >
                                 {/* === THE FIX: FAT-FINGER COMPLIANT HITBOX === */}
                                 <div className={`absolute bottom-[22px] left-1/2 -translate-x-1/2 transition-all duration-300 pointer-events-auto cursor-pointer ${isActive ? 'scale-110 z-[1000]' : 'scale-100 z-10'}`} style={{
                                     backgroundColor: isActive ? '#00AEEF' : 'white',
                                     color: isActive ? 'white' : '#1e293b',
                                     border: isActive ? '2px solid white' : '1px solid #e2e8f0',
                                     boxShadow: '0 4px 10px rgba(0,0,0,0.15)',
                                     borderRadius: '1rem', padding: '4px 12px',
                                     fontSize: '11px', // Slightly larger font for better readability
                                     fontWeight: '900', whiteSpace: 'nowrap'
                                 }}>
                                     {place.mapIcon}
                                 </div>
                                 {/* ============================================== */}
                                 
                                 {/* Map Anchor Dot */}
                                 <div className={`w-[14px] h-[14px] rounded-full border-2 border-white shadow-[0_2px_4px_rgba(0,0,0,0.3)] transition-all duration-300 pointer-events-auto`} style={{
                                     backgroundColor: isActive ? '#00AEEF' : '#64748b',
                                     transform: isActive ? 'scale(1.3)' : 'scale(1)',
                                     boxShadow: isActive ? '0 0 12px rgba(0,177,79,0.8)' : ''
                                 }}></div>
                             </div>
                         </OverlayView>
                     );
                 })}
                 {/* ================================================= */}
             </GoogleMap>
         ) : (
             <div className="w-full h-full bg-slate-100 flex items-center justify-center text-slate-400 font-bold">
                 Booting Google Navigation Engine...
             </div>
         )}
         {/* ========================================================== */}

         <div className="absolute top-0 left-0 right-0 h-32 bg-gradient-to-b from-slate-900/60 via-slate-900/10 to-transparent z-[1000] pointer-events-none"></div>
      </div>

      <button 
        onClick={lockHardwareGPS} 
        className="absolute right-4 z-[30] bg-white p-3.5 rounded-full shadow-[0_5px_15px_rgba(0,0,0,0.1)] text-slate-700 hover:text-angkasBlue active:scale-90 transition-all duration-500 ease-in-out border border-slate-100"
        style={{ bottom: isSheetExpanded ? '320px' : 'max(env(safe-area-inset-bottom, 24px) + 180px, 180px)' }}
      >
        <IoLocate className="text-2xl" />
      </button>

      <div className="absolute top-0 pt-safe left-0 right-0 p-4 flex justify-between items-center z-20 pointer-events-none">
          <button onClick={() => setSidebarOpen(true)} className="pointer-events-auto bg-white p-3.5 rounded-full shadow-lg text-slate-700 active:scale-90 transition-transform border border-slate-100">
              <IoMenu className="text-2xl" />
          </button>
          
          <div className="flex items-center space-x-3 pointer-events-auto">
              <div className="bg-white px-4 py-2.5 rounded-full shadow-lg flex items-center space-x-2 border border-slate-100 hidden sm:flex">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-angkasBlue opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-angkasBlue"></span>
                  </span>
                  <span className="font-bold text-sm text-slate-700">Calasiao Only</span>
              </div>
              
              <button onClick={handleOpenNotifications} className="relative bg-white p-3 rounded-full shadow-lg text-slate-700 active:scale-90 transition-transform border border-slate-100">
                  <IoNotifications className="text-2xl" />
                  {unreadCount > 0 && (
                      <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[10px] font-black w-5 h-5 flex items-center justify-center rounded-full border-2 border-white shadow-sm animate-bounce">
                          {unreadCount}
                      </span>
                  )}
              </button>
          </div>
      </div>

      <div 
        className="absolute bottom-0 left-0 right-0 z-20 bg-white rounded-t-[32px] p-6 shadow-[0_-15px_40px_rgba(0,177,79,0.08)] flex flex-col transition-all duration-500 ease-in-out"
        style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 24px)' }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <div className="w-full flex justify-center py-2 -mt-2 mb-2 cursor-pointer touch-none active:scale-95 transition-transform" onClick={() => setIsSheetExpanded(!isSheetExpanded)}>
           <div className={`w-14 h-1.5 rounded-full transition-colors ${isSheetExpanded ? 'bg-slate-200' : 'bg-angkasBlue/50'}`}></div>
        </div>

        <div className="mb-5 shrink-0 transition-opacity duration-300">
            <h1 className="text-2xl font-extrabold text-slate-900 truncate">
                Hi, {user.firstName}! 👋
            </h1>
            <p className={`text-sm font-bold mt-1 flex items-center transition-colors ${gpsStatus === 'error' || !isInsideCalasiao ? 'text-red-500' : 'text-slate-500'}`}>
                <IoLocationSharp className={`mr-1 shrink-0 ${gpsStatus === 'error' || !isInsideCalasiao ? 'text-red-500' : 'text-angkasBlue'}`} />
                <span className="truncate">{pickupAddress}</span>
            </p>
        </div>

        {/* === THE FIX: THE IRON GATE RENDER LOGIC === */}
        {gpsStatus === 'locating' ? (
            <div className="bg-slate-50 border border-slate-200 p-4 rounded-2xl flex items-center space-x-3 shadow-sm shrink-0 animate-pulse pointer-events-none">
                <div className="w-9 h-9 bg-slate-200 rounded-full flex items-center justify-center shrink-0">
                    <IoLocationSharp className="text-slate-400 text-lg" />
                </div>
                <div className="flex flex-col">
                   <span className="text-lg font-black text-slate-500 leading-tight">Securing GPS Lock...</span>
                   <span className="text-[10px] font-bold text-slate-400 leading-tight mt-0.5">Please wait</span>
                </div>
            </div>
        ) : gpsStatus === 'error' ? (
            <button onClick={lockHardwareGPS} className="w-full bg-red-50 border border-red-200 p-4 rounded-2xl flex items-center space-x-3 shadow-sm shrink-0 active:scale-[0.98] transition-all">
                <div className="w-9 h-9 bg-red-100 rounded-full flex items-center justify-center shrink-0">
                    <IoWarning className="text-red-500 text-lg" />
                </div>
                <div className="flex flex-col text-left">
                   <span className="text-lg font-black text-red-600 leading-tight">GPS Signal Lost</span>
                   <span className="text-[10px] font-bold text-red-400 leading-tight mt-0.5">Tap here to retry connection</span>
                </div>
            </button>
        ) : !isInsideCalasiao ? (
            <div className="bg-red-50 border border-red-200 p-4 rounded-2xl flex items-center space-x-3 shadow-sm shrink-0 animate-shake pointer-events-none">
                <div className="w-9 h-9 bg-red-100 rounded-full flex items-center justify-center shrink-0">
                  <IoWarning className="text-red-500 text-lg" />
                </div>
                <div className="flex flex-col">
                   <span className="text-sm font-black text-red-600 leading-tight">Out of Service Area</span>
                   <span className="text-[10px] font-bold text-red-400 leading-tight mt-0.5">Please move the pin inside Calasiao</span>
                </div>
            </div>
        ) : (
            <button 
                onClick={() => navigate('/search', { state: { exactPickupLat: pickupPos[0], exactPickupLng: pickupPos[1], pickupAddress: pickupAddress } })}
                disabled={pickupAddress === "Updating location..."}
                className={`w-full text-left bg-slate-50 border border-slate-200 p-4 rounded-2xl flex items-center space-x-3 transition-all shadow-sm shrink-0 group ${
                  pickupAddress === "Updating location..." 
                  ? 'opacity-60 cursor-not-allowed' 
                  : 'cursor-pointer hover:bg-emerald-50/50 hover:border-emerald-200 active:scale-[0.98]'
                }`}
            >
                <div className="w-9 h-9 bg-emerald-100 rounded-full flex items-center justify-center group-hover:scale-110 transition-transform shrink-0">
                  <IoLocationSharp className="text-angkasBlue text-lg" />
                </div>
                <span className="text-lg font-black text-slate-700 group-hover:text-angkasBlue transition-colors truncate">
                  {pickupAddress === "Updating location..." ? "Detecting Address..." : "Where to?"}
                </span>
            </button>
        )}

        <div className={`grid grid-cols-3 gap-3 transition-all duration-500 ease-in-out overflow-hidden ${isSheetExpanded ? 'opacity-100 max-h-40 mt-5 pointer-events-auto' : 'opacity-0 max-h-0 mt-0 pointer-events-none'}`}>
            <button onClick={() => { setExploreMode(true); setIsSheetExpanded(false); }} className="bg-sky-50/80 p-3 rounded-2xl flex flex-col items-center justify-center space-y-2 hover:bg-sky-100 active:scale-95 transition-all border border-sky-100 shadow-sm h-full group">
                <div className="text-2xl mb-1">🗺️</div>
                <span className="text-[10px] font-black text-sky-800 transition-colors text-center leading-tight">Explore<br/>Calasiao</span>
            </button>
            <button onClick={() => navigate('/saved-places')} className="bg-emerald-50/80 p-3 rounded-2xl flex flex-col items-center justify-center space-y-2 hover:bg-emerald-100 active:scale-95 transition-all border border-emerald-100 shadow-sm h-full group">
                <IoHeart className="text-emerald-500 text-2xl group-hover:text-angkasBlue transition-colors" />
                <span className="text-[10px] font-black text-emerald-800 transition-colors text-center leading-tight">Saved<br/>Places</span>
            </button>
            <button onClick={() => navigate('/history')} className="bg-indigo-50/80 p-3 rounded-2xl flex flex-col items-center justify-center space-y-2 hover:bg-indigo-100 active:scale-95 transition-all border border-indigo-100 shadow-sm h-full group">
                <IoTime className="text-indigo-500 text-2xl group-hover:text-indigo-700 transition-colors" />
                <span className="text-[10px] font-black text-indigo-800 transition-colors text-center leading-tight">Ride<br/>History</span>
            </button>
        </div>
      </div>

      {sidebarOpen && <Sidebar onClose={() => setSidebarOpen(false)} />}
      
      {showNotifications && (
        <div className="absolute inset-0 z-[100] flex justify-end">
           <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity" onClick={() => setShowNotifications(false)}></div>
           <div className="relative w-[85%] max-w-sm h-full bg-slate-50 shadow-2xl flex flex-col animate-slide-left">
              <div className="bg-white p-6 border-b border-slate-100 flex justify-between items-center shrink-0 shadow-sm pt-safe">
                 <div>
                    <h2 className="text-xl font-black text-slate-800 flex items-center"><IoNotifications className="mr-2 text-angkasBlue" /> Inbox</h2>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">POSO Official Alerts</p>
                 </div>
                 <button onClick={() => setShowNotifications(false)} className="p-2.5 bg-slate-100 text-slate-500 rounded-full hover:bg-slate-200 active:scale-90 transition-transform"><IoClose className="text-xl" /></button>
              </div>
              
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                 {notifications.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center opacity-50">
                       <IoNotifications className="text-6xl text-slate-300 mb-3" />
                       <p className="font-bold text-slate-500">No Notifications</p>
                       <p className="text-xs text-slate-400">You have no messages from POSO.</p>
                    </div>
                 ) : (
                    notifications.map((notif, i) => {
                       // Dynamic styling based on Notification Type
                       let iconColor = 'text-angkasBlue';
                       let IconComponent = IoNotifications;
                       let unreadBg = 'bg-emerald-50 border-emerald-200';

                       if (notif.type === 'success') {
                           iconColor = 'text-green-500';
                           IconComponent = IoCheckmarkCircle;
                       } else if (notif.type === 'warning') {
                           iconColor = 'text-red-500';
                           IconComponent = IoWarning;
                           unreadBg = 'bg-red-50 border-red-200';
                       } else if (notif.type === 'info') {
                           iconColor = 'text-blue-500';
                           IconComponent = IoTime;
                           unreadBg = 'bg-blue-50 border-blue-200';
                       }

                       return (
                           <div key={i} className={`p-4 rounded-3xl shadow-sm border ${notif.isRead ? 'bg-white border-slate-100' : unreadBg}`}>
                              <div className="flex items-start space-x-3">
                                 <div className={`mt-0.5 text-xl ${iconColor}`}>
                                    <IconComponent />
                                 </div>
                                 <div>
                                    <h4 className="font-black text-slate-800 text-sm">{notif.title}</h4>
                                    <p className="text-xs text-slate-600 font-medium mt-1 leading-relaxed whitespace-pre-wrap">{notif.message}</p>
                                    <p className="text-[9px] text-slate-400 font-bold uppercase tracking-wider mt-3">{new Date(notif.createdAt).toLocaleString()}</p>
                                 </div>
                              </div>
                           </div>
                       );
                    })
                 )}
              </div>
           </div>
        </div>
      )}

      {exploreMode && !selectedCategory && !activeMapPin && (
          <div className="absolute inset-0 z-[1500] flex flex-col justify-end bg-slate-900/60 backdrop-blur-sm animate-fade-in" onClick={() => setExploreMode(false)}>
              <div className="bg-white rounded-t-[32px] p-6 shadow-2xl animate-slide-up pb-safe max-h-[75vh] flex flex-col" onClick={e => e.stopPropagation()}>
                  <div className="w-14 h-1.5 bg-slate-200 rounded-full mx-auto mb-5"></div>
                  <div className="flex justify-between items-center mb-6">
                      <h3 className="text-xl font-black text-slate-800">Explore Calasiao</h3>
                      <button onClick={() => setExploreMode(false)} className="w-10 h-10 bg-slate-100 rounded-full flex items-center justify-center text-slate-500 active:scale-90 hover:bg-slate-200"><IoClose className="text-xl" /></button>
                  </div>

                    <div className="grid grid-cols-3 gap-4 mb-4">
                        {POI_CATEGORIES.map(cat => (
                            <button 
                                key={cat.id} 
                                onClick={() => handleCategorySelect(cat)} 
                                disabled={loadingCategory === cat.id}
                                className="relative bg-slate-50 border border-slate-100 p-5 rounded-3xl flex flex-col items-center justify-center hover:bg-emerald-50 hover:border-emerald-200 active:scale-95 transition-all shadow-sm"
                            >
                                {loadingCategory === cat.id ? (
                                    <div className="w-8 h-8 border-[3px] border-angkasBlue border-t-transparent rounded-full animate-spin mb-3"></div>
                                ) : (
                                    <span className="text-4xl mb-3">{cat.icon}</span>
                                )}
                                <span className="text-[10px] font-black text-slate-600 uppercase tracking-wider text-center leading-tight">{cat.name}</span>
                            </button>
                        ))}
                    </div>
                </div>
            </div>
        )}

        {selectedCategory && !activeMapPin && (
            <div className="absolute top-20 pt-safe left-1/2 transform -translate-x-1/2 z-[2000] animate-slide-down">
                <div className="bg-slate-900 text-white px-5 py-2.5 rounded-full shadow-[0_10px_25px_rgba(0,0,0,0.2)] flex items-center space-x-3 border border-slate-700">
                    <span className="text-xs font-bold tracking-wider uppercase flex items-center"><span className="text-lg mr-2">{selectedCategory.icon}</span> {selectedCategory.name}</span>
                    <div className="w-[1px] h-4 bg-slate-700"></div>
                    <button 
                        onClick={() => { setSelectedCategory(null); setFlyToPos(pickupPos); setFlyToZoom(16); }} 
                        className="text-slate-400 hover:text-white transition-colors active:scale-90"
                    >
                        <IoClose className="text-xl" />
                    </button>
                </div>
            </div>
        )}

        {/* === THE UPGRADE: INTERACTIVE BOTTOM SHEET === */}
        {activeMapPin && (
            <div className="absolute inset-0 z-[2500] flex flex-col justify-end bg-slate-900/60 backdrop-blur-sm animate-fade-in" onClick={() => setActiveMapPin(null)}>
                <div className="bg-white rounded-t-[32px] p-6 shadow-2xl animate-slide-up pb-safe flex flex-col relative" onClick={e => e.stopPropagation()}>
                    
                    <div className="w-14 h-1.5 bg-slate-200 rounded-full mx-auto mb-5"></div>
                    <button onClick={() => setActiveMapPin(null)} className="absolute top-5 right-5 w-8 h-8 bg-slate-100 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-200 active:scale-90 transition-transform"><IoClose /></button>
                    
                    <div className="flex items-center space-x-4 mb-6">
                        <div className="w-16 h-16 bg-emerald-50 rounded-2xl flex items-center justify-center text-4xl shadow-sm border border-emerald-100 shrink-0">
                            {activeMapPin.mapIcon.split(' ')[0]}
                        </div>
                        <div className="flex-1">
                            <h3 className="text-xl font-black text-slate-900 leading-tight line-clamp-2">{activeMapPin.name}</h3>
                            <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mt-1.5 line-clamp-1">{activeMapPin.label}</p>
                            
                            {/* Proximity Math Calculation Display */}
                            <div className="mt-2 flex items-center space-x-1.5 text-[10px] font-black text-angkasBlue bg-emerald-50 px-2 py-1 rounded-md inline-block">
                                <IoMap className="inline text-sm -mt-0.5" /> 
                                <span>
                                    {turf.distance(turf.point([pickupPos[1], pickupPos[0]]), turf.point([activeMapPin.lng, activeMapPin.lat]), { units: 'kilometers' }).toFixed(1)} km away
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* === THE FIX: EXPLORE PASSENGER TOGGLE === */}
                    <div className="bg-white border border-emerald-100 p-3 rounded-xl shadow-sm flex flex-col space-y-2 mb-4">
                        <div className="flex justify-between items-center">
                            <p className="text-sm font-black text-slate-800 flex items-center">
                                <IoPerson className="text-angkasBlue mr-1 text-lg" /> Passengers
                            </p>
                            <p className="text-[9px] font-bold text-slate-500 uppercase tracking-widest bg-slate-100 px-2 py-0.5 rounded-full">Pakyaw Rate Applied</p>
                        </div>
                        <div className="flex space-x-2">
                            {[1, 2, 3, 4].map(num => (
                                <button
                                    key={num}
                                    onClick={() => setExplorePaxCount(num)}
                                    className={`flex-1 py-2 rounded-lg font-black text-sm transition-all border ${explorePaxCount === num ? 'bg-angkasBlue text-white border-angkasBlue shadow-md scale-105' : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'}`}
                                >
                                    {num}
                                </button>
                            ))}
                        </div>
                    </div>
                    {/* ======================================= */}

                    <button 
                        onClick={() => { 
                            setActiveMapPin(null); 
                            navigate('/confirm', { 
                                state: { 
                                    destination: activeMapPin.name, passengerCount: explorePaxCount, 
                                    pickupLat: pickupPos[0], pickupLng: pickupPos[1], pickupAddress: pickupAddress, 
                                    dropoffLat: activeMapPin.lat, dropoffLng: activeMapPin.lng 
                                }
                            }); 
                        }} 
                        className="w-full bg-angkasBlue text-white font-black py-4 rounded-2xl hover:bg-emerald-500 active:scale-[0.98] transition-all shadow-[0_8px_25px_rgba(0,177,79,0.3)] flex items-center justify-center space-x-2 text-lg"
                    >
                        <span>Set Dropoff Location</span>
                        <IoArrowBack className="transform rotate-180 text-xl" />
                    </button>
                </div>
          </div>
      )}
    </div>
  );
}

export default DashboardScreen;