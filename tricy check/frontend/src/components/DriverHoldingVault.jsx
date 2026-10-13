import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { IoLockClosed, IoWarning, IoTime, IoCheckmarkCircle, IoArrowForward, IoLogOut } from 'react-icons/io5';
import { socket } from '../socket';

function DriverHoldingVault() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);

  useEffect(() => {
    const storedUser = localStorage.getItem('user');
    if (storedUser) {
      setUser(JSON.parse(storedUser));
    } else {
      navigate('/login');
    }
  }, [navigate]);

  useEffect(() => {
    if (!user) return;

    // === THE FIX: INSTANT APPROVAL HEARTBEAT ===
    // If POSO clicks 'Approve' on the web panel, the app physically unlocks right in front of the driver.
    socket.on('account_activated', (data) => {
        if (data.userId === (user.id || user._id)) {
            // Force them to log in again to catch the new JWT and Temporary Password
            localStorage.clear();
            alert("✅ POSO Clearance Approved! Please log in with your temporary password sent to your email.");
            navigate('/login');
        }
    });

    return () => {
        socket.off('account_activated');
    };
  }, [user, navigate]);

  const handleLogout = () => {
    localStorage.clear();
    navigate('/login');
  };

  const handleFixApplication = () => {
    // Routes them back to the wizard, carrying their intent so the app knows to fetch their old data
    navigate('/driver-onboard', { state: { phone: user.phone, isResubmission: true } });
  };

  if (!user) return null;

  const isRejected = user.driverStatus === 'Rejected';

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-slate-900 flex flex-col relative text-white animate-fade-in">
      
      {/* Background Graphic */}
      <div className="absolute inset-0 z-0 flex items-center justify-center opacity-5 pointer-events-none">
          <IoLockClosed className="text-[300px]" />
      </div>

      <div className="flex-1 flex flex-col items-center justify-center px-8 relative z-10">
          
          <div className="relative mb-8">
              {isRejected ? (
                 <div className="w-32 h-32 bg-red-500/20 rounded-full flex items-center justify-center border-4 border-red-500 shadow-[0_0_40px_rgba(239,68,68,0.4)] animate-pulse">
                     <IoWarning className="text-6xl text-red-500" />
                 </div>
              ) : (
                 <div className="w-32 h-32 bg-angkasBlue/20 rounded-full flex items-center justify-center border-4 border-angkasBlue shadow-[0_0_40px_rgba(0,177,79,0.4)]">
                     <IoTime className="text-6xl text-angkasBlue animate-pulse" />
                 </div>
              )}
          </div>

          <h1 className="text-3xl font-black text-center mb-2">
              {isRejected ? "Application Returned" : "Secure Vault Locked"}
          </h1>
          
          <p className="text-slate-400 text-center font-medium mb-8">
              {isRejected 
                ? "POSO requires corrections before your clearance can be granted." 
                : "Your encrypted documents have been transmitted. POSO is currently auditing your application."}
          </p>

          {isRejected ? (
              <div className="w-full bg-red-500/10 border border-red-500/50 rounded-2xl p-5 mb-8 animate-shake">
                 <p className="text-[10px] font-black text-red-400 uppercase tracking-widest mb-2 flex items-center">
                    <IoWarning className="mr-2 text-lg" /> Reason for Rejection
                 </p>
                 <p className="font-bold text-red-100 text-sm leading-relaxed italic">
                    "{user.rejectionReason || "Please review your documents and resubmit."}"
                 </p>
              </div>
          ) : (
              <div className="w-full bg-slate-800 border border-slate-700 rounded-2xl p-5 mb-8">
                 <div className="flex items-center space-x-3 mb-4 opacity-50">
                    <IoCheckmarkCircle className="text-emerald-500 text-xl" />
                    <span className="font-bold text-sm">Application Submitted</span>
                 </div>
                 <div className="flex items-center space-x-3 mb-4">
                    <div className="w-5 h-5 border-2 border-angkasBlue border-t-transparent rounded-full animate-spin"></div>
                    <span className="font-bold text-sm text-angkasBlue">POSO Document Audit</span>
                 </div>
                 <div className="flex items-center space-x-3 opacity-30">
                    <IoLockClosed className="text-slate-400 text-xl" />
                    <span className="font-bold text-sm">Clearance & Activation</span>
                 </div>
              </div>
          )}

          {isRejected && (
              <button 
                onClick={handleFixApplication}
                className="w-full bg-red-500 text-white font-black py-4 rounded-2xl shadow-[0_10px_30px_rgba(239,68,68,0.3)] hover:bg-red-600 active:scale-95 transition-all flex items-center justify-center space-x-2 mb-4"
              >
                 <span>Fix & Resubmit Application</span>
                 <IoArrowForward className="text-xl" />
              </button>
          )}

          <button 
             onClick={handleLogout}
             className="w-full bg-slate-800 text-slate-300 font-bold py-4 rounded-2xl hover:bg-slate-700 active:scale-95 transition-all flex items-center justify-center space-x-2"
          >
             <IoLogOut className="text-xl" />
             <span>Sign Out</span>
          </button>
      </div>

      <div className="pb-safe pt-4 text-center shrink-0">
          <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">
             Regulated by Calasiao LGU
          </p>
      </div>
    </div>
  );
}

export default DriverHoldingVault;