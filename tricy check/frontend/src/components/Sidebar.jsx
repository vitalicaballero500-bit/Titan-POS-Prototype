import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { IoClose, IoPerson, IoTime, IoHeart, IoCard, IoHelpBuoy, IoLogOut, IoShieldCheckmark, IoLockClosed } from "react-icons/io5";

function Sidebar({ onClose }) {
  const navigate = useNavigate();
  const [user, setUser] = useState({ firstName: 'User', lastName: '' });

  useEffect(() => {
    const storedUser = localStorage.getItem("user");
    if (storedUser) {
      setUser(JSON.parse(storedUser));
    }
  }, []);

  const handleNavigation = (path) => {
    navigate(path);
    if (onClose) onClose(); 
  };

  // === THE FIX: Selective Purge (Preserves Offline Vault & Memory Flags) ===
  const handleLogout = () => {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      localStorage.removeItem('currentBookingId');
      handleNavigation('/login');
  };

  return (
    <div className="absolute inset-0 z-[500] flex">
      
      {/* === INJECTED COMPONENT-LEVEL ANIMATIONS === */}
      <style>{`
        @keyframes glassFade {
          from { opacity: 0; backdrop-filter: blur(0px); }
          to { opacity: 1; backdrop-filter: blur(6px); }
        }
        @keyframes sidebarPush {
          from { transform: translateX(-100%); }
          to { transform: translateX(0); }
        }
        @keyframes itemCascade {
          from { opacity: 0; transform: translateX(-20px); }
          to { opacity: 1; transform: translateX(0); }
        }
        .animate-glass { animation: glassFade 0.4s ease-out forwards; }
        .animate-sidebar-push { animation: sidebarPush 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
        .cascade-item { opacity: 0; animation: itemCascade 0.5s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
      `}</style>

      {/* 1. THE GLASSMORPHISM BACKDROP */}
      <div 
        className="absolute inset-0 bg-slate-900/40 animate-glass" 
        onClick={onClose}
      ></div>
      
      {/* 2. THE 3D FLOATING SIDEBAR */}
      <div className="relative w-[80%] max-w-xs h-full bg-slate-50 shadow-[20px_0_50px_rgba(0,0,0,0.25)] flex flex-col animate-sidebar-push rounded-r-3xl overflow-hidden">
        
        {/* Header: Dynamic User Profile */}
        <div className="bg-angkasBlue p-6 pt-safe pb-8 text-white relative overflow-hidden shrink-0 shadow-sm">
           <div className="absolute -right-10 -top-10 w-40 h-40 bg-white/10 rounded-full blur-2xl"></div>
           <div className="absolute -left-10 -bottom-10 w-32 h-32 bg-emerald-400/30 rounded-full blur-xl"></div>
           
           <button onClick={onClose} className="absolute top-safe-4 right-4 p-2 bg-white/10 hover:bg-white/20 active:scale-90 rounded-full text-white transition-all z-20">
             <IoClose className="text-xl" />
           </button>

           <div className="flex items-center space-x-4 z-10 relative cursor-pointer group mt-4" onClick={() => handleNavigation('/profile')}>
              <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center text-angkasBlue text-3xl border-[3px] border-emerald-200 shadow-lg group-active:scale-95 transition-transform overflow-hidden">
                 {user.profilePic ? (
                     <img src={user.profilePic} alt="Profile" className="w-full h-full object-cover" />
                 ) : (
                     <IoPerson />
                 )}
              </div>
              <div className="flex-1 min-w-0">
                 <h2 className="font-black text-xl leading-tight truncate">{user.firstName} {user.lastName}</h2>
                 <p className="text-xs text-emerald-100 font-bold flex items-center mt-1 uppercase tracking-wider group-hover:text-white transition-colors">
                    View Profile &rarr;
                 </p>
              </div>
           </div>
        </div>

        {/* 3. THE CASCADING MENU ITEMS */}
        <div className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
          <MenuBtn 
            icon={<IoShieldCheckmark className="text-green-500" />} 
            label="Verify Tricycle" 
            badge="NEW" 
            delay="0.05s"
            onClick={() => handleNavigation('/verify')} 
          />
          <MenuBtn icon={<IoTime />} label="Trip History" delay="0.1s" onClick={() => handleNavigation('/history')} />
          <MenuBtn icon={<IoHeart />} label="Saved Places" delay="0.15s" onClick={() => handleNavigation('/saved-places')} />
          
          <div className="my-2 border-t border-slate-200/60 mx-4"></div>
          
          {/* === THE FIX: Purged Payment Methods, Adjusted Cascade Delay === */}
          <MenuBtn icon={<IoHelpBuoy />} label="Support Center" delay="0.2s" onClick={() => handleNavigation('/support')} />
        </div>

        {/* Footer */}
        <div className="p-4 bg-white border-t border-slate-200 shrink-0 pb-safe">
          <button onClick={handleLogout} className="flex items-center justify-center space-x-3 text-red-500 font-black px-4 py-4 hover:bg-red-50 active:scale-95 rounded-2xl w-full transition-all border border-transparent hover:border-red-100">
            <IoLogOut className="text-2xl" />
            <span>Sign Out</span>
          </button>
          <p className="text-center text-[10px] font-bold text-slate-400 mt-3 uppercase tracking-widest">Version 4.17.0</p>
        </div>

      </div>
    </div>
  );
}

// === THE FIX: Injecting the 'delay' prop into the cascade animation ===
const MenuBtn = ({ icon, label, badge, onClick, isLocked, delay }) => (
  <button 
    onClick={isLocked ? undefined : onClick} 
    disabled={isLocked}
    style={{ animationDelay: delay }}
    className={`w-full flex items-center justify-between px-4 py-4 rounded-2xl transition-all cascade-item ${
      isLocked 
        ? 'text-slate-400 cursor-not-allowed opacity-70 bg-slate-100/50' 
        : 'text-slate-700 hover:bg-emerald-50 hover:text-angkasBlue active:scale-[0.98]'
    }`}
  >
    <div className="flex items-center space-x-4">
      <span className={`text-2xl transition-colors ${isLocked ? 'text-slate-300' : 'text-slate-400'}`}>{icon}</span>
      <span className="font-black text-sm tracking-wide">{label}</span>
    </div>
    
    {isLocked ? (
      <span className="bg-slate-200 text-slate-500 text-[9px] font-black px-2 py-1 rounded flex items-center space-x-1 uppercase tracking-wider shadow-sm">
        <IoLockClosed className="text-[10px]" />
        <span>Soon</span>
      </span>
    ) : badge ? (
      <span className="bg-green-100 text-green-700 text-[10px] font-black px-2 py-1 rounded shadow-sm">{badge}</span>
    ) : null}
  </button>
);

export default Sidebar;