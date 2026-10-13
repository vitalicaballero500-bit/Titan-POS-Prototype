import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { IoArrowBack, IoSearch, IoShieldCheckmark, IoWarning, IoStar, IoPerson } from "react-icons/io5";
import localforage from 'localforage'; // === NEW FEATURE: INDEXED DB ENGINE ===

function VerifyTricycleScreen() {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  // === THE FIX: OFFLINE SMART CACHE INTERCEPTOR ===
  const handleVerify = async (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;

    setLoading(true);
    setResult(null);
    setError(null);

    // 1. Check if the phone is physically Offline
    if (!navigator.onLine) {
        try {
            // === THE FIX: High-Performance Vault Read (Synced with Dashboard Ghost Sync) ===
            const rawCache = localStorage.getItem('poso_global_cache');
            const globalCache = rawCache ? JSON.parse(rawCache) : [];
            const cacheTimestamp = parseInt(localStorage.getItem('poso_global_cache_timestamp') || '0', 10);
            
            // === THE FIX: Check if cache is older than 24 hours (86,400,000 ms) ===
            const isStale = (Date.now() - cacheTimestamp) > 86400000;

            // === THE FIX: Find ALL authorized drivers for this metal ===
            const foundDrivers = globalCache.filter(d => 
                String(d.bodyNo).toLowerCase() === searchQuery.toLowerCase() || 
                (d.plateNo && String(d.plateNo).toLowerCase() === searchQuery.toLowerCase())
            );

            setLoading(false);
            if (foundDrivers.length > 0) {
                // Tag all found drivers with the offline cache status
                const taggedDrivers = foundDrivers.map(d => ({ ...d, isOfflineResult: true, isStale: isStale }));
                setResult(taggedDrivers);
            } else {
                setError("You are Offline. This Body No. is not in your downloaded safety vault. Do not ride.");
            }
        } catch (err) {
            setLoading(false);
            setError("Offline Verification Failed.");
        }
        return;
    }

    // 2. If Online, fetch from the cloud server
    try {
      const response = await axios.get(`https://tricycheck-api.onrender.com/api/auth/verify-driver?query=${searchQuery}`);
      
      // === THE FIX: Support both Single (Old API) and Array (New Multi-Face API) ===
      const fetchedDrivers = Array.isArray(response.data.drivers) ? response.data.drivers : [response.data.driver];
      setResult(fetchedDrivers);
      
      // 3. Silently cache ALL returned drivers into the personal vault
      const rawPersonal = localStorage.getItem('poso_personal_cache');
      let personalCache = rawPersonal ? JSON.parse(rawPersonal) : [];
      
      fetchedDrivers.forEach(newDriver => {
          if (!newDriver) return;
          // Use ID instead of BodyNo to prevent overwriting the Operator with the Boundary
          const exists = personalCache.some(d => d._id === newDriver._id || d.id === newDriver.id);
          if (!exists) personalCache.push(newDriver);
      });
      localStorage.setItem('poso_personal_cache', JSON.stringify(personalCache));
    } catch (err) {
      setError(err.response?.data?.error || "Driver not found or connection error.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-gray-50 flex flex-col shadow-2xl border-x border-gray-200">
      
      {/* HEADER: Upgraded with Dark Mode to reveal white Android OS icons */}
      <div className="bg-slate-900 px-4 pb-4 pt-10 flex items-center shadow-md shrink-0 z-10 relative">
        <button onClick={() => navigate(-1)} className="p-2 mr-2 hover:bg-slate-800 rounded-full transition-colors text-white">
          <IoArrowBack className="text-xl" />
        </button>
        <h1 className="text-lg font-black text-white tracking-wide">Verify POSO Driver</h1>
      </div>

      {/* CONTENT */}
      <div className="flex-1 overflow-y-auto p-6 flex flex-col">
        
        {/* Intro Graphic */}
        <div className="flex flex-col items-center justify-center py-6 text-center">
            <div className="w-20 h-20 bg-emerald-50 rounded-full flex items-center justify-center mb-4 border-4 border-white shadow-sm">
                <IoShieldCheckmark className="text-4xl text-angkasBlue" />
            </div>
            <h2 className="text-xl font-black text-gray-900 mb-2">Street-Hail Safety Check</h2>
            <p className="text-sm text-gray-500 font-medium px-4">
               Before getting into a tricycle on the street, enter their Body Number or Plate Number to ensure they are a registered POSO driver.
            </p>
        </div>

        {/* Search Box */}
        <form onSubmit={handleVerify} className="mb-8">
            <div className="bg-white p-2 rounded-2xl shadow-md border border-gray-100 flex items-center focus-within:ring-2 focus-within:ring-angkasBlue/20 transition-all">
                <div className="pl-4 text-gray-400">
                    <IoSearch className="text-xl" />
                </div>
                <input 
                    type="text" 
                    placeholder="Enter Body No. or Plate..." 
                    className="flex-1 bg-transparent border-none outline-none p-3 font-bold text-gray-800 placeholder-gray-400"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                />
                <button 
                    type="submit" 
                    disabled={loading || !searchQuery.trim()}
                    className={`px-6 py-3 rounded-xl font-bold text-white transition-all ${loading || !searchQuery.trim() ? 'bg-gray-300' : 'bg-angkasBlue shadow-lg shadow-blue-500/30 hover:bg-emerald-500 active:scale-95'}`}
                >
                    {loading ? "Checking..." : "Verify"}
                </button>
            </div>
        </form>

        {/* === RESULTS UI === */}
        
        {/* ERROR / NOT FOUND */}
        {error && (
            <div className="bg-red-50 border-2 border-red-100 rounded-2xl p-6 text-center animate-slide-up shadow-inner">
                <IoWarning className="text-5xl text-red-500 mx-auto mb-3 animate-pulse" />
                <h3 className="text-red-700 font-black text-lg mb-1">Unverified Tricycle</h3>
                <p className="text-red-600/80 text-sm font-medium">{error}</p>
                <div className="mt-4 inline-block bg-white text-red-600 text-xs font-bold px-3 py-1.5 rounded-full border border-red-100 shadow-sm">
                    For your safety, do not ride.
                </div>
            </div>
        )}

        {/* === THE FIX: MULTI-FACE VERIFICATION UPGRADE === */}
        {result && result.length > 0 && (
            <div className="space-y-6 animate-slide-up pb-8">
                
                {/* The Shared Tricycle Banner */}
                {result.length > 1 && (
                    <div className="bg-angkasBlue text-white p-4 rounded-2xl text-center shadow-lg border border-blue-400 flex items-center justify-center space-x-2">
                        <IoShieldCheckmark className="text-2xl" />
                        <span className="font-black text-sm uppercase tracking-wide">Tricycle authorized for {result.length} Drivers</span>
                    </div>
                )}
                
                {/* Generate a card for every authorized driver */}
                {result.map((driver, index) => (
                    <div key={driver._id || index} className="bg-white border-2 border-green-400 rounded-2xl p-6 text-center shadow-[0_10px_40px_rgba(34,197,94,0.15)] relative overflow-hidden">
                        
                        {/* Stale Cache Warning Banner */}
                        {driver.isOfflineResult && driver.isStale && (
                            <div className="absolute top-8 left-1/2 -translate-x-1/2 w-[90%] bg-yellow-100 border border-yellow-300 text-yellow-800 text-[10px] font-bold px-3 py-2 rounded-lg z-[100] shadow-sm flex items-center justify-center leading-tight">
                                <IoWarning className="text-lg text-yellow-600 mr-1 shrink-0" />
                                Data over 24 hrs old. Connect to Wi-Fi to sync.
                            </div>
                        )}
                        
                        {/* Watermark Background */}
                        <div className="absolute inset-0 flex items-center justify-center opacity-[0.03] pointer-events-none">
                            <IoShieldCheckmark className="text-[150px] text-green-900" />
                        </div>

                        {/* Offline / Online Badges */}
                        {driver.isOfflineResult ? (
                            <div className="absolute top-0 left-0 bg-orange-500 text-white text-[10px] font-black uppercase tracking-widest px-4 py-1.5 rounded-br-xl shadow-sm z-10 flex items-center">
                                <IoWarning className="mr-1" /> Offline Cache
                            </div>
                        ) : (
                            <div className="absolute top-0 left-0 bg-green-500 text-white text-[10px] font-black uppercase tracking-widest px-4 py-1.5 rounded-br-xl shadow-sm z-10 flex items-center">
                                <IoShieldCheckmark className="mr-1" /> POSO Verified
                            </div>
                        )}
                        <div className="absolute top-0 right-0 bg-emerald-50 text-angkasBlue text-[10px] font-black uppercase tracking-widest px-4 py-1.5 rounded-bl-xl shadow-sm z-10 border-b border-l border-emerald-100">
                            {driver.status || driver.driverStatus || "Active"}
                        </div>

                        {/* Smart Profile Picture */}
                        <div className="relative mt-4 mb-4 z-10">
                            <div className="w-20 h-20 bg-green-50 rounded-full flex items-center justify-center text-green-500 text-4xl mx-auto border-4 border-white shadow-md overflow-hidden">
                                {driver.profilePic ? (
                                    <img src={driver.profilePic} alt="Driver" className="w-full h-full object-cover" />
                                ) : (
                                    <IoPerson />
                                )}
                            </div>
                        </div>

                        <h3 className="text-gray-900 font-black text-2xl leading-tight mb-1 relative z-10">
                            {driver.firstName} {driver.lastNameInitial ? `${driver.lastNameInitial}.` : driver.lastName}
                        </h3>
                        
                        <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3 relative z-10">
                            {driver.homeToda || "Calasiao"}
                        </p>

                        <div className="flex items-center justify-center space-x-1 text-yellow-400 mb-5 relative z-10">
                            <IoStar /><IoStar /><IoStar /><IoStar /><IoStar className="text-yellow-400/50" />
                            <span className="text-gray-600 font-bold text-sm ml-1">{driver.rating || '5.0'} Rating</span>
                        </div>

                        <div className="grid grid-cols-2 gap-3 mt-4 relative z-10">
                            <div className="bg-green-50/50 p-4 rounded-xl border border-green-100">
                                <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider mb-1">Body No.</p>
                                <p className="font-black text-angkasBlue text-2xl leading-none">{driver.bodyNo}</p>
                            </div>
                            <div className="bg-green-50/50 p-4 rounded-xl border border-green-100">
                                <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider mb-1">Plate No.</p>
                                <p className="font-mono font-bold text-gray-700 text-sm mt-1">{driver.plateNo || driver.plate || "N/A"}</p>
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        )}

      </div>
    </div>
  );
}

export default VerifyTricycleScreen;