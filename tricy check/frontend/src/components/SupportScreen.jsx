import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api'; // Use our global interceptor instead of raw axios
import { IoArrowBack, IoChatbubbles, IoWarning, IoClose, IoSend, IoCheckmarkCircle } from "react-icons/io5";

function SupportScreen() {
  const navigate = useNavigate();
  
  // === THE FIX: TICKET SUBMISSION ENGINE ===
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMode, setSuccessMode] = useState(false);
  
  const [ticketForm, setTicketForm] = useState({
     type: 'General Inquiry',
     priority: 'Normal',
     description: ''
  });

  // === THE FIX: ASYMMETRIC GPS TRACKING & ROLE DETECTION ===
  const submitTicket = async () => {
      if (!ticketForm.description.trim()) return alert("Please provide a description.");
      setIsSubmitting(true);

      try {
          const user = JSON.parse(localStorage.getItem('user') || '{}');
          const currentId = user.id || user._id;
          
          // Determine if the sender is a Driver or a Passenger
          const isDriver = user.role === 'driver';
          
          // Attempt to grab their exact GPS snapshot
          let gpsSnapshot = { lat: null, lng: null };
          
          try {
             const position = await new Promise((resolve, reject) => {
                 navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 7000 });
             });
             gpsSnapshot = { lat: position.coords.latitude, lng: position.coords.longitude };
          } catch (geoErr) {
             console.warn("GPS Snapshot failed. Proceeding without location.", geoErr);
          }

          // Format payload based on who is reporting
          const payload = {
              type: ticketForm.type,
              priority: ticketForm.priority,
              description: ticketForm.description,
              location: gpsSnapshot
          };

          if (isDriver) {
              payload.driverId = currentId; // Driver is reporting
          } else {
              payload.passengerId = currentId; // Passenger is reporting
          }

          // Use 'api' instead of raw axios to trigger the JWT Assassin if needed
          await api.post('/tickets', payload);
          setSuccessMode(true);
          
      } catch (error) {
          console.error("Ticket Error:", error);
          alert("Failed to submit ticket. Please check your connection.");
      } finally {
          setIsSubmitting(false);
      }
  };

  const closeAndReset = () => {
      setIsModalOpen(false);
      setTimeout(() => {
          setSuccessMode(false);
          setTicketForm({ type: 'General Inquiry', priority: 'Normal', description: '' });
      }, 300);
  };

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-gray-50 flex flex-col shadow-2xl border-x border-gray-200 relative">
      
      {/* HEADER */}
      <div className="bg-angkasBlue px-4 pb-4 pt-10 text-white flex items-center shadow-md shrink-0">
        <button onClick={() => navigate(-1)} className="p-2 mr-2 hover:bg-white/20 rounded-full transition-colors">
          <IoArrowBack className="text-xl" />
        </button>
        <h1 className="text-lg font-bold">Support Center</h1>
      </div>

      <div className="p-4 space-y-4">
        {/* Support Card */}
        <div className="bg-white rounded-2xl p-6 shadow-sm text-center">
           <div className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center text-3xl mx-auto mb-4">👩‍💻</div>
           <h2 className="font-bold text-gray-800">How can we help?</h2>
           <p className="text-sm text-gray-500 mb-6">Our team is available 24/7</p>

           <div className="space-y-3 text-left">
             <button onClick={() => setIsModalOpen(true)} className="w-full flex items-center space-x-3 p-3 bg-slate-50 rounded-xl hover:bg-slate-100 transition-colors active:scale-[0.98]">
               <div className="text-xl"><IoChatbubbles className="text-emerald-500"/></div>
               <div className="text-left">
                 <p className="font-bold text-sm text-gray-800">Submit a Ticket</p>
                 <p className="text-xs text-emerald-500 font-medium">Report an issue to POSO</p>
               </div>
             </button>
           </div>
        </div>

        {/* Safety Section (Native Phone Dialer) */}
        <div className="space-y-3">
            <a href="tel:09123456789" className="bg-red-50 rounded-2xl p-4 border border-red-100 flex items-center space-x-4 active:scale-[0.98] transition-transform block">
               <div className="bg-white p-2 rounded-full text-red-500 shadow-sm"><IoWarning className="text-xl animate-pulse" /></div>
               <div>
                  <p className="font-bold text-red-600">POSO Emergency Hotline</p>
                  <p className="text-xs text-red-400 font-bold">Tap to instantly call local authorities</p>
               </div>
            </a>
            
            <div className="grid grid-cols-2 gap-3 mt-2">
               <a href="tel:117" className="bg-blue-50 rounded-xl p-3 border border-blue-100 flex flex-col items-center justify-center text-center active:scale-95 transition-transform">
                  <span className="text-blue-500 font-black text-lg mb-1">🚓</span>
                  <p className="font-bold text-blue-700 text-xs">Calasiao PNP</p>
                  <p className="text-[10px] text-blue-500 font-bold">117 / 911</p>
               </a>
               <a href="tel:104" className="bg-orange-50 rounded-xl p-3 border border-orange-100 flex flex-col items-center justify-center text-center active:scale-95 transition-transform">
                  <span className="text-orange-500 font-black text-lg mb-1">🚒</span>
                  <p className="font-bold text-orange-700 text-xs">Fire Station</p>
                  <p className="text-[10px] text-orange-500 font-bold">104</p>
               </a>
            </div>
        </div>
      </div>

      {/* === THE FIX: TICKET SUBMISSION MODAL === */}
      {isModalOpen && (
        <div className="absolute inset-0 z-[600] flex flex-col justify-end">
           <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm animate-fade-in" onClick={closeAndReset}></div>
           
           <div className="bg-white w-full rounded-t-[32px] p-6 shadow-[0_-10px_40px_rgba(0,0,0,0.2)] relative z-10 animate-slide-up pb-safe flex flex-col max-h-[85vh]">
              <div className="w-14 h-1.5 bg-slate-200 rounded-full mx-auto mb-6"></div>
              
              {successMode ? (
                 <div className="flex flex-col items-center justify-center py-10">
                    <IoCheckmarkCircle className="text-7xl text-green-500 mb-4 animate-bounce" />
                    <h3 className="text-2xl font-black text-slate-800 mb-2">Ticket Submitted!</h3>
                    <p className="text-center text-slate-500 font-bold text-sm px-4">POSO has received your report and will review it shortly. You can track this in your notifications.</p>
                    <button onClick={closeAndReset} className="mt-8 w-full bg-slate-100 text-slate-600 font-bold py-4 rounded-xl active:scale-95 transition-transform">Back to Dashboard</button>
                 </div>
              ) : (
                 <>
                    <h3 className="text-xl font-black text-slate-800 mb-1">Create Support Ticket</h3>
                    <p className="text-sm font-bold text-slate-500 mb-6">Your report goes directly to the LGU.</p>
                    
                    <div className="flex-1 overflow-y-auto space-y-4">
                       <div>
                          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Report Category</label>
                          <select 
                             className="w-full p-4 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-700 outline-none focus:border-angkasBlue"
                             value={ticketForm.type}
                             onChange={(e) => {
                                const newType = e.target.value;
                                // Auto-escalate priority based on category
                                const newPriority = (newType === 'Driver Complaint' || newType === 'Safety Issue') ? 'High' : 'Normal';
                                setTicketForm({ ...ticketForm, type: newType, priority: newPriority });
                             }}
                          >
                             <option value="General Inquiry">General Inquiry</option>
                             <option value="Lost Item">Lost Item Retrieval</option>
                             <option value="Driver Complaint">Driver Complaint</option>
                             <option value="Safety Issue">Safety / Emergency</option>
                             <option value="App Bug">App Glitch / Bug</option>
                          </select>
                       </div>

                       <div>
                          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Priority Level</label>
                          <div className={`p-3 rounded-xl border font-bold text-sm ${ticketForm.priority === 'High' ? 'bg-red-50 border-red-200 text-red-600' : 'bg-blue-50 border-blue-200 text-blue-600'}`}>
                             {ticketForm.priority.toUpperCase()} PRIORITY
                          </div>
                       </div>

                       <div>
                          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Detailed Description</label>
                          <textarea 
                             rows="4" 
                             className="w-full p-4 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-700 outline-none focus:border-angkasBlue resize-none"
                             placeholder="Please explain exactly what happened..."
                             value={ticketForm.description}
                             onChange={(e) => setTicketForm({...ticketForm, description: e.target.value})}
                          ></textarea>
                       </div>
                    </div>

                    <div className="flex space-x-3 pt-6 mt-2 border-t border-slate-100 shrink-0">
                       <button onClick={closeAndReset} className="flex-1 py-4 rounded-xl font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 active:scale-95 transition-transform">Cancel</button>
                       <button onClick={submitTicket} disabled={isSubmitting} className="flex-[1.5] flex items-center justify-center py-4 rounded-xl font-black bg-angkasBlue text-white shadow-lg active:scale-95 transition-transform disabled:opacity-50">
                          {isSubmitting ? "Sending..." : <><IoSend className="mr-2" /> Submit Ticket</>}
                       </button>
                    </div>
                 </>
              )}
           </div>
        </div>
      )}
    </div>
  );
}

export default SupportScreen;