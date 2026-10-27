import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import axios from 'axios';
import { IoArrowBack } from 'react-icons/io5';
import CustomModal from './CustomModal'; // === THE FIX: INJECT NATIVE UI MODAL ===

function OtpScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const phone = location.state?.phone; 
  
  // === THE FIX: TRACK THE UNISMS REFERENCE ID ===
  const [referenceId, setReferenceId] = useState(location.state?.referenceId || '');
  const [modalConfig, setModalConfig] = useState({ isOpen: false, type: 'info', title: '', message: '' });

  const [timeLeft, setTimeLeft] = useState(60); // Synced with backend 60s cooldown
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const inputRefs = useRef([]);

  useEffect(() => {
    if (!phone) navigate('/mobile-number');
  }, [phone, navigate]);

  useEffect(() => {
    if (timeLeft > 0) {
      const timerId = setInterval(() => setTimeLeft((prev) => prev - 1), 1000);
      return () => clearInterval(timerId); 
    }
  }, [timeLeft]);

  const handleOtpChange = (index, value) => {
    if (isNaN(value)) return;
    const newOtp = [...otp];
    newOtp[index] = value;
    setOtp(newOtp);

    if (value !== '' && index < 5) {
      inputRefs.current[index + 1].focus();
    }
  };

  const handleKeyDown = (index, e) => {
    if (e.key === 'Backspace' && index > 0 && otp[index] === '') {
      inputRefs.current[index - 1].focus();
    }
  };

  const verifyOTP = async () => {
    const code = otp.join('');
    if (code.length !== 6) return;

    setLoading(true);
    setError('');

    try {
      // === THE FIX: AMNESIA ROUTING & VAULT INTERCEPT ===
      const response = await axios.post('https://tricycheck-api.onrender.com/api/auth/verify-otp', { otp: code, referenceId });
      
      if (response.data.action === 'RESTORE_VAULT') {
          // Re-hydrate the local storage with the locked driver's details
          localStorage.setItem('token', response.data.token);
          localStorage.setItem('user', JSON.stringify(response.data.user));
          navigate('/driver-vault');
      } else {
          // Retrieve the intent we saved from the LoginScreen fork
          const intent = localStorage.getItem('onboardingIntent');
          if (intent === 'driver') {
              navigate('/driver-onboard', { state: { phone } });
          } else {
              navigate('/complete-profile', { state: { phone } });
          }
      }
    } catch (err) {
      setError(err.response?.data?.error || "Invalid or expired PIN.");
    } finally {
      setLoading(false);
    }
  };

  const handleResendOTP = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await axios.post('https://tricycheck-api.onrender.com/api/auth/request-otp', { phone });
      
      // === THE FIX: CACHE NEW TRACKING ID & DISPLAY MOCK OTP IF ACTIVE ===
      setReferenceId(response.data.referenceId);
      if (response.data.mockOtp) {
        setModalConfig({ 
          isOpen: true, 
          type: 'success', 
          title: 'Academic UAT Notification', 
          message: `Your new Mock OTP is: ${response.data.mockOtp}` 
        });
      } else {
        setModalConfig({ 
          isOpen: true, 
          type: 'success', 
          title: 'SMS Resent', 
          message: 'A new PIN has been dispatched to your mobile number.' 
        });
      }
      
      setTimeLeft(60); 
      setOtp(['', '', '', '', '', '']);
    } catch (err) {
      setError(err.response?.data?.error || "Failed to resend OTP. Please wait 60 seconds.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-slate-50 flex flex-col px-6 pt-safe shadow-2xl relative">
      
      <button onClick={() => navigate(-1)} className="self-start mb-8 p-2 bg-white rounded-full shadow-sm border border-slate-100 text-slate-700 hover:bg-slate-100 active:scale-90 transition-all animate-fade-in">
        <IoArrowBack className="text-xl" />
      </button>

      <div className="animate-slide-up">
        <h1 className="text-[32px] font-black text-slate-900 mb-2 leading-tight tracking-tight">
          Enter Security PIN
        </h1>
        <p className="text-slate-500 mb-8 leading-relaxed text-[15px] font-medium">
          A 6-digit PIN was sent via SMS to<br/>
          <span className="font-black text-angkasBlue tracking-wider">{phone}</span>
        </p>

        {error && <p className="text-red-500 text-sm font-bold mb-6 p-4 bg-red-50 rounded-xl border border-red-100 animate-shake">{error}</p>}

        <div className="flex justify-between space-x-2 mb-10">
          {otp.map((digit, index) => (
            <input
              key={index}
              ref={(el) => (inputRefs.current[index] = el)}
              type="text"
              maxLength="1"
              value={digit}
              onChange={(e) => handleOtpChange(index, e.target.value)}
              onKeyDown={(e) => handleKeyDown(index, e)}
              className="w-12 h-14 bg-white border border-slate-200 rounded-xl text-center text-2xl font-black text-slate-800 focus:border-angkasBlue focus:ring-4 focus:ring-emerald-50 focus:outline-none shadow-sm transition-all"
            />
          ))}
        </div>

        <button 
          onClick={verifyOTP}
          disabled={loading || otp.join('').length !== 6}
          className="w-full bg-angkasBlue text-white font-black py-4 rounded-2xl shadow-[0_8px_25px_rgba(0,177,79,0.3)] hover:bg-emerald-500 active:scale-[0.98] transition-all disabled:bg-slate-300 disabled:shadow-none mb-6 flex justify-center items-center"
        >
          {loading ? (
             <span className="flex items-center space-x-2">
                 <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                 <span>Verifying...</span>
             </span>
          ) : "Verify & Continue"}
        </button>

        <div className="mt-2 text-center">
          <p className="text-slate-500 font-bold text-sm mb-1">Didn't receive it?</p>
          
          {timeLeft > 0 ? (
            <p className="text-slate-400 text-sm font-medium">
              Request a new PIN in <span className="font-black text-slate-700">00:{timeLeft < 10 ? `0${timeLeft}` : timeLeft}</span>
            </p>
          ) : (
            <button 
              onClick={handleResendOTP} 
              disabled={loading}
              className="text-angkasBlue font-black text-sm hover:text-emerald-600 active:scale-95 transition-transform disabled:text-slate-400"
            >
              {loading ? "Sending..." : "Resend PIN Now"}
            </button>
          )}
        </div>
      </div>
      
      <CustomModal 
        isOpen={modalConfig.isOpen} 
        type={modalConfig.type} 
        title={modalConfig.title} 
        message={modalConfig.message} 
        onConfirm={() => setModalConfig({ ...modalConfig, isOpen: false })} 
      />
    </div>
  );
}

export default OtpScreen;