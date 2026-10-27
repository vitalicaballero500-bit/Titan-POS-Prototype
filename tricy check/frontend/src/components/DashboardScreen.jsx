import Sidebar from './Sidebar';
import CustomModal from './CustomModal';
import { socket } from '../socket';
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { POI_CATEGORIES } from '../poiDatabase'; 
import axios from 'axios';
import { Geolocation } from '@capacitor/geolocation'; 
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { IoMenu, IoLocationSharp, IoTime, IoHeart, IoWarning, IoLocate, IoNotifications, IoClose, IoCheckmarkCircle, IoMap, IoArrowBack, IoPerson, IoCamera, IoLogOut } from "react-icons/io5";

// === THE FIX: ENTERPRISE GOOGLE MAPS ENGINE ===
import { GoogleMap, MarkerF, OverlayView, useJsApiLoader } from '@react-google-maps/api';
import * as turf from '@turf/turf';

// Pre-load the Places API for the search bar
const GOOGLE_LIBRARIES = ['places']; 
// ==============================================

function DashboardScreen() {
  const navigate = useNavigate();
  const mapRef = useRef(null); 
  // Static initial center prevents GoogleMap from snapping back when user pans/scrolls the map!
  const initialMapCenter = useRef({ lat: 16.0089, lng: 120.3572 }); 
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
  const [fareMatrix, setFareMatrix] = useState({ baseFare: 20, perKmRate: 5 });
  const [savingPin, setSavingPin] = useState(false);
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

  // === PASSENGER LIVE POSO TICKET MESSENGER STATE (WITH PHOTO ATTACHMENT) ===
  const [ticketChat, setTicketChat] = useState({ isOpen: false, loading: false, ticket: null, replyText: '', imageFile: null, imagePreview: null, sending: false });

  const isPassengerRestricted = user?.status === 'Suspended' || user?.status === 'Banned';

  const openPassengerTicketChat = async (ticketId) => {
    setTicketChat({ isOpen: true, loading: true, ticket: null, replyText: '', imageFile: null, imagePreview: null, sending: false });
    try {
      const res = await axios.get(`https://tricycheck-api.onrender.com/api/tickets/${ticketId}`);
      setTicketChat({ isOpen: true, loading: false, ticket: res.data, replyText: '', imageFile: null, imagePreview: null, sending: false });
    } catch (err) {
      setTicketChat({ isOpen: false, loading: false, ticket: null, replyText: '', imageFile: null, imagePreview: null, sending: false });
    }
  };

  const sendPassengerTicketReply = async (e) => {
    if (e) e.preventDefault();
    if ((!ticketChat.replyText.trim() && !ticketChat.imageFile) || !ticketChat.ticket) return;
    setTicketChat(prev => ({ ...prev, sending: true }));
    try {
      const uid = user.id || user._id;
      const formData = new FormData();
      formData.append('senderId', uid);
      formData.append('senderRole', 'passenger');
      formData.append('senderName', `${user.firstName} ${user.lastName}`);
      formData.append('targetChannel', 'passenger');
      formData.append('message', ticketChat.replyText.trim());
      if (ticketChat.imageFile) formData.append('image', ticketChat.imageFile);

      const res = await axios.post(`https://tricycheck-api.onrender.com/api/tickets/${ticketChat.ticket._id}/reply`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setTicketChat(prev => ({ ...prev, ticket: res.data.ticket, replyText: '', imageFile: null, imagePreview: null, sending: false }));
    } catch (err) {
      setTicketChat(prev => ({ ...prev, sending: false }));
    }
  };

  useEffect(() => {
    if (navigator.onLine) {
      const syncGlobalVault = async () => {
        try {
          const res = await axios.get('https://tricycheck-api.onrender.com/api/auth/global-offline-vault');
          localStorage.setItem('poso_global_cache', JSON.stringify(res.data));
          localStorage.setItem('poso_global_cache_timestamp', Date.now().toString());
        } catch (e) { console.warn("Ghost Sync Failed"); }
      };
      const syncLiveFareMatrix = async () => {
        try {
          const res = await axios.get(`https://tricycheck-api.onrender.com/api/auth/fare-matrix?timestamp=${Date.now()}`);
          if (res.data) {
            setFareMatrix({ baseFare: Number(res.data.baseFare) || 20, perKmRate: Number(res.data.perKmRate) || 5 });
            localStorage.setItem('fareMatrixCache', JSON.stringify(res.data));
          }
        } catch (e) {
          const cached = localStorage.getItem('fareMatrixCache');
          if (cached) {
            try { setFareMatrix(JSON.parse(cached)); } catch (err) {}
          }
        }
      };
      syncGlobalVault();
      syncLiveFareMatrix();
    }
  }, []);

  useEffect(() => {
    const storedUser = localStorage.getItem("user");
    const parsedUser = storedUser ? JSON.parse(storedUser) : null;
    if (parsedUser) setUser(parsedUser);

    // === BLEEDING-EDGE RIDE RECOVERY ENGINE (SURVIVES WI-FI DROPS & APP FORCE-CLOSE) ===
    const recoverActiveRide = async () => {
      const activeBooking = localStorage.getItem("currentBookingId");
      const activeRideStatuses = ['accepted', 'arrived', 'in_transit', 'in-transit', 'On Trip', 'in_progress'];

      if (activeBooking) {
        try {
          const res = await axios.get(`https://tricycheck-api.onrender.com/api/bookings/${activeBooking}`);
          const st = res.data?.status;
          if (st === 'pending') {
            navigate('/searching', { replace: true });
            return;
          } else if (activeRideStatuses.includes(st)) {
            navigate('/driver-found', { replace: true });
            return;
          } else if (st === 'completed' || st === 'cancelled') {
            localStorage.removeItem("currentBookingId");
          }
        } catch (err) {
          // CRITICAL FIX: DO NOT delete currentBookingId if Wi-Fi is off (!err.response)!
          // Only clear it if the server explicitly responds 404 (Booking deleted).
          if (err.response && err.response.status === 404) {
            localStorage.removeItem("currentBookingId");
          } else {
            console.warn("📡 Offline during boot: Preserving currentBookingId for auto-reconnect.");
          }
        }
      }

      // Server-Side Failsafe: Even if localStorage was wiped, check MongoDB for an active ride!
      const uid = parsedUser?.id || parsedUser?._id;
      if (uid && navigator.onLine) {
        try {
          const sessionRes = await axios.get(`https://tricycheck-api.onrender.com/api/bookings/active-session/${uid}`);
          if (sessionRes.data?.active && sessionRes.data?.booking) {
            const recovered = sessionRes.data.booking;
            localStorage.setItem("currentBookingId", recovered._id);
            if (recovered.status === 'pending') {
              navigate('/searching', { replace: true });
            } else if (activeRideStatuses.includes(recovered.status)) {
              navigate('/driver-found', { replace: true });
            }
          }
        } catch (e) {}
      }
    };

    recoverActiveRide();

    // Re-trigger recovery automatically the instant Wi-Fi/Data reconnects after a 10-15s drop!
    window.addEventListener('online', recoverActiveRide);

    const applyBoundaryGeometry = (geo) => {
      if (!geo) return;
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
    };

    const fetchBoundary = async () => {
      // Instant 0ms render from local cache if available
      const cachedGeo = localStorage.getItem('calasiao_boundary_geojson');
      if (cachedGeo) {
        try { applyBoundaryGeometry(JSON.parse(cachedGeo)); } catch (e) {}
      }

      try {
        // Primary: Exact OpenStreetMap Relation R3488430 (Municipality of Calasiao)
        let response = await axios.get('https://nominatim.openstreetmap.org/lookup', {
          params: { osm_ids: 'R3488430', format: 'json', polygon_geojson: 1 }
        });

        // Fallback: Standard city search if lookup is unavailable
        if (!response.data || response.data.length === 0 || !response.data[0].geojson) {
          response = await axios.get('https://nominatim.openstreetmap.org/search', {
            params: { city: 'Calasiao', state: 'Pangasinan', country: 'Philippines', format: 'json', polygon_geojson: 1, limit: 1 }
          });
        }

        if (response.data && response.data.length > 0 && response.data[0].geojson) {
          const geo = response.data[0].geojson;
          localStorage.setItem('calasiao_boundary_geojson', JSON.stringify(geo));
          applyBoundaryGeometry(geo);
        }
      } catch (error) {
        console.error("Failed to load boundary:", error);
      }
    };

    fetchBoundary();
    lockHardwareGPS();

    return () => window.removeEventListener('online', recoverActiveRide);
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
     const uid = user?.id || user?._id;
     if (!uid) return;

     const fetchNotifications = async () => {
         try {
             const res = await axios.get(`https://tricycheck-api.onrender.com/api/tickets/notifications/${uid}`);
             if (res.data) setNotifications(res.data);
         } catch (e) { }
     };

     const syncFreshProfile = async () => {
         try {
             const token = localStorage.getItem('token');
             if (!token) return;
             const res = await axios.get('https://tricycheck-api.onrender.com/api/auth/me', {
                 headers: { Authorization: `Bearer ${token}` }
             });
             if (res.data) {
                 setUser(prev => {
                     const merged = { ...prev, ...res.data };
                     localStorage.setItem('user', JSON.stringify(merged));
                     return merged;
                 });
             }
         } catch (e) {}
     };

     fetchNotifications();
     syncFreshProfile();

     const handleStatusUpdate = (data) => {
         if (data.userId === String(uid)) {
             setUser(prev => {
                 const updated = {
                     ...prev,
                     status: data.status,
                     offenseTier: data.offenseTier,
                     offenseCount: data.offenseCount,
                     suspensionReason: data.suspensionReason,
                     suspensionLiftDate: data.suspensionLiftDate
                 };
                 localStorage.setItem('user', JSON.stringify(updated));
                 return updated;
             });
             fetchNotifications();
         }
     };

     const fireInboxSoundAlert = async (title, body) => {
         if (!Capacitor.isNativePlatform()) return;
         try {
             await LocalNotifications.schedule({
                 notifications: [{
                     title: title || "📩 New POSO Official Notice",
                     body: body || "You have received a new message in your POSO Inbox.",
                     id: Math.floor(Date.now() % 100000),
                     channelId: 'passenger_ride_alerts',
                     smallIcon: "ic_stat_icon_config_sample"
                 }]
             });
         } catch (e) {}
     };

     const handleNewNotif = (data) => {
         if (data.userId === String(uid)) {
             fetchNotifications();
             fireInboxSoundAlert("📩 POSO Official Inbox", "You have a new official notice from POSO Calasiao.");
         }
     };

     const handleLiveTicketMessage = (data) => {
         if (data.targetChannel === 'passenger' && data.senderRole !== 'passenger') {
             fireInboxSoundAlert("💬 New Message from POSO Desk", data.message || "POSO sent an update on your support ticket.");
         }
         setTicketChat(prev => {
             if (prev.isOpen && prev.ticket && String(prev.ticket._id) === String(data.ticketId)) {
                 openPassengerTicketChat(data.ticketId);
             }
             return prev;
         });
         fetchNotifications();
     };

     socket.on('passenger_status_updated', handleStatusUpdate);
     socket.on('passenger_notification', handleNewNotif);
     socket.on('ticket_message', handleLiveTicketMessage);
     socket.on('ticket_updated', handleLiveTicketMessage);

     const interval = setInterval(fetchNotifications, 15000); 
     return () => {
         clearInterval(interval);
         socket.off('passenger_status_updated', handleStatusUpdate);
         socket.off('passenger_notification', handleNewNotif);
         socket.off('ticket_message', handleLiveTicketMessage);
         socket.off('ticket_updated', handleLiveTicketMessage);
     };
  }, [user?.id, user?._id]);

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
// === THE FIX: HYBRID PROPRIETARY + GOOGLE PLACES RADAR (100% STRICT CALASIAO POLYGON FILTER) ===
  const handleCategorySelect = async (cat) => {
      // Base verified places from poiDatabase.js filtered strictly by Calasiao polygon
      const baseVerified = (cat.places || []).filter(p => isCoordinateInsideCalasiao(p.lat, p.lng));

      // If category has no Google searchQuery (like TODA Terminals), load verified pins immediately
      if (!cat.searchQuery) {
          setSelectedCategory({ ...cat, places: baseVerified });
          setExploreMode(false);
          if (baseVerified.length > 0) {
              const avgLat = baseVerified.reduce((sum, p) => sum + p.lat, 0) / baseVerified.length;
              const avgLng = baseVerified.reduce((sum, p) => sum + p.lng, 0) / baseVerified.length;
              setFlyToPos([avgLat, avgLng]);
              setFlyToZoom(14.8);
          }
          return;
      }

      // Combine verified Calasiao pins with live Google Places strictly inside the Calasiao polygon
      setLoadingCategory(cat.id);
      try {
          if (!window.google || !mapRef.current) {
              setSelectedCategory({ ...cat, places: baseVerified });
              setExploreMode(false);
              setLoadingCategory(null);
              return;
          }

          const service = new window.google.maps.places.PlacesService(mapRef.current);
          const searchTerm = cat.searchQuery || cat.name;

          const request = {
              location: new window.google.maps.LatLng(16.0089, 120.3572),
              radius: 4000,
              query: `${searchTerm} in Calasiao, Pangasinan`
          };

          service.textSearch(request, (results, status) => {
              let merged = [...baseVerified];

              if (status === window.google.maps.places.PlacesServiceStatus.OK && results) {
                  const livePlaces = results
                      .map(feature => ({
                          id: feature.place_id,
                          name: feature.name,
                          lat: feature.geometry.location.lat(),
                          lng: feature.geometry.location.lng(),
                          label: feature.formatted_address || 'Calasiao, Pangasinan',
                          mapIcon: `${cat.icon} ${feature.name}`
                      }))
                      // Strictly verify GPS coordinate is physically inside the Calasiao Polygon (R3488430)
                      .filter(place => isCoordinateInsideCalasiao(place.lat, place.lng));

                  livePlaces.forEach(lp => {
                      const alreadyExists = merged.some(m => 
                          m.name.toLowerCase().includes(lp.name.toLowerCase().slice(0, 10)) ||
                          turf.distance(turf.point([m.lng, m.lat]), turf.point([lp.lng, lp.lat]), { units: 'meters' }) < 60
                      );
                      if (!alreadyExists) merged.push(lp);
                  });
              }

              merged = merged.slice(0, 25);
              setSelectedCategory({ ...cat, places: merged });
              setExploreMode(false);
              setLoadingCategory(null);

              if (merged.length > 0) {
                  setFlyToPos([merged[0].lat, merged[0].lng]);
                  setFlyToZoom(14.8);
              } else {
                  setModalConfig({
                      isOpen: true,
                      type: 'info',
                      title: 'No Locations Found',
                      message: `No ${searchTerm.toLowerCase()} were found strictly inside Calasiao borders.`
                  });
              }
          });
      } catch (error) {
          console.error("Google Places Radar Error:", error);
          setSelectedCategory({ ...cat, places: baseVerified });
          setExploreMode(false);
          setLoadingCategory(null);
      }
  };
  // ====================================================

  // === GEOFENCE MODAL STATE & STRICT POLYGON VERIFIER ===
  const [modalConfig, setModalConfig] = useState({ isOpen: false, type: 'error', title: '', message: '' });

  const isCoordinateInsideCalasiao = (lat, lng) => {
      try {
          const pt = turf.point([lng, lat]);
          if (boundaryGeoJSON) {
              return turf.booleanPointInPolygon(pt, boundaryGeoJSON);
          }
          // Fallback bounding box if polygon is still loading
          const fallbackBox = turf.bboxPolygon([120.3200, 15.9800, 120.3900, 16.0500]);
          return turf.booleanPointInPolygon(pt, fallbackBox);
      } catch (e) {
          return false;
      }
  };

  // === THE FIX: NATIVE POI CLICK INTERCEPTOR WITH DOUBLE-LAYER GEOFENCE BOUNCER ===
  const handleMapClick = (event) => {
      // If the clicked element has a placeId, it is a Native Google Icon
      if (event.placeId) {
          // 1. Stop the default clunky Google InfoWindow from popping up
          event.stop();

          // GATE 1 (0ms Pre-API Check): Reject clicks in the darkened area outside Calasiao immediately
          if (event.latLng) {
              const clickLat = event.latLng.lat();
              const clickLng = event.latLng.lng();
              if (!isCoordinateInsideCalasiao(clickLat, clickLng)) {
                  setActiveMapPin(null);
                  setModalConfig({
                      isOpen: true,
                      type: 'error',
                      title: 'Outside Calasiao Jurisdiction',
                      message: 'POSO-regulated tricycles are strictly authorized to operate within Calasiao borders only. Please select a destination inside the highlighted zone.'
                  });
                  return;
              }
          }
          
          if (!window.google || !mapRef.current) return;
          const service = new window.google.maps.places.PlacesService(mapRef.current);
          
          // 2. Extract the building data from Google's vault
          service.getDetails({
              placeId: event.placeId,
              fields: ['name', 'geometry', 'formatted_address']
          }, (place, status) => {
              if (status === window.google.maps.places.PlacesServiceStatus.OK && place.geometry) {
                  const exactLat = place.geometry.location.lat();
                  const exactLng = place.geometry.location.lng();

                  // GATE 2 (Post-API Exact Geometry Check): Verify the building's true coordinates
                  if (!isCoordinateInsideCalasiao(exactLat, exactLng)) {
                      setActiveMapPin(null);
                      setModalConfig({
                          isOpen: true,
                          type: 'error',
                          title: 'Outside Calasiao Jurisdiction',
                          message: `${place.name} is located outside the Municipality of Calasiao. Please choose a drop-off point inside Calasiao.`
                      });
                      return;
                  }
                  
                  // 3. Inside Calasiao -> Feed into React Bottom Sheet
                  const hijackedPin = {
                      id: event.placeId,
                      name: place.name,
                      lat: exactLat,
                      lng: exactLng,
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
                 center={initialMapCenter.current}
                 zoom={15}
                 options={{
                     gestureHandling: 'greedy',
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
                                 {/* === GLOWING NEON CATEGORY MAP PIN === */}
                                 <div className={`absolute bottom-[22px] left-1/2 -translate-x-1/2 transition-all duration-300 pointer-events-auto cursor-pointer ${isActive ? 'scale-110 z-[1000]' : 'scale-100 z-10'}`} style={{
                                     backgroundColor: isActive ? '#064e3b' : '#0f172a',
                                     color: '#ecfdf5',
                                     border: isActive ? '2px solid #34d399' : '1.5px solid #10b981',
                                     boxShadow: isActive ? '0 0 22px rgba(16,185,129,0.95), 0 0 8px rgba(52,211,153,0.8)' : '0 0 14px rgba(16,185,129,0.65)',
                                     borderRadius: '1rem', padding: '5px 13px',
                                     fontSize: '11px',
                                     fontWeight: '900', whiteSpace: 'nowrap'
                                 }}>
                                     {place.mapIcon}
                                 </div>
                                 
                                 {/* Neon Map Anchor Dot */}
                                 <div className="w-[14px] h-[14px] rounded-full border-2 border-white transition-all duration-300 pointer-events-auto" style={{
                                     backgroundColor: '#10b981',
                                     transform: isActive ? 'scale(1.35)' : 'scale(1)',
                                     boxShadow: '0 0 16px rgba(16,185,129,1)'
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
        onClick={() => {
          if (gpsStatus === 'locked' && mapRef.current) {
            setActiveMapPin(null);
            mapRef.current.panTo({ lat: pickupPos[0], lng: pickupPos[1] });
            mapRef.current.setZoom(16.5);
          } else {
            lockHardwareGPS();
          }
        }} 
        title="Find My Current Location"
        className="absolute right-4 z-[30] bg-white p-3.5 rounded-full shadow-[0_5px_20px_rgba(0,177,79,0.25)] text-angkasBlue hover:bg-emerald-50 active:scale-90 transition-all duration-500 ease-in-out border-2 border-emerald-200"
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
                                 <div className="flex-1">
                                    <h4 className="font-black text-slate-800 text-sm">{notif.title}</h4>
                                    <p className="text-xs text-slate-600 font-medium mt-1 leading-relaxed whitespace-pre-wrap">{notif.message}</p>
                                    <div className="flex justify-between items-center mt-3 pt-2 border-t border-slate-100">
                                       <span className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">
                                          {new Date(notif.createdAt).toLocaleString()}
                                       </span>

                                       {/* PASSENGER IN-APP POSO MESSENGER BUTTON */}
                                       {notif.ticketId && (
                                          <button
                                             type="button"
                                             onClick={() => openPassengerTicketChat(notif.ticketId)}
                                             className="text-[10px] font-black text-white uppercase tracking-wider bg-angkasBlue px-3 py-1.5 rounded-xl shadow-sm active:scale-95 transition-transform"
                                          >
                                             Open POSO Chat
                                          </button>
                                       )}
                                    </div>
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

      {/* === NON-DISMISSIBLE POSO ACCOUNT LOCKOUT POPUP FOR SUSPENDED / BANNED PASSENGERS === */}
      {isPassengerRestricted && !showNotifications && !ticketChat.isOpen && (
        <div className="fixed inset-0 z-[3000] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-6 animate-fade-in">
          <div className="bg-white rounded-3xl p-6 w-full max-w-sm shadow-2xl border-2 border-red-500 text-center flex flex-col items-center animate-slide-up">
            <div className="w-20 h-20 bg-red-100 text-red-600 rounded-full flex items-center justify-center text-4xl mb-4 shadow-inner animate-pulse">
              <IoWarning />
            </div>

            <span className="bg-red-600 text-white text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full mb-2">
              {user.offenseTier || (user.status === 'Banned' ? '3rd Offense' : 'Disciplinary Lock')} • {user.status}
            </span>

            <h2 className="text-2xl font-black text-slate-900 leading-tight mb-2">
              {user.status === 'Banned' ? 'Account Permanently Banned' : 'Account Temporarily Suspended'}
            </h2>

            <p className="text-xs font-bold text-slate-500 mb-4 leading-relaxed">
              Your ride booking privileges have been restricted by the Calasiao Public Order and Safety Office (POSO).
            </p>

            <div className="w-full bg-red-50 border border-red-200 rounded-2xl p-4 text-left space-y-2 mb-6">
              <div>
                <p className="text-[9px] font-black text-red-500 uppercase tracking-widest">Recorded Violation Reason</p>
                <p className="text-xs font-black text-red-950 mt-0.5 italic">
                  "{user.suspensionReason || 'Violation of POSO Commuter Safety Guidelines'}"
                </p>
              </div>
              <div className="pt-2 border-t border-red-200/60">
                <p className="text-[9px] font-black text-red-500 uppercase tracking-widest">Unlock Schedule</p>
                <p className="text-xs font-black text-slate-800 mt-0.5">
                  {user.status === 'Banned' || !user.suspensionLiftDate
                    ? 'Indefinite (Permanent Revocation)'
                    : new Date(user.suspensionLiftDate).toLocaleString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
            </div>

            <div className="w-full space-y-2.5">
              <button
                type="button"
                onClick={handleOpenNotifications}
                className="w-full py-4 bg-slate-900 text-white rounded-2xl font-black text-xs uppercase tracking-wider shadow-lg active:scale-95 transition-all flex items-center justify-center space-x-2"
              >
                <IoNotifications className="text-base text-amber-400" />
                <span>View POSO Notice in Inbox</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  localStorage.removeItem('token');
                  localStorage.removeItem('user');
                  localStorage.removeItem('currentBookingId');
                  navigate('/login');
                }}
                className="w-full py-3.5 bg-red-50 text-red-600 border border-red-200 rounded-2xl font-black text-xs uppercase tracking-wider active:scale-95 transition-all flex items-center justify-center space-x-2"
              >
                <IoLogOut className="text-base" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === PASSENGER POSO TICKET MESSENGER BOTTOM SHEET (WITH PHOTO ATTACHMENT) === */}
      {ticketChat.isOpen && (
        <div className="fixed inset-0 z-[2600] flex flex-col justify-end animate-fade-in">
          <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm" onClick={() => setTicketChat({ isOpen: false, loading: false, ticket: null, replyText: '', imageFile: null, imagePreview: null, sending: false })}></div>
          <div className="bg-white rounded-t-3xl shadow-2xl w-full max-h-[85dvh] flex flex-col z-10 relative pb-safe animate-slide-up overflow-hidden">
            <div className="p-5 bg-emerald-950 text-white flex justify-between items-center shrink-0">
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest text-amber-400">
                  POSO Support Desk • {ticketChat.ticket ? `Status: ${ticketChat.ticket.status}` : 'Loading...'}
                </span>
                <h3 className="font-black text-base tracking-tight mt-0.5">
                  {ticketChat.ticket?.type || 'Support Ticket'}
                </h3>
              </div>
              <button 
                type="button"
                onClick={() => setTicketChat({ isOpen: false, loading: false, ticket: null, replyText: '', imageFile: null, imagePreview: null, sending: false })}
                className="w-11 h-11 rounded-full bg-white/10 flex items-center justify-center text-white active:scale-90"
              >
                <IoClose className="text-xl" />
              </button>
            </div>

            {ticketChat.loading ? (
              <div className="p-12 text-center text-slate-400 font-bold animate-pulse">Loading POSO conversation...</div>
            ) : ticketChat.ticket ? (
              <>
                <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50">
                  {(ticketChat.ticket.messages || [])
                    .filter(m => m.targetChannel === 'passenger')
                    .map((m, idx) => {
                      const isMe = m.senderRole === 'passenger';
                      return (
                        <div key={idx} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                          <span className="text-[9px] font-black text-slate-400 uppercase mb-1 px-1">
                            {isMe ? 'You' : `${m.senderName} (POSO)`} • {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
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
                </div>

                {ticketChat.ticket.status === 'Resolved' || ticketChat.ticket.status === 'Dismissed' ? (
                  <div className="p-4 bg-slate-100 border-t border-slate-200 text-center text-xs font-bold text-slate-500">
                    🔒 This ticket has been marked as {ticketChat.ticket.status} by POSO.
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
                    <form onSubmit={sendPassengerTicketReply} className="flex space-x-2">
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
                        placeholder="Reply or attach photo to POSO..."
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

      {exploreMode && !selectedCategory && !activeMapPin && (
          <div className="absolute inset-0 z-[1500] flex flex-col justify-end bg-slate-950/75 backdrop-blur-md animate-fade-in" onClick={() => setExploreMode(false)}>
              <div className="bg-slate-900 rounded-t-[32px] p-6 shadow-[0_-10px_40px_rgba(16,185,129,0.35)] border-t-2 border-emerald-400 animate-slide-up pb-safe max-h-[78vh] flex flex-col" onClick={e => e.stopPropagation()}>
                  <div className="w-14 h-1.5 bg-emerald-500/40 rounded-full mx-auto mb-5"></div>
                  <div className="flex justify-between items-center mb-5">
                      <div>
                          <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400 block">Calasiao Municipal Radar</span>
                          <h3 className="text-xl font-black text-white drop-shadow-[0_0_10px_rgba(16,185,129,0.5)]">Explore Calasiao Categories</h3>
                      </div>
                      <button onClick={() => setExploreMode(false)} className="w-10 h-10 bg-slate-800 border border-slate-700 rounded-full flex items-center justify-center text-slate-300 active:scale-90 hover:bg-slate-700"><IoClose className="text-xl" /></button>
                  </div>

                  <div className="grid grid-cols-3 gap-3.5 mb-4 overflow-y-auto p-1">
                      {POI_CATEGORIES.map(cat => (
                          <button 
                              key={cat.id} 
                              onClick={() => handleCategorySelect(cat)} 
                              disabled={loadingCategory === cat.id}
                              className="relative bg-slate-800/90 border border-emerald-500/50 p-4 rounded-3xl flex flex-col items-center justify-center hover:bg-emerald-950 hover:border-emerald-400 active:scale-95 transition-all shadow-[0_0_16px_rgba(16,185,129,0.28)] group"
                          >
                              {loadingCategory === cat.id ? (
                                  <div className="w-8 h-8 border-[3px] border-emerald-400 border-t-transparent rounded-full animate-spin mb-3"></div>
                              ) : (
                                  <span className="text-4xl mb-2.5 drop-shadow-[0_0_8px_rgba(16,185,129,0.6)] group-hover:scale-110 transition-transform">{cat.icon}</span>
                              )}
                              <span className="text-[10px] font-black text-emerald-100 uppercase tracking-wider text-center leading-tight">{cat.name}</span>
                          </button>
                      ))}
                  </div>
              </div>
          </div>
      )}

      {selectedCategory && !activeMapPin && (
          <div className="absolute top-20 pt-safe left-1/2 transform -translate-x-1/2 z-[2000] animate-slide-down">
              <div className="bg-slate-950 text-white px-5 py-2.5 rounded-full shadow-[0_0_24px_rgba(16,185,129,0.85)] flex items-center space-x-3 border-2 border-emerald-400">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping"></span>
                  <span className="text-xs font-black tracking-wider uppercase flex items-center text-emerald-100">
                      <span className="text-lg mr-2">{selectedCategory.icon}</span> {selectedCategory.name} ({selectedCategory.places?.length || 0})
                  </span>
                  <div className="w-[1px] h-4 bg-emerald-800"></div>
                  <button 
                      onClick={() => { setSelectedCategory(null); setFlyToPos(pickupPos); setFlyToZoom(16); }} 
                      className="text-emerald-300 hover:text-white transition-colors active:scale-90"
                  >
                      <IoClose className="text-xl" />
                  </button>
              </div>
          </div>
      )}

      {/* === INTERACTIVE LANDMARK PREVIEW BOTTOM SHEET WITH PAKYAW (X4) FARE, EXACT METERS, ETA & SAVE PLACE === */}
      {activeMapPin && (() => {
          const distKm = turf.distance(
              turf.point([pickupPos[1], pickupPos[0]]),
              turf.point([activeMapPin.lng, activeMapPin.lat]),
              { units: 'kilometers' }
          );
          const exactMeters = Math.max(100, Math.round(distKm * 1000));
          const extraMeters = Math.max(0, exactMeters - 1000);
          const roadDistKm = (exactMeters / 1000).toFixed(2);
          const pakyawCapacity = 4; // Official Calasiao Special Trip / Pakyaw Multiplier (4 Seats)
          const baseSeatRate = Number(fareMatrix.baseFare) || 20;
          const perKmSeatRate = Number(fareMatrix.perKmRate) || 1;
          const appliedBase = baseSeatRate * pakyawCapacity;
          const appliedPerKm = perKmSeatRate * pakyawCapacity;
          const extraKm = distKm > 1 ? Math.ceil(distKm - 1) : 0;
          const extraFare = extraKm * appliedPerKm;
          const estTotalFare = Math.floor(appliedBase + extraFare);
          const estMinutes = Math.max(3, Math.ceil(distKm * 3.5));

          return (
            <div className="absolute inset-0 z-[2500] flex flex-col justify-end bg-slate-900/60 backdrop-blur-sm animate-fade-in" onClick={() => setActiveMapPin(null)}>
                <div className="bg-white rounded-t-[32px] p-6 shadow-2xl animate-slide-up pb-safe flex flex-col relative" onClick={e => e.stopPropagation()}>
                    
                    <div className="w-14 h-1.5 bg-slate-200 rounded-full mx-auto mb-5"></div>
                    <button onClick={() => setActiveMapPin(null)} className="absolute top-5 right-5 w-9 h-9 bg-slate-100 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-200 active:scale-90 transition-transform"><IoClose className="text-lg" /></button>
                    
                    <div className="flex items-start space-x-4 mb-4">
                        <div className="w-16 h-16 bg-emerald-50 rounded-2xl flex items-center justify-center text-4xl shadow-[0_0_15px_rgba(16,185,129,0.25)] border-2 border-emerald-200 shrink-0">
                            {activeMapPin.mapIcon ? activeMapPin.mapIcon.split(' ')[0] : '📍'}
                        </div>
                        <div className="flex-1 pr-6">
                            <span className="text-[10px] font-black uppercase tracking-widest text-emerald-600 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200 inline-block mb-1">
                                Verified Calasiao Destination
                            </span>
                            <h3 className="text-xl font-black text-slate-900 leading-tight line-clamp-2">{activeMapPin.name}</h3>
                            <p className="text-xs font-bold text-slate-500 mt-1 line-clamp-1">{activeMapPin.label}</p>
                        </div>
                    </div>

                    {/* LIVE TRIP METRICS GRID: PAKYAW FARE, EXACT METERS & TRAVEL TIME */}
                    <div className="grid grid-cols-3 gap-2.5 mb-2.5">
                        <div className="bg-emerald-50/90 border border-emerald-200 p-3 rounded-2xl text-center">
                            <p className="text-[9px] font-black text-emerald-700 uppercase tracking-widest">Total Fare</p>
                            <p className="text-lg font-black text-slate-900 mt-0.5">₱{estTotalFare}.00</p>
                            <p className="text-[9px] font-bold text-emerald-600">Base ₱{appliedBase} + ₱{appliedPerKm}/km</p>
                        </div>
                        <div className="bg-slate-50 border border-slate-200 p-3 rounded-2xl text-center">
                            <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Exact Distance</p>
                            <p className="text-base font-black text-slate-800 mt-0.5">{roadDistKm} km</p>
                            <p className="text-[9px] font-bold text-emerald-600">{exactMeters.toLocaleString()} meters</p>
                        </div>
                        <div className="bg-slate-50 border border-slate-200 p-3 rounded-2xl text-center">
                            <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Est. Time</p>
                            <p className="text-lg font-black text-slate-800 mt-0.5">~{estMinutes} min</p>
                            <p className="text-[9px] font-bold text-slate-400">Instant Dispatch</p>
                        </div>
                    </div>

                    {/* TRANSPARENT METER-BY-METER TARIFF BREAKDOWN BAR */}
                    <div className="bg-slate-900 text-white px-3.5 py-2 rounded-xl mb-3 flex items-center justify-between text-[10px] font-bold">
                        <span>1st 1,000m: <b className="text-emerald-400">₱{appliedBase}</b> (₱{baseSeatRate}×4)</span>
                        <span>•</span>
                        <span>
                            {extraMeters > 0 
                                ? `Extra ${extraMeters.toLocaleString()}m (${extraKm}km): +₱${extraFare} (₱${perKmSeatRate}×4/km)` 
                                : 'Within 1,000m Base Zone (+₱0)'}
                        </span>
                    </div>

                    {/* PASSENGER COUNT SELECTOR */}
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

                    {/* ACTION BUTTONS: SAVE PIN + SET DROPOFF */}
                    <div className="flex space-x-2.5">
                        <button
                            type="button"
                            disabled={savingPin}
                            onClick={async () => {
                                const uid = user?.id || user?._id;
                                if (!uid) return;
                                setSavingPin(true);
                                try {
                                    const res = await axios.post(`https://tricycheck-api.onrender.com/api/auth/${uid}/places`, {
                                        type: `other_${Date.now()}`,
                                        name: activeMapPin.name,
                                        lat: activeMapPin.lat,
                                        lng: activeMapPin.lng
                                    });
                                    const updatedUser = { ...user, savedPlaces: res.data.savedPlaces };
                                    setUser(updatedUser);
                                    localStorage.setItem('user', JSON.stringify(updatedUser));
                                    setModalConfig({
                                        isOpen: true,
                                        type: 'success',
                                        title: 'Place Saved! 📌',
                                        message: `"${activeMapPin.name}" has been added to your Saved Places.`
                                    });
                                } catch (e) {
                                    setModalConfig({
                                        isOpen: true,
                                        type: 'error',
                                        title: 'Save Failed',
                                        message: 'Could not save this location. Please try again.'
                                    });
                                } finally {
                                    setSavingPin(false);
                                }
                            }}
                            className="px-4 py-4 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-2xl font-black text-xs uppercase tracking-wider flex items-center justify-center space-x-1.5 active:scale-95 transition-all shrink-0"
                        >
                            <IoHeart className="text-lg text-emerald-600" />
                            <span>{savingPin ? '...' : 'Save'}</span>
                        </button>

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
                            className="flex-1 bg-angkasBlue text-white font-black py-4 rounded-2xl hover:bg-emerald-500 active:scale-[0.98] transition-all shadow-[0_8px_25px_rgba(0,177,79,0.3)] flex items-center justify-center space-x-2 text-base"
                        >
                            <span>Book Ride (₱{estTotalFare})</span>
                            <IoArrowBack className="transform rotate-180 text-xl" />
                        </button>
                    </div>
                </div>
            </div>
          );
      })()}

      <CustomModal
        isOpen={modalConfig.isOpen}
        type={modalConfig.type}
        title={modalConfig.title}
        message={modalConfig.message}
        onConfirm={() => setModalConfig(prev => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
}

export default DashboardScreen;