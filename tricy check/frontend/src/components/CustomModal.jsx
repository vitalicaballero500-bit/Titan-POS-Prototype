import React from 'react';
import { IoCheckmarkCircle, IoWarning, IoCloseCircle, IoInformationCircle } from 'react-icons/io5';

function CustomModal({ isOpen, type = 'info', title, message, onConfirm, onCancel, confirmText = "OK", cancelText = "Cancel" }) {
  if (!isOpen) return null;

  // Dynamic styling based on the 'type' of popup
  const config = {
    success: { icon: <IoCheckmarkCircle className="text-5xl text-green-500" />, btn: "bg-green-500 hover:bg-green-600 shadow-green-500/30" },
    error: { icon: <IoCloseCircle className="text-5xl text-red-500" />, btn: "bg-red-500 hover:bg-red-600 shadow-red-500/30" },
    confirm: { icon: <IoWarning className="text-5xl text-orange-500" />, btn: "bg-angkasBlue hover:bg-emerald-600 shadow-blue-500/30" },
    info: { icon: <IoInformationCircle className="text-5xl text-angkasBlue" />, btn: "bg-angkasBlue hover:bg-emerald-600 shadow-blue-500/30" }
  };

  const { icon, btn } = config[type] || config.info;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
      {/* Blurred Backdrop */}
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm transition-opacity" onClick={type === 'confirm' ? onCancel : onConfirm}></div>
      
      {/* Modal Box */}
      <div className="relative bg-white rounded-3xl p-6 w-full max-w-sm shadow-2xl animate-slide-up border border-slate-100 flex flex-col items-center text-center">
        
        {/* Icon */}
        <div className="mb-4 animate-bounce-slight">
            {icon}
        </div>
        
        {/* Text */}
        <h3 className="text-xl font-black text-slate-800 tracking-tight mb-2">{title}</h3>
        <p className="text-sm font-medium text-slate-500 mb-6 leading-relaxed">{message}</p>
        
        {/* Buttons */}
        <div className="w-full flex space-x-3">
          {type === 'confirm' && (
            <button 
              onClick={onCancel}
              className="flex-1 bg-slate-100 text-slate-600 font-bold py-3.5 rounded-xl hover:bg-slate-200 active:scale-95 transition-all"
            >
              {cancelText}
            </button>
          )}
          <button 
            onClick={onConfirm}
            className={`flex-1 text-white font-bold py-3.5 rounded-xl shadow-lg active:scale-95 transition-all ${btn}`}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}

export default CustomModal;