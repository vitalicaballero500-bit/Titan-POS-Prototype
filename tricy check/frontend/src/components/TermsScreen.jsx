import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  IoDocumentText, IoCheckmarkCircle, IoArrowBack, 
  IoShieldCheckmark, IoLockClosed 
} from "react-icons/io5";

function TermsScreen() {
  const navigate = useNavigate();

  // Detect whether the user tapped "Register as Commuter" or "Apply as POSO Driver"
  const onboardingIntent = localStorage.getItem('onboardingIntent') || 'passenger';
  const isDriverIntent = onboardingIntent === 'driver';

  const [activeDocTab, setActiveDocTab] = useState('privacy'); // 'privacy' | 'terms'
  const [isPrivacyAccepted, setIsPrivacyAccepted] = useState(false);
  const [isAgeVerified, setIsAgeVerified] = useState(false);

  const canProceed = isPrivacyAccepted && isAgeVerified;

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-white flex flex-col pt-safe pb-5 px-5 relative shadow-2xl">
      
      {/* Top Header with Safe Area Back Button */}
      <div className="flex items-center justify-between pt-2 mb-3 shrink-0">
        <button 
          type="button"
          onClick={() => navigate(-1)} 
          className="w-11 h-11 flex items-center justify-center text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-full transition-colors active:scale-90"
        >
          <IoArrowBack className="text-xl" />
        </button>
        <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full flex items-center space-x-1">
          <IoShieldCheckmark className="text-sm text-angkasBlue" />
          <span>RA 10173 Data Privacy Compliant</span>
        </span>
      </div>

      {/* Title & Role-Aware Subtitle */}
      <div className="mb-3 shrink-0">
        <h1 className="text-xl font-black text-slate-900 leading-tight">
          {isDriverIntent 
            ? "POSO Driver Accreditation & Data Privacy Notice" 
            : "LGU Commuter Terms & Data Privacy Notice"}
        </h1>
        <p className="text-slate-500 leading-relaxed text-xs font-medium mt-1">
          In compliance with <span className="text-slate-800 font-bold">Republic Act No. 10173 (Data Privacy Act of 2012)</span> and the <span className="text-angkasBlue font-bold">Calasiao Public Order and Safety Office (POSO)</span>, please review how your data is collected and protected.
        </p>
      </div>

      {/* Interactive Document Switcher Tabs */}
      <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-2xl mb-3 shrink-0">
        <button
          type="button"
          onClick={() => setActiveDocTab('privacy')}
          className={`py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center space-x-1.5 ${
            activeDocTab === 'privacy'
              ? 'bg-white text-angkasBlue shadow-sm'
              : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          <IoLockClosed className="text-sm" />
          <span>1. Privacy & DPO</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveDocTab('terms')}
          className={`py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center space-x-1.5 ${
            activeDocTab === 'terms'
              ? 'bg-white text-angkasBlue shadow-sm'
              : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          <IoDocumentText className="text-sm" />
          <span>2. Terms of Use</span>
        </button>
      </div>

      {/* Legal Document Scroll Box */}
      <div className="flex-1 bg-slate-50 border border-slate-200 rounded-2xl p-4 overflow-y-auto mb-3 text-xs text-slate-600 space-y-3.5 font-medium leading-relaxed">
        {activeDocTab === 'privacy' ? (
          <>
            <div className="bg-emerald-50/80 border border-emerald-200 p-3 rounded-xl text-emerald-950">
              <p className="font-black text-[11px] uppercase tracking-wider text-emerald-800 mb-1">
                Official Data Privacy Notice (RA 10173)
              </p>
              <p className="text-[11px] leading-snug">
                The Municipality of Calasiao Public Order and Safety Office (POSO) respects your right to privacy and processes your personal information strictly for public transport safety and regulatory oversight.
              </p>
            </div>

            <p>
              <strong className="text-slate-900">1. Personal Data We Collect:</strong><br />
              • <strong>For Commuters:</strong> Full Name, Verified Mobile Number, Official Email Address, Saved Locations, and Real-Time GPS Coordinates strictly while booking or riding inside Calasiao.<br />
              • <strong>For Drivers (KYC Accreditation):</strong> Full Name, Mobile Number, Email Address, Barangay Address, Live Biometric Portrait Selfie, LTO Professional Driver's License, LTO Official Receipt (OR), Certificate of Registration (CR), and Calasiao MTOP Franchise Permit.
            </p>

            <p>
              <strong className="text-slate-900">2. Purpose of Data Collection & Processing:</strong><br />
              Your data is collected exclusively to: (a) verify authentic POSO-registered tricycle franchises; (b) compute standardized municipal fares; (c) enable live trip telemetry and emergency SOS response; and (d) conduct impartial administrative mediation via the POSO Support Desk.
            </p>

            <p>
              <strong className="text-slate-900">3. Data Storage, Security & Non-Disclosure:</strong><br />
              All records are transmitted over HTTPS/TLS and stored in encrypted cloud databases (MongoDB Atlas and Cloudinary) protected by cryptographic password hashing (bcrypt) and Role-Based Access Control (RBAC). Access is strictly restricted to authorized POSO personnel. Your personal data is <strong>never sold, rented, or disclosed</strong> to third-party advertisers.
            </p>

            <p>
              <strong className="text-slate-900">4. Device Storage & Session Tokens (Cookie Policy Equivalent):</strong><br />
              Instead of third-party tracking cookies, TricyCheck uses essential encrypted device storage (<code className="bg-slate-200 px-1 rounded">localStorage</code>, <code className="bg-slate-200 px-1 rounded">sessionStorage</code>, and <code className="bg-slate-200 px-1 rounded">IndexedDB</code>) to store your JSON Web Token (JWT) session badge, offline driver safety vault, and active ride recovery state so your trip is not lost during brief mobile data or Wi-Fi interruptions.
            </p>

            <p>
              <strong className="text-slate-900">5. Your Rights Under RA 10173 & DPO Contact:</strong><br />
              As a Data Subject, you have the right to be informed, to access, to object, to rectify inaccuracies, and to request the blocking or erasure of your personal data. For data privacy inquiries or requests, contact the <strong>POSO Data Protection Officer (DPO)</strong> at the Public Order and Safety Office, Municipal Hall, Poblacion West, Calasiao, Pangasinan, or via the in-app POSO Support Center.
            </p>
          </>
        ) : (
          <>
            <p>
              <strong className="text-slate-900">1. Municipal Jurisdiction (Calasiao Only):</strong><br />
              TricyCheck dispatch operations are legally restricted to the geographic boundaries of the Municipality of Calasiao, Pangasinan. Pickups and drop-offs outside Calasiao are automatically blocked by the geofence engine.
            </p>

            <p>
              <strong className="text-slate-900">2. Standardized LGU Fare Matrix:</strong><br />
              Fares are dynamically computed using the official Calasiao municipal tariff matrix. Overcharging by drivers or refusal to pay the regulated fare by passengers is a violation of municipal ordinances and grounds for suspension.
            </p>

            <p>
              <strong className="text-slate-900">3. Anti-Fraud & Authentic Bookings:</strong><br />
              Submitting fake ride requests ("joy booking") or uploading falsified/expired LTO or MTOP documents will result in immediate account suspension or permanent ban by POSO.
            </p>

            <p>
              <strong className="text-slate-900">4. Respectful Conduct & Administrative Due Process:</strong><br />
              Both commuters and drivers must maintain respectful conduct. Complaints filed through Trip History or the Support Center are reviewed by POSO officers, with both parties given due process via the in-app POSO Inbox Messenger.
            </p>

            <p>
              <strong className="text-slate-900">5. Emergency SOS & Hotlines:</strong><br />
              The in-app SOS alert and emergency hotlines (POSO, Calasiao PNP 117/911, Fire Station 104) are strictly for genuine safety emergencies. Malicious false alarms will be reported to local authorities.
            </p>
          </>
        )}
      </div>

      {/* Dual Consent Firewalls */}
      <div className="space-y-2.5 mb-3 shrink-0">
        {/* Checkbox 1: Data Privacy, Terms & Device Storage Consent */}
        <div 
          onClick={() => setIsPrivacyAccepted(!isPrivacyAccepted)}
          className={`p-3 rounded-2xl border flex items-start space-x-3 cursor-pointer select-none transition-all ${
            isPrivacyAccepted ? 'bg-emerald-50/70 border-emerald-400' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className={`mt-0.5 w-6 h-6 shrink-0 rounded-lg border-2 flex items-center justify-center transition-all ${
            isPrivacyAccepted ? 'bg-angkasBlue border-angkasBlue text-white' : 'bg-white border-slate-300'
          }`}>
            {isPrivacyAccepted && <IoCheckmarkCircle className="text-lg" />}
          </div>
          <div className="flex-1">
            <p className="text-xs font-black text-slate-800 leading-tight">
              Data Privacy Notice, Terms & Device Storage Consent
            </p>
            <p className="text-[10px] font-medium text-slate-500 leading-snug mt-0.5">
              I have read and agree to the POSO Terms of Use, the RA 10173 Data Privacy Notice, and the use of encrypted device storage tokens for authentication and ride recovery.
            </p>
          </div>
        </div>

        {/* Checkbox 2: Role-Aware Age & Legal Capacity Verification */}
        <div 
          onClick={() => setIsAgeVerified(!isAgeVerified)}
          className={`p-3 rounded-2xl border flex items-start space-x-3 cursor-pointer select-none transition-all ${
            isAgeVerified ? 'bg-emerald-50/70 border-emerald-400' : 'bg-red-50/40 border-red-100'
          }`}
        >
          <div className={`mt-0.5 w-6 h-6 shrink-0 rounded-lg border-2 flex items-center justify-center transition-all ${
            isAgeVerified ? 'bg-angkasBlue border-angkasBlue text-white' : 'bg-white border-slate-300'
          }`}>
            {isAgeVerified && <IoCheckmarkCircle className="text-lg" />}
          </div>
          <div className="flex-1">
            <p className="text-xs font-black text-slate-800 leading-tight">
              {isDriverIntent ? "Legal Age & Franchise Eligibility (18+)" : "Legal Age Verification"}
            </p>
            <p className="text-[10px] font-medium text-slate-500 leading-snug mt-0.5">
              {isDriverIntent
                ? "I confirm that I am at least 18 years of age, hold a valid LTO Driver's License, and am legally authorized to submit my documents for POSO accreditation."
                : "I confirm that I am at least 18 years old, or I am using this service under the direct supervision and consent of a parent or legal guardian."}
            </p>
          </div>
        </div>
      </div>

      {/* Action Button (Locked until both checkboxes are checked) */}
      <div className="mt-auto shrink-0">
        <button
          type="button"
          disabled={!canProceed}
          onClick={() => {
            const timestamp = new Date().toISOString();
            localStorage.setItem('hasAcceptedTerms', 'true');
            localStorage.setItem('privacyConsentAcceptedAt', timestamp);
            navigate('/mobile-number');
          }}
          className={`w-full py-4 rounded-2xl font-black text-base transition-all flex items-center justify-center space-x-2 ${
            canProceed 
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