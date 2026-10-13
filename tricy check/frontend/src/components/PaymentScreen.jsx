import React from 'react';
import { useNavigate } from 'react-router-dom';
import { IoArrowBack, IoWallet, IoCard, IoCash } from "react-icons/io5";

function PaymentScreen() {
  const navigate = useNavigate();

  return (
    <div className="h-[100dvh] pb-safe overflow-hidden w-full bg-gray-50 flex flex-col shadow-2xl border-x border-gray-200">
      
      {/* HEADER */}
      {/* === THE FIX: HARDWARE SAFE AREA PADDING === */}
      <div className="bg-angkasBlue p-4 pt-safe text-white flex items-center shadow-md shrink-0">
        {/* === BUG FIX: Smart Routing === */}
        <button 
          onClick={() => navigate(-1)} 
          className="p-2 mr-2 hover:bg-white/20 rounded-full transition-colors"
        >
          <IoArrowBack className="text-xl" />
        </button>
        <h1 className="text-lg font-bold">Payment Methods</h1>
      </div>

      <div className="p-4 space-y-4">
        {/* Default Method */}
        <div className="bg-white p-4 rounded-xl shadow-sm border-2 border-angkasBlue relative overflow-hidden">
           <div className="absolute top-0 right-0 bg-angkasBlue text-white text-[10px] font-bold px-2 py-1 rounded-bl-lg">DEFAULT</div>
           <div className="flex items-center space-x-3">
              <IoCash className="text-2xl text-green-500" />
              <div>
                <p className="font-bold text-gray-800">Cash</p>
                <p className="text-xs text-gray-400">Pay directly to driver</p>
              </div>
           </div>
        </div>

        {/* Add New Methods */}
        <p className="text-xs font-bold text-gray-400 uppercase mt-4">Add New Method</p>
        
        <button className="w-full bg-white p-4 rounded-xl shadow-sm border border-dashed border-gray-300 flex items-center space-x-3 text-gray-600 hover:bg-emerald-50 hover:border-emerald-300 transition-all">
           <IoWallet className="text-xl text-emerald-500" />
           <span className="font-semibold">Link GCash</span>
        </button>

        <button className="w-full bg-white p-4 rounded-xl shadow-sm border border-dashed border-gray-300 flex items-center space-x-3 text-gray-600 hover:bg-emerald-50 hover:border-emerald-300 transition-all">
           <IoCard className="text-xl text-orange-500" />
           <span className="font-semibold">Add Credit/Debit Card</span>
        </button>
      </div>
    </div>
  );
}

export default PaymentScreen;