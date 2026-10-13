import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import CustomModal from './CustomModal'; 
import { IoPhonePortrait, IoLockClosed, IoEye, IoEyeOff } from 'react-icons/io5';

function LoginScreen() {
  const navigate = useNavigate();
  
  const [modalConfig, setModalConfig] = useState({ isOpen: false, type: 'info', title: '', message: '' });
  const closeModal = () => setModalConfig({ ...modalConfig, isOpen: false });
  const showModal = (type, title, message) => setModalConfig({ isOpen: true, type, title, message });

  const [formData, setFormData] = useState({ phone: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const response = await axios.post('https://tricycheck-api.onrender.com/api/auth/login', formData);
      localStorage.setItem('token', response.data.token);
      localStorage.setItem('user', JSON.stringify(response.data.user));

      // === THE FIX: THE VAULT JAILBREAK PATCH ===
      if (response.data.user.role === 'driver') {
          if (response.data.user.driverStatus === 'Pending' || response.data.user.driverStatus === 'Rejected') {
              navigate('/driver-vault');
          } else {
              navigate('/driver');
          }
      } else {
          navigate('/dashboard');
      }
    } catch (error) {
      showModal('error', 'Login Failed', error.response?.data?.error || 'Connection error. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-slate-50 flex flex-col shadow-2xl relative overflow-hidden">
      
      {/* === THE FIX: shrink-0 with pb-16 gives the header enough room without breaking the screen math === */}
      {/* HEADER HERO AREA */}
      <div className="shrink-0 pb-16 pt-safe px-8 bg-angkasBlue flex flex-col justify-end relative overflow-hidden">
        <div className="absolute top-0 left-0 w-full h-full opacity-10 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')]"></div>
        <div className="absolute -bottom-20 -right-20 w-64 h-64 bg-white opacity-10 rounded-full blur-3xl"></div>
        
        <div className="relative z-10 animate-slide-right">
            <h1 className="text-[40px] font-black text-white leading-tight mb-1">Welcome<br/>Back.</h1>
            <p className="text-emerald-100 font-medium text-sm tracking-wide">Sign in to book a verified Tricycle.</p>
        </div>
      </div>

      {/* === THE FIX: flex-1 ensures the white box takes the remaining space, py-4 fattens the button === */}
      {/* BOTTOM SHEET LOGIN FORM */}
      <div className="flex-1 bg-white rounded-t-[32px] -mt-6 relative z-20 px-8 pt-8 pb-6 flex flex-col shadow-[0_-10px_40px_rgba(0,0,0,0.1)] animate-slide-up">
        
        <form onSubmit={handleLogin} className="space-y-5 mb-auto">
          
          {/* Mobile Number Input */}
          <div className="relative group">
             <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400 group-focus-within:text-angkasBlue transition-colors">
                <IoPhonePortrait className="text-xl" />
             </div>
             <input 
                type="tel" 
                placeholder="Mobile Number" 
                className="w-full pl-12 pr-4 py-4 bg-slate-50 rounded-2xl border border-slate-200 focus:bg-white focus:border-angkasBlue focus:ring-4 focus:ring-emerald-50 outline-none font-bold text-slate-800 tracking-wider transition-all shadow-sm" 
                required 
                onChange={(e) => setFormData({...formData, phone: e.target.value})} 
             />
          </div>

          {/* Password Input */}
          <div className="space-y-3">
              <div className="relative group">
                 <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400 group-focus-within:text-angkasBlue transition-colors">
                    <IoLockClosed className="text-xl" />
                 </div>
                 <input 
                    type={showPassword ? "text" : "password"} 
                    placeholder="Password" 
                    className="w-full pl-12 pr-12 py-4 bg-slate-50 rounded-2xl border border-slate-200 focus:bg-white focus:border-angkasBlue focus:ring-4 focus:ring-emerald-50 outline-none font-bold text-slate-800 tracking-wider transition-all shadow-sm" 
                    required 
                    onChange={(e) => setFormData({...formData, password: e.target.value})} 
                 />
                 <button 
                    type="button" 
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-4 flex items-center text-slate-400 hover:text-slate-600 transition-colors"
                 >
                    {showPassword ? <IoEyeOff className="text-xl" /> : <IoEye className="text-xl" />}
                 </button>
              </div>

              <div className="flex justify-end">
                 <button type="button" onClick={() => navigate('/forgot-password')} className="text-xs font-bold text-angkasBlue hover:text-emerald-600 transition-colors">
                    Forgot Password?
                 </button>
              </div>
          </div>

          {/* THE FIXED FAT BUTTON (py-4) */}
          <button disabled={loading} className="w-full bg-angkasBlue text-white text-lg font-black py-4 rounded-2xl shadow-[0_8px_25px_rgba(0,177,79,0.25)] hover:bg-emerald-500 active:scale-[0.98] transition-all disabled:bg-slate-300 disabled:shadow-none mt-6 flex justify-center items-center">
            {loading ? (
                <span className="flex items-center space-x-2">
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    <span>Verifying...</span>
                </span>
            ) : "Log In"}
          </button>
        </form>

        {/* === THE FIX: THE FOOTER FORK (Local Storage Intent) === */}
        <div className="mt-8 text-center pb-safe pt-6 border-t border-slate-100 shrink-0">
          <p className="text-slate-500 text-sm mb-3 font-medium">Don't have an account?</p>
          <div className="flex flex-col space-y-3">
              <button type="button" onClick={() => { localStorage.setItem('onboardingIntent', 'passenger'); navigate('/terms'); }} className="bg-emerald-50 text-angkasBlue font-black text-sm px-6 py-3 rounded-xl hover:bg-emerald-100 active:scale-95 transition-all w-full">
                Register as Commuter
              </button>
              <button type="button" onClick={() => { localStorage.setItem('onboardingIntent', 'driver'); navigate('/terms'); }} className="bg-slate-50 text-slate-600 border border-slate-200 font-black text-sm px-6 py-3 rounded-xl hover:bg-slate-100 active:scale-95 transition-all w-full">
                Apply as POSO Driver
              </button>
          </div>
        </div>
      </div>

      <CustomModal isOpen={modalConfig.isOpen} type={modalConfig.type} title={modalConfig.title} message={modalConfig.message} onConfirm={closeModal} onCancel={closeModal} />
    </div>
  );
}

export default LoginScreen;