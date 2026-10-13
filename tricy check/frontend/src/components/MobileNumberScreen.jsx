import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { IoArrowBack } from 'react-icons/io5';
import CustomModal from './CustomModal'; // === THE FIX: UI INJECTION ===

function MobileNumberScreen() {
  const navigate = useNavigate();
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // === THE FIX: MODAL STATE ===
  const [modalConfig, setModalConfig] = useState({ isOpen: false, type: 'info', title: '', message: '', onConfirm: null });
  const closeModal = () => setModalConfig({ ...modalConfig, isOpen: false });
  const showModal = (type, title, message, onConfirm = closeModal) => setModalConfig({ isOpen: true, type, title, message, onConfirm });

  // === THE FIX: DYNAMIC PHILIPPINE PHONE FORMATTER ===
  const formatPhPhone = (rawPhone) => {
      let cleaned = rawPhone.replace(/\D/g, ''); 
      
      // 1. If the user types "9" (because +63 is already on the screen) -> Convert to 09...
      if (cleaned.startsWith('9')) cleaned = '0' + cleaned;
      
      // 2. If the user copy-pastes a full "639..." number -> Convert to 09...
      if (cleaned.startsWith('639')) cleaned = '0' + cleaned.substring(2);
      
      return cleaned;
  };

  const handleRequestOTP = async () => {
    const formattedPhone = formatPhPhone(phone);

    // Strict 11-Digit Validation
    if (!/^09\d{9}$/.test(formattedPhone)) {
      setError("Please enter a valid 11-digit mobile number starting with 09.");
      return;
    }

    setPhone(formattedPhone); // Update UI
    setLoading(true);
    setError('');

    try {
      const response = await axios.post('https://tricycheck-api.onrender.com/api/auth/request-otp', { phone: formattedPhone });
      
      // === THE FIX: CATCH THE CAPSTONE MOCK OTP ===
      if (response.data.mockOtp) {
          showModal('success', 'Academic UAT Notification', `Your Mock OTP is: ${response.data.mockOtp}`, () => {
              closeModal();
              navigate('/otp', { state: { phone: formattedPhone, referenceId: response.data.referenceId } });
          });
      } else {
          // Normal behavior (if you ever turn UniSMS back on)
          navigate('/otp', { state: { phone: formattedPhone, referenceId: response.data.referenceId } });
      }
      // ============================================
      
    } catch (err) {
      setError(err.response?.data?.error || "Failed to send OTP. Please check your connection.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-slate-50 flex flex-col px-6 pt-safe pb-safe shadow-2xl relative">
      
      <button onClick={() => navigate(-1)} className="self-start mb-8 p-2 bg-white rounded-full shadow-sm border border-slate-100 text-slate-700 hover:bg-slate-100 active:scale-90 transition-all animate-fade-in z-10 relative">
        <IoArrowBack className="text-xl" />
      </button>

      <div className="flex-1 flex flex-col pt-4">
        <div className="animate-slide-up" style={{ animationDelay: '0.1s', animationFillMode: 'both' }}>
          <h1 className="text-[32px] font-black text-slate-900 mb-2 leading-tight tracking-tight">
            Enter your<br />mobile number
          </h1>
          <p className="text-slate-500 mb-8 leading-relaxed font-medium">
            We'll send you a secure 6-digit<br />verification PIN via SMS.
          </p>

          {error && <p className="text-red-500 text-sm font-bold mb-6 p-4 bg-red-50 rounded-xl border border-red-100 animate-shake">{error}</p>}

          <div className="relative flex items-center mb-6 shadow-sm group">
            <div className="absolute left-4 z-10 flex items-center space-x-2 border-r border-slate-200 pr-3">
               <span className="text-xl">🇵🇭</span>
               <span className="font-black text-slate-700 text-lg">+63</span>
            </div>
            <input
              type="tel"
              placeholder="9XXXXXXXXX"
              value={phone.startsWith('0') ? phone.substring(1) : phone}
              onChange={(e) => setPhone(e.target.value)}
              maxLength="11"
              className="w-full bg-white border border-slate-200 rounded-2xl pl-[100px] pr-4 py-4 focus:outline-none text-lg font-black text-slate-800 shadow-sm tracking-widest focus:border-angkasBlue focus:ring-4 focus:ring-emerald-50 transition-all relative z-0"
            />
          </div>
        </div>
      </div>

      <div className="shrink-0 mt-auto pt-8 pb-8 animate-slide-up" style={{ animationDelay: '0.1s', animationFillMode: 'both' }}>
        <p className="text-slate-400 text-xs mb-6 leading-relaxed px-1 font-medium text-center">
          We use your number to allow drivers and customer service to contact you about your bookings.
        </p>
        <button 
          onClick={handleRequestOTP}
          disabled={loading || phone.length < 10}
          className="w-full bg-angkasBlue text-white font-black py-4 rounded-2xl shadow-[0_8px_25px_rgba(0,177,79,0.3)] hover:bg-emerald-500 active:scale-[0.98] transition-all disabled:bg-slate-300 disabled:shadow-none flex justify-center items-center"
        >
          {loading ? (
             <span className="flex items-center space-x-2">
                 <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                 <span>Sending SMS...</span>
             </span>
          ) : "Send Verification PIN"}
        </button>
      </div>
      
      {/* === THE FIX: RENDER THE MODAL === */}
      <CustomModal 
        isOpen={modalConfig.isOpen} 
        type={modalConfig.type} 
        title={modalConfig.title} 
        message={modalConfig.message} 
        onConfirm={modalConfig.onConfirm} 
      />
    </div>
  );
}

export default MobileNumberScreen;