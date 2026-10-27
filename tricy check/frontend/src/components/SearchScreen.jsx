import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { IoArrowBack, IoSearch, IoLocationSharp, IoWarning, IoHome, IoBriefcase, IoSchool, IoStar, IoMap, IoPerson, IoClose } from "react-icons/io5";
import axios from 'axios';
import { POI_CATEGORIES } from '../poiDatabase';
import CustomModal from './CustomModal';
import * as turf from '@turf/turf';

// === THE FIX: ENTERPRISE GOOGLE IMPORTS ===
import { GoogleMap, OverlayView, useJsApiLoader } from '@react-google-maps/api'; // Added OverlayView
const GOOGLE_LIBRARIES = ['places'];
// ==========================================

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

function SearchScreen() {
  // === THE FIX: BOOT ENGINE ===
  const { isLoaded } = useJsApiLoader({
    id: 'google-map-script',
    googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY,
    libraries: GOOGLE_LIBRARIES
  });

  const navigate = useNavigate();
  const location = useLocation(); 
  const mapRef = useRef(null); // Direct Camera Hook
  
  const { exactPickupLat, exactPickupLng, pickupAddress } = location.state || {};
  const [searchQuery, setSearchQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [savedPlaces, setSavedPlaces] = useState([]);

  const [fareMatrix, setFareMatrix] = useState({ baseFare: 12, perKmRate: 1 });
  const [passengerCount, setPassengerCount] = useState(1);

  const [isMapMode, setIsMapMode] = useState(false);
  const [mapCenter, setMapCenter] = useState([exactPickupLng || 120.3572, exactPickupLat || 16.0089]); // Mapbox [Lng, Lat] format
  
  const [selectedCategory, setSelectedCategory] = useState(null);

  const [boundaryGeoJSON, setBoundaryGeoJSON] = useState(null);   
  const [maskGeoJSON, setMaskGeoJSON] = useState(null);           
  const [isInsideCalasiao, setIsInsideCalasiao] = useState(true);
  const [pinningAddress, setPinningAddress] = useState("Locating...");
  const [mapReady, setMapReady] = useState(false); // === THE FIX: MAP BOOT TRACKER ===

  const VIEWBOX = "120.32,16.05,120.40,15.97"; 

  useEffect(() => {
    const storedUser = localStorage.getItem("user");
    if (storedUser) setSavedPlaces(JSON.parse(storedUser).savedPlaces || []);

    const fetchLiveMatrix = async () => {
        try {
            const res = await axios.get(`https://tricycheck-api.onrender.com/api/auth/fare-matrix?timestamp=${new Date().getTime()}`);
            if (res.data) setFareMatrix({ baseFare: res.data.baseFare || 15, perKmRate: res.data.perKmRate || 1.5 });
        } catch (error) { 
            const oldCache = localStorage.getItem('fareMatrixCache');
            if (oldCache) setFareMatrix(JSON.parse(oldCache));
        }
    };
    fetchLiveMatrix();

    const applyBoundaryGeometry = (geo) => {
      if (!geo) return;
      const geoFeature = turf.feature(geo);
      setBoundaryGeoJSON(geoFeature);

      const regionalWorld = turf.bboxPolygon([119.0, 15.0, 121.0, 17.0]);
      let mask = turf.mask(geoFeature, regionalWorld);
      mask = turf.rewind(mask, { mutate: true });

      setMaskGeoJSON(mask);
    };

    const fetchBoundary = async () => {
      const cachedGeo = localStorage.getItem('calasiao_boundary_geojson');
      if (cachedGeo) {
        try { applyBoundaryGeometry(JSON.parse(cachedGeo)); } catch (e) {}
      }

      try {
        let response = await axios.get('https://nominatim.openstreetmap.org/lookup', {
          params: { osm_ids: 'R3488430', format: 'json', polygon_geojson: 1 }
        });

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
      } catch (error) {}
    };
    fetchBoundary();
  }, []);

  // === THE FIX: GOOGLE MAPS BOUNDARY & MASK RENDERER ===
  useEffect(() => {
      if (mapReady && mapRef.current && maskGeoJSON && boundaryGeoJSON) {
          mapRef.current.data.forEach((feature) => mapRef.current.data.remove(feature));

          const border = mapRef.current.data.addGeoJson(boundaryGeoJSON);
          border.forEach(f => f.setProperty('layerType', 'border'));

          const mask = mapRef.current.data.addGeoJson(maskGeoJSON);
          mask.forEach(f => f.setProperty('layerType', 'mask'));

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

  // REVERSE GEOCODING + BOUNDARY CHECKER
  useEffect(() => {
    if (!isMapMode) return;
    let currentlyInside = true;
    if (boundaryGeoJSON) {
      try {
        // turf point requires [Lng, Lat]
        const pinLocation = turf.point([mapCenter[0], mapCenter[1]]);
        currentlyInside = turf.booleanPointInPolygon(pinLocation, boundaryGeoJSON);
        setIsInsideCalasiao(currentlyInside);
      } catch (e) {}
    }

    const fetchAddress = async () => {
      if (!currentlyInside) return setPinningAddress("Out of Service Area");
      setPinningAddress("Updating location...");
      try {
        const res = await axios.get(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${mapCenter[1]}&lon=${mapCenter[0]}&zoom=18&addressdetails=1`);
        if (res.data && res.data.address) {
          const addr = res.data.address;
          const localArea = addr.amenity || addr.school || addr.shop || addr.building || addr.road || addr.neighbourhood || res.data.name || "Pinned Destination";
          setPinningAddress(`${localArea}, Calasiao`);
        } else setPinningAddress("Pinned Destination");
      } catch (e) { setPinningAddress("Pinned Destination"); }
    };
    const timeout = setTimeout(fetchAddress, 800);
    return () => clearTimeout(timeout);
  }, [mapCenter, isMapMode, boundaryGeoJSON]);

  // === THE FIX: THE MISSING ROUTING ENGINE ===
  const processRouting = (dropLat, dropLng, dropName) => {
      // 1. Establish precise coordinates
      const pLat = exactPickupLat || 16.0089;
      const pLng = exactPickupLng || 120.3572;

      // === THE FIX: RESTORED SEARCH SCREEN PAYLOAD ===
      navigate('/confirm', {
          state: {
              destination: dropName,
              passengerCount: passengerCount,
              pickupLat: pLat,
              pickupLng: pLng,
              pickupAddress: pickupAddress || "Pinned Pickup Location",
              dropoffLat: dropLat,
              dropoffLng: dropLng
          }
      });
      // =============================================== 
  };
  // ==========================================

  // === THE FIX: GOOGLE PLACES AUTOCOMPLETE ENGINE ===
  useEffect(() => {
    const delayDebounceFn = setTimeout(() => {
      if (searchQuery.length < 2) { setResults([]); return; }
      if (!window.google) return;
      setLoading(true);
      
      const service = new window.google.maps.places.AutocompleteService();
              
              let searchConfig = {
                  input: searchQuery,
                  componentRestrictions: { country: 'ph' }
              };

              if (boundaryGeoJSON) {
                  const bbox = turf.bbox(boundaryGeoJSON);
                  searchConfig.locationRestriction = {
                      north: bbox[3],
                      south: bbox[1],
                      east: bbox[2],
                      west: bbox[0]
                  };
              } else {
                  searchConfig.locationRestriction = {
                      north: 16.0500,
                      south: 15.9800,
                      east: 120.3900,
                      west: 120.3200
                  };
              }

              service.getPlacePredictions(searchConfig, (predictions, status) => {
                  if (status === window.google.maps.places.PlacesServiceStatus.OK && predictions) {
                      const filteredPredictions = predictions.filter(p => {
                          const address = `${p.structured_formatting.main_text || ""} ${p.structured_formatting.secondary_text || ""}`.toLowerCase();
                          return !address.includes("dagupan") && 
                                 !address.includes("san carlos") && 
                                 !address.includes("malasiqui") && 
                                 !address.includes("santa barbara") &&
                                 !address.includes("binmaley") &&
                                 !address.includes("mapandan") &&
                                 !address.includes("mangaldan");
                      });
                      
                      setResults(filteredPredictions.map(p => ({
                          place_id: p.place_id,
                          main_text: p.structured_formatting.main_text,
                          secondary_text: p.structured_formatting.secondary_text
                      })));
                  } else { 
                      setResults([]); 
                  }
                  setLoading(false);
              });
    }, 600);
    return () => clearTimeout(delayDebounceFn);
  }, [searchQuery, boundaryGeoJSON]);

  const [modalConfig, setModalConfig] = useState({ isOpen: false, type: 'error', title: '', message: '' });

  const isPointInCalasiao = (lat, lng) => {
      try {
          const pt = turf.point([lng, lat]);
          if (boundaryGeoJSON) return turf.booleanPointInPolygon(pt, boundaryGeoJSON);
          const fallbackBox = turf.bboxPolygon([120.3200, 15.9800, 120.3900, 16.0500]);
          return turf.booleanPointInPolygon(pt, fallbackBox);
      } catch (e) {
          return false;
      }
  };

  const handleSelectPlace = (place) => {
     const geocoder = new window.google.maps.Geocoder();
     geocoder.geocode({ placeId: place.place_id }, (results, status) => {
         if (status === "OK" && results[0]) {
             const lat = results[0].geometry.location.lat();
             const lng = results[0].geometry.location.lng();
             
             if (!isPointInCalasiao(lat, lng)) {
                 setModalConfig({
                     isOpen: true,
                     type: 'error',
                     title: 'Outside Calasiao Jurisdiction',
                     message: `${place.main_text} is outside POSO Calasiao jurisdiction. Please select a destination strictly inside Calasiao.`
                 });
                 return;
             }
             
             processRouting(lat, lng, place.main_text);
         }
     });
  };

  // === THE FIX: DYNAMIC CATEGORY RADAR (STRICT CALASIAO FILTER) ===
  const handleCategoryClick = (cat) => {
      const isOutsideLabel = (txt = '') => {
          const lower = txt.toLowerCase();
          return lower.includes('dagupan') || lower.includes('santa barbara') || lower.includes('sta. barbara') ||
                 lower.includes('san carlos') || lower.includes('binmaley') || lower.includes('malasiqui') ||
                 lower.includes('mangaldan') || lower.includes('mapandan');
      };

      if (cat.places && cat.places.length > 0) {
          const filtered = cat.places.filter(p => isPointInCalasiao(p.lat, p.lng) && !isOutsideLabel(p.label || p.name));
          setSelectedCategory({ ...cat, places: filtered });
      } else {
          if (!window.google) return;
          const service = new window.google.maps.places.PlacesService(document.createElement('div'));
          service.textSearch({
              location: new window.google.maps.LatLng(16.0089, 120.3572),
              radius: 3500, query: `${cat.searchQuery} in Calasiao, Pangasinan`
          }, (results, status) => {
              if (status === window.google.maps.places.PlacesServiceStatus.OK && results) {
                  let livePlaces = results.map(f => ({
                      name: f.name, lat: f.geometry.location.lat(), lng: f.geometry.location.lng(), label: f.formatted_address
                  }));

                  livePlaces = livePlaces.filter(place => 
                      isPointInCalasiao(place.lat, place.lng) &&
                      !isOutsideLabel(`${place.name} ${place.label}`)
                  ).slice(0, 15);
                  
                  if (livePlaces.length > 0) {
                      setSelectedCategory({ ...cat, places: livePlaces });
                  } else {
                      setModalConfig({
                          isOpen: true,
                          type: 'info',
                          title: 'No Locations Found',
                          message: `No ${cat.searchQuery.toLowerCase()} found strictly inside Calasiao borders.`
                      });
                  }
              }
          });
      }
  };
  // ========================================================
  const handleSelectSavedPlace = (place) => processRouting(parseFloat(place.lat), parseFloat(place.lng), place.name);
  
  // Note: mapCenter is [Lng, Lat]. We pass Lat first to processRouting.
  const handleConfirmPin = () => processRouting(mapCenter[1], mapCenter[0], pinningAddress);

  const getIconForType = (type) => {
    if (type === 'home') return <IoHome className="text-emerald-500" />;
    if (type === 'work') return <IoBriefcase className="text-orange-500" />;
    if (type === 'school') return <IoSchool className="text-purple-500" />;
    return <IoStar className="text-yellow-500" />;
  };

  // === RENDER MAP OVERLAY ===
  if (isMapMode) {
    return (
      <div className="h-[100dvh] pb-safe overflow-hidden w-full flex flex-col relative shadow-2xl bg-gray-100">
        <div className="absolute top-0 left-0 w-full pt-safe z-[1000] pointer-events-none">
            <button onClick={() => setIsMapMode(false)} className="ml-4 mt-2 pointer-events-auto bg-white p-3 rounded-full shadow-lg text-gray-800 hover:bg-gray-50">
              <IoArrowBack className="text-xl" />
            </button>
        </div>
        
        <div className="flex-1 relative z-0">
           {/* === THE FIX: GOOGLE MAPS PIN DROPPER === */}
           {isLoaded && (
             <GoogleMap
                 mapContainerStyle={{ width: '100%', height: '100%' }}
                 center={{ lat: mapCenter[1], lng: mapCenter[0] }}
                 zoom={16}
                 // === THE FIX: REMOVED POI VISIBILITY: OFF ===
                 options={{ disableDefaultUI: true, keyboardShortcuts: false, clickableIcons: false }}
                 // === THE FIX: FLIP THE READY SWITCH ===
                 onLoad={map => { 
                     mapRef.current = map;
                     setMapReady(true);
                 }}
                 // ======================================
                 onDragEnd={() => {
                     if (mapRef.current) {
                         const center = mapRef.current.getCenter();
                         setMapCenter([center.lng(), center.lat()]);
                     }
                 }}
             >
                 {/* === THE FIX: LIVE GPS SONAR (ANCHOR POINT) === */}
                 {exactPickupLat && exactPickupLng && (
                     <OverlayView
                         position={{ lat: exactPickupLat, lng: exactPickupLng }}
                         mapPaneName={OverlayView.OVERLAY_MOUSE_TARGET}
                     >
                         <div className="relative flex items-center justify-center" style={{ transform: 'translate(-50%, -50%)', pointerEvents: 'none' }}>
                             <div className="absolute w-12 h-12 bg-angkasBlue/20 rounded-full animate-ping" style={{ animationDuration: '2s' }}></div>
                             <div className="relative w-4 h-4 bg-white rounded-full flex items-center justify-center shadow-md">
                                 <div className="w-2.5 h-2.5 bg-angkasBlue rounded-full"></div>
                             </div>
                         </div>
                     </OverlayView>
                 )}
                 {/* ============================================== */}
             </GoogleMap>
           )}
           {/* ======================================== */}
           
           {/* === THE FIX: STATIC HARDWARE UI CENTER PIN === */}
           <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-full z-[400] pointer-events-none flex flex-col items-center pb-6">
              <div className={`text-white text-[10px] font-bold px-3 py-1 rounded-full mb-1 shadow-md whitespace-nowrap transition-colors ${isInsideCalasiao ? 'bg-gray-900' : 'bg-red-500'}`}>
                {isInsideCalasiao ? "Set Dropoff Here" : "Outside Zone"}
              </div>
              <IoLocationSharp className={`text-5xl drop-shadow-xl transition-colors ${isInsideCalasiao ? 'text-angkasBlue animate-bounce' : 'text-gray-400'}`} />
              <div className={`w-2 h-2 rounded-full opacity-50 absolute bottom-6 transition-colors ${isInsideCalasiao ? 'bg-gray-900' : 'bg-red-900'}`}></div>
           </div>
        </div>
        
        <div className="bg-white p-6 pb-safe shadow-[0_-15px_40px_rgba(0,0,0,0.1)] z-10 rounded-t-[32px] -mt-6 relative shrink-0">
           <div className="w-12 h-1.5 bg-gray-200 rounded-full mx-auto mb-6"></div>
           <h2 className="text-xl font-black text-gray-900 mb-1">Confirm Destination</h2>
           
           {isInsideCalasiao ? (
               <p className="text-sm text-gray-500 font-medium mb-6 truncate flex items-center">
                  <IoLocationSharp className="text-angkasBlue mr-1 shrink-0 text-lg" /> <span className="truncate">{pinningAddress}</span>
               </p>
           ) : (
               <p className="text-sm font-bold text-red-500 mb-6 flex items-center animate-pulse">
                  <IoWarning className="mr-1 text-lg" /> Out of Service Area
               </p>
           )}

           <button 
             onClick={handleConfirmPin} 
             disabled={!isInsideCalasiao || pinningAddress === "Updating location..." || pinningAddress === "Locating..."}
             className={`w-full text-white font-black py-4 rounded-2xl transition-all flex items-center justify-center ${
                (!isInsideCalasiao || pinningAddress === "Updating location..." || pinningAddress === "Locating...") 
                ? 'bg-gray-300 shadow-none cursor-not-allowed text-gray-500' 
                : 'bg-angkasBlue hover:bg-emerald-500 active:scale-[0.98] shadow-[0_8px_25px_rgba(0,177,79,0.3)]'
             }`}
           >
              {pinningAddress === "Updating location..." || pinningAddress === "Locating..." ? (
                  <span className="flex items-center space-x-2">
                     <div className="w-5 h-5 border-2 border-gray-500 border-t-transparent rounded-full animate-spin"></div>
                     <span>Resolving Address...</span>
                  </span>
              ) : (
                  <span>Confirm Drop-off</span>
              )}
           </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-white flex flex-col shadow-2xl border-x border-gray-200">
      <div className="p-4 pt-safe shadow-sm z-10 bg-white">
        <div className="flex items-center mb-4">
          <button onClick={() => navigate(-1)} className="p-2 mr-2 rounded-full hover:bg-gray-100 transition-colors">
            <IoArrowBack className="text-xl text-gray-700" />
          </button>
          <h1 className="text-lg font-bold text-gray-800">Select Destination</h1>
        </div>

        <div className="flex space-x-3">
          <div className="flex flex-col items-center mt-3">
            <div className="w-3 h-3 bg-angkasBlue rounded-full"></div>
            <div className="w-0.5 h-10 bg-gray-200 my-1"></div>
            <div className="w-3 h-3 bg-orange-500 rounded-full"></div>
          </div>
          <div className="flex-1 flex flex-col space-y-3">
            <div className="bg-gray-100 p-3 rounded-lg border border-gray-200 flex items-center overflow-hidden">
              <p className="text-sm font-semibold text-gray-700 truncate w-full">{pickupAddress || "Pinned Pickup Location"}</p>
            </div>
            
            <div className="bg-emerald-50 p-3 rounded-xl border border-emerald-200 flex items-center shadow-inner">
              <input 
                type="text" placeholder="Tap here to search Calasiao destination..." 
                className="bg-transparent w-full outline-none text-gray-800 font-semibold placeholder-gray-400 text-sm"
                value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery ? (
                <button type="button" onClick={() => setSearchQuery('')} className="text-gray-400 hover:text-gray-600 mr-1">
                  <IoClose className="text-lg" />
                </button>
              ) : null}
              {loading ? <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-angkasBlue"></div> : <IoSearch className="text-emerald-600 text-xl" />}
            </div>

            <div className="bg-white border border-emerald-100 p-3 rounded-xl shadow-sm flex flex-col space-y-2">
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
                            onClick={() => setPassengerCount(num)}
                            className={`flex-1 py-2 rounded-lg font-black text-sm transition-all border ${passengerCount === num ? 'bg-angkasBlue text-white border-angkasBlue shadow-md scale-105' : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'}`}
                        >
                            {num}
                        </button>
                    ))}
                </div>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-yellow-50 px-4 py-2 flex items-center space-x-2 border-b border-yellow-100 shrink-0">
        <IoWarning className="text-yellow-600 text-xs" />
        <p className="text-[10px] text-yellow-700 font-bold">Only showing results strictly within Calasiao, Pangasinan.</p>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
          <button onClick={() => setIsMapMode(true)} className="w-full bg-emerald-50 text-angkasBlue py-3.5 rounded-2xl flex items-center justify-center space-x-2 font-black hover:bg-emerald-100 transition-all mb-4 border-2 border-emerald-300 active:scale-95 shadow-sm">
             <IoMap className="text-xl" />
             <span>📍 Pin Exact Destination on Map</span>
          </button>

          {searchQuery.length > 0 ? (
             <div className="space-y-1">
               {results.map((place, index) => (
                 <button key={index} onClick={() => handleSelectPlace(place)} className="w-full flex items-center p-3 hover:bg-gray-50 rounded-xl transition-colors text-left group">
                     <div className="w-10 h-10 bg-gray-100 rounded-full flex items-center justify-center text-gray-500 group-hover:bg-emerald-100 group-hover:text-angkasBlue transition-colors mr-3 shrink-0">
                     <IoLocationSharp className="text-xl" />
                     </div>
                     <div className="flex-1 border-b border-gray-100 pb-3 group-hover:border-transparent">
                     <h4 className="font-bold text-gray-800 line-clamp-1">{place.main_text}</h4>
                     <p className="text-xs text-gray-500 line-clamp-2">{place.secondary_text}</p>
                     </div>
                 </button>
               ))}
               {!loading && results.length === 0 && ( <p className="text-center text-gray-400 mt-6 text-sm">No results found in Calasiao.</p> )}
             </div>
          ) : (
             <div className="space-y-4 animate-fade-in">
                {/* SAVED PLACES FIRST SO USER SEES THEM IMMEDIATELY WITHOUT KEYBOARD COVERING */}
                <div>
                  <div className="flex justify-between items-center mb-2 ml-1">
                    <h3 className="text-xs font-black text-emerald-700 uppercase tracking-widest">📌 Your Saved Places</h3>
                    <button type="button" onClick={() => navigate('/saved-places')} className="text-[11px] font-black text-angkasBlue hover:underline">
                      + Manage Pins
                    </button>
                  </div>
                  {savedPlaces.length === 0 ? (
                     <button type="button" onClick={() => navigate('/saved-places')} className="w-full text-sm text-gray-400 text-center py-5 bg-gray-50 rounded-2xl border border-gray-200 border-dashed hover:bg-emerald-50/40 transition-colors">
                        No places pinned yet.<br/><span className="text-xs font-bold text-angkasBlue">Tap here to pin Home, Work, or School</span>
                     </button>
                  ) : (
                     <div className="space-y-2">
                       {savedPlaces.map((place, index) => (
                          <button key={index} onClick={() => handleSelectSavedPlace(place)} className="w-full bg-emerald-50/60 p-3.5 rounded-2xl shadow-sm border-2 border-emerald-200 flex items-center space-x-3.5 hover:bg-emerald-100/70 active:scale-[0.99] transition-all text-left">
                             <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center text-xl shadow-sm border border-emerald-100 shrink-0">{getIconForType(place.type)}</div>
                             <div className="flex-1 min-w-0">
                                <span className="inline-block bg-emerald-600 text-white text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-md mb-0.5">
                                  {place.type?.startsWith("other") ? "Pinned Place" : place.type}
                                </span>
                                <p className="font-black text-slate-900 leading-tight truncate text-sm">{place.name}</p>
                             </div>
                             <IoLocationSharp className="text-emerald-600 text-xl shrink-0" />
                          </button>
                       ))}
                     </div>
                  )}
                </div>

                {/* GLOWING NEON EXPLORE CATEGORIES */}
                <div>
                  <h3 className="text-xs font-black text-slate-500 uppercase tracking-widest mb-2.5 ml-1">✨ Explore Calasiao Categories</h3>
                  <div className="flex overflow-x-auto space-x-3 pb-3 pt-1 no-scrollbar px-1" style={{ scrollSnapType: 'x mandatory' }}>
                      {POI_CATEGORIES.map((cat) => (
                          <button 
                              key={cat.id} 
                              onClick={() => handleCategoryClick(cat)}
                              className="bg-slate-900 border-2 border-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.45)] p-3.5 rounded-3xl flex flex-col items-center justify-center hover:bg-emerald-950 active:scale-95 transition-all shrink-0 w-24"
                              style={{ scrollSnapAlign: 'start' }}
                          >
                              <span className="text-3xl mb-1.5 drop-shadow-[0_0_6px_rgba(16,185,129,0.8)]">{cat.icon}</span>
                              <span className="text-[10px] font-black text-emerald-100 tracking-wider text-center leading-tight">{cat.name}</span>
                          </button>
                      ))}
                  </div>
                </div>
             </div>
          )}
      </div>

      {selectedCategory && (
          <div className="absolute inset-0 z-[1500] flex flex-col justify-end bg-slate-900/60 backdrop-blur-sm animate-fade-in" onClick={() => setSelectedCategory(null)}>
              <div className="bg-white rounded-t-[32px] p-6 shadow-2xl animate-slide-up pb-safe max-h-[75vh] flex flex-col" onClick={e => e.stopPropagation()}>
                  <div className="w-14 h-1.5 bg-slate-200 rounded-full mx-auto mb-5"></div>
                  <div className="flex justify-between items-center mb-6">
                      <div className="flex items-center space-x-3">
                          <div className="w-12 h-12 bg-emerald-50 rounded-full flex items-center justify-center text-2xl border border-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.3)]">{selectedCategory.icon}</div>
                          <h3 className="text-xl font-black text-slate-800">{selectedCategory.name}</h3>
                      </div>
                      <button onClick={() => setSelectedCategory(null)} className="w-10 h-10 bg-slate-100 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-200 active:scale-90 transition-transform"><IoClose className="text-xl" /></button>
                  </div>

                  <div className="overflow-y-auto space-y-3 pb-4 no-scrollbar">
                      {selectedCategory.places.map((place, idx) => (
                          <button 
                              key={idx} 
                              onClick={() => { setSelectedCategory(null); processRouting(place.lat, place.lng, place.name); }} 
                              className="w-full bg-slate-50 border border-slate-200 p-4 rounded-2xl flex items-center justify-between hover:bg-emerald-50 hover:border-emerald-300 active:scale-95 transition-all text-left group"
                          >
                              <div className="pr-3">
                                  <h4 className="font-black text-slate-800 text-sm group-hover:text-angkasBlue transition-colors">{place.name}</h4>
                                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-1 line-clamp-1">{place.label}</p>
                              </div>
                              <div className="w-10 h-10 bg-white rounded-full flex items-center justify-center shadow-sm group-hover:bg-angkasBlue group-hover:text-white transition-colors shrink-0">
                                  <IoLocationSharp className="text-lg text-slate-400 group-hover:text-white" />
                              </div>
                          </button>
                      ))}
                  </div>
              </div>
          </div>
      )}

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

export default SearchScreen;