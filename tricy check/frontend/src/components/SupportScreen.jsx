import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api';
import CustomModal from './CustomModal';
import { IoArrowBack, IoChatbubbles, IoSend, IoCheckmarkCircle, IoCall } from "react-icons/io5";

function SupportScreen() {
  const navigate = useNavigate();
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMode, setSuccessMode] = useState(false);
  const [alertModal, setAlertModal] = useState({ isOpen: false, title: '', message: '', type: 'warning' });
  
  const [ticketForm, setTicketForm] = useState({
    type: 'General Inquiry',
    priority: 'Normal',
    description: ''
  });

  const submitTicket = async () => {
    if (!ticketForm.description.trim()) {
      return setAlertModal({
        isOpen: true,
        title: "Missing Description",
        message: "Please provide a clear description of your inquiry or incident.",
        type: "warning"
      });
    }
    setIsSubmitting(true);

    try {
      const user = JSON.parse(localStorage.getItem('user') || '{}');
      const currentId = user.id || user._id;
      const isDriver = user.role === 'driver';

      const payload = {
        type: ticketForm.type,
        priority: ticketForm.priority,
        description: ticketForm.description.trim()
      };

      if (isDriver) {
        payload.driverId = currentId;
      } else {
        payload.passengerId = currentId;
      }

      await api.post('/tickets', payload);
      setSuccessMode(true);
    } catch (error) {
      console.error("Ticket Error:", error);
      setAlertModal({
        isOpen: true,
        title: "Submission Failed",
        message: "Failed to submit ticket. Please check your internet connection.",
        type: "warning"
      });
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

  const emergencyHotlines = [
    {
      name: "Calasiao PNP (Police)",
      number: "09985985098",
      display: "0998-598-5098 / 117",
      emoji: "🚓",
      bg: "bg-blue-50 border-blue-200 text-blue-800",
      sub: "text-blue-600"
    },
    {
      name: "Calasiao Fire Station (BFP)",
      number: "0755294109",
      display: "(075) 529-4109 / 104",
      emoji: "🚒",
      bg: "bg-orange-50 border-orange-200 text-orange-800",
      sub: "text-orange-600"
    },
    {
      name: "Calasiao MDRRMO Rescue",
      number: "0756321672",
      display: "(075) 632-1672",
      emoji: "🚑",
      bg: "bg-red-50 border-red-200 text-red-800",
      sub: "text-red-600"
    },
    {
      name: "Calasiao RHU / Medical",
      number: "0755232419",
      display: "(075) 523-2419",
      emoji: "🏥",
      bg: "bg-emerald-50 border-emerald-200 text-emerald-800",
      sub: "text-emerald-600"
    }
  ];

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-gray-50 flex flex-col shadow-2xl border-x border-gray-200 relative">
      
      {/* HEADER */}
      <div className="bg-angkasBlue px-4 pb-4 pt-safe text-white flex items-center shadow-md shrink-0">
        <button onClick={() => navigate(-1)} className="p-2 mr-2 hover:bg-white/20 rounded-full transition-colors mt-2">
          <IoArrowBack className="text-xl" />
        </button>
        <div className="mt-2">
          <h1 className="text-lg font-black leading-tight">Support & Emergency Center</h1>
          <p className="text-[10px] font-bold text-emerald-100 uppercase tracking-widest">Calasiao Municipal Assistance</p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Support Mediation Card */}
        <div className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200/80 text-center">
          <div className="w-14 h-14 bg-emerald-100 rounded-2xl flex items-center justify-center text-3xl mx-auto mb-3 shadow-inner">🎧</div>
          <h2 className="font-black text-slate-800 text-base">POSO Digital Mediation Desk</h2>
          <p className="text-xs font-medium text-slate-500 mb-4">Report a lost item, fare dispute, or safety concern directly to POSO officers.</p>

          <button 
            onClick={() => setIsModalOpen(true)} 
            className="w-full flex items-center justify-between p-4 bg-emerald-50 rounded-2xl hover:bg-emerald-100 transition-all active:scale-[0.98] border-2 border-emerald-200 shadow-sm"
          >
            <div className="flex items-center space-x-3 text-left">
              <div className="w-10 h-10 bg-angkasBlue text-white rounded-xl flex items-center justify-center text-xl shrink-0">
                <IoChatbubbles />
              </div>
              <div>
                <p className="font-black text-sm text-slate-900">Submit a Support Ticket</p>
                <p className="text-[11px] text-emerald-700 font-bold">Direct to POSO In-App Inbox Messenger</p>
              </div>
            </div>
            <span className="text-xs font-black text-angkasBlue uppercase">Open &rarr;</span>
          </button>
        </div>

        {/* Calasiao Emergency Hotlines Section (POSO Hotline Removed) */}
        <div className="space-y-3">
          <div className="flex justify-between items-center px-1">
            <h3 className="text-xs font-black text-slate-500 uppercase tracking-widest">
              🚨 Calasiao Emergency Hotlines (1-Tap Call)
            </h3>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {emergencyHotlines.map((item, idx) => (
              <a
                key={idx}
                href={`tel:${item.number}`}
                className={`rounded-2xl p-4 border flex flex-col items-center justify-center text-center active:scale-95 transition-transform shadow-sm ${item.bg}`}
              >
                <span className="text-2xl mb-1.5">{item.emoji}</span>
                <p className="font-black text-xs leading-tight">{item.name}</p>
                <p className={`text-[10px] font-mono font-black mt-1 flex items-center ${item.sub}`}>
                  <IoCall className="mr-1" /> {item.display}
                </p>
              </a>
            ))}
          </div>

          {/* National 911 Emergency Banner */}
          <a
            href="tel:911"
            className="bg-slate-900 text-white rounded-2xl p-4 border border-slate-800 flex items-center justify-between active:scale-[0.98] transition-transform shadow-md"
          >
            <div className="flex items-center space-x-3.5">
              <div className="w-11 h-11 bg-red-600 rounded-xl flex items-center justify-center text-xl font-black animate-pulse">
                911
              </div>
              <div>
                <p className="font-black text-sm text-white">National Emergency Hotline</p>
                <p className="text-[11px] text-slate-400 font-bold">Tap to dial 911 for life-threatening emergencies</p>
              </div>
            </div>
            <IoCall className="text-xl text-emerald-400 mr-1" />
          </a>
        </div>
      </div>

      {/* TICKET SUBMISSION MODAL */}
      {isModalOpen && (
        <div className="absolute inset-0 z-[600] flex flex-col justify-end">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm animate-fade-in" onClick={closeAndReset}></div>
           
          <div className="bg-white w-full rounded-t-[32px] p-6 shadow-[0_-10px_40px_rgba(0,0,0,0.2)] relative z-10 animate-slide-up pb-safe flex flex-col max-h-[85vh]">
            <div className="w-14 h-1.5 bg-slate-200 rounded-full mx-auto mb-6"></div>
              
            {successMode ? (
              <div className="flex flex-col items-center justify-center py-10">
                <IoCheckmarkCircle className="text-7xl text-green-500 mb-4 animate-bounce" />
                <h3 className="text-2xl font-black text-slate-800 mb-2">Ticket Submitted!</h3>
                <p className="text-center text-slate-500 font-bold text-sm px-4">POSO has received your report. You can reply and attach photos inside your Dashboard Inbox.</p>
                <button onClick={closeAndReset} className="mt-8 w-full bg-slate-900 text-white font-black py-4 rounded-xl active:scale-95 transition-transform">Back to Support Center</button>
              </div>
            ) : (
              <>
                <h3 className="text-xl font-black text-slate-800 mb-1">Create Support Ticket</h3>
                <p className="text-sm font-bold text-slate-500 mb-6">Your report goes directly to the POSO Mediation Desk.</p>
                
                <div className="flex-1 overflow-y-auto space-y-4">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Report Category</label>
                    <select 
                      className="w-full p-4 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-700 outline-none focus:border-angkasBlue"
                      value={ticketForm.type}
                      onChange={(e) => {
                        const newType = e.target.value;
                        const newPriority = (newType === 'Driver Complaint' || newType === 'Safety Issue') ? 'High' : 'Normal';
                        setTicketForm({ ...ticketForm, type: newType, priority: newPriority });
                      }}
                    >
                      <option value="General Inquiry">General Inquiry</option>
                      <option value="Lost Item">Lost Item Retrieval</option>
                      <option value="Driver Complaint">Driver / Fare Complaint</option>
                      <option value="Safety Issue">Safety / Emergency Concern</option>
                      <option value="App Bug">App Glitch / Technical Issue</option>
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
                      placeholder="Please explain what happened (include Body No. if applicable)..."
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

      <CustomModal
        isOpen={alertModal.isOpen}
        title={alertModal.title}
        message={alertModal.message}
        type={alertModal.type}
        onConfirm={() => setAlertModal(prev => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
}

export default SupportScreen;