import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import axios from 'axios';
import { 
  IoArrowBack, IoCamera, IoWarning, IoSearch, 
  IoClose, IoSync, IoDocumentText, IoExpand, IoCheckmarkCircle 
} from 'react-icons/io5';

const CALASIAO_BARANGAYS = [
  "Ambonao", "Bued", "Buenlag", "Cabilocaan", "Dinalaoan", "Doyong", 
  "Gabon", "Lasip", "Longos", "Lumbang", "Macabito", "Malabago", 
  "Mancup", "Nagsaing", "Nalsian", "Poblacion East", "Poblacion West", 
  "Quesban", "Royo", "Salinap", "San Miguel", "San Vicente", "Songkoy", "Talibaew"
];

const STORAGE_KEY = 'tricycheck_driver_onboard_draft';

// Helper to reconstruct a File object from a base64 DataURL after 3GB RAM WebView reload
const dataURLtoFile = (dataurl, filename) => {
  try {
    const arr = dataurl.split(',');
    const mime = arr[0].match(/:(.*?);/)[1];
    const bstr = atob(arr[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
    return new File([u8arr], filename, { type: mime });
  } catch (e) {
    return null;
  }
};

function DriverOnboardingWizard() {
  const navigate = useNavigate();
  const location = useLocation();
  const phone = location.state?.phone || sessionStorage.getItem('tricycheck_onboard_phone') || '';

  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // === STRICT DATA STATE ===
  const [formData, setFormData] = useState({
    firstName: '', lastName: '', email: '', 
    address: '', emergencyContactName: '', emergencyContactPhone: '', bloodType: 'Unknown',
    licenseNo: '', licenseExpiry: '',
    plateNo: '', orCrExpiry: '',
    bodyNo: '', franchisePermitExpiry: '', tricycleColor: ''
  });

  const [files, setFiles] = useState({ profilePic: null, licensePic: null, orPic: null, crPic: null, franchisePic: null });
  const [previews, setPreviews] = useState({ profilePic: null, licensePic: null, orPic: null, crPic: null, franchisePic: null });
  const [pdfFlags, setPdfFlags] = useState({ orPic: false, crPic: false });

  // === BARANGAY AUTOCOMPLETE STATE ===
  const [brgySearch, setBrgySearch] = useState('');
  const [showBrgyDropdown, setShowBrgyDropdown] = useState(false);
  const filteredBrgys = CALASIAO_BARANGAYS.filter(b => b.toLowerCase().includes(brgySearch.toLowerCase()));

  // === IN-APP CAMERA ENGINE STATE ===
  const [cameraConfig, setCameraConfig] = useState({ isActive: false, mode: 'user', targetField: '', overlayType: '' });
  const [capturedFrame, setCapturedFrame] = useState(null);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const overlayRef = useRef(null);
  const streamRef = useRef(null);

  // === STEP 5 FULL-SCREEN LIGHTBOX MODAL STATE ===
  const [lightbox, setLightbox] = useState({ isOpen: false, title: '', subtitle: '', src: '', isPdf: false });

  // === 3GB RAM ANTI-AMNESIA HYDRATION ===
  useEffect(() => {
    if (location.state?.phone) {
      sessionStorage.setItem('tricycheck_onboard_phone', location.state.phone);
    }
    const savedDraft = sessionStorage.getItem(STORAGE_KEY);
    if (savedDraft) {
      try {
        const parsed = JSON.parse(savedDraft);
        if (parsed.step) setStep(parsed.step);
        if (parsed.formData) setFormData(parsed.formData);
        if (parsed.brgySearch) setBrgySearch(parsed.brgySearch);
        if (parsed.pdfFlags) setPdfFlags(parsed.pdfFlags);
        if (parsed.previews) {
          setPreviews(parsed.previews);
          const restoredFiles = {};
          ['profilePic', 'licensePic', 'orPic', 'crPic', 'franchisePic'].forEach(key => {
            if (parsed.previews[key] && parsed.previews[key].startsWith('data:')) {
              const isPdf = parsed.previews[key].startsWith('data:application/pdf');
              restoredFiles[key] = dataURLtoFile(parsed.previews[key], `${key}.${isPdf ? 'pdf' : 'jpg'}`);
            }
          });
          setFiles(prev => ({ ...prev, ...restoredFiles }));
        }
      } catch (e) {
        console.warn("Draft recovery skipped:", e);
      }
    }
  }, [location.state?.phone]);

  // Save draft to sessionStorage whenever form, step, or previews update
  useEffect(() => {
    try {
      const safePreviews = {
        profilePic: previews.profilePic?.startsWith('data:') ? previews.profilePic : null,
        licensePic: previews.licensePic?.startsWith('data:') ? previews.licensePic : null,
        orPic: previews.orPic?.startsWith('data:') ? previews.orPic : null,
        crPic: previews.crPic?.startsWith('data:') ? previews.crPic : null,
        franchisePic: previews.franchisePic?.startsWith('data:') ? previews.franchisePic : null,
      };
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
        step,
        formData,
        brgySearch,
        pdfFlags,
        previews: safePreviews
      }));
    } catch (e) {
      // Ignore storage quota warnings on low-memory devices
    }
  }, [step, formData, brgySearch, pdfFlags, previews]);

  // === THE POKA-YOKE TOTAL VALIDATION & MASKING ENGINE ===
  const formatTitleCase = (str) => {
    return str.toLowerCase().replace(/\b\w/g, char => char.toUpperCase());
  };

  const handleInputChange = (field, value) => {
    let maskedValue = value;

    if (field === 'firstName' || field === 'lastName' || field === 'emergencyContactName') {
      // Strictly strip numbers and symbols; allow letters, spaces, hyphens, dots, and ñ/Ñ
      maskedValue = formatTitleCase(value.replace(/[^A-Za-z\s\-ñÑ.]/g, ''));
    } else if (field === 'email') {
      // Force lowercase and strip spaces
      maskedValue = value.toLowerCase().replace(/\s/g, '');
    } else if (field === 'licenseNo' || field === 'plateNo' || field === 'bodyNo') {
      // Strict Uppercase Alphanumeric + Hyphen
      maskedValue = value.toUpperCase().replace(/[^A-Z0-9-]/g, '');
    } else if (field === 'tricycleColor') {
      maskedValue = value.replace(/[^A-Za-z0-9\s\-]/g, '');
    }

    setFormData(prev => ({ ...prev, [field]: maskedValue }));
  };

  const isValidEmail = (email) => {
    return /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email.trim());
  };

  const isValidFutureExpiry = (dateStr) => {
    if (!dateStr) return false;
    const year = parseInt(String(dateStr).split('-')[0], 10);
    const todayStr = new Date().toISOString().split('T')[0];
    return dateStr >= todayStr && year >= 2026 && year <= 2036;
  };

  // === LIVE STEP-BY-STEP CREDENTIAL UNIQUENESS & EXPIRY VALIDATOR ===
  const nextStep = async () => {
    setError('');
    setLoading(true);
    try {
      if (step === 1) {
        await axios.post('https://tricycheck-api.onrender.com/api/auth/check-availability', {
          field: 'email',
          value: formData.email.trim(),
          phone
        });
      } else if (step === 2) {
        if (!isValidFutureExpiry(formData.licenseExpiry)) {
          setError("Invalid License Expiry: Please enter a valid expiration date between 2026 and 2036.");
          setLoading(false);
          return;
        }
        await axios.post('https://tricycheck-api.onrender.com/api/auth/check-availability', {
          field: 'licenseNo',
          value: formData.licenseNo.trim(),
          phone
        });
      } else if (step === 3) {
        if (!isValidFutureExpiry(formData.orCrExpiry)) {
          setError("Invalid OR/CR Expiry: Please enter a valid registration expiration date between 2026 and 2036.");
          setLoading(false);
          return;
        }
        await axios.post('https://tricycheck-api.onrender.com/api/auth/check-availability', {
          field: 'plateNo',
          value: formData.plateNo.trim(),
          phone
        });
      } else if (step === 4) {
        if (!isValidFutureExpiry(formData.franchisePermitExpiry)) {
          setError("Invalid Permit Expiry: Please enter a valid MTOP expiration date between 2026 and 2036.");
          setLoading(false);
          return;
        }
        await axios.post('https://tricycheck-api.onrender.com/api/auth/check-availability', {
          field: 'bodyNo',
          value: formData.bodyNo.trim(),
          phone
        });
      }

      window.scrollTo(0, 0);
      setStep(prev => prev + 1);
    } catch (err) {
      if (err.response?.data?.error) {
        setError(err.response.data.error);
      } else {
        // Offline / network fallback allows proceeding to final review
        window.scrollTo(0, 0);
        setStep(prev => prev + 1);
      }
    } finally {
      setLoading(false);
    }
  };

  // === IN-APP CAMERA HARDWARE CONTROLS (OPTIMIZED FOR 3GB RAM) ===
  const startCamera = async (targetField, overlayType, facingMode = 'environment') => {
    setCameraConfig({ isActive: true, mode: facingMode, targetField, overlayType });
    setCapturedFrame(null);
    try {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }
      // 1280x720 HD stream prevents 3GB RAM buffer overflow while maintaining crisp OCR readability
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facingMode, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }
    } catch (err) {
      console.error("Camera access denied or unavailable.", err);
      alert("POSO Requires Camera Access. Please enable camera permissions in your device settings.");
      setCameraConfig({ isActive: false, mode: 'user', targetField: '', overlayType: '' });
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    setCameraConfig({ isActive: false, mode: 'user', targetField: '', overlayType: '' });
    setCapturedFrame(null);
  };

  // === MATHEMATICAL BOUNDING-BOX AUTO-CROPPER ===
  const capturePhoto = () => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const overlay = overlayRef.current;

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return;

    const vRect = video.getBoundingClientRect();
    const oRect = overlay ? overlay.getBoundingClientRect() : vRect;

    // Calculate how object-cover scales and centers the raw video stream on screen
    const scale = Math.max(vRect.width / vw, vRect.height / vh);
    const renderedW = vw * scale;
    const renderedH = vh * scale;
    const offsetX = (renderedW - vRect.width) / 2;
    const offsetY = (renderedH - vRect.height) / 2;

    const relX = oRect.left - vRect.left;
    const relY = oRect.top - vRect.top;

    let cropX = Math.max(0, (relX + offsetX) / scale);
    let cropY = Math.max(0, (relY + offsetY) / scale);
    let cropW = Math.min(vw - cropX, oRect.width / scale);
    let cropH = Math.min(vh - cropY, oRect.height / scale);

    if (cameraConfig.mode === 'user') {
      cropX = Math.max(0, vw - cropX - cropW);
    }

    canvas.width = Math.round(cropW);
    canvas.height = Math.round(cropH);
    const ctx = canvas.getContext('2d');

    // Mirror selfie horizontally on canvas so saved image matches live preview naturally
    if (cameraConfig.mode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }

    ctx.drawImage(video, cropX, cropY, cropW, cropH, 0, 0, canvas.width, canvas.height);

    // 0.82 JPEG compression keeps file size light for fast upload & low RAM usage
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    setCapturedFrame(dataUrl);
  };

  const confirmPhoto = () => {
    if (!capturedFrame) return;
    const target = cameraConfig.targetField;
    const file = dataURLtoFile(capturedFrame, `${target}.jpg`);
    if (file) {
      setFiles(prev => ({ ...prev, [target]: file }));
      setPreviews(prev => ({ ...prev, [target]: capturedFrame }));
      stopCamera();
    }
  };

  // === MEMORY-SAFE GALLERY / PDF HANDLER FOR SEPARATE OR & CR UPLOADS ===
  const handleManualUpload = (field, e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      setPdfFlags(prev => ({ ...prev, [field]: true }));
      setFiles(prev => ({ ...prev, [field]: file }));
      const pdfReader = new FileReader();
      pdfReader.onload = (ev) => {
        setPreviews(prev => ({ ...prev, [field]: ev.target.result }));
      };
      pdfReader.readAsDataURL(file);
      return;
    }

    setPdfFlags(prev => ({ ...prev, [field]: false }));
    // Compress gallery image onto an offscreen canvas so 12MP phone photos don't crash 3GB RAM
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const offCanvas = document.createElement('canvas');
        const maxDim = 1280;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        offCanvas.width = w;
        offCanvas.height = h;
        const ctx = offCanvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const compressedDataUrl = offCanvas.toDataURL('image/jpeg', 0.82);
        const compressedFile = dataURLtoFile(compressedDataUrl, `${field}.jpg`);
        setFiles(prev => ({ ...prev, [field]: compressedFile || file }));
        setPreviews(prev => ({ ...prev, [field]: compressedDataUrl }));
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) streamRef.current.getTracks().forEach(track => track.stop());
    };
  }, []);

  // === SUBMISSION ENGINE ===
  const submitApplication = async () => {
    setLoading(true);
    setError('');

    const payload = new FormData();
    Object.keys(formData).forEach(key => payload.append(key, formData[key]));
    payload.append('phone', phone);
    
    if (files.profilePic) payload.append('profilePic', files.profilePic);
    if (files.licensePic) payload.append('licensePic', files.licensePic);
    if (files.orPic) payload.append('orPic', files.orPic);
    if (files.crPic) payload.append('crPic', files.crPic);
    if (files.franchisePic) payload.append('franchisePic', files.franchisePic);

    try {
      const response = await axios.post('https://tricycheck-api.onrender.com/api/auth/driver-onboard', payload, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      sessionStorage.removeItem(STORAGE_KEY);
      sessionStorage.removeItem('tricycheck_onboard_phone');
      localStorage.setItem('token', response.data.token);
      localStorage.setItem('user', JSON.stringify(response.data.user));
      navigate('/driver-vault');
    } catch (err) {
      setError(err.response?.data?.error || "Failed to submit application.");
      setLoading(false);
    }
  };

  // === FULL-SCREEN CAMERA UI ===
  if (cameraConfig.isActive) {
    return (
      <div className="fixed inset-0 bg-black z-[9999] flex flex-col overflow-hidden">
        {/* Hardware Notch / Status Bar Clearances */}
        <div className="absolute top-0 left-0 w-full pt-14 px-6 z-50 flex justify-between items-center text-white pointer-events-none">
          <button onClick={stopCamera} className="p-4 mt-2 bg-black/60 rounded-full backdrop-blur-md active:scale-90 transition-transform pointer-events-auto border border-white/20 shadow-lg">
            <IoArrowBack className="text-2xl" />
          </button>
          <button onClick={() => startCamera(cameraConfig.targetField, cameraConfig.overlayType, cameraConfig.mode === 'user' ? 'environment' : 'user')} className="p-4 mt-2 bg-black/60 rounded-full backdrop-blur-md active:scale-90 transition-transform pointer-events-auto border border-white/20 shadow-lg">
            <IoSync className="text-2xl" />
          </button>
        </div>

        {!capturedFrame ? (
          <div className="flex-1 relative flex items-center justify-center overflow-hidden bg-slate-900">
            <video 
              ref={videoRef} 
              playsInline 
              autoPlay 
              muted 
              onLoadedMetadata={(e) => e.target.play()}
              className="absolute inset-0 w-full h-full object-cover z-0 bg-black" 
              style={{ transform: cameraConfig.mode === 'user' ? 'scaleX(-1)' : 'none' }}
            ></video>
            <canvas ref={canvasRef} className="hidden"></canvas>
            
            {/* POKA-YOKE OVERLAYS (Expanded Oval & Exact Crop Targets) */}
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center pointer-events-none px-4">
              <p className="text-white font-black uppercase tracking-widest text-xs mb-5 bg-black/60 px-5 py-2.5 rounded-full backdrop-blur-md text-center border border-white/15 shadow-lg">
                {cameraConfig.overlayType === 'oval' 
                  ? 'Position your face inside the oval' 
                  : cameraConfig.overlayType === 'landscape' 
                  ? 'Align document within the rectangle' 
                  : 'Align permit inside the vertical frame'}
              </p>
              
              {/* Attached overlayRef so capturePhoto() mathematically crops inside this exact frame */}
              <div 
                ref={overlayRef}
                className={`
                  border-4 border-dashed border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.82)] transition-all
                  ${cameraConfig.overlayType === 'oval' ? 'w-72 h-96 rounded-[50%]' : ''}
                  ${cameraConfig.overlayType === 'landscape' ? 'w-[92%] h-56 rounded-2xl' : ''}
                  ${cameraConfig.overlayType === 'portrait' ? 'w-[86%] h-[58vh] rounded-2xl' : ''}
                `}
              ></div>
            </div>

            <div className="absolute bottom-12 left-0 w-full flex justify-center z-50">
              <button onClick={capturePhoto} className="w-20 h-20 bg-white/30 rounded-full border-4 border-white flex items-center justify-center p-1 active:scale-95 transition-transform backdrop-blur-sm shadow-[0_0_20px_rgba(255,255,255,0.3)]">
                <div className="w-full h-full bg-white rounded-full"></div>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col bg-black">
            <div className="flex-1 relative flex flex-col items-center justify-center p-6">
              <p className="text-emerald-400 font-black uppercase tracking-widest text-xs mb-4">
                Cropped Preview
              </p>
              <img 
                src={capturedFrame} 
                alt="Cropped Preview"
                className={`max-w-full max-h-[65vh] object-contain shadow-2xl border-4 border-white/20 ${
                  cameraConfig.overlayType === 'oval' ? 'rounded-[50%] w-64 h-80 object-cover' : 'rounded-2xl'
                }`} 
              />
            </div>
            <div className="bg-slate-900 pb-12 pt-6 px-6 shrink-0 flex flex-col space-y-4 border-t border-slate-800">
              <p className="text-center text-white font-bold text-sm">Is this cropped photo clear and readable?</p>
              <div className="flex space-x-4">
                <button onClick={() => setCapturedFrame(null)} className="flex-1 py-4 bg-slate-800 text-white font-bold rounded-2xl active:scale-95 transition-transform border border-slate-700">
                  Retake
                </button>
                <button onClick={confirmPhoto} className="flex-1 py-4 bg-angkasBlue text-white font-black rounded-2xl active:scale-95 transition-transform shadow-lg">
                  Proceed
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-slate-50 flex flex-col shadow-2xl relative">
      
      {/* Dynamic Header */}
      <div className="bg-angkasBlue p-4 pt-safe text-white flex items-center justify-between shadow-md shrink-0 z-20">
        <button onClick={() => step === 1 ? navigate(-1) : setStep(step - 1)} className="p-2 hover:bg-white/20 rounded-full transition-colors active:scale-90">
          <IoArrowBack className="text-xl" />
        </button>
        <div className="flex items-center space-x-1">
          {[1, 2, 3, 4, 5].map(i => (
            <div key={i} className={`h-2 rounded-full transition-all ${step >= i ? 'w-6 bg-white shadow-[0_0_10px_rgba(255,255,255,0.8)]' : 'w-2 bg-white/30'}`}></div>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6 relative z-10">
        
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

            {/* THE FIX: Matching Vertical Oval Preview (w-32 h-40 rounded-[50%]) */}
            <div className="flex flex-col items-center mb-8">
              <div className="relative">
                <div 
                  onClick={() => startCamera('profilePic', 'oval', 'user')}
                  className="w-32 h-40 bg-slate-200 rounded-[50%] border-4 border-white shadow-xl flex items-center justify-center overflow-hidden cursor-pointer"
                >
                  {previews.profilePic ? (
                    <img src={previews.profilePic} alt="Selfie Preview" className="w-full h-full object-cover" />
                  ) : (
                    <IoCamera className="text-4xl text-slate-400" />
                  )}
                </div>
                <button 
                  type="button"
                  onClick={() => startCamera('profilePic', 'oval', 'user')} 
                  className="absolute bottom-1 right-0 bg-angkasBlue w-11 h-11 rounded-full border-2 border-white flex items-center justify-center shadow-lg active:scale-95 transition-transform"
                >
                  <IoCamera className="text-white text-lg" />
                </button>
              </div>
              <p className="text-[10px] font-bold text-slate-400 mt-3 uppercase tracking-widest">Required: Live Oval Portrait</p>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 ml-1">First Name *</label>
                  <input 
                    type="text" 
                    placeholder="e.g. Juan" 
                    value={formData.firstName} 
                    onChange={e => handleInputChange('firstName', e.target.value)} 
                    className="w-full p-4 bg-white border border-slate-200 rounded-2xl font-bold outline-none focus:border-angkasBlue" 
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 ml-1">Last Name *</label>
                  <input 
                    type="text" 
                    placeholder="e.g. Dela Cruz" 
                    value={formData.lastName} 
                    onChange={e => handleInputChange('lastName', e.target.value)} 
                    className="w-full p-4 bg-white border border-slate-200 rounded-2xl font-bold outline-none focus:border-angkasBlue" 
                  />
                </div>
              </div>
              
              {/* STRICT EMAIL REQUIREMENT WITH EXAMPLE PLACEHOLDER */}
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 ml-1">
                  Official Email Address * <span className="text-emerald-600">(Login Credentials Sent Here)</span>
                </label>
                <input 
                  type="email" 
                  placeholder="e.g. juandelacruz@gmail.com" 
                  value={formData.email} 
                  onChange={e => handleInputChange('email', e.target.value)} 
                  className="w-full p-4 bg-white border border-slate-200 rounded-2xl font-bold outline-none focus:border-angkasBlue" 
                />
                {formData.email && !isValidEmail(formData.email) && (
                  <p className="text-[11px] font-bold text-red-500 mt-1 ml-1">Please enter a valid email address (e.g. juandelacruz@gmail.com).</p>
                )}
              </div>
              
              {/* HYBRID SEARCHABLE DROPDOWN */}
              <div className="relative">
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 ml-1">Calasiao Barangay *</label>
                <div className="relative flex items-center">
                  <IoSearch className="absolute left-4 text-slate-400" />
                  <input 
                    type="text" 
                    placeholder="Select or Search Barangay..." 
                    value={brgySearch} 
                    onChange={e => { 
                      setBrgySearch(e.target.value); 
                      setFormData({...formData, address: ''}); 
                      setShowBrgyDropdown(true); 
                    }}
                    onFocus={() => setShowBrgyDropdown(true)}
                    onBlur={() => setTimeout(() => setShowBrgyDropdown(false), 200)}
                    className="w-full pl-11 pr-10 p-4 bg-white border border-slate-200 rounded-2xl font-bold text-slate-700 outline-none focus:border-angkasBlue shadow-sm"
                  />
                  {brgySearch && (
                    <button type="button" onClick={() => { setBrgySearch(''); setFormData({...formData, address: ''}); }} className="absolute right-4 text-slate-400 p-1">
                      <IoClose />
                    </button>
                  )}
                </div>
                
                {showBrgyDropdown && (
                  <ul className="absolute z-50 w-full mt-2 bg-white border border-slate-200 rounded-2xl shadow-2xl max-h-48 overflow-y-auto divide-y divide-slate-100">
                    {filteredBrgys.length > 0 ? filteredBrgys.map(brgy => (
                      <li 
                        key={brgy} 
                        onMouseDown={() => {
                          setBrgySearch(brgy); 
                          setFormData({...formData, address: `${brgy}, Calasiao`}); 
                          setShowBrgyDropdown(false); 
                        }}
                        className="p-4 text-sm font-bold text-slate-700 hover:bg-emerald-50 active:bg-emerald-100 cursor-pointer transition-colors"
                      >
                        {brgy}
                      </li>
                    )) : (
                      <li className="p-4 text-sm font-bold text-slate-400 text-center bg-slate-50 italic">No barangay found</li>
                    )}
                  </ul>
                )}
              </div>

              <button 
                disabled={
                  loading ||
                  formData.firstName.trim().length < 2 || 
                  formData.lastName.trim().length < 2 || 
                  !isValidEmail(formData.email) || 
                  !formData.address || 
                  !previews.profilePic
                } 
                onClick={nextStep} 
                className="w-full bg-angkasBlue text-white font-black py-4 rounded-2xl shadow-lg mt-6 active:scale-[0.98] transition-all disabled:opacity-50"
              >
                {loading ? 'Verifying Email...' : 'Proceed'}
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: LTO DRIVER'S LICENSE */}
        {step === 2 && (
          <div className="animate-slide-left pb-10">
            <h1 className="text-2xl font-black text-slate-900 mb-1">Driver's License</h1>
            <p className="text-slate-500 font-medium text-sm mb-6">Take a clear picture of your Professional Driver's License inside the rectangle.</p>

            <div className="mb-6">
              <button type="button" onClick={() => startCamera('licensePic', 'landscape', 'environment')} className="w-full h-48 bg-slate-200 border-2 border-dashed border-slate-400 rounded-2xl flex flex-col items-center justify-center relative overflow-hidden active:scale-[0.98] transition-transform shadow-inner group">
                {previews.licensePic ? (
                  <>
                    <img src={previews.licensePic} alt="Cropped License" className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-black/35 flex flex-col items-center justify-center drop-shadow-md">
                      <IoCamera className="text-white text-3xl mb-1" />
                      <span className="text-white font-black uppercase tracking-widest text-[10px]">Retake Cropped Photo</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="w-16 h-10 border-2 border-slate-400 rounded mb-2 flex items-center justify-center bg-slate-100"><IoCamera className="text-slate-400 text-xl" /></div>
                    <span className="text-sm font-bold text-slate-500">Tap to Launch Camera</span>
                  </>
                )}
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 ml-1">License Number *</label>
                <input type="text" placeholder="A01-23-456789" value={formData.licenseNo} onChange={e => handleInputChange('licenseNo', e.target.value)} className="w-full p-4 bg-white border border-slate-200 rounded-2xl font-black tracking-widest outline-none focus:border-angkasBlue" />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 ml-1">Expiry Date (2026–2036) *</label>
                <input type="date" value={formData.licenseExpiry} onChange={e => handleInputChange('licenseExpiry', e.target.value)} min={new Date().toISOString().split('T')[0]} max="2036-12-31" className="w-full p-4 bg-white border border-slate-200 rounded-2xl font-bold text-slate-700 outline-none focus:border-angkasBlue" />
              </div>
              <button disabled={loading || !formData.licenseNo || !formData.licenseExpiry || !previews.licensePic} onClick={nextStep} className="w-full bg-angkasBlue text-white font-black py-4 rounded-2xl shadow-lg mt-6 active:scale-[0.98] transition-all disabled:opacity-50">
                {loading ? 'Verifying License...' : 'Proceed'}
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: SEPARATE LTO OFFICIAL RECEIPT (OR) & CERTIFICATE OF REGISTRATION (CR) UPLOADS */}
        {step === 3 && (
          <div className="animate-slide-left pb-10">
            <h1 className="text-2xl font-black text-slate-900 mb-1">LTO OR & CR Documents</h1>
            <p className="text-slate-500 font-medium text-sm mb-6">
              Upload clear images or LTO portal PDFs for both your Official Receipt (OR) and Certificate of Registration (CR).
            </p>

            <div className="space-y-4 mb-6">
              {/* SLOT 1: OFFICIAL RECEIPT (OR) */}
              <div className={`p-4 rounded-2xl border-2 transition-all ${previews.orPic ? 'bg-emerald-50/40 border-emerald-500' : 'bg-white border-dashed border-slate-300'}`}>
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-widest text-angkasBlue block">Document 1 of 2</span>
                    <h3 className="text-sm font-black text-slate-800">LTO Official Receipt (OR) *</h3>
                  </div>
                  {previews.orPic && (
                    <span className="bg-emerald-500 text-white text-[10px] font-black uppercase px-2.5 py-1 rounded-full flex items-center shadow-sm">
                      <IoCheckmarkCircle className="mr-1 text-xs" /> Attached
                    </span>
                  )}
                </div>

                {previews.orPic && (
                  <div className="mb-3 w-full h-36 bg-slate-900 rounded-xl overflow-hidden flex items-center justify-center border border-slate-200">
                    {pdfFlags.orPic ? (
                      <div className="flex flex-col items-center text-white p-3">
                        <IoDocumentText className="text-4xl text-emerald-400 mb-1" />
                        <span className="font-black text-xs">OR PDF Document Attached</span>
                      </div>
                    ) : (
                      <img src={previews.orPic} alt="OR Preview" className="w-full h-full object-cover" />
                    )}
                  </div>
                )}

                <label className="w-full py-3.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl flex items-center justify-center space-x-2 cursor-pointer active:scale-95 transition-all font-black text-xs uppercase tracking-wider">
                  <IoDocumentText className="text-lg text-angkasBlue" />
                  <span>{previews.orPic ? 'Replace Official Receipt (OR)' : 'Upload Official Receipt (Image / PDF)'}</span>
                  <input type="file" accept="image/*,.pdf" onChange={(e) => handleManualUpload('orPic', e)} className="hidden" />
                </label>
              </div>

              {/* SLOT 2: CERTIFICATE OF REGISTRATION (CR) */}
              <div className={`p-4 rounded-2xl border-2 transition-all ${previews.crPic ? 'bg-emerald-50/40 border-emerald-500' : 'bg-white border-dashed border-slate-300'}`}>
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-widest text-angkasBlue block">Document 2 of 2</span>
                    <h3 className="text-sm font-black text-slate-800">Certificate of Registration (CR) *</h3>
                  </div>
                  {previews.crPic && (
                    <span className="bg-emerald-500 text-white text-[10px] font-black uppercase px-2.5 py-1 rounded-full flex items-center shadow-sm">
                      <IoCheckmarkCircle className="mr-1 text-xs" /> Attached
                    </span>
                  )}
                </div>

                {previews.crPic && (
                  <div className="mb-3 w-full h-36 bg-slate-900 rounded-xl overflow-hidden flex items-center justify-center border border-slate-200">
                    {pdfFlags.crPic ? (
                      <div className="flex flex-col items-center text-white p-3">
                        <IoDocumentText className="text-4xl text-emerald-400 mb-1" />
                        <span className="font-black text-xs">CR PDF Document Attached</span>
                      </div>
                    ) : (
                      <img src={previews.crPic} alt="CR Preview" className="w-full h-full object-cover" />
                    )}
                  </div>
                )}

                <label className="w-full py-3.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl flex items-center justify-center space-x-2 cursor-pointer active:scale-95 transition-all font-black text-xs uppercase tracking-wider">
                  <IoDocumentText className="text-lg text-angkasBlue" />
                  <span>{previews.crPic ? 'Replace Certificate of Registration (CR)' : 'Upload Certificate of Registration (Image / PDF)'}</span>
                  <input type="file" accept="image/*,.pdf" onChange={(e) => handleManualUpload('crPic', e)} className="hidden" />
                </label>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 ml-1">Plate Number / MV File *</label>
                <input type="text" placeholder="ABC-1234" value={formData.plateNo} onChange={e => handleInputChange('plateNo', e.target.value)} className="w-full p-4 bg-white border border-slate-200 rounded-2xl font-black tracking-widest outline-none focus:border-angkasBlue" />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 ml-1">Registration Expiry (2026–2036) *</label>
                <input type="date" value={formData.orCrExpiry} onChange={e => handleInputChange('orCrExpiry', e.target.value)} min={new Date().toISOString().split('T')[0]} max="2036-12-31" className="w-full p-4 bg-white border border-slate-200 rounded-2xl font-bold text-slate-700 outline-none focus:border-angkasBlue" />
              </div>
              <button disabled={loading || !formData.plateNo || !formData.orCrExpiry || !previews.orPic || !previews.crPic} onClick={nextStep} className="w-full bg-angkasBlue text-white font-black py-4 rounded-2xl shadow-lg mt-6 active:scale-[0.98] transition-all disabled:opacity-50">
                {loading ? 'Verifying Plate No...' : 'Proceed'}
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: FRANCHISE PERMIT */}
        {step === 4 && (
          <div className="animate-slide-left pb-10">
            <h1 className="text-2xl font-black text-slate-900 mb-1">Franchise Permit</h1>
            <p className="text-slate-500 font-medium text-sm mb-6">Scan your local Calasiao MTOP Franchise Permit inside the vertical frame.</p>

            <div className="mb-6">
              <button type="button" onClick={() => startCamera('franchisePic', 'portrait', 'environment')} className="w-full h-64 bg-slate-200 border-2 border-dashed border-slate-400 rounded-2xl flex flex-col items-center justify-center relative overflow-hidden active:scale-[0.98] transition-transform shadow-inner group">
                {previews.franchisePic ? (
                  <>
                    <img src={previews.franchisePic} alt="Cropped Permit" className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-black/35 flex flex-col items-center justify-center drop-shadow-md">
                      <IoCamera className="text-white text-3xl mb-1" />
                      <span className="text-white font-black uppercase tracking-widest text-[10px]">Retake Cropped Photo</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="w-12 h-16 border-2 border-slate-400 rounded mb-2 flex items-center justify-center bg-slate-100"><IoCamera className="text-slate-400 text-xl" /></div>
                    <span className="text-sm font-bold text-slate-500">Tap to Launch Camera</span>
                  </>
                )}
              </button>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 ml-1">Body No. *</label>
                  <input type="text" placeholder="0143" value={formData.bodyNo} onChange={e => handleInputChange('bodyNo', e.target.value)} className="w-full p-4 bg-white border border-slate-200 rounded-2xl font-black tracking-widest outline-none focus:border-angkasBlue" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 ml-1">Permit Expiry (2026–2036) *</label>
                  <input type="date" value={formData.franchisePermitExpiry} onChange={e => handleInputChange('franchisePermitExpiry', e.target.value)} min={new Date().toISOString().split('T')[0]} max="2036-12-31" className="w-full p-4 bg-white border border-slate-200 rounded-2xl font-bold text-slate-700 outline-none focus:border-angkasBlue" />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 ml-1">Tricycle Color & Make *</label>
                <input type="text" placeholder="e.g. Red Honda TMX 125" value={formData.tricycleColor} onChange={e => handleInputChange('tricycleColor', e.target.value)} className="w-full p-4 bg-white border border-slate-200 rounded-2xl font-bold outline-none focus:border-angkasBlue" />
              </div>
              <button disabled={loading || !formData.bodyNo || !formData.franchisePermitExpiry || !formData.tricycleColor || !previews.franchisePic} onClick={nextStep} className="w-full bg-angkasBlue text-white font-black py-4 rounded-2xl shadow-lg mt-6 active:scale-[0.98] transition-all disabled:opacity-50">
                {loading ? 'Verifying Body No...' : 'Review Application'}
              </button>
            </div>
          </div>
        )}

        {/* STEP 5: FINAL REVIEW WITH LABELED PHOTOS & TAP-TO-ZOOM LIGHTBOX */}
        {step === 5 && (
          <div className="animate-slide-left pb-10">
            <h1 className="text-2xl font-black text-slate-900 mb-1">Final Review</h1>
            <p className="text-slate-500 font-medium text-sm mb-4">Tap any photo below to enlarge and verify that your typed inputs match your documents.</p>

            <div className="bg-red-50 border border-red-200 rounded-2xl p-4 mb-6 shadow-sm">
              <p className="text-red-700 font-bold text-xs flex items-center">
                <IoWarning className="text-lg mr-2 shrink-0" /> Any mismatch between your typed details and document photos will result in immediate rejection by POSO.
              </p>
            </div>

            <div className="space-y-4 mb-8">
              {/* 1. IDENTITY & SELFIE CARD */}
              <div 
                onClick={() => setLightbox({ isOpen: true, title: 'Live Portrait Selfie', subtitle: `${formData.firstName} ${formData.lastName} • ${formData.email}`, src: previews.profilePic, isPdf: false })}
                className="bg-white border border-slate-200 p-4 rounded-2xl shadow-sm flex items-center justify-between cursor-pointer active:scale-[0.99] transition-transform"
              >
                <div className="pr-3">
                  <span className="inline-block bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-md mb-1">
                    1. Live Selfie Portrait
                  </span>
                  <p className="font-black text-base text-slate-800">{formData.firstName} {formData.lastName}</p>
                  <p className="text-xs font-bold text-slate-500">{formData.email}</p>
                  <p className="text-[11px] font-bold text-slate-400 mt-0.5">{formData.address}</p>
                </div>
                <div className="flex flex-col items-center shrink-0">
                  <div className="relative">
                    <img src={previews.profilePic} alt="Selfie" className="w-16 h-20 object-cover rounded-[50%] shadow-sm border-2 border-slate-200" />
                    <div className="absolute bottom-0 right-0 bg-slate-900/80 text-white p-1 rounded-full">
                      <IoExpand className="text-xs" />
                    </div>
                  </div>
                  <span className="text-[9px] font-black text-angkasBlue uppercase tracking-wider mt-1">Tap to Review</span>
                </div>
              </div>

              {/* 2. FRANCHISE PERMIT CARD */}
              <div 
                onClick={() => setLightbox({ isOpen: true, title: 'Calasiao Franchise Permit', subtitle: `Body No: ${formData.bodyNo} • Exp: ${formData.franchisePermitExpiry}`, src: previews.franchisePic, isPdf: false })}
                className="bg-white border border-slate-200 p-4 rounded-2xl shadow-sm flex items-center justify-between cursor-pointer active:scale-[0.99] transition-transform"
              >
                <div className="pr-3">
                  <span className="inline-block bg-amber-50 text-amber-800 border border-amber-200 text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-md mb-1">
                    2. Franchise Permit Photo
                  </span>
                  <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Body Number</p>
                  <p className="font-black text-lg text-slate-800">{formData.bodyNo}</p>
                  <p className="text-[11px] font-bold text-slate-500">Expires: {formData.franchisePermitExpiry}</p>
                </div>
                <div className="flex flex-col items-center shrink-0">
                  <div className="relative">
                    <img src={previews.franchisePic} alt="Franchise Permit" className="w-16 h-20 object-cover rounded-lg shadow-sm border border-slate-200" />
                    <div className="absolute bottom-1 right-1 bg-slate-900/80 text-white p-1 rounded-md">
                      <IoExpand className="text-xs" />
                    </div>
                  </div>
                  <span className="text-[9px] font-black text-angkasBlue uppercase tracking-wider mt-1">Tap to Review</span>
                </div>
              </div>

              {/* 3A. LTO OFFICIAL RECEIPT (OR) CARD */}
              <div 
                onClick={() => setLightbox({ isOpen: true, title: 'LTO Official Receipt (OR)', subtitle: `Plate / MV: ${formData.plateNo} • Exp: ${formData.orCrExpiry}`, src: previews.orPic, isPdf: pdfFlags.orPic })}
                className="bg-white border border-slate-200 p-4 rounded-2xl shadow-sm flex items-center justify-between cursor-pointer active:scale-[0.99] transition-transform"
              >
                <div className="pr-3">
                  <span className="inline-block bg-blue-50 text-blue-700 border border-blue-200 text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-md mb-1">
                    3A. LTO Official Receipt (OR)
                  </span>
                  <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Plate / MV File</p>
                  <p className="font-black text-lg text-slate-800">{formData.plateNo}</p>
                  <p className="text-[11px] font-bold text-slate-500">Expires: {formData.orCrExpiry}</p>
                </div>
                <div className="flex flex-col items-center shrink-0">
                  <div className="relative">
                    {pdfFlags.orPic ? (
                      <div className="w-20 h-16 bg-slate-100 rounded-lg border border-slate-200 flex flex-col items-center justify-center">
                        <IoDocumentText className="text-2xl text-angkasBlue" />
                        <span className="text-[8px] font-black uppercase text-slate-600">OR PDF</span>
                      </div>
                    ) : (
                      <img src={previews.orPic} alt="LTO OR" className="w-20 h-16 object-cover rounded-lg shadow-sm border border-slate-200" />
                    )}
                    <div className="absolute bottom-1 right-1 bg-slate-900/80 text-white p-1 rounded-md">
                      <IoExpand className="text-xs" />
                    </div>
                  </div>
                  <span className="text-[9px] font-black text-angkasBlue uppercase tracking-wider mt-1">Tap to Review</span>
                </div>
              </div>

              {/* 3B. LTO CERTIFICATE OF REGISTRATION (CR) CARD */}
              <div 
                onClick={() => setLightbox({ isOpen: true, title: 'LTO Certificate of Registration (CR)', subtitle: `Plate / MV: ${formData.plateNo} • Exp: ${formData.orCrExpiry}`, src: previews.crPic, isPdf: pdfFlags.crPic })}
                className="bg-white border border-slate-200 p-4 rounded-2xl shadow-sm flex items-center justify-between cursor-pointer active:scale-[0.99] transition-transform"
              >
                <div className="pr-3">
                  <span className="inline-block bg-indigo-50 text-indigo-700 border border-indigo-200 text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-md mb-1">
                    3B. Certificate of Registration (CR)
                  </span>
                  <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Plate / MV File</p>
                  <p className="font-black text-lg text-slate-800">{formData.plateNo}</p>
                  <p className="text-[11px] font-bold text-slate-500">Expires: {formData.orCrExpiry}</p>
                </div>
                <div className="flex flex-col items-center shrink-0">
                  <div className="relative">
                    {pdfFlags.crPic ? (
                      <div className="w-20 h-16 bg-slate-100 rounded-lg border border-slate-200 flex flex-col items-center justify-center">
                        <IoDocumentText className="text-2xl text-angkasBlue" />
                        <span className="text-[8px] font-black uppercase text-slate-600">CR PDF</span>
                      </div>
                    ) : (
                      <img src={previews.crPic} alt="LTO CR" className="w-20 h-16 object-cover rounded-lg shadow-sm border border-slate-200" />
                    )}
                    <div className="absolute bottom-1 right-1 bg-slate-900/80 text-white p-1 rounded-md">
                      <IoExpand className="text-xs" />
                    </div>
                  </div>
                  <span className="text-[9px] font-black text-angkasBlue uppercase tracking-wider mt-1">Tap to Review</span>
                </div>
              </div>

              {/* 4. LTO DRIVER'S LICENSE CARD */}
              <div 
                onClick={() => setLightbox({ isOpen: true, title: "LTO Driver's License", subtitle: `License No: ${formData.licenseNo} • Exp: ${formData.licenseExpiry}`, src: previews.licensePic, isPdf: false })}
                className="bg-white border border-slate-200 p-4 rounded-2xl shadow-sm flex items-center justify-between cursor-pointer active:scale-[0.99] transition-transform"
              >
                <div className="pr-3">
                  <span className="inline-block bg-purple-50 text-purple-700 border border-purple-200 text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-md mb-1">
                    4. Driver's License Photo
                  </span>
                  <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">License Number</p>
                  <p className="font-black text-lg text-slate-800">{formData.licenseNo}</p>
                  <p className="text-[11px] font-bold text-slate-500">Expires: {formData.licenseExpiry}</p>
                </div>
                <div className="flex flex-col items-center shrink-0">
                  <div className="relative">
                    <img src={previews.licensePic} alt="Driver License" className="w-20 h-16 object-cover rounded-lg shadow-sm border border-slate-200" />
                    <div className="absolute bottom-1 right-1 bg-slate-900/80 text-white p-1 rounded-md">
                      <IoExpand className="text-xs" />
                    </div>
                  </div>
                  <span className="text-[9px] font-black text-angkasBlue uppercase tracking-wider mt-1">Tap to Review</span>
                </div>
              </div>
            </div>

            <button onClick={submitApplication} disabled={loading} className="w-full bg-angkasBlue text-white font-black py-4 rounded-2xl shadow-[0_10px_30px_rgba(0,177,79,0.3)] active:scale-[0.98] transition-all flex items-center justify-center">
              {loading ? <span className="animate-pulse">Transmitting to POSO Vault...</span> : "Submit Application for POSO Clearance"}
            </button>
          </div>
        )}

      </div>

      {/* === FULL-SCREEN DOCUMENT INSPECTION LIGHTBOX MODAL === */}
      {lightbox.isOpen && (
        <div className="fixed inset-0 z-[9999] bg-black/95 flex flex-col justify-between p-6 pt-14 pb-10 animate-fade-in">
          <div className="flex justify-between items-center text-white border-b border-white/10 pb-4">
            <div>
              <h3 className="font-black text-lg">{lightbox.title}</h3>
              <p className="text-xs font-bold text-emerald-400">{lightbox.subtitle}</p>
            </div>
            <button 
              type="button"
              onClick={() => setLightbox({ isOpen: false, title: '', subtitle: '', src: '', isPdf: false })} 
              className="p-3 bg-white/10 rounded-full text-white active:scale-90 transition-transform"
            >
              <IoClose className="text-2xl" />
            </button>
          </div>

          <div className="flex-1 flex items-center justify-center overflow-auto my-4">
            {lightbox.isPdf ? (
              <iframe src={lightbox.src} title="PDF Preview" className="w-full h-full bg-white rounded-2xl" />
            ) : (
              <img src={lightbox.src} alt={lightbox.title} className="max-w-full max-h-full object-contain rounded-2xl shadow-2xl" />
            )}
          </div>

          <button 
            type="button"
            onClick={() => setLightbox({ isOpen: false, title: '', subtitle: '', src: '', isPdf: false })} 
            className="w-full py-4 bg-angkasBlue text-white font-black rounded-2xl shadow-lg active:scale-95 transition-transform"
          >
            Close Preview
          </button>
        </div>
      )}
    </div>
  );
}

export default DriverOnboardingWizard;