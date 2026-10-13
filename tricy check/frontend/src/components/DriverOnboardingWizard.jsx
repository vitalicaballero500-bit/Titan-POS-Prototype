import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import axios from 'axios';
import { IoArrowBack, IoCamera, IoWarning, IoCheckmarkCircle } from 'react-icons/io5';

const CALASIAO_BARANGAYS = [
  "Ambonao", "Bued", "Buenlag", "Cabilocaan", "Dinalaoan", "Doyong", 
  "Gabon", "Lasip", "Longos", "Lumbang", "Macabito", "Malabago", 
  "Mancup", "Nagsaing", "Nalsian", "Poblacion East", "Poblacion West", 
  "Quesban", "Royo", "Salinap", "San Miguel", "San Vicente", "Songkoy", "Talibaew"
];

function DriverOnboardingWizard() {
  const navigate = useNavigate();
  const location = useLocation();
  const phone = location.state?.phone || '';

  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // The Grand Form State
  const [formData, setFormData] = useState({
    firstName: '', lastName: '', email: '', 
    address: '', emergencyContactName: '', emergencyContactPhone: '', bloodType: 'Unknown',
    licenseNo: '', licenseExpiry: '',
    plateNo: '', orCrExpiry: '',
    bodyNo: '', franchisePermitExpiry: '', tricycleColor: ''
  });

  // The File State (Raw JavaScript File Objects for Multer)
  const [files, setFiles] = useState({ profilePic: null, licensePic: null, orcrPic: null, franchisePic: null });
  // Object URLs for the UI Preview
  const [previews, setPreviews] = useState({ profilePic: null, licensePic: null, orcrPic: null, franchisePic: null });

  // === The Poka-Yoke Masking Engine ===
  const handleInputChange = (field, value) => {
    let maskedValue = value;
    if (field === 'licenseNo' || field === 'plateNo' || field === 'bodyNo') {
        maskedValue = value.toUpperCase().replace(/[^A-Z0-9-]/g, '');
    }
    setFormData(prev => ({ ...prev, [field]: maskedValue }));
  };

  const handleFileChange = (field, e) => {
    const file = e.target.files[0];
    if (file) {
        setFiles(prev => ({ ...prev, [field]: file }));
        setPreviews(prev => ({ ...prev, [field]: URL.createObjectURL(file) }));
    }
  };

  const nextStep = () => {
    window.scrollTo(0, 0);
    setStep(prev => prev + 1);
  };

  const submitApplication = async () => {
    setLoading(true);
    setError('');

    const payload = new FormData();
    Object.keys(formData).forEach(key => payload.append(key, formData[key]));
    payload.append('phone', phone);
    
    if (files.profilePic) payload.append('profilePic', files.profilePic);
    if (files.licensePic) payload.append('licensePic', files.licensePic);
    if (files.orcrPic) payload.append('orcrPic', files.orcrPic);
    if (files.franchisePic) payload.append('franchisePic', files.franchisePic);

    try {
      const response = await axios.post('https://tricycheck-api.onrender.com/api/auth/driver-onboard', payload, {
          headers: { 'Content-Type': 'multipart/form-data' }
      });
      
      localStorage.setItem('token', response.data.token);
      localStorage.setItem('user', JSON.stringify(response.data.user));
      
      navigate('/driver-vault');
    } catch (err) {
      setError(err.response?.data?.error || "Failed to submit application.");
      setLoading(false);
    }
  };

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-slate-50 flex flex-col shadow-2xl relative">
      
      {/* Dynamic Header */}
      <div className="bg-angkasBlue p-4 pt-safe text-white flex items-center justify-between shadow-md shrink-0">
        <button onClick={() => step === 1 ? navigate(-1) : setStep(step - 1)} className="p-2 hover:bg-white/20 rounded-full transition-colors active:scale-90">
          <IoArrowBack className="text-xl" />
        </button>
        <div className="flex items-center space-x-1">
            {[1, 2, 3, 4, 5].map(i => (
                <div key={i} className={`h-2 rounded-full transition-all ${step >= i ? 'w-6 bg-white shadow-[0_0_10px_rgba(255,255,255,0.8)]' : 'w-2 bg-white/30'}`}></div>
            ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6 relative">
        
        {error && (
            <div className="bg-red-50 border border-red-200 text-red-600 p-4 rounded-xl mb-6 font-bold text-sm flex items-center shadow-sm animate-shake">
                <IoWarning className="text-xl mr-2 shrink-0" /> {error}
            </div>
        )}

        {/* STEP 1: BIOMETRICS & IDENTITY */}
        {step === 1 && (
          <div className="animate-fade-in pb-10">
            <h1 className="text-2xl font-black text-slate-900 mb-1">Identity & Security</h1>
            <p className="text-slate-500 font-medium text-sm mb-6">Enter your legal details and take a live selfie for POSO verification.</p>

            <div className="flex flex-col items-center mb-8">
               <div className="relative">
                   <div className="w-32 h-32 bg-slate-200 rounded-full border-4 border-white shadow-xl flex items-center justify-center overflow-hidden">
                       {previews.profilePic ? <img src={previews.profilePic} className="w-full h-full object-cover" /> : <IoCamera className="text-4xl text-slate-400" />}
                   </div>
                   <label className="absolute bottom-0 right-0 bg-angkasBlue w-10 h-10 rounded-full border-2 border-white flex items-center justify-center shadow-lg active:scale-95 cursor-pointer">
                       <IoCamera className="text-white text-lg" />
                       <input type="file" accept="image/*" capture="user" className="hidden" onChange={(e) => handleFileChange('profilePic', e)} />
                   </label>
               </div>
               <p className="text-[10px] font-bold text-slate-400 mt-3 uppercase tracking-widest">Required: Live Portrait</p>
            </div>

            <div className="space-y-4">
               <div className="grid grid-cols-2 gap-4">
                  <input type="text" placeholder="First Name" value={formData.firstName} onChange={e => handleInputChange('firstName', e.target.value)} className="w-full p-4 bg-white border border-slate-200 rounded-2xl font-bold outline-none focus:border-angkasBlue" />
                  <input type="text" placeholder="Last Name" value={formData.lastName} onChange={e => handleInputChange('lastName', e.target.value)} className="w-full p-4 bg-white border border-slate-200 rounded-2xl font-bold outline-none focus:border-angkasBlue" />
               </div>
               <input type="email" placeholder="Email Address (Optional)" value={formData.email} onChange={e => handleInputChange('email', e.target.value)} className="w-full p-4 bg-white border border-slate-200 rounded-2xl font-bold outline-none focus:border-angkasBlue" />
               
               <div>
                   <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 ml-1">Calasiao Barangay</label>
                   <select value={formData.address} onChange={e => handleInputChange('address', e.target.value)} className="w-full p-4 bg-white border border-slate-200 rounded-2xl font-bold text-slate-700 outline-none focus:border-angkasBlue appearance-none">
                      <option value="" disabled>Select Barangay...</option>
                      {CALASIAO_BARANGAYS.map(brgy => <option key={brgy} value={`${brgy}, Calasiao`}>{brgy}</option>)}
                   </select>
               </div>

               <button disabled={!formData.firstName || !formData.lastName || !formData.address || !files.profilePic} onClick={nextStep} className="w-full bg-angkasBlue text-white font-black py-4 rounded-2xl shadow-lg mt-6 active:scale-[0.98] transition-all disabled:opacity-50">Proceed</button>
            </div>
          </div>
        )}

        {/* STEP 2: LTO DRIVER'S LICENSE */}
        {step === 2 && (
          <div className="animate-slide-left pb-10">
            <h1 className="text-2xl font-black text-slate-900 mb-1">Driver's License</h1>
            <p className="text-slate-500 font-medium text-sm mb-6">Take a clear picture of your Professional Driver's License.</p>

            <div className="mb-6">
                <label className="w-full h-48 bg-slate-200 border-2 border-dashed border-slate-400 rounded-2xl flex flex-col items-center justify-center relative overflow-hidden active:scale-[0.98] transition-all cursor-pointer shadow-inner">
                    {previews.licensePic ? (
                        <img src={previews.licensePic} className="w-full h-full object-cover" />
                    ) : (
                        <>
                           <div className="w-16 h-10 border-2 border-slate-400 rounded mb-2 flex items-center justify-center"><IoCamera className="text-slate-400 text-xl" /></div>
                           <span className="text-sm font-bold text-slate-500">Tap to Scan License</span>
                        </>
                    )}
                    <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => handleFileChange('licensePic', e)} />
                </label>
            </div>

            <div className="space-y-4">
               <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 ml-1">License Number</label>
                  <input type="text" placeholder="A01-23-456789" value={formData.licenseNo} onChange={e => handleInputChange('licenseNo', e.target.value)} className="w-full p-4 bg-white border border-slate-200 rounded-2xl font-black tracking-widest outline-none focus:border-angkasBlue" />
               </div>
               <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 ml-1">Expiry Date</label>
                  <input type="date" value={formData.licenseExpiry} onChange={e => handleInputChange('licenseExpiry', e.target.value)} min={new Date().toISOString().split('T')[0]} className="w-full p-4 bg-white border border-slate-200 rounded-2xl font-bold text-slate-700 outline-none focus:border-angkasBlue" />
               </div>
               <button disabled={!formData.licenseNo || !formData.licenseExpiry || !files.licensePic} onClick={nextStep} className="w-full bg-angkasBlue text-white font-black py-4 rounded-2xl shadow-lg mt-6 active:scale-[0.98] transition-all disabled:opacity-50">Proceed</button>
            </div>
          </div>
        )}

        {/* STEP 3: LTO OR/CR */}
        {step === 3 && (
          <div className="animate-slide-left pb-10">
            <h1 className="text-2xl font-black text-slate-900 mb-1">LTO OR/CR</h1>
            <p className="text-slate-500 font-medium text-sm mb-6">Upload a digital PDF screenshot or clear photo of your tricycle registration.</p>

            <div className="mb-6">
                <label className="w-full h-48 bg-slate-200 border-2 border-dashed border-slate-400 rounded-2xl flex flex-col items-center justify-center relative overflow-hidden active:scale-[0.98] transition-all cursor-pointer shadow-inner">
                    {previews.orcrPic ? (
                        <img src={previews.orcrPic} className="w-full h-full object-cover" />
                    ) : (
                        <>
                           <IoCamera className="text-slate-400 text-3xl mb-2" />
                           <span className="text-sm font-bold text-slate-500">Tap to Upload OR/CR</span>
                        </>
                    )}
                    {/* The Fix: Allowing PDF selection for digital LTO portals */}
                    <input type="file" accept="image/*,.pdf" onChange={(e) => handleFileChange('orcrPic', e)} className="hidden" />
                </label>
            </div>

            <div className="space-y-4">
               <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 ml-1">Plate Number / MV File</label>
                  <input type="text" placeholder="ABC-1234" value={formData.plateNo} onChange={e => handleInputChange('plateNo', e.target.value)} className="w-full p-4 bg-white border border-slate-200 rounded-2xl font-black tracking-widest outline-none focus:border-angkasBlue" />
               </div>
               <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 ml-1">Registration Expiry</label>
                  <input type="date" value={formData.orCrExpiry} onChange={e => handleInputChange('orCrExpiry', e.target.value)} min={new Date().toISOString().split('T')[0]} className="w-full p-4 bg-white border border-slate-200 rounded-2xl font-bold text-slate-700 outline-none focus:border-angkasBlue" />
               </div>
               <button disabled={!formData.plateNo || !formData.orCrExpiry || !files.orcrPic} onClick={nextStep} className="w-full bg-angkasBlue text-white font-black py-4 rounded-2xl shadow-lg mt-6 active:scale-[0.98] transition-all disabled:opacity-50">Proceed</button>
            </div>
          </div>
        )}

        {/* STEP 4: FRANCHISE PERMIT */}
        {step === 4 && (
          <div className="animate-slide-left pb-10">
            <h1 className="text-2xl font-black text-slate-900 mb-1">Franchise Permit</h1>
            <p className="text-slate-500 font-medium text-sm mb-6">Scan your local Calasiao MTOP Franchise Permit.</p>

            <div className="mb-6">
                <label className="w-full h-64 bg-slate-200 border-2 border-dashed border-slate-400 rounded-2xl flex flex-col items-center justify-center relative overflow-hidden active:scale-[0.98] transition-all cursor-pointer shadow-inner">
                    {previews.franchisePic ? (
                        <img src={previews.franchisePic} className="w-full h-full object-cover" />
                    ) : (
                        <>
                           <div className="w-12 h-16 border-2 border-slate-400 rounded mb-2 flex items-center justify-center"><IoCamera className="text-slate-400 text-xl" /></div>
                           <span className="text-sm font-bold text-slate-500">Tap to Scan Permit</span>
                        </>
                    )}
                    <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => handleFileChange('franchisePic', e)} />
                </label>
            </div>

            <div className="space-y-4">
               <div className="grid grid-cols-2 gap-4">
                   <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 ml-1">Body No.</label>
                      <input type="text" placeholder="0143" value={formData.bodyNo} onChange={e => handleInputChange('bodyNo', e.target.value)} className="w-full p-4 bg-white border border-slate-200 rounded-2xl font-black tracking-widest outline-none focus:border-angkasBlue" />
                   </div>
                   <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 ml-1">Permit Expiry</label>
                      <input type="date" value={formData.franchisePermitExpiry} onChange={e => handleInputChange('franchisePermitExpiry', e.target.value)} min={new Date().toISOString().split('T')[0]} className="w-full p-4 bg-white border border-slate-200 rounded-2xl font-bold text-slate-700 outline-none focus:border-angkasBlue" />
                   </div>
               </div>
               <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 ml-1">Tricycle Color & Make</label>
                  <input type="text" placeholder="e.g. Red Honda TMX 125" value={formData.tricycleColor} onChange={e => handleInputChange('tricycleColor', e.target.value)} className="w-full p-4 bg-white border border-slate-200 rounded-2xl font-bold outline-none focus:border-angkasBlue" />
               </div>
               <button disabled={!formData.bodyNo || !formData.franchisePermitExpiry || !formData.tricycleColor || !files.franchisePic} onClick={nextStep} className="w-full bg-angkasBlue text-white font-black py-4 rounded-2xl shadow-lg mt-6 active:scale-[0.98] transition-all disabled:opacity-50">Review Application</button>
            </div>
          </div>
        )}

        {/* STEP 5: THE PSYCHOLOGICAL SELF-AUDIT */}
        {step === 5 && (
          <div className="animate-slide-left pb-10">
            <h1 className="text-2xl font-black text-slate-900 mb-1">Final Review</h1>
            <p className="text-slate-500 font-medium text-sm mb-6">Verify that your typed inputs perfectly match your documents.</p>

            <div className="bg-red-50 border border-red-200 rounded-2xl p-4 mb-6 shadow-sm">
                <p className="text-red-700 font-bold text-xs flex items-center"><IoWarning className="text-lg mr-1 shrink-0" /> Any mismatch between your typed details and document photos will result in immediate rejection by POSO.</p>
            </div>

            <div className="space-y-4 mb-8">
               
               <div className="bg-white border border-slate-200 p-4 rounded-2xl shadow-sm flex items-center justify-between">
                   <div>
                       <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Body Number</p>
                       <p className="font-black text-lg text-slate-800">{formData.bodyNo}</p>
                   </div>
                   <img src={previews.franchisePic} className="w-16 h-20 object-cover rounded shadow-sm border border-slate-200" />
               </div>

               <div className="bg-white border border-slate-200 p-4 rounded-2xl shadow-sm flex items-center justify-between">
                   <div>
                       <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Plate / MV File</p>
                       <p className="font-black text-lg text-slate-800">{formData.plateNo}</p>
                   </div>
                   <img src={previews.orcrPic} className="w-20 h-16 object-cover rounded shadow-sm border border-slate-200" />
               </div>

               <div className="bg-white border border-slate-200 p-4 rounded-2xl shadow-sm flex items-center justify-between">
                   <div>
                       <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">License Number</p>
                       <p className="font-black text-lg text-slate-800">{formData.licenseNo}</p>
                   </div>
                   <img src={previews.licensePic} className="w-20 h-16 object-cover rounded shadow-sm border border-slate-200" />
               </div>

            </div>

            <button onClick={submitApplication} disabled={loading} className="w-full bg-angkasBlue text-white font-black py-4 rounded-2xl shadow-[0_10px_30px_rgba(0,177,79,0.3)] active:scale-[0.98] transition-all flex items-center justify-center">
                {loading ? <span className="animate-pulse">Transmitting to POSO Vault...</span> : "Submit Application for POSO Clearance"}
            </button>
          </div>
        )}

      </div>
    </div>
  );
}

export default DriverOnboardingWizard;