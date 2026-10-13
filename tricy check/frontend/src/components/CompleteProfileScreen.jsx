import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import axios from 'axios';
import { IoPerson, IoMail, IoLockClosed, IoEye, IoEyeOff } from "react-icons/io5";

function CompleteProfileScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const phone = location.state?.phone; 

  const [formData, setFormData] = useState({ firstName: '', lastName: '', email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [showPwd, setShowPwd] = useState(false); // === THE FIX: PASSWORD EYE TOGGLE STATE ===
  const [error, setError] = useState('');

  // Kick out if they didn't pass OTP
  useEffect(() => {
    if (!phone) navigate('/mobile-number');
  }, [phone, navigate]);

  const handleRegister = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    // === THE FIX: HARD JAVASCRIPT EMAIL LOCK ===
    if (!formData.email || !formData.email.trim()) {
        setLoading(false);
        return setError("Official Email is strictly required to generate your account.");
    }

    try {
      // Create the account using the pre-verified phone number
      await axios.post('https://tricycheck-api.onrender.com/api/auth/register', {
        ...formData,
        phone: phone,
        role: 'passenger'
      });

      // Show success and drop them at the login screen!
      alert("Registration Successful! Please login.");
      navigate('/login');
    } catch (err) {
      const errorMsg = err.response?.data?.error || "Registration failed. Please try again.";
      // === THE FIX: INTERCEPT MONGODB RAW ERRORS ===
      if (errorMsg.includes("validation failed") || errorMsg.includes("required")) {
          setError("Please ensure your First Name, Last Name, and Email are filled out correctly.");
      } else {
          setError(errorMsg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-gray-50 flex flex-col shadow-2xl border-x border-gray-200">
      
      {/* Header */}
      <div className="bg-angkasBlue p-6 pt-12 pb-8 text-white rounded-b-3xl shadow-md shrink-0">
        <h1 className="text-3xl font-extrabold mb-1">Almost done!</h1>
        <p className="text-emerald-100 text-sm">Let's set up your TricyCheck account.</p>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        
        {/* Verified Phone Badge */}
        <div className="bg-green-100 text-green-800 p-4 rounded-xl flex items-center justify-between border border-green-200">
           <div>
               <p className="text-[10px] font-bold uppercase tracking-widest text-green-600">Verified Number</p>
               <p className="font-mono font-bold text-lg">{phone}</p>
           </div>
           <span className="bg-green-500 text-white text-xs font-bold px-2 py-1 rounded-full">✓ Verified</span>
        </div>

        {error && <div className="bg-red-50 text-red-600 p-3 rounded-lg text-sm font-bold border border-red-100">{error}</div>}

        <form onSubmit={handleRegister} className="space-y-4">
          
          <div className="grid grid-cols-2 gap-4">
            <div className="relative">
              <IoPerson className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
              <input required type="text" placeholder="First Name" value={formData.firstName} onChange={(e) => setFormData({...formData, firstName: e.target.value})} className="w-full pl-11 pr-4 py-3.5 bg-white border border-gray-200 rounded-xl focus:border-angkasBlue outline-none shadow-sm" />
            </div>
            <div className="relative">
              <input required type="text" placeholder="Last Name" value={formData.lastName} onChange={(e) => setFormData({...formData, lastName: e.target.value})} className="w-full px-4 py-3.5 bg-white border border-gray-200 rounded-xl focus:border-angkasBlue outline-none shadow-sm" />
            </div>
          </div>

          <div className="relative">
            <IoMail className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
            <input required type="email" placeholder="Email Address (Required)" value={formData.email} onChange={(e) => setFormData({...formData, email: e.target.value})} className="w-full pl-11 pr-4 py-3.5 bg-white border border-gray-200 rounded-xl focus:border-angkasBlue outline-none shadow-sm" />
          </div>

          {/* === THE FIX: F1 PASSWORD EYE TOGGLE === */}
          <div className="relative">
            <IoLockClosed className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
            <input required type={showPwd ? "text" : "password"} placeholder="Create Password" value={formData.password} onChange={(e) => setFormData({...formData, password: e.target.value})} className="w-full pl-11 pr-12 py-3.5 bg-white border border-gray-200 rounded-xl focus:border-angkasBlue outline-none shadow-sm" />
            <button type="button" onClick={() => setShowPwd(!showPwd)} className="absolute right-4 top-1/2 -translate-y-1/2 text-xl text-gray-400 hover:text-angkasBlue transition-colors">
                {showPwd ? <IoEyeOff /> : <IoEye />}
            </button>
          </div>

          </form>
      </div>

      {/* === THE FIX: Button moved OUTSIDE the scrollable area to lock to the viewport bottom === */}
      <div className="p-6 pt-2 bg-white border-t border-gray-100 shrink-0 pb-safe">
          <button onClick={handleRegister} disabled={loading} className="w-full bg-angkasBlue text-white font-black py-4 rounded-2xl shadow-[0_8px_25px_rgba(0,177,79,0.3)] hover:bg-emerald-500 active:scale-[0.98] transition-all disabled:bg-gray-400 flex items-center justify-center">
            {loading ? (
               <span className="flex items-center space-x-2">
                   <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                   <span>Creating Account...</span>
               </span>
            ) : "Complete Registration"}
          </button>
      </div>
    </div>
  );
}

export default CompleteProfileScreen;