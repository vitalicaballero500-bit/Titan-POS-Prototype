import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { IoDocumentText, IoCheckmarkCircle, IoArrowBack } from "react-icons/io5";

function TermsScreen() {
  const navigate = useNavigate();
  // === THE FIX: The Age Verification State Firewall ===
  const [isAgeVerified, setIsAgeVerified] = useState(false);

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-white flex flex-col pt-safe pb-6 px-6 relative shadow-2xl">
      
      {/* === THE FIX: Map Back Button Safe Area Padding === */}
      <div className="absolute top-0 left-0 w-full pt-safe z-[1000] pointer-events-none">
          <button onClick={() => navigate(-1)} className="ml-4 mt-2 p-2 pointer-events-auto text-slate-400 hover:bg-slate-100 hover:text-slate-600 rounded-full transition-colors">
             <IoArrowBack className="text-2xl" />
          </button>
      </div>

      {/* Top Illustration Area */}
      <div className="flex justify-center mb-8 shrink-0">
        <div className="w-28 h-28 bg-emerald-50 rounded-full flex items-center justify-center border-4 border-emerald-100 shadow-sm relative">
          <IoDocumentText className="text-6xl text-angkasBlue" />
          <div className="absolute -bottom-2 -right-2 bg-white rounded-full">
            <IoCheckmarkCircle className="text-3xl text-emerald-500" />
          </div>
        </div>
      </div>

      {/* Text Section */}
      <div className="mb-6 shrink-0">
        <h1 className="text-2xl font-black text-slate-900 mb-3 leading-tight">
          LGU Commuter Terms & <br/> Safety Guidelines
        </h1>
        <p className="text-slate-500 leading-relaxed text-sm font-medium">
          To maintain a safe transportation environment, all commuters must agree to the guidelines mandated by the <span className="text-angkasBlue font-bold">Calasiao Public Order and Safety Office (POSO)</span>.
        </p>
      </div>

      {/* Document Scroll Box */}
      <div className="flex-1 bg-slate-50 border border-slate-200 rounded-2xl p-4 overflow-y-auto mb-6 text-xs text-slate-600 space-y-3 font-medium">
         <p><strong>1. Driver Safety:</strong> All users must treat POSO-registered drivers with respect. Any form of harassment will result in a permanent ban and possible local prosecution.</p>
         <p><strong>2. Fare Honesty:</strong> Fares are calculated dynamically based on municipal matrices. Refusal to pay the calculated fare is a violation of local ordinances.</p>
         <p><strong>3. Accurate Bookings:</strong> Submitting fake ride requests ("joy booking") wastes driver fuel and prevents genuine commuters from getting rides. Violators will be tracked and banned.</p>
         <p><strong>4. Emergency Features:</strong> The SOS and Support functions are strictly for genuine emergencies and legal complaints. Abuse of the system will be reported to the Calasiao PNP.</p>
      </div>

      {/* === THE FIX: The Age Verification Firewall === */}
      <div className="mb-6 shrink-0 bg-red-50/50 border border-red-100 p-4 rounded-2xl flex items-start space-x-3">
         <div 
            className="mt-0.5 w-6 h-6 shrink-0 bg-white border-2 border-slate-300 rounded flex items-center justify-center cursor-pointer transition-all"
            onClick={() => setIsAgeVerified(!isAgeVerified)}
         >
            {isAgeVerified && <div className="w-3 h-3 bg-angkasBlue rounded-sm"></div>}
         </div>
         <div 
            className="flex-1 cursor-pointer select-none" 
            onClick={() => setIsAgeVerified(!isAgeVerified)}
         >
            <p className="text-sm font-bold text-slate-800 leading-tight mb-1">Legal Age Verification</p>
            <p className="text-[11px] text-slate-500 leading-tight">
               I confirm that I am at least 18 years old, or I am requesting this ride under the direct supervision of a parent or legal guardian.
            </p>
         </div>
      </div>

      {/* I Agree Button (Disabled until Checkbox is checked) */}
      <div className="mt-auto shrink-0">
        <button
          disabled={!isAgeVerified}
          onClick={() => {
             // === THE FIX: Set the Memory Flag so they never see Intro/Terms again ===
             localStorage.setItem('hasAcceptedTerms', 'true');
             navigate('/mobile-number');
          }}
          className={`w-full py-4 rounded-2xl font-black text-lg transition-all flex items-center justify-center space-x-2 ${
             isAgeVerified 
             ? 'bg-angkasBlue text-white shadow-[0_10px_30px_rgba(0,177,79,0.3)] hover:bg-emerald-500 active:scale-95' 
             : 'bg-slate-200 text-slate-400 cursor-not-allowed'
          }`}
        >
          <span>I Accept & Continue</span>
        </button>
      </div>
    </div>
  );
}

export default TermsScreen;