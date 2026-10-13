import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { IoArrowBack, IoHome, IoBriefcase, IoSchool, IoAddCircleOutline, IoLocationSharp, IoWarning, IoTrash, IoPencil } from "react-icons/io5";
import * as turf from '@turf/turf';
import { GoogleMap, useJsApiLoader } from '@react-google-maps/api';

const GOOGLE_LIBRARIES = ['places'];

function SavedPlacesScreen() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [savedPlaces, setSavedPlaces] = useState([]);
  
  const [addingType, setAddingType] = useState(null); 
  const [editingPlaceId, setEditingPlaceId] = useState(null);
  const [loading, setLoading] = useState(false);

  const [isMapMode, setIsMapMode] = useState(false);
  const [mapCenter, setMapCenter] = useState([120.3572, 16.0089]); 
  const [pinningAddress, setPinningAddress] = useState("Locating...");
  
  const [boundaryGeoJSON, setBoundaryGeoJSON] = useState(null);   
  const [maskGeoJSON, setMaskGeoJSON] = useState(null); 
  const [isInsideCalasiao, setIsInsideCalasiao] = useState(true);

  const mapRef = useRef(null); 
  const [mapReady, setMapReady] = useState(false);

  const { isLoaded } = useJsApiLoader({
    id: 'google-map-script',
    googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY,
    libraries: GOOGLE_LIBRARIES
  });

  useEffect(() => {
    const storedUser = localStorage.getItem("user");
    if (storedUser) {
      const parsedUser = JSON.parse(storedUser);
      setUser(parsedUser);
      setSavedPlaces(parsedUser.savedPlaces || []);
    } else {
      navigate('/login');
    }

    const fetchBoundary = async () => {
      try {
        const response = await axios.get('https://nominatim.openstreetmap.org/search', { 
            params: { city: 'Calasiao', state: 'Pangasinan', country: 'Philippines', format: 'json', polygon_geojson: 1, limit: 1 } 
        });
        
        if (response.data && response.data.length > 0) {
          const rawGeometry = response.data[0].geojson;

          const boundaryFeature = {
              type: "Feature",
              geometry: rawGeometry,
              properties: { isBoundary: true }
          };
          setBoundaryGeoJSON(boundaryFeature);

          // === THE FIX: LOCALIZED MASK & WINDING ORDER CORRECTION ===
          // Google Maps crashes if a mask spans the entire globe [-180, -90, 180, 90].
          // We restrict the mask to the Northern Luzon bounding box so Google renders the "hole" perfectly.
          const localBox = turf.bboxPolygon([119.0, 15.0, 121.5, 17.0]); // [minLng, minLat, maxLng, maxLat]
          let maskFeature = turf.mask(boundaryFeature, localBox);
          
          // Force Google Maps Left-Hand Winding Rule to ensure the hole stays transparent
          maskFeature = turf.rewind(maskFeature, { reverse: true });
          maskFeature.properties = { isMask: true };
          
          setMaskGeoJSON(maskFeature);
        }
      } catch (error) { 
          console.error("Failed to load boundary:", error); 
      }
    };
    fetchBoundary();
  }, [navigate]);

  useEffect(() => {
    if (!isMapMode) return;
    let currentlyInside = true;
    
    if (boundaryGeoJSON) {
      try {
        const pinLocation = turf.point([mapCenter[0], mapCenter[1]]);
        currentlyInside = turf.booleanPointInPolygon(pinLocation, boundaryGeoJSON);
        setIsInsideCalasiao(currentlyInside);
      } catch (e) { 
        console.warn("Boundary check error", e); 
      }
    }

    const fetchAddress = async () => {
      if (!currentlyInside) return setPinningAddress("Out of Service Area");
      setPinningAddress("Updating location...");
      try {
        const GOOGLE_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
        const res = await axios.get(`https://maps.googleapis.com/maps/api/geocode/json?latlng=${mapCenter[1]},${mapCenter[0]}&key=${GOOGLE_KEY}`);
        
        if (res.data && res.data.results && res.data.results.length > 0) {
          // === THE FIX: EXACT ESTABLISHMENT EXTRACTION ===
          // Hunt for the exact building (POI) instead of settling for the generic road/highway
          const poiResult = res.data.results.find(r => r.types.includes("point_of_interest") || r.types.includes("establishment") || r.types.includes("premise"));
          const targetResult = poiResult || res.data.results[0];
          
          const addressParts = targetResult.formatted_address.split(',');
          const cleanAddress = addressParts.slice(0, 2).join(',').trim();
          
          setPinningAddress(cleanAddress);
        } else {
          setPinningAddress("Pinned Location");
        }
      } catch (e) { 
          setPinningAddress("Pinned Location"); 
      }
    };
    
    const timeout = setTimeout(fetchAddress, 800);
    return () => clearTimeout(timeout);
  }, [mapCenter, isMapMode, boundaryGeoJSON]);

  // === THE FIX: CRASH-PROOF RENDERING ENGINE ===
  useEffect(() => {
      if (mapReady && mapRef.current && boundaryGeoJSON && maskGeoJSON) {
          try {
              // Clear previous data to prevent duplicates
              mapRef.current.data.forEach(feature => mapRef.current.data.remove(feature));

              // Inject the Dark Mask and the Blue Border using safe Features
              mapRef.current.data.addGeoJson(maskGeoJSON);
              mapRef.current.data.addGeoJson(boundaryGeoJSON);

              // Apply specific styles based on properties
              mapRef.current.data.setStyle((feature) => {
                  if (feature.getProperty('isMask')) {
                      return { fillColor: '#0f172a', fillOpacity: 0.55, strokeWeight: 0, clickable: false };
                  }
                  if (feature.getProperty('isBoundary')) {
                      return { fillOpacity: 0, strokeColor: '#00AEEF', strokeWeight: 3, clickable: false };
                  }
              });
          } catch (e) {
              console.error("Google Maps UI Render Error:", e);
          }
      }
  }, [boundaryGeoJSON, maskGeoJSON, mapReady]);

  const handleMapDragEnd = () => {
      if (mapRef.current) {
          const newCenter = mapRef.current.getCenter();
          setMapCenter([newCenter.lng(), newCenter.lat()]);
      }
  };

  const handleConfirmPin = async () => {
    if (!isInsideCalasiao || pinningAddress === "Updating location..." || pinningAddress === "Locating...") return;
    setLoading(true);

    try {
      let response;
      if (editingPlaceId) {
        response = await axios.put(`https://tricycheck-api.onrender.com/api/auth/${user.id}/places/${editingPlaceId}`, {
          name: pinningAddress, lat: mapCenter[1], lng: mapCenter[0]
        });
      } else {
        response = await axios.post(`https://tricycheck-api.onrender.com/api/auth/${user.id}/places`, {
          type: addingType, name: pinningAddress, lat: mapCenter[1], lng: mapCenter[0]
        });
      }

      updateLocalState(response.data.savedPlaces);
      setIsMapMode(false);
      setAddingType(null);
      setEditingPlaceId(null);
    } catch (error) {
      alert("Failed to save location.");
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (placeId) => {
    if (!window.confirm("Are you sure you want to remove this saved place?")) return;
    try {
      const response = await axios.delete(`https://tricycheck-api.onrender.com/api/auth/${user.id}/places/${placeId}`);
      updateLocalState(response.data.savedPlaces);
    } catch (error) { 
        alert("Failed to delete place."); 
    }
  };

  const updateLocalState = (newPlacesArray) => {
    setSavedPlaces(newPlacesArray);
    const updatedUser = { ...user, savedPlaces: newPlacesArray };
    setUser(updatedUser);
    localStorage.setItem("user", JSON.stringify(updatedUser));
  };

  const getPlace = (type) => savedPlaces.find(p => p.type === type);

  const renderItem = (type, icon, defaultLabel) => {
    const place = getPlace(type);

    if (place) {
      return (
         <div className="w-full bg-white p-4 rounded-xl shadow-sm border border-green-100 flex items-center justify-between hover:bg-gray-50 transition-colors group">
            <div className="flex items-center space-x-4 overflow-hidden">
              <div className="w-8 h-8 bg-emerald-50 rounded-full flex items-center justify-center text-lg shrink-0">{icon}</div>
              <div className="truncate">
                <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">{type?.startsWith('other') ? 'Saved Place' : type}</p>
                <p className="font-bold text-gray-800 leading-tight truncate">{place.name}</p>
              </div>
            </div>
            
            <div className="flex items-center space-x-1 shrink-0">
              <button 
                onClick={() => { 
                    setEditingPlaceId(place._id); 
                    setMapCenter([place.lng, place.lat]); 
                    setIsMapMode(true); 
                }} 
                className="p-2 text-gray-400 hover:text-angkasBlue bg-gray-50 hover:bg-emerald-50 rounded-lg transition-colors"
              >
                <IoPencil />
              </button>
              <button onClick={() => handleDelete(place._id)} className="p-2 text-gray-400 hover:text-red-500 bg-gray-50 hover:bg-red-50 rounded-lg transition-colors">
                <IoTrash />
              </button>
            </div>
         </div>
      );
    }

    return (
      <button onClick={() => { setIsMapMode(true); setAddingType(type); }} className="w-full bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex items-center space-x-4 hover:bg-emerald-50 transition-colors">
        <div className="w-8 h-8 bg-gray-100 rounded-full flex items-center justify-center text-lg">{icon}</div>
        <span className="font-bold text-gray-700">{defaultLabel}</span>
      </button>
    );
  };

  if (isMapMode) {
    return (
      <div className="h-[100dvh] pb-safe overflow-hidden w-full flex flex-col relative shadow-2xl bg-gray-100">
        <div className="absolute top-0 left-0 w-full pt-safe z-[1000] pointer-events-none">
            <button onClick={() => { setIsMapMode(false); setAddingType(null); setEditingPlaceId(null); }} className="ml-4 mt-2 pointer-events-auto bg-white p-3 rounded-full shadow-lg text-gray-800 hover:bg-gray-50">
              <IoArrowBack className="text-xl" />
            </button>
        </div>
        
        <div className="flex-1 relative z-0">
           {isLoaded ? (
               <GoogleMap
                   mapContainerStyle={{ width: '100%', height: '100%' }}
                   center={{ lat: mapCenter[1], lng: mapCenter[0] }}
                   zoom={16}
                   options={{
                       disableDefaultUI: true,
                       keyboardShortcuts: false,
                       styles: [{ featureType: "poi", stylers: [{ visibility: "off" }] }]
                   }}
                   onLoad={(map) => { 
                       mapRef.current = map; 
                       setMapReady(true); 
                   }}
                   onUnmount={() => {
                       setMapReady(false);
                       mapRef.current = null;
                   }}
                   onDragEnd={handleMapDragEnd}
               />
           ) : (
               <div className="w-full h-full flex items-center justify-center bg-gray-200 animate-pulse text-gray-500 font-bold">
                   Loading Map Engine...
               </div>
           )}
           
           <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-full z-[400] pointer-events-none flex flex-col items-center pb-6">
              <div className={`text-white text-[10px] font-bold px-3 py-1 rounded-full mb-1 shadow-md whitespace-nowrap transition-colors ${isInsideCalasiao ? 'bg-gray-900' : 'bg-red-500'}`}>
                {isInsideCalasiao ? "Pin Address Here" : "Outside Zone"}
              </div>
              <IoLocationSharp className={`text-5xl drop-shadow-xl transition-colors ${isInsideCalasiao ? 'text-angkasBlue animate-bounce' : 'text-gray-400'}`} />
              <div className={`w-2 h-2 rounded-full opacity-50 absolute bottom-6 transition-colors ${isInsideCalasiao ? 'bg-gray-900' : 'bg-red-900'}`}></div>
           </div>
        </div>
        
        <div className="bg-white p-6 pb-safe shadow-[0_-15px_40px_rgba(0,0,0,0.1)] z-10 rounded-t-[32px] -mt-6 relative shrink-0">
           <div className="w-12 h-1.5 bg-gray-200 rounded-full mx-auto mb-6"></div>
           <h2 className="text-xl font-black text-gray-900 mb-1">{editingPlaceId ? "Update Location" : "Save Location"}</h2>
           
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
             disabled={!isInsideCalasiao || pinningAddress === "Updating location..." || pinningAddress === "Locating..." || loading}
             className={`w-full text-white font-black py-4 rounded-2xl transition-all flex items-center justify-center ${
                (!isInsideCalasiao || pinningAddress === "Updating location..." || pinningAddress === "Locating..." || loading) 
                ? 'bg-gray-300 shadow-none cursor-not-allowed text-gray-500' 
                : 'bg-angkasBlue hover:bg-emerald-500 active:scale-[0.98] shadow-[0_8px_25px_rgba(0,177,79,0.3)]'
             }`}
           >
              {loading ? (
                  <span className="flex items-center space-x-2">
                     <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                     <span>Saving...</span>
                  </span>
              ) : pinningAddress === "Updating location..." || pinningAddress === "Locating..." ? (
                  <span className="flex items-center space-x-2">
                     <div className="w-5 h-5 border-2 border-gray-500 border-t-transparent rounded-full animate-spin"></div>
                     <span>Resolving Address...</span>
                  </span>
              ) : (
                  <span>Confirm Pin</span>
              )}
           </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-gray-50 flex flex-col shadow-2xl border-x border-gray-200">
      <div className="bg-angkasBlue p-4 pt-safe text-white flex items-center shadow-md shrink-0">
        <button onClick={() => navigate(-1)} className="p-2 mr-2 hover:bg-white/20 rounded-full transition-colors">
          <IoArrowBack className="text-xl" />
        </button>
        <h1 className="text-lg font-bold">Saved Places</h1>
      </div>

      <div className="p-4 space-y-3 flex-1 overflow-y-auto pb-20">
        {renderItem('home', <IoHome className="text-emerald-500"/>, "Add Home")}
        {renderItem('work', <IoBriefcase className="text-orange-500"/>, "Add Work")}
        {renderItem('school', <IoSchool className="text-purple-500"/>, "Add School")}
        
        <div className="pt-4">
           <p className="text-xs font-bold text-gray-400 uppercase mb-2 ml-1">Other</p>
           {renderItem(`other_${Date.now()}`, <IoAddCircleOutline className="text-angkasBlue text-2xl"/>, "Add Another Place")}
           
           {savedPlaces.filter(p => p?.type?.startsWith('other')).map(place => (
               <React.Fragment key={place._id}>
                 {renderItem(place.type, <IoAddCircleOutline className="text-gray-400"/>, "Add Another Place")}
               </React.Fragment>
           ))}
        </div>
      </div>
    </div>
  );
}

export default SavedPlacesScreen;