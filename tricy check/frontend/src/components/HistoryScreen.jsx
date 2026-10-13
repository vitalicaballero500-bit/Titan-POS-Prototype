import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { 
  IoArrowBack, IoTimeOutline, IoLocationSharp, IoCheckmarkCircle, 
  IoCloseCircle, IoPerson, IoShieldCheckmark, IoWarning, IoClose, IoPaperPlane
} from "react-icons/io5";
import CustomModal from './CustomModal'; // === THE FIX: INJECTED NATIVE MODAL ===

function HistoryScreen() {
  const navigate = useNavigate();
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  const [selectedRide, setSelectedRide] = useState(null);
  const [showReportForm, setShowReportBox] = useState(false);
  const [reportText, setReportText] = useState("");
  const [reportType, setReportType] = useState(""); 
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);

  // === THE FIX: NATIVE MODAL STATE ===
  const [alertModal, setAlertModal] = useState({ isOpen: false, type: 'info', title: '', message: '', onConfirm: null });
  const closeAlertModal = () => setAlertModal(prev => ({ ...prev, isOpen: false }));

  useEffect(() => {
    const fetchHistory = async () => {
      try {
        const storedUser = localStorage.getItem("user");
        const token = localStorage.getItem("token"); // <-- GET TOKEN
        
        if (!storedUser || !token) {
          navigate('/login');
          return;
        }
        
        const user = JSON.parse(storedUser);
        
        // <-- INJECT TOKEN INTO HEADERS
        const response = await axios.get(`https://tricycheck-api.onrender.com/api/bookings/history/${user.id}`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        
        setHistory(response.data);
      } catch (error) {
        console.error("Error fetching history:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchHistory();
  }, [navigate]);

const handleReportSubmit = async () => {
    if (!reportType) return setAlertModal({ isOpen: true, type: 'warning', title: 'Missing Category', message: 'Please select a violation category.' });
    if (!reportText.trim()) return setAlertModal({ isOpen: true, type: 'warning', title: 'Missing Details', message: 'Please provide details about the incident.' });
    setIsSubmittingReport(true);
    try {
      const storedUser = JSON.parse(localStorage.getItem("user"));
      const token = localStorage.getItem("token"); // <-- GET TOKEN
      
      await axios.post('https://tricycheck-api.onrender.com/api/tickets', {
        passengerId: storedUser.id,
        bookingId: selectedRide._id,
        type: reportType,
        priority: 'High',
        description: reportText
      }, {
        headers: { Authorization: `Bearer ${token}` } // <-- INJECT HEADERS
      });

      setAlertModal({
          isOpen: true,
          type: 'success',
          title: 'Report Submitted',
          message: 'Your report has been successfully forwarded to POSO Administration.',
          onConfirm: () => {
              closeAlertModal();
              closeModal(); 
          }
      });
    } catch (error) {
      console.error("Report error:", error);
      setAlertModal({
          isOpen: true,
          type: 'error',
          title: 'Submission Failed',
          message: 'Failed to send report. Please check your connection and try again.'
      });
    } finally {
      setIsSubmittingReport(false);
    }
  };

  const closeModal = () => {
      setSelectedRide(null);
      setShowReportBox(false);
      setReportText("");
  };

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-slate-50 flex flex-col shadow-2xl relative overflow-hidden">
      
      <style>{`
        @keyframes shimmer {
          100% { transform: translateX(100%); }
        }
      `}</style>

      <div className="bg-angkasBlue p-4 pt-safe text-white flex items-center shadow-md shrink-0 z-10">
        <button onClick={() => navigate('/dashboard')} className="p-2 mr-2 hover:bg-white/20 active:scale-90 rounded-full transition-all">
          <IoArrowBack className="text-xl" />
        </button>
        <h1 className="text-lg font-black tracking-wide">Trip History</h1>
      </div>

      <div className="flex-1 overflow-y-auto p-4 pb-10">
        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3, 4, 5].map((skeleton) => (
              <div key={skeleton} className="bg-white p-4 rounded-2xl shadow-sm border border-slate-100 flex flex-col relative overflow-hidden">
                <div className="absolute top-0 left-0 w-full h-full -translate-x-full animate-[shimmer_1.5s_infinite] bg-gradient-to-r from-transparent via-white/80 to-transparent z-10" style={{ willChange: 'transform' }}></div>
                <div className="flex justify-between items-start mb-3 border-b border-slate-50 pb-3 relative z-0">
                  <div className="space-y-2">
                    <div className="h-2 w-20 bg-slate-200 rounded-full"></div>
                    <div className="h-4 w-16 bg-slate-200 rounded-full mt-1"></div>
                  </div>
                  <div className="h-5 w-16 bg-slate-100 rounded"></div>
                </div>
                <div className="flex items-start space-x-3 relative z-0">
                  <div className="w-4 h-4 rounded-full bg-slate-200 mt-0.5 shrink-0"></div>
                  <div className="space-y-2 flex-1">
                    <div className="h-3 w-3/4 bg-slate-200 rounded-full"></div>
                    <div className="h-2 w-1/2 bg-slate-200 rounded-full"></div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : history.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center mt-10 animate-fade-in">
            <div className="w-32 h-32 bg-slate-100 rounded-full flex items-center justify-center mb-6 shadow-inner">
               <IoTimeOutline className="text-6xl text-slate-300" />
            </div>
            <h2 className="text-xl font-black text-slate-800 mb-2">Nothing to show yet</h2>
            <p className="text-slate-500 text-sm px-8 font-medium">Book a ride to kickstart your trip history!</p>
            <button onClick={() => navigate('/dashboard')} className="mt-8 bg-angkasBlue text-white px-8 py-3.5 rounded-full font-black shadow-[0_8px_25px_rgba(0,177,79,0.25)] active:scale-95 transition-all">
              Book Now
            </button>
          </div>
        ) : (
          <div className="space-y-4 animate-fade-in">
            {history.map((ride) => (
              <div 
                key={ride._id} 
                onClick={() => setSelectedRide(ride)}
                className="bg-white p-4 rounded-2xl shadow-sm border border-slate-100 flex flex-col cursor-pointer hover:shadow-md hover:border-emerald-100 transition-all active:scale-[0.98]"
              >
                <div className="flex justify-between items-start mb-3 border-b border-slate-50 pb-3">
                  <div>
                    <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">
                      {new Date(ride.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                    </p>
                    <p className="font-black text-slate-900 mt-1">₱{ride.fare}.00</p>
                  </div>
                  
                  {ride.status === 'completed' ? (
                    <span className="flex items-center space-x-1 text-green-600 bg-green-50 px-2.5 py-1 rounded text-[10px] font-black uppercase tracking-wider shadow-sm"><IoCheckmarkCircle className="text-xs" /> <span>Completed</span></span>
                  ) : ride.status === 'cancelled' ? (
                    <span className="flex items-center space-x-1 text-red-600 bg-red-50 px-2.5 py-1 rounded text-[10px] font-black uppercase tracking-wider shadow-sm"><IoCloseCircle className="text-xs" /> <span>Cancelled</span></span>
                  ) : (
                    <span className="flex items-center space-x-1 text-orange-600 bg-orange-50 px-2.5 py-1 rounded text-[10px] font-black uppercase tracking-wider shadow-sm"><span>{ride.status}</span></span>
                  )}
                </div>

                <div className="flex items-start space-x-3">
                  <div className="mt-1 text-red-500"><IoLocationSharp className="text-lg" /></div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-800 leading-tight truncate">{ride.dropoffLocation}</p>
                    <p className="text-xs text-slate-400 mt-0.5 truncate font-medium">From: {ride.pickupLocation}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {selectedRide && (
        <div className="absolute inset-0 z-[500] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm transition-opacity" onClick={closeModal}></div>
          
          <div className="relative bg-white w-full max-w-md rounded-t-[32px] sm:rounded-3xl p-6 shadow-2xl animate-slide-up flex flex-col max-h-[90vh]">
            
            <div className="w-14 h-1.5 bg-slate-200 rounded-full mx-auto mb-5 sm:hidden"></div>

            <div className="flex justify-between items-center mb-6">
                <div>
                  <h2 className="text-2xl font-black text-slate-900 tracking-tight">Ride Details</h2>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-1">
                      {new Date(selectedRide.createdAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                  </p>
                </div>
                <button onClick={closeModal} className="w-10 h-10 bg-slate-100 text-slate-500 rounded-full flex items-center justify-center hover:bg-slate-200 transition-colors active:scale-90">
                  <IoClose className="text-2xl" />
                </button>
            </div>

            <div className="overflow-y-auto pr-2 pb-safe">
              <div className="relative pl-4 border-l-2 border-dashed border-slate-200 ml-2 mb-6 space-y-5">
                <div className="relative">
                  <div className="absolute -left-[25px] top-0 w-6 h-6 bg-emerald-50 rounded-full flex items-center justify-center border border-emerald-100">
                      <div className="w-2.5 h-2.5 bg-angkasBlue rounded-full"></div>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 uppercase font-bold tracking-wider mb-0.5">Pickup</p>
                    <p className="text-sm font-bold text-slate-800 leading-tight">{selectedRide.pickupLocation}</p>
                  </div>
                </div>
                <div className="relative">
                  <div className="absolute -left-[25px] top-0 w-6 h-6 bg-orange-50 rounded-full flex items-center justify-center border border-orange-100">
                      <div className="w-2.5 h-2.5 bg-orange-500 rounded-full"></div>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 uppercase font-bold tracking-wider mb-0.5">Dropoff</p>
                    <p className="text-sm font-bold text-angkasBlue leading-tight">{selectedRide.dropoffLocation}</p>
                  </div>
                </div>
              </div>

              <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 ml-1">Driver Information</h3>
              {selectedRide.driverId ? (
                 <div className="bg-slate-50 border border-slate-200 p-4 rounded-2xl flex items-center space-x-4 mb-6 shadow-sm">
                    <div className="w-14 h-14 bg-white rounded-full flex items-center justify-center text-slate-400 text-2xl shadow-sm border border-slate-100 shrink-0 overflow-hidden">
                      {selectedRide.driverId.profilePic ? (
                        <img src={selectedRide.driverId.profilePic} alt="Driver" className="w-full h-full object-cover" />
                      ) : (
                        selectedRide.driverId.firstName?.charAt(0) || <IoPerson />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                       <h4 className="font-black text-slate-900 text-lg truncate">
                         {selectedRide.driverId.firstName} {selectedRide.driverId.lastName}
                       </h4>
                       <div className="flex items-center space-x-2 mt-1">
                          <span className="bg-green-100 text-green-700 text-[9px] font-black px-2 py-1 rounded flex items-center space-x-1 uppercase tracking-wider shadow-sm">
                            <IoShieldCheckmark /> <span>POSO Verified</span>
                          </span>
                       </div>
                    </div>
                    <div className="text-right shrink-0">
                       <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Body No.</p>
                       <p className="font-black text-angkasBlue text-lg">{selectedRide.driverId.bodyNo || 'N/A'}</p>
                    </div>
                 </div>
              ) : (
                 <div className="bg-slate-50 border border-slate-200 p-4 rounded-2xl text-center mb-6 shadow-sm">
                    <p className="text-sm text-slate-500 font-bold">No driver was assigned to this ride.</p>
                 </div>
              )}

              {selectedRide.status === 'cancelled' ? (
                  <div className="flex justify-between items-center bg-slate-50 border border-slate-200 p-4 rounded-2xl mb-8 shadow-sm opacity-80">
                     <span className="font-bold text-slate-500 text-sm italic">Uncollected Fare (Cancelled)</span>
                     <span className="text-2xl font-black text-slate-400 line-through">₱{selectedRide.fare}.00</span>
                  </div>
              ) : (
                  <div className="flex justify-between items-center bg-emerald-50 border border-emerald-100 p-4 rounded-2xl mb-8 shadow-sm">
                     <span className="font-bold text-slate-700 text-sm">Total Paid (Cash)</span>
                     <span className="text-2xl font-black text-angkasBlue">₱{selectedRide.fare}.00</span>
                  </div>
              )}

              {!showReportForm ? (
                <button 
                  onClick={() => setShowReportBox(true)}
                  className="w-full flex items-center justify-center space-x-2 bg-red-50 text-red-600 font-black py-4.5 rounded-2xl hover:bg-red-100 transition-colors border border-red-100 active:scale-95 shadow-sm"
                >
                  <IoWarning className="text-xl" />
                  <span>Report an Issue to POSO</span>
                </button>
              ) : (
                <div className="bg-red-50 border border-red-200 p-4 rounded-2xl animate-fade-in shadow-sm">
                   <div className="flex items-center space-x-2 mb-3 text-red-700">
                     <IoWarning className="text-xl" />
                     <h4 className="font-black text-sm tracking-wide">File a Complaint</h4>
                   </div>
                   <select 
                      className="w-full bg-white border border-red-200 rounded-xl p-4 text-sm font-bold text-slate-800 mb-3 outline-none focus:border-red-400 focus:ring-4 focus:ring-red-100 transition-all shadow-sm appearance-none cursor-pointer"
                      value={reportType}
                      onChange={(e) => setReportType(e.target.value)}
                   >
                      <option value="" disabled>-- Select Violation Type --</option>
                      <option value="Overcharging / Fare Violation">Overcharging / Fare Violation</option>
                      <option value="Reckless Driving">Reckless Driving</option>
                      <option value="Harassment / Rude Behavior">Harassment / Rude Behavior</option>
                      <option value="Refusal to Convey">Refusal to Convey</option>
                      <option value="Lost Item">Lost Item Retrieval</option>
                   </select>
                   <textarea 
                     className="w-full bg-white border border-red-200 rounded-xl p-4 outline-none focus:border-red-400 focus:ring-4 focus:ring-red-100 text-sm font-medium text-slate-700 mb-4 resize-none transition-all shadow-sm"
                     rows="3"
                     placeholder="Describe the issue (e.g. overcharging, reckless driving)..."
                     value={reportText}
                     onChange={(e) => setReportText(e.target.value)}
                   ></textarea>
                   <div className="flex space-x-3">
                     <button onClick={() => setShowReportBox(false)} className="flex-1 bg-white text-slate-600 font-bold py-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 active:scale-95 transition-transform text-sm shadow-sm">
                       Cancel
                     </button>
                     <button 
                        onClick={handleReportSubmit} 
                        disabled={isSubmittingReport || !reportText.trim()}
                        className="flex-[2] bg-red-500 text-white font-black py-3.5 rounded-xl shadow-[0_5px_15px_rgba(239,68,68,0.3)] hover:bg-red-600 active:scale-95 transition-transform text-sm flex items-center justify-center space-x-2 disabled:bg-red-300 disabled:shadow-none"
                     >
                       {isSubmittingReport ? "Sending..." : <><IoPaperPlane /> <span>Submit to Admin</span></>}
                     </button>
                   </div>
                </div>
              )}
            </div>

          </div>
        </div>
      )}

      {/* === THE FIX: INJECTED CUSTOM MODAL COMPONENT === */}
      <CustomModal 
        isOpen={alertModal.isOpen} 
        type={alertModal.type} 
        title={alertModal.title} 
        message={alertModal.message} 
        onConfirm={alertModal.onConfirm || closeAlertModal} 
      />

    </div>
  );
}

export default HistoryScreen;