import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { IoShieldCheckmark, IoCashOutline, IoLocationSharp, IoArrowForward } from "react-icons/io5";

function IntroScreen() {
  const navigate = useNavigate();
  const [currentSlide, setCurrentSlide] = useState(0);

  // === THE FIX: Enterprise 3-Slide Onboarding Carousel ===
  const slides = [
    {
      id: 0,
      title: "Verified TODA\nDrivers.",
      desc: "All POSO-registered drivers undergo strict background checks, franchise validation, and safety training.",
      icon: <IoShieldCheckmark className="text-[80px] text-emerald-500" />,
      bgColor: "bg-emerald-50",
      accent: "text-emerald-500"
    },
    {
      id: 1,
      title: "Standardized\nLGU Fares.",
      desc: "No more overcharging or 'Pakyaw' surprises. Our automated engine calculates precise fares based on official municipal matrices.",
      icon: <IoCashOutline className="text-[80px] text-amber-500" />,
      bgColor: "bg-amber-50",
      accent: "text-amber-500"
    },
    {
      id: 2,
      title: "Real-Time\nGPS Tracking.",
      desc: "Know exactly where your ride is. Track your driver live on the map and share your trip status for complete peace of mind.",
      icon: <IoLocationSharp className="text-[80px] text-angkasBlue" />,
      bgColor: "bg-blue-50",
      accent: "text-angkasBlue"
    }
  ];

  const handleNext = () => {
    if (currentSlide < slides.length - 1) {
      setCurrentSlide(currentSlide + 1);
    } else {
      navigate('/login');
    }
  };

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-white flex flex-col relative shadow-2xl">
      
      {/* Dynamic Background Illustration Area */}
      <div className={`relative h-[55%] w-full flex items-center justify-center transition-colors duration-500 ${slides[currentSlide].bgColor} rounded-b-[40px] shadow-sm`}>
        <div key={currentSlide} className="animate-slide-up flex flex-col items-center">
           <div className="w-40 h-40 bg-white rounded-full flex items-center justify-center shadow-xl border-4 border-white/50 relative">
              <div className="absolute inset-0 rounded-full border-2 border-dashed border-slate-200 animate-[spin_10s_linear_infinite]"></div>
              {slides[currentSlide].icon}
           </div>
        </div>
      </div>

      {/* Text Section */}
      <div className="flex-1 flex flex-col px-8 pt-10">
        <div key={`text-${currentSlide}`} className="animate-fade-in h-32">
          <h1 className="text-[32px] font-black text-slate-900 leading-tight tracking-tight whitespace-pre-line mb-3">
            {slides[currentSlide].title}
          </h1>
          <p className="text-slate-500 leading-relaxed text-sm font-medium pr-4">
            {slides[currentSlide].desc}
          </p>
        </div>

        {/* Footer Controls */}
        <div className="mt-auto mb-8 flex flex-col items-center space-y-8">
          
          {/* Animated Page Indicators */}
          <div className="flex space-x-2.5">
            {slides.map((_, index) => (
              <div 
                key={index} 
                className={`h-2 rounded-full transition-all duration-300 ${currentSlide === index ? 'w-8 bg-angkasBlue shadow-sm' : 'w-2 bg-slate-200'}`}
              ></div>
            ))}
          </div>

          {/* Action Button */}
          <button 
            onClick={handleNext}
            className="w-full bg-angkasBlue text-white font-black py-4 rounded-2xl text-lg shadow-[0_10px_30px_rgba(0,177,79,0.3)] hover:bg-emerald-500 hover:shadow-[0_10px_35px_rgba(0,177,79,0.4)] active:scale-95 transition-all flex items-center justify-center space-x-2"
          >
            <span>{currentSlide === slides.length - 1 ? "Get Started" : "Next"}</span>
            <IoArrowForward className="text-xl" />
          </button>
        </div>
      </div>
    </div>
  );
}

export default IntroScreen;