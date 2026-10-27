import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { 
  IoArrowBack, IoHome, IoBriefcase, IoSchool, 
  IoAddCircleOutline, IoLocationSharp, IoWarning, 
  IoTrash, IoPencil, IoCheckmarkCircle 
} from "react-icons/io5";
import * as turf from '@turf/turf';
import { GoogleMap, useJsApiLoader } from '@react-google-maps/api';
import CustomModal from './CustomModal';

const GOOGLE_LIBRARIES = ['places'];

function SavedPlacesScreen() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [savedPlaces, setSavedPlaces] = useState([]);
  
  const [addingType, setAddingType] = useState(null); 
  const [editingPlaceId, setEditingPlaceId] = useState(null);
  const [customLabel, setCustomLabel] = useState('');
  const [loading, setLoading] = useState(false);

  const [isMapMode, setIsMapMode] = useState(false);
  const [mapCenter, setMapCenter] = useState([120.3572, 16.0089]); 
  const [pinningAddress, setPinningAddress] = useState("Locating...");
  
  const [boundaryGeoJSON, setBoundaryGeoJSON] = useState(null);   
  const [maskGeoJSON, setMaskGeoJSON] = useState(null); 
  const [isInsideCalasiao, setIsInsideCalasiao] = useState(true);

  const [modalState, setModalState] = useState({
    isOpen: false, title: '', message: '', type: 'info', isConfirm: false, targetDeleteId: null
  });
  const closeModal = () => setModalState(prev => ({ ...prev, isOpen: false, targetDeleteId: null }));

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

    const applySavedPlacesBoundary = (rawGeometry) => {
      if (!rawGeometry) return;
      const boundaryFeature = {
        type: "Feature",
        geometry: rawGeometry,
        properties: { isBoundary: true }
      };
      setBoundaryGeoJSON(boundaryFeature);

      const localBox = turf.bboxPolygon([119.0, 15.0, 121.5, 17.0]);
      let maskFeature = turf.mask(boundaryFeature, localBox);
      maskFeature = turf.rewind(maskFeature, { reverse: true });
      maskFeature.properties = { isMask: true };
      
      setMaskGeoJSON(maskFeature);
    };

    const fetchBoundary = async () => {
      const cachedGeo = localStorage.getItem('calasiao_boundary_geojson');
      if (cachedGeo) {
        try { applySavedPlacesBoundary(JSON.parse(cachedGeo)); } catch (e) {}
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
          const rawGeometry = response.data[0].geojson;
          localStorage.setItem('calasiao_boundary_geojson', JSON.stringify(rawGeometry));
          applySavedPlacesBoundary(rawGeometry);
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
          const poiResult = res.data.results.find(r => r.types.includes("point_of_interest") || r.types.includes("establishment") || r.types.includes("premise"));
          const targetResult = poiResult || res.data.results[0];
          
          const addressParts = targetResult.formatted_address.split(',');
          const cleanAddress = addressParts.slice(0, 2).join(',').trim();
          
          setPinningAddress(cleanAddress);
          setCustomLabel(prev => (!prev || prev === "Pinned Location" ? cleanAddress : prev));
        } else {
          setPinningAddress("Pinned Location, Calasiao");
          setCustomLabel(prev => (!prev ? "Pinned Location, Calasiao" : prev));
        }
      } catch (e) { 
        setPinningAddress("Pinned Location, Calasiao"); 
      }
    };
    
    const timeout = setTimeout(fetchAddress, 600);
    return () => clearTimeout(timeout);
  }, [mapCenter, isMapMode, boundaryGeoJSON]);

  useEffect(() => {
    if (mapReady && mapRef.current && boundaryGeoJSON && maskGeoJSON) {
      try {
        mapRef.current.data.forEach(feature => mapRef.current.data.remove(feature));
        mapRef.current.data.addGeoJson(maskGeoJSON);
        mapRef.current.data.addGeoJson(boundaryGeoJSON);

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
      setCustomLabel('');
    }
  };

  const handleConfirmPin = async () => {
    if (!isInsideCalasiao || pinningAddress === "Updating location..." || pinningAddress === "Locating...") return;
    const finalName = (customLabel || pinningAddress || "").trim();

    if (finalName.length < 3) {
      return setModalState({
        isOpen: true,
        title: "Invalid Place Name",
        message: "Please enter a clear name or landmark label (at least 3 characters) for this pinned location.",
        type: "warning",
        isConfirm: false
      });
    }

    const isDuplicate = savedPlaces.some(
      p => p._id !== editingPlaceId && p.name.toLowerCase() === finalName.toLowerCase()
    );
    if (isDuplicate) {
      return setModalState({
        isOpen: true,
        title: "Duplicate Saved Place",
        message: `"${finalName}" is already in your Saved Places. Please choose a distinct name.`,
        type: "warning",
        isConfirm: false
      });
    }

    setLoading(true);
    try {
      const uid = user.id || user._id;
      let response;
      if (editingPlaceId) {
        response = await axios.put(`https://tricycheck-api.onrender.com/api/auth/${uid}/places/${editingPlaceId}`, {
          name: finalName, lat: mapCenter[1], lng: mapCenter[0]
        });
      } else {
        response = await axios.post(`https://tricycheck-api.onrender.com/api/auth/${uid}/places`, {
          type: addingType, name: finalName, lat: mapCenter[1], lng: mapCenter[0]
        });
      }

      updateLocalState(response.data.savedPlaces);
      const wasEdit = Boolean(editingPlaceId);
      setIsMapMode(false);
      setAddingType(null);
      setEditingPlaceId(null);
      setCustomLabel('');

      setModalState({
        isOpen: true,
        title: wasEdit ? "Pin Updated! 📌" : "Saved Place Confirmed! 📌",
        message: `"${finalName}" has been verified inside Calasiao and saved to your quick-access pins.`,
        type: "success",
        isConfirm: false
      });
    } catch (error) {
      setModalState({
        isOpen: true,
        title: "Save Failed",
        message: "Failed to save location. Please check your connection and try again.",
        type: "warning",
        isConfirm: false
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteClick = (place) => {
    setModalState({
      isOpen: true,
      title: "Remove Saved Pin?",
      message: `Are you sure you want to remove "${place.name}" from your Saved Places?`,
      type: "warning",
      isConfirm: true,
      targetDeleteId: place._id
    });
  };

  const executeDelete = async () => {
    const placeId = modalState.targetDeleteId;
    closeModal();
    if (!placeId) return;
    try {
      const uid = user.id || user._id;
      const response = await axios.delete(`https://tricycheck-api.onrender.com/api/auth/${uid}/places/${placeId}`);
      updateLocalState(response.data.savedPlaces);
      setTimeout(() => {
        setModalState({
          isOpen: true,
          title: "Pin Removed",
          message: "The location has been removed from your Saved Places.",
          type: "success",
          isConfirm: false
        });
      }, 250);
    } catch (error) { 
      setModalState({
        isOpen: true,
        title: "Delete Failed",
        message: "Failed to remove saved place. Please try again.",
        type: "warning",
        isConfirm: false
      });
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
        <div className="w-full bg-white p-4 rounded-2xl shadow-sm border-2 border-emerald-200 flex items-center justify-between hover:bg-emerald-50/40 transition-all group">
          <div className="flex items-center space-x-3.5 overflow-hidden pr-2">
            <div className="w-11 h-11 bg-emerald-50 rounded-xl flex items-center justify-center text-xl shrink-0 border border-emerald-200 shadow-inner">
              {icon}
            </div>
            <div className="truncate">
              <div className="flex items-center space-x-1.5 mb-0.5">
                <span className="bg-emerald-600 text-white text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-md">
                  {type?.startsWith('other') ? 'Pinned Place' : type}
                </span>
                <span className="text-[9px] font-mono font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                  ✔ Verified Pin
                </span>
              </div>
              <p className="font-black text-slate-900 text-sm leading-tight truncate">{place.name}</p>
            </div>
          </div>
          
          <div className="flex items-center space-x-1.5 shrink-0">
            <button
              type="button"
              onClick={async () => {
                let pLat = 16.0089;
                let pLng = 120.3572;
                let pAddr = "Current Location, Calasiao";
                try {
                  const { Geolocation } = await import('@capacitor/geolocation');
                  const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 5000 });
                  pLat = pos.coords.latitude;
                  pLng = pos.coords.longitude;
                } catch (e) {}
                navigate('/confirm', {
                  state: {
                    destination: place.name,
                    passengerCount: 1,
                    pickupLat: pLat,
                    pickupLng: pLng,
                    pickupAddress: pAddr,
                    dropoffLat: parseFloat(place.lat),
                    dropoffLng: parseFloat(place.lng)
                  }
                });
              }}
              className="px-3 py-2 bg-angkasBlue text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-sm hover:bg-emerald-500 active:scale-95 transition-all flex items-center space-x-1"
              title="Book Ride Immediately to This Saved Place"
            >
              <span>Book 🛺</span>
            </button>
            <button 
              onClick={() => { 
                setEditingPlaceId(place._id); 
                setCustomLabel(place.name);
                setMapCenter([place.lng, place.lat]); 
                setIsMapMode(true); 
              }} 
              className="p-2.5 text-slate-600 hover:text-angkasBlue bg-slate-100 hover:bg-emerald-50 rounded-xl transition-colors"
              title="Edit Pin"
            >
              <IoPencil />
            </button>
            <button 
              onClick={() => handleDeleteClick(place)} 
              className="p-2.5 text-red-500 hover:text-red-600 bg-red-50 hover:bg-red-100 rounded-xl transition-colors"
              title="Delete Pin"
            >
              <IoTrash />
            </button>
          </div>
        </div>
      );
    }

    return (
      <button 
        onClick={() => { setCustomLabel(''); setIsMapMode(true); setAddingType(type); }} 
        className="w-full bg-white p-4 rounded-2xl shadow-sm border border-slate-200 flex items-center space-x-4 hover:bg-emerald-50 hover:border-emerald-300 active:scale-[0.99] transition-all"
      >
        <div className="w-10 h-10 bg-slate-100 rounded-xl flex items-center justify-center text-lg">{icon}</div>
        <span className="font-black text-slate-700 text-sm">{defaultLabel}</span>
      </button>
    );
  };

  if (isMapMode) {
    return (
      <div className="h-[100dvh] pb-safe overflow-hidden w-full flex flex-col relative shadow-2xl bg-gray-100">
        <div className="absolute top-0 left-0 w-full pt-safe z-[1000] pointer-events-none">
          <button 
            onClick={() => { setIsMapMode(false); setAddingType(null); setEditingPlaceId(null); setCustomLabel(''); }} 
            className="ml-4 mt-2 pointer-events-auto bg-white p-3 rounded-full shadow-lg text-gray-800 hover:bg-gray-50"
          >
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
                clickableIcons: false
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
            <div className={`text-white text-[10px] font-black uppercase tracking-wider px-3.5 py-1 rounded-full mb-1 shadow-lg whitespace-nowrap transition-colors ${isInsideCalasiao ? 'bg-emerald-700 border border-emerald-300' : 'bg-red-600'}`}>
              {isInsideCalasiao ? "📍 Pin Saved Location Here" : "⚠️ Outside Calasiao Zone"}
            </div>
            <IoLocationSharp className={`text-5xl drop-shadow-xl transition-colors ${isInsideCalasiao ? 'text-angkasBlue animate-bounce' : 'text-red-500'}`} />
            <div className={`w-2.5 h-2.5 rounded-full opacity-60 absolute bottom-6 transition-colors ${isInsideCalasiao ? 'bg-emerald-900' : 'bg-red-900'}`}></div>
          </div>
        </div>
        
        <div className="bg-white p-6 pb-safe shadow-[0_-15px_40px_rgba(0,0,0,0.12)] z-10 rounded-t-[32px] -mt-6 relative shrink-0 space-y-4">
          <div className="w-12 h-1.5 bg-gray-200 rounded-full mx-auto"></div>
          <div className="flex justify-between items-center">
            <h2 className="text-xl font-black text-slate-900">{editingPlaceId ? "Update Pinned Place" : "Confirm Pinned Place"}</h2>
            <span className="text-[10px] font-mono font-bold text-slate-400">
              {Number(mapCenter[1]).toFixed(4)}, {Number(mapCenter[0]).toFixed(4)}
            </span>
          </div>
           
          {/* HIGHLIGHTED DETECTED ADDRESS BOX */}
          {isInsideCalasiao ? (
            <div className="bg-emerald-50 border-2 border-emerald-300 p-3.5 rounded-2xl flex items-center space-x-3 shadow-sm">
              <div className="w-9 h-9 bg-emerald-600 text-white rounded-xl flex items-center justify-center shrink-0">
                <IoCheckmarkCircle className="text-xl" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[9px] font-black uppercase tracking-widest text-emerald-700">Detected Calasiao Address</p>
                <p className="text-xs font-black text-emerald-950 truncate">{pinningAddress}</p>
              </div>
            </div>
          ) : (
            <div className="bg-red-50 border-2 border-red-200 p-3.5 rounded-2xl flex items-center space-x-3 animate-pulse">
              <IoWarning className="text-2xl text-red-500 shrink-0" />
              <div>
                <p className="text-xs font-black text-red-700">Out of Service Area</p>
                <p className="text-[10px] font-bold text-red-500">Please drag the pin inside the highlighted Calasiao border.</p>
              </div>
            </div>
          )}

          {/* CUSTOM LABEL INPUT WITH HIGHLIGHT */}
          {isInsideCalasiao && (
            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
                Custom Label / Landmark Name *
              </label>
              <input
                type="text"
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                placeholder="e.g. Home - Brgy. Nalsian (Blue Gate)"
                className="w-full p-3.5 bg-slate-50 border-2 border-slate-200 focus:border-angkasBlue focus:bg-white rounded-xl text-sm font-black text-slate-900 outline-none transition-all"
              />
            </div>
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
                <span>Saving Pin...</span>
              </span>
            ) : pinningAddress === "Updating location..." || pinningAddress === "Locating..." ? (
              <span className="flex items-center space-x-2">
                <div className="w-5 h-5 border-2 border-gray-500 border-t-transparent rounded-full animate-spin"></div>
                <span>Resolving Address...</span>
              </span>
            ) : (
              <span>Confirm & Save Pin</span>
            )}
          </button>
        </div>

        <CustomModal
          isOpen={modalState.isOpen}
          title={modalState.title}
          message={modalState.message}
          type={modalState.type}
          onConfirm={modalState.isConfirm ? executeDelete : closeModal}
          onCancel={modalState.isConfirm ? closeModal : null}
        />
      </div>
    );
  }

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-gray-50 flex flex-col shadow-2xl border-x border-gray-200">
      <div className="bg-angkasBlue p-4 pt-safe text-white flex items-center shadow-md shrink-0">
        <button onClick={() => navigate(-1)} className="p-2 mr-2 hover:bg-white/20 rounded-full transition-colors">
          <IoArrowBack className="text-xl" />
        </button>
        <div>
          <h1 className="text-lg font-black leading-tight">Saved Places</h1>
          <p className="text-[10px] font-bold text-emerald-100 uppercase tracking-widest">Quick 1-Tap Calasiao Pins</p>
        </div>
      </div>

      <div className="p-4 space-y-3 flex-1 overflow-y-auto pb-20">
        {renderItem('home', <IoHome className="text-emerald-500"/>, "Add Home")}
        {renderItem('work', <IoBriefcase className="text-orange-500"/>, "Add Work")}
        {renderItem('school', <IoSchool className="text-purple-500"/>, "Add School")}
        
        <div className="pt-4 space-y-3">
          <p className="text-xs font-black text-slate-400 uppercase tracking-widest ml-1">Custom Pinned Places</p>
          {renderItem(`other_${Date.now()}`, <IoAddCircleOutline className="text-angkasBlue text-2xl"/>, "+ Pin Another Calasiao Location")}
           
          {savedPlaces.filter(p => p?.type?.startsWith('other')).map(place => (
            <React.Fragment key={place._id}>
              {renderItem(place.type, <IoLocationSharp className="text-emerald-600"/>, "Pinned Location")}
            </React.Fragment>
          ))}
        </div>
      </div>

      <CustomModal
        isOpen={modalState.isOpen}
        title={modalState.title}
        message={modalState.message}
        type={modalState.type}
        onConfirm={modalState.isConfirm ? executeDelete : closeModal}
        onCancel={modalState.isConfirm ? closeModal : null}
      />
    </div>
  );
}

export default SavedPlacesScreen;