import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { IoCheckmarkCircle, IoStar, IoWarning, IoHeart } from "react-icons/io5";
import axios from 'axios';
import CustomModal from './CustomModal'; // === THE FIX: INJECT MODAL ===

function TripCompletedScreen() {
  const navigate = useNavigate();
  const [feedback, setFeedback] = useState("");
  const [reportType, setReportType] = useState("");
  const [rideDetails, setRideDetails] = useState(null);
  const [loading, setLoading] = useState(true);

  const [isReporting, setIsReporting] = useState(false);
  const [reportText, setReportText] = useState("");
  
  // === THE FIX: MODAL STATE ENGINE ===
  const [modalState, setModalState] = useState({ isOpen: false, title: "", message: "", type: "success", isConfirm: false });
  const closeModal = () => setModalState(prev => ({ ...prev, isOpen: false }));

  useEffect(() => {
    const fetchReceipt = async () => {
      const bookingId = localStorage.getItem("currentBookingId");
      if (!bookingId) return navigate('/dashboard');

      try {
        const response = await axios.get(`https://tricycheck-api.onrender.com/api/bookings/${bookingId}`);
        setRideDetails(response.data);
      } catch (error) {
        console.error("Error fetching receipt:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchReceipt();
  }, [navigate]);

  const handleFinish = async () => {
    const bookingId = localStorage.getItem("currentBookingId");
    
    if (feedback.trim() && bookingId) {
       try {
           await axios.put(`https://tricycheck-api.onrender.com/api/bookings/${bookingId}/rate`, { 
               feedback: feedback 
           });
       } catch (error) { console.error("Failed to save comment", error); }
    }

    localStorage.removeItem("currentBookingId");
    localStorage.removeItem("activeRide"); 
    navigate('/dashboard'); 
  };

  const handleSubmitReport = async () => {
      if(!reportText.trim()) return setModalState({ isOpen: true, title: "Missing Information", message: "Please enter the details of your issue before submitting.", type: "warning" });

      try {
          const passengerId = JSON.parse(localStorage.getItem('user'))?.id;
          const bookingId = localStorage.getItem("currentBookingId");

          if (!reportType) return setModalState({ isOpen: true, title: "Missing Category", message: "Please select a violation category.", type: "warning" });

          await axios.post('https://tricycheck-api.onrender.com/api/tickets', {
              passengerId: passengerId,
              bookingId: bookingId,
              type: reportType,
              priority: 'High',
              description: reportText
          });

          setModalState({ isOpen: true, title: "Report Submitted", message: "Ticket Submitted! POSO will review this report shortly.", type: "success" });
          setIsReporting(false);
          setReportText("");
      } catch (error) {
          setModalState({ isOpen: true, title: "Submission Failed", message: "Failed to submit report. Please try again or contact POSO directly.", type: "warning" });
      }
  };

  if (loading || !rideDetails) {
      return <div className="h-[100dvh] pb-safe overflow-hidden w-full flex items-center justify-center bg-slate-50 text-slate-400 font-bold">Generating Receipt...</div>;
  }

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-slate-50 flex flex-col items-center justify-center p-6 relative shadow-2xl border-x border-slate-200">
      
      <div className="mb-6 text-green-500 animate-bounce mt-auto">
        <IoCheckmarkCircle className="text-[80px] drop-shadow-lg" />
      </div>

      <h1 className="text-3xl font-black text-slate-900 mb-2">You have arrived!</h1>
      <p className="text-slate-500 font-medium mb-8 text-center px-4">
        Hope you had a safe trip to <span className="text-angkasBlue font-bold">{rideDetails.dropoffLocation}</span>.
      </p>

      {/* Receipt Card */}
      <div className="w-full bg-white rounded-3xl shadow-[0_10px_40px_rgba(0,0,0,0.05)] p-6 mb-8 border border-slate-100 relative overflow-hidden">
        <div className="absolute -right-10 -top-10 text-slate-50 opacity-50"><IoCheckmarkCircle className="text-9xl" /></div>
        <div className="flex justify-between items-center mb-6 border-b border-slate-100 pb-4 relative z-10">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Total Fare</span>
          <span className="text-4xl font-black text-angkasBlue">₱ {rideDetails.fare}</span>
        </div>

        <div className="flex items-center space-x-4 relative z-10">
          <div className="w-14 h-14 bg-slate-100 rounded-full flex items-center justify-center text-xl font-bold text-slate-400 border-2 border-white shadow-md overflow-hidden">
             {rideDetails.driverId?.profilePic ? <img src={rideDetails.driverId.profilePic} className="w-full h-full object-cover"/> : "👤"}
          </div>
          <div>
            {/* === THE FIX: MONGODB POPULATION PATHING === */}
            <p className="font-black text-lg text-slate-800 leading-tight">
               {rideDetails.driverId?.firstName ? `${rideDetails.driverId.firstName} ${rideDetails.driverId.lastName}` : (rideDetails.driverName || 'Verified Driver')}
            </p>
            <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mt-0.5">
               Body No. {rideDetails.driverId?.bodyNo || rideDetails.driverBodyNo || 'N/A'}
            </p>
            {/* =========================================== */}
          </div>
        </div>
      </div>

      <div className="w-full animate-slide-up mb-6 mt-4">
         <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-2 ml-1">Trip Comment (Optional)</p>
         <textarea 
            className="w-full bg-white border border-slate-200 rounded-2xl p-4 text-sm font-medium text-slate-700 outline-none focus:border-angkasBlue focus:ring-4 focus:ring-emerald-50 transition-all resize-none shadow-sm"
            rows="3"
            placeholder="Leave a comment about this ride..."
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
         ></textarea>
      </div>

      <div className="w-full mt-auto space-y-3 pb-safe">
         <button onClick={handleFinish} className="w-full bg-angkasBlue text-white font-bold py-4 rounded-2xl text-lg shadow-xl shadow-blue-500/30 hover:bg-emerald-600 active:scale-95 transition-all">
           Complete Trip
         </button>
         
         <button onClick={() => setIsReporting(true)} className="w-full bg-transparent text-red-500 font-bold py-3 rounded-2xl text-sm flex items-center justify-center space-x-2 hover:bg-red-50 active:scale-95 transition-all">
           <IoWarning className="text-lg" /> <span>Report an Issue with this ride</span>
         </button>
      </div>

      {isReporting && (
         <div className="absolute inset-0 bg-slate-900/60 z-[100] flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in">
             <div className="bg-white w-full rounded-3xl p-6 shadow-2xl animate-slide-up">
                <div className="flex items-center space-x-2 mb-2">
                    <IoWarning className="text-red-500 text-3xl" />
                    <h3 className="font-black text-xl text-slate-900">Report an Issue</h3>
                </div>
                <p className="text-xs text-slate-500 mb-4 font-medium">Please describe the problem (e.g., overcharging, reckless driving, or lost item). POSO will investigate.</p>
                
                <select 
                   className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-4 text-sm font-bold text-slate-800 mb-3 outline-none focus:border-red-500 focus:ring-4 focus:ring-red-100 transition-all appearance-none cursor-pointer"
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
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-4 text-sm font-medium text-slate-800 mb-6 outline-none focus:border-red-500 focus:ring-4 focus:ring-red-100 transition-all resize-none" 
                    rows="4" 
                    placeholder="Type your details here..." 
                    value={reportText}
                    onChange={(e) => setReportText(e.target.value)}
                ></textarea>
                
                <div className="flex space-x-3">
                    <button onClick={() => setIsReporting(false)} className="flex-1 py-3.5 text-slate-600 font-bold bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors">Cancel</button>
                    <button onClick={handleSubmitReport} className="flex-1 py-3.5 text-white font-bold bg-red-500 hover:bg-red-600 active:scale-95 shadow-lg shadow-red-500/30 rounded-xl transition-all">Submit Report</button>
               </div>
             </div>
         </div>
      )}
      
      {/* === THE FIX: RENDER THE MODAL === */}
      <CustomModal 
        isOpen={modalState.isOpen}
        title={modalState.title}
        message={modalState.message}
        type={modalState.type}
        onConfirm={closeModal}
        onCancel={null}
      />
    </div>
  );
}

export default TripCompletedScreen;