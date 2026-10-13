import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { IoArrowBack, IoPerson, IoCall, IoMail, IoShieldCheckmark, IoPencil, IoSave, IoLockClosed, IoCamera, IoEye, IoEyeOff } from "react-icons/io5"; 
import CustomModal from './CustomModal'; // === IMPORTED MODAL SYSTEM ===

function ProfileScreen() {
  const navigate = useNavigate();
  
  const [user, setUser] = useState(null);
  const [stats, setStats] = useState({ totalRides: 0 });
  
  // === ALERT MODAL STATE ===
  const [modalConfig, setModalConfig] = useState({ isOpen: false, type: 'info', title: '', message: '' });
  const closeAlertModal = () => setModalConfig({ ...modalConfig, isOpen: false });
  const showModal = (type, title, message) => setModalConfig({ isOpen: true, type, title, message });

  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({ firstName: "", lastName: "", email: "" });
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingPic, setIsUploadingPic] = useState(false);

  // === NEW FEATURE: CHANGE PASSWORD STATE ===
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [pwdForm, setPwdForm] = useState({ current: '', new: '', confirm: '' });
  const [showPwd, setShowPwd] = useState(false);
  const [pwdLoading, setPwdLoading] = useState(false);

  useEffect(() => {
    const storedUser = localStorage.getItem("user");
    if (storedUser) {
      const parsedUser = JSON.parse(storedUser);
      setUser(parsedUser);
      setEditForm({ 
        firstName: parsedUser.firstName, 
        lastName: parsedUser.lastName, 
        email: parsedUser.email 
      });

      axios.get(`https://tricycheck-api.onrender.com/api/bookings/history/${parsedUser.id}`)
        .then(response => {
           const completedRides = response.data.filter(ride => ride.status === 'completed');
           setStats(prev => ({ ...prev, totalRides: completedRides.length }));
        })
        .catch(err => console.error("Error fetching stats:", err));
    } else {
        navigate('/login');
    }
  }, [navigate]);

  const handleImageUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('image', file);
    formData.append('userId', user.id);

    setIsUploadingPic(true);
    try {
      const response = await axios.post('https://tricycheck-api.onrender.com/api/upload/profile-pic', formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
      });
      const updatedUser = { ...user, profilePic: response.data.imageUrl };
      setUser(updatedUser);
      localStorage.setItem("user", JSON.stringify(updatedUser));
    } catch (error) {
      showModal('error', 'Upload Failed', 'Failed to upload image. Please try again.');
    } finally {
      setIsUploadingPic(false);
    }
  };

  const handleSaveProfile = async () => {
    setIsSaving(true);
    try {
      const response = await axios.put(`https://tricycheck-api.onrender.com/api/auth/update/${user.id}`, editForm);
      setUser(response.data.user);
      localStorage.setItem("user", JSON.stringify(response.data.user));
      setIsEditing(false);
      showModal('success', 'Profile Updated', 'Your profile details have been saved.');
    } catch (error) {
      showModal('error', 'Save Failed', 'Failed to save changes. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  // === NEW FEATURE: CHANGE PASSWORD EXECUTION ===
  const handleChangePassword = async () => {
    if (!pwdForm.current || !pwdForm.new || !pwdForm.confirm) {
        return showModal('warning', 'Missing Fields', 'Please fill in all password fields.');
    }
    if (pwdForm.new !== pwdForm.confirm) {
        return showModal('warning', 'Password Mismatch', 'New passwords do not match.');
    }
    setPwdLoading(true);
    try {
      await axios.put(`https://tricycheck-api.onrender.com/api/auth/change-password`, {
        userId: user.id,
        currentPassword: pwdForm.current,
        newPassword: pwdForm.new
      });
      setShowPasswordModal(false);
      setPwdForm({ current: '', new: '' });
      showModal('success', 'Security Updated', 'Your password has been changed successfully.');
    } catch (error) {
      showModal('error', 'Update Failed', error.response?.data?.error || "Failed to update password.");
    } finally {
      setPwdLoading(false);
    }
  };

  if (!user) return <div className="p-10 text-center font-bold text-gray-400">Loading profile...</div>;

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-gray-50 flex flex-col shadow-2xl relative">
      
      {/* HEADER */}
      {/* === THE FIX: HARDWARE SAFE AREA PADDING (MATCHING HISTORY SCREEN) === */}
      <div className="bg-angkasBlue p-4 pt-safe text-white flex items-center justify-between shadow-md shrink-0">
        <div className="flex items-center">
            <button onClick={() => navigate(-1)} className="p-2 mr-2 hover:bg-white/20 rounded-full transition-colors">
            <IoArrowBack className="text-xl" />
            </button>
            <h1 className="text-lg font-bold">My Profile</h1>
        </div>
        
        {isEditing ? (
            <button onClick={handleSaveProfile} disabled={isSaving} className="flex items-center space-x-1 bg-white text-angkasBlue px-3 py-1.5 rounded-full font-bold text-sm shadow-sm hover:bg-gray-100">
                {isSaving ? <span className="animate-spin">⏳</span> : <><IoSave /> <span>Save</span></>}
            </button>
        ) : (
            <button onClick={() => setIsEditing(true)} className="flex items-center space-x-1 bg-white/20 text-white px-3 py-1.5 rounded-full font-bold text-sm hover:bg-white/30 transition-colors">
                <IoPencil /> <span>Edit</span>
            </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="bg-white p-6 rounded-b-3xl shadow-sm mb-6 flex flex-col items-center transition-all">
            <div className="relative mb-4 group cursor-pointer">
                <input 
                    type="file" accept="image/*" onChange={handleImageUpload} disabled={isUploadingPic}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20" title="Tap to change photo"
                />
                <div className="w-24 h-24 bg-emerald-50 rounded-full flex items-center justify-center border-4 border-white shadow-lg text-angkasBlue overflow-hidden relative z-10">
                    {isUploadingPic ? <span className="text-xs font-bold animate-pulse text-emerald-400">Loading...</span> : user.profilePic ? <img src={user.profilePic} alt="Profile" className="w-full h-full object-cover" /> : <IoPerson className="text-4xl" />}
                </div>
                <div className="absolute bottom-0 right-0 bg-angkasBlue w-7 h-7 rounded-full border-2 border-white flex items-center justify-center z-10 shadow-sm pointer-events-none transition-transform group-hover:scale-110">
                   <IoCamera className="text-white text-[10px]" />
                </div>
            </div>

            {isEditing ? (
                <div className="flex space-x-2 w-3/4 animate-fade-in">
                    <input type="text" value={editForm.firstName} onChange={e => setEditForm({...editForm, firstName: e.target.value})} className="w-1/2 bg-gray-50 border border-emerald-300 rounded-lg p-2 text-center font-bold text-gray-900 outline-none focus:ring-2 focus:ring-angkasBlue" />
                    <input type="text" value={editForm.lastName} onChange={e => setEditForm({...editForm, lastName: e.target.value})} className="w-1/2 bg-gray-50 border border-emerald-300 rounded-lg p-2 text-center font-bold text-gray-900 outline-none focus:ring-2 focus:ring-angkasBlue" />
                </div>
            ) : (
                <h2 className="text-2xl font-black text-gray-900 capitalize animate-fade-in">{user.firstName} {user.lastName}</h2>
            )}

            <p className="text-sm font-bold text-angkasBlue bg-emerald-50 px-3 py-1 rounded-full mt-3 uppercase tracking-wide flex items-center">
                <IoShieldCheckmark className="mr-1" /> Verified {user.role}
            </p>
        </div>

        <div className="px-4 space-y-6">
           <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 space-y-4">
              <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Account Details</p>
              
              <div className="flex items-center space-x-4">
                 <div className="w-10 h-10 bg-gray-50 rounded-full flex items-center justify-center text-gray-400 border border-gray-100 shrink-0"><IoCall /></div>
                 <div className="flex-1">
                    <p className="text-xs text-gray-400">Mobile Number</p>
                    <p className="font-bold text-gray-500 flex items-center space-x-2"><span>{user.phone}</span><IoLockClosed className="text-gray-300 text-xs" title="Locked" /></p>
                 </div>
              </div>

              <div className="border-t border-gray-100"></div>

              <div className="flex items-center space-x-4 pt-2">
                 <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors ${isEditing ? 'bg-emerald-50 text-angkasBlue' : 'bg-orange-50 text-orange-500'}`}><IoMail /></div>
                 <div className="flex-1">
                    <p className="text-xs text-gray-400 mb-1">Email Address</p>
                    {isEditing ? <input type="email" value={editForm.email} onChange={e => setEditForm({...editForm, email: e.target.value})} className="w-full bg-gray-50 border border-emerald-300 rounded-lg p-2 text-sm font-bold text-gray-900 outline-none focus:ring-2 focus:ring-angkasBlue animate-fade-in" /> : <p className="font-bold text-gray-800 animate-fade-in truncate">{user.email || 'No email provided'}</p>}
                 </div>
              </div>

              <div className="border-t border-gray-100"></div>
              
              {/* === NEW FEATURE: CHANGE PASSWORD BUTTON === */}
              <button 
                onClick={() => setShowPasswordModal(true)} 
                className="w-full bg-slate-50 text-slate-600 font-bold py-3.5 rounded-xl border border-slate-200 hover:bg-slate-100 active:scale-95 transition-all flex items-center justify-center space-x-2 mt-2"
              >
                <IoLockClosed className="text-lg" /> <span>Change Security Password</span>
              </button>

           </div>

        </div>
      </div>

      {/* === CHANGE PASSWORD OVERLAY MODAL === */}
      {showPasswordModal && (
        <div className="absolute inset-0 z-[500] flex flex-col justify-end">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setShowPasswordModal(false)}></div>
          <div className="bg-white rounded-t-3xl shadow-2xl w-full p-6 animate-slide-up z-10">
             <h3 className="text-xl font-black text-slate-800 mb-2">Update Password</h3>
             <p className="text-xs font-medium text-slate-500 mb-6">Create a new secure password for your account.</p>
             
             {/* === THE FIX: F1 PASSWORD EYE TOGGLE & CONFIRM FIELD === */}
             <div className="relative mb-4">
                 <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Current Password</label>
                 <input type={showPwd ? "text" : "password"} placeholder="••••••••" value={pwdForm.current} onChange={e => setPwdForm({...pwdForm, current: e.target.value})} className="w-full p-3.5 pr-12 bg-gray-50 border border-slate-200 rounded-xl font-bold outline-none focus:border-angkasBlue" />
                 <button type="button" onClick={() => setShowPwd(!showPwd)} className="absolute right-4 top-[30px] text-xl text-slate-400 hover:text-angkasBlue transition-colors">
                     {showPwd ? <IoEyeOff /> : <IoEye />}
                 </button>
             </div>

             <div className="relative mb-4">
                 <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">New Password</label>
                 <input type={showPwd ? "text" : "password"} placeholder="••••••••" value={pwdForm.new} onChange={e => setPwdForm({...pwdForm, new: e.target.value})} className="w-full p-3.5 pr-12 bg-gray-50 border border-slate-200 rounded-xl font-bold outline-none focus:border-angkasBlue" />
             </div>

             <div className="relative mb-6">
                 <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Confirm New Password</label>
                 <input type={showPwd ? "text" : "password"} placeholder="••••••••" value={pwdForm.confirm} onChange={e => setPwdForm({...pwdForm, confirm: e.target.value})} className="w-full p-3.5 pr-12 bg-gray-50 border border-slate-200 rounded-xl font-bold outline-none focus:border-angkasBlue" />
             </div>
             
             <div className="flex space-x-3 pb-safe">
               <button onClick={() => setShowPasswordModal(false)} className="flex-1 py-3.5 rounded-xl font-bold bg-slate-100 text-slate-600 hover:bg-slate-200">Cancel</button>
               {/* === THE FIX: Fat-Finger Password Save & Emerald Glow === */}
               <button onClick={handleChangePassword} disabled={pwdLoading} className="flex-1 py-4 rounded-2xl font-black bg-angkasBlue text-white hover:bg-emerald-500 shadow-[0_8px_25px_rgba(0,177,79,0.3)] active:scale-[0.98] transition-all disabled:bg-gray-400">
                 {pwdLoading ? "Saving..." : "Update Security"}
               </button>
             </div>
          </div>
        </div>
      )}

      {/* CORE ALERTS MODAL */}
      <CustomModal 
        isOpen={modalConfig.isOpen} 
        type={modalConfig.type} 
        title={modalConfig.title} 
        message={modalConfig.message} 
        onConfirm={closeAlertModal} 
      />

    </div>
  );
}

export default ProfileScreen;