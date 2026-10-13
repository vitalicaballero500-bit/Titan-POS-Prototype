import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { IoArrowBack, IoKey, IoPhonePortrait, IoLockClosed, IoMail, IoEye, IoEyeOff } from 'react-icons/io5';
import CustomModal from './CustomModal';

function ForgotPasswordScreen() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1); 
  
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false); 
  
  const [loading, setLoading] = useState(false);
  const [modalConfig, setModalConfig] = useState({ isOpen: false, type: 'info', title: '', message: '' });
  const closeModal = () => setModalConfig({ ...modalConfig, isOpen: false });

  // === THE FIX: UNISMS REFERENCE ID STATE ===
  const [referenceId, setReferenceId] = useState(null);

  // === THE FIX: STRICT PHILIPPINE PHONE FORMATTER ===
  const formatPhPhone = (rawPhone) => {
      let cleaned = rawPhone.replace(/\D/g, ''); 
      if (cleaned.startsWith('63')) cleaned = '0' + cleaned.substring(2);
      return cleaned;
  };

  // === THE FIX: OMNI-CHANNEL OTP REQUEST ===
  const handleRequestOtp = async (method) => {
    const formattedPhone = formatPhPhone(phone);
    
    // Strict 11-Digit 09XXXXXXXXX Validation
    if (!/^09\d{9}$/.test(formattedPhone)) {
        return setModalConfig({ isOpen: true, type: 'warning', title: 'Invalid Number', message: 'Please enter a valid 11-digit Philippine mobile number starting with 09.' });
    }
    
    setPhone(formattedPhone); 
    setLoading(true);
    try {
      const response = await axios.post('https://tricycheck-api.onrender.com/api/auth/forgot-password/request-otp', { phone: formattedPhone, method });
      
      if (method === 'sms') {
          setReferenceId(response.data.referenceId); 
          setModalConfig({ isOpen: true, type: 'success', title: 'SMS Dispatched', message: `Your security PIN has been sent via SMS to ${formattedPhone}.` });
      } else {
          setReferenceId(null); 
          setModalConfig({ isOpen: true, type: 'success', title: 'Email Dispatched', message: response.data.message });
      }
      
      setStep(2);
    } catch (err) {
      setModalConfig({ isOpen: true, type: 'error', title: 'Request Failed', message: err.response?.data?.error || "Failed to send OTP." });
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (otp.length < 6 || newPassword.length < 6) return setModalConfig({ isOpen: true, type: 'warning', title: 'Invalid Input', message: 'Check your OTP and ensure the password is at least 6 characters.' });

    setLoading(true);
    try {
      // === THE FIX: PASS THE UNISMS REFERENCE ID BACK TO VERIFY ===
      await axios.post('https://tricycheck-api.onrender.com/api/auth/forgot-password/reset', { phone, otp, newPassword, referenceId });
      setModalConfig({ 
        isOpen: true, type: 'success', 
        title: 'Password Reset', 
        message: 'Your password has been successfully updated. You can now log in.',
        onConfirm: () => { closeModal(); navigate('/login'); }
      });
    } catch (error) {
      setModalConfig({ isOpen: true, type: 'error', title: 'Verification Failed', message: error.response?.data?.error || 'Invalid OTP or server error.' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-white flex flex-col shadow-2xl relative">
      
      <div className="p-4 flex items-center mb-4 shrink-0">
        <button onClick={() => step === 1 ? navigate(-1) : setStep(step - 1)} className="p-2 mr-2 rounded-full hover:bg-gray-100 transition-colors">
          <IoArrowBack className="text-xl text-gray-700" />
        </button>
        <h1 className="text-lg font-bold text-gray-800">Account Recovery</h1>
      </div>

      <div className="flex-1 px-8 pb-8 flex flex-col justify-center">
        {step === 1 && (
           <div className="animate-fade-in w-full">
              <div className="w-20 h-20 bg-emerald-50 rounded-full flex items-center justify-center mb-6 mx-auto shadow-inner text-angkasBlue text-4xl border border-emerald-100">
                <IoPhonePortrait />
              </div>
              <h2 className="text-2xl font-black text-center text-gray-900 mb-2">Find Your Account</h2>
              <p className="text-sm text-gray-500 text-center mb-8 font-medium">Enter your registered mobile number to receive a secure OTP code.</p>
              
              <form>
                <input 
                  type="tel" 
                  placeholder="09XXXXXXXXX" 
                  className="w-full p-4 bg-gray-50 rounded-xl border border-gray-200 focus:border-angkasBlue outline-none font-bold text-gray-800 text-center tracking-widest text-lg mb-6" 
                  value={phone} onChange={(e) => setPhone(e.target.value)}
                />
                <div className="flex flex-col space-y-3 mt-2">
                  <button type="button" onClick={() => handleRequestOtp('sms')} disabled={loading || phone.length < 10} className="w-full bg-slate-800 text-white font-black py-4 rounded-xl shadow-[0_8px_25px_rgba(0,0,0,0.2)] hover:bg-slate-700 active:scale-95 transition-transform disabled:bg-slate-300 flex items-center justify-center space-x-2">
                    <IoPhonePortrait className="text-xl" />
                    <span>{loading ? "Processing..." : "Send via Live SMS"}</span>
                  </button>
                  
                  <button type="button" onClick={() => handleRequestOtp('email')} disabled={loading || phone.length < 10} className="w-full bg-angkasBlue text-white font-black py-4 rounded-xl shadow-[0_8px_25px_rgba(0,177,79,0.3)] hover:bg-emerald-500 active:scale-95 transition-transform disabled:bg-slate-300 flex items-center justify-center space-x-2">
                    <IoMail className="text-xl" />
                    <span>{loading ? "Processing..." : "Send via Email (Secure)"}</span>
                  </button>
                </div>
              </form>
           </div>
        )}

        {step === 2 && (
           <div className="animate-slide-left w-full">
              <div className="w-20 h-20 bg-orange-50 rounded-full flex items-center justify-center mb-6 mx-auto shadow-inner text-orange-500 text-4xl border border-orange-100">
                <IoKey />
              </div>
              <h2 className="text-2xl font-black text-center text-gray-900 mb-2">Create New Password</h2>
              <p className="text-sm text-gray-500 text-center mb-8 font-medium">Enter the 6-digit OTP sent to {phone} and your new password.</p>
              
              <form onSubmit={handleResetPassword}>
                <div className="space-y-4 mb-8">
                    <div>
                        <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1 ml-1">6-Digit OTP</label>
                        <input 
                            type="text" maxLength="6" placeholder="------" 
                            className="w-full p-4 bg-gray-50 rounded-xl border border-gray-200 focus:border-orange-400 outline-none font-bold text-gray-800 text-center tracking-[0.5em] text-lg" 
                            value={otp} onChange={(e) => setOtp(e.target.value)}
                        />
                    </div>
                    <div>
                        <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1 ml-1 flex items-center"><IoLockClosed className="mr-1"/> New Password</label>
                        <div className="relative">
                            <input 
                                type={showPwd ? "text" : "password"} placeholder="••••••••" 
                                className="w-full p-4 pr-12 bg-gray-50 rounded-xl border border-gray-200 focus:border-angkasBlue outline-none font-bold text-gray-800 tracking-wider" 
                                value={newPassword} onChange={(e) => setNewPassword(e.target.value)}
                            />
                            <button type="button" onClick={() => setShowPwd(!showPwd)} className="absolute right-4 top-1/2 -translate-y-1/2 text-xl text-gray-400 hover:text-angkasBlue transition-colors">
                                {showPwd ? <IoEyeOff /> : <IoEye />}
                            </button>
                        </div>
                    </div>
                </div>
                <button disabled={loading} className="w-full bg-angkasBlue text-white font-bold py-4 rounded-xl shadow-lg active:scale-95 transition-transform disabled:bg-gray-400">
                  {loading ? "Verifying..." : "Update Password"}
                </button>
              </form>
           </div>
        )}
      </div>

      <CustomModal 
        isOpen={modalConfig.isOpen} 
        type={modalConfig.type} 
        title={modalConfig.title} 
        message={modalConfig.message} 
        onConfirm={modalConfig.onConfirm || closeModal} 
        onCancel={modalConfig.onConfirm ? closeModal : null} 
      />
    </div>
  );
}

export default ForgotPasswordScreen;