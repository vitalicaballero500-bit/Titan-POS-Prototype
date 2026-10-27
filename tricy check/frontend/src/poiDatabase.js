// === THE ENTERPRISE CALASIAO POI DATABASE ===
// Contains verified GPS coordinates strictly inside the Municipality of Calasiao, Pangasinan,
// paired with live Google Maps Places API discovery inside the Calasiao polygon.

export const POI_CATEGORIES = [
  { 
    id: 'fastfood', 
    name: 'Fast Food', 
    icon: '🍔', 
    searchQuery: 'fast food restaurant',
    places: [
      { id: 'ff1', name: 'Jollibee Calasiao Town Proper', lat: 16.010250, lng: 120.357820, label: 'Poblacion East, Calasiao', mapIcon: '🍔 Jollibee Plaza' },
      { id: 'ff2', name: 'Jollibee Robinsons Calasiao', lat: 16.022180, lng: 120.358650, label: 'San Miguel, Calasiao', mapIcon: '🍔 Jollibee Robinsons' },
      { id: 'ff3', name: "McDonald's Calasiao", lat: 16.020950, lng: 120.357410, label: 'San Miguel, Calasiao', mapIcon: "🍟 McDonald's" },
      { id: 'ff4', name: 'Chowking Calasiao', lat: 16.010480, lng: 120.357690, label: 'Poblacion East, Calasiao', mapIcon: '🥡 Chowking' },
      { id: 'ff5', name: 'Mang Inasal Robinsons Calasiao', lat: 16.022310, lng: 120.358920, label: 'San Miguel, Calasiao', mapIcon: '🍗 Mang Inasal' },
      { id: 'ff6', name: 'KFC Robinsons Place Calasiao', lat: 16.022420, lng: 120.358740, label: 'San Miguel, Calasiao', mapIcon: '🍗 KFC Calasiao' }
    ] 
  },
  { 
    id: 'malls', 
    name: 'Malls & Markets', 
    icon: '🛍️', 
    searchQuery: 'shopping mall supermarket',
    places: [
      { id: 'm1', name: 'Robinsons Place Pangasinan (Calasiao)', lat: 16.022295, lng: 120.358815, label: 'San Miguel, Calasiao', mapIcon: '🛍️ Robinsons Place' },
      { id: 'm2', name: 'Puregold Calasiao', lat: 16.019640, lng: 120.356890, label: 'Nalsian, Calasiao', mapIcon: '🛒 Puregold Calasiao' },
      { id: 'm3', name: 'Calasiao Public Market', lat: 16.010890, lng: 120.358450, label: 'Poblacion East, Calasiao', mapIcon: '🏪 Public Market' },
      { id: 'm4', name: 'Magic Mall Calasiao Annex', lat: 16.010520, lng: 120.358110, label: 'Town Proper, Calasiao', mapIcon: '🛍️ Magic Annex' },
      { id: 'm5', name: 'Calasiao Puto & Pasalubong Center', lat: 16.009420, lng: 120.357510, label: 'Plaza Complex, Calasiao', mapIcon: '🧁 Puto Center' }
    ]
  },
  { 
    id: 'hotels', 
    name: 'Hotels', 
    icon: '🏨', 
    searchQuery: 'hotel resort',
    places: [
      { id: 'h1', name: 'The Monarch Hotel Calasiao', lat: 16.021590, lng: 120.357980, label: 'San Miguel, Calasiao', mapIcon: '🏨 Monarch Hotel' },
      { id: 'h2', name: 'Regency Hotel Calasiao', lat: 16.020410, lng: 120.356620, label: 'Nalsian, Calasiao', mapIcon: '🏨 Regency Hotel' },
      { id: 'h3', name: 'Value Star Inn Calasiao', lat: 16.018120, lng: 120.356110, label: 'Nalsian, Calasiao', mapIcon: '🏨 Value Star Inn' }
    ]
  },
  {
    id: 'toda',
    name: 'TODA Terminals',
    icon: '🛺',
    places: [
      { id: 't1', name: 'Calasiao Plaza Central TODA Terminal', lat: 16.009210, lng: 120.357320, label: 'Town Proper, Calasiao', mapIcon: '🛺 Plaza TODA' },
      { id: 't2', name: 'Robinsons Place Calasiao TODA Terminal', lat: 16.021950, lng: 120.358310, label: 'San Miguel, Calasiao', mapIcon: '🛺 Robinsons TODA' },
      { id: 't3', name: 'Calasiao Public Market TODA Terminal', lat: 16.011120, lng: 120.358620, label: 'Poblacion East, Calasiao', mapIcon: '🛺 Market TODA' },
      { id: 't4', name: 'Nalsian Crossing TODA Terminal', lat: 16.016850, lng: 120.355890, label: 'Nalsian, Calasiao', mapIcon: '🛺 Nalsian TODA' },
      { id: 't5', name: 'Bued Crossing TODA Terminal', lat: 16.018920, lng: 120.370950, label: 'Bued, Calasiao', mapIcon: '🛺 Bued TODA' }
    ]
  },
  { 
    id: 'lgu', 
    name: 'Gov / LGU', 
    icon: '🏛️', 
    searchQuery: 'government office',
    places: [
      { id: 'g1', name: 'Municipal Hall (Mayor/Admin)', lat: 16.008719, lng: 120.356752, label: 'Town Proper', mapIcon: '🏛️ Munisipyo' },
      { id: 'g2', name: 'Sangguniang Bayan / Vice Mayor', lat: 16.009788, lng: 120.356308, label: 'Legislative', mapIcon: '🏛️ SB Hall' },
      { id: 'g3', name: 'COMELEC Calasiao', lat: 16.008645, lng: 120.356830, label: 'Elections Office', mapIcon: '🗳️ COMELEC' },
      { id: 'g4', name: 'PNP Calasiao (Police)', lat: 16.009078, lng: 120.356664, label: 'Police Station', mapIcon: '🚓 Police' },
      { id: 'g5', name: 'BIR RDO No. 4', lat: 16.015550, lng: 120.355914, label: 'Revenue Office', mapIcon: '🏢 BIR' },
      { id: 'g6', name: 'PRC (Professional Regulation)', lat: 16.022768, lng: 120.358384, label: 'Robinsons Area', mapIcon: '📜 PRC' },
      { id: 'g7', name: 'DFA (Foreign Affairs)', lat: 16.022068, lng: 120.359069, label: 'Robinsons Complex', mapIcon: '🛂 DFA' },
      { id: 'g8', name: 'PSA Pangasinan (Main)', lat: 16.021115, lng: 120.352411, label: 'Statistics Authority', mapIcon: '🏢 PSA Main' },
      { id: 'g9', name: 'PSA PhilSys (National ID)', lat: 16.020258, lng: 120.352765, label: 'Registration Center', mapIcon: '🪪 PhilSys' },
      { id: 'g10', name: 'MDRRMO Calasiao', lat: 16.008503, lng: 120.360134, label: 'Emergency Rescue', mapIcon: '🚨 MDRRMO' },
      { id: 'g11', name: 'Municipal Agriculture Office', lat: 16.011051, lng: 120.363453, label: 'Agriculture', mapIcon: '🌾 Agriculture' },
      { id: 'g12', name: 'Municipal Engineering Office', lat: 16.018880, lng: 120.354360, label: 'Engineering', mapIcon: '🏗️ Engineering' }
    ] 
  },
  { 
    id: 'schools', 
    name: 'Schools', 
    icon: '🏫', 
    searchQuery: 'school college',
    places: [
      { id: 's1', name: 'PH College of Science & Tech (PhilCST)', lat: 16.014396, lng: 120.355537, label: 'PhilCST', mapIcon: '🎓 PhilCST' },
      { id: 's2', name: 'Señor Tesoro Academy', lat: 16.021035, lng: 120.355055, label: 'Tesoro College', mapIcon: '🎓 Tesoro' },
      { id: 's3', name: 'Mother of Good Counsel Academy', lat: 16.021731, lng: 120.366108, label: 'MGCA', mapIcon: '🏫 MGCA' },
      { id: 's4', name: 'Blessed Generation Dream Academy', lat: 16.021233, lng: 120.360300, label: 'BGDA', mapIcon: '🏫 BGDA' },
      { id: 's5', name: 'Precious Minds Montessori', lat: 16.010429, lng: 120.353097, label: 'PMM', mapIcon: '🏫 PMM' },
      { id: 's6', name: 'Mother Lourdes Learning School', lat: 16.014018, lng: 120.355422, label: 'MLLS', mapIcon: '🏫 MLLS' },
      { id: 's7', name: 'Calasiao Educational Center', lat: 16.001227, lng: 120.359467, label: 'CEC', mapIcon: '🏫 CEC' },
      { id: 's8', name: 'Calasiao Central School', lat: 16.009636, lng: 120.357996, label: 'Central', mapIcon: '🏫 Central' },
      { id: 's9', name: 'Bued National High School', lat: 16.019170, lng: 120.371286, label: 'Bued', mapIcon: '🏫 Bued NHS' },
      { id: 's10', name: 'San Miguel Elementary', lat: 16.012014, lng: 120.358564, label: 'San Miguel', mapIcon: '🏫 San Miguel ES' },
      { id: 's11', name: 'Nalsian-Bacayao Elementary', lat: 16.021136, lng: 120.350307, label: 'Nalsian', mapIcon: '🏫 Nalsian ES' },
      { id: 's12', name: 'Bacayao Sur Elementary', lat: 16.022443, lng: 120.346304, label: 'Bacayao', mapIcon: '🏫 Bacayao ES' },
      { id: 's13', name: 'Gabon Elementary', lat: 16.013705, lng: 120.365288, label: 'Gabon', mapIcon: '🏫 Gabon ES' },
      { id: 's14', name: 'Barangay Banaoang Comm School', lat: 16.011267, lng: 120.338776, label: 'Banaoang', mapIcon: '🏫 Banaoang' },
      { id: 's15', name: 'Balani-Parongking Elementary', lat: 16.027661, lng: 120.361473, label: 'Balani', mapIcon: '🏫 Balani ES' }
    ]
  },
  { 
    id: 'health', 
    name: 'Medical', 
    icon: '🏥', 
    searchQuery: 'hospital clinic pharmacy',
    places: [
      { id: 'md1', name: 'Calasiao Rural Health Unit (RHU)', lat: 16.008890, lng: 120.356920, label: 'Municipal Compound, Calasiao', mapIcon: '🏥 Calasiao RHU' },
      { id: 'md2', name: 'Pangasinan Center forighorn / Medical Clinic Calasiao', lat: 16.015120, lng: 120.356010, label: 'Nalsian, Calasiao', mapIcon: '🏥 Nalsian Medical' },
      { id: 'md3', name: 'Mercury Drug Calasiao Plaza', lat: 16.010150, lng: 120.357710, label: 'Poblacion East, Calasiao', mapIcon: '💊 Mercury Drug' },
      { id: 'md4', name: 'Mercury Drug Robinsons Calasiao', lat: 16.022210, lng: 120.358590, label: 'San Miguel, Calasiao', mapIcon: '💊 Mercury Robinsons' }
    ]
  }
];