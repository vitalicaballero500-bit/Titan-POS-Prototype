// === THE ENTERPRISE CALASIAO POI DATABASE ===
// This vault contains precise GPS coordinates for major Calasiao establishments.
// Commercial data is now dynamically handled via Google Maps Places API.

export const POI_CATEGORIES = [
  { 
      id: 'fastfood', 
      name: 'Fast Food', 
      icon: '🍔', 
      searchQuery: 'fast food', // <-- THE FIX: TARGET THE GIANTS
      places: [] 
  },
  { 
      id: 'malls', 
      name: 'Malls', 
      icon: '🛍️', 
      searchQuery: 'mall',
      places: [] // Purged: Now handled dynamically by Google Places API
  },
  { 
      id: 'hotels', 
      name: 'Hotels', 
      icon: '🏨', 
      searchQuery: 'hotel',
      places: [] // Purged: Now handled dynamically by Google Places API
  },
  {
      // === THE PROPRIETARY TODA VAULT (DO NOT DELETE) ===
      id: 'toda',
      name: 'TODA Terminals',
      icon: '🛺',
      places: [
          // Ready for manual plotting
      ]
  },
  { 
      id: 'lgu', 
      name: 'Gov / LGU', 
      icon: '🏛️', 
      searchQuery: 'government',
      places: [
          // === THE MUNICIPAL COMPOUND ===
          { id: 'g1', name: 'Municipal Hall (Mayor/Admin)', lat: 16.008719, lng: 120.356752, label: 'Town Proper', mapIcon: '🏛️ Munisipyo' },
          { id: 'g2', name: 'Sangguniang Bayan / Vice Mayor', lat: 16.009788, lng: 120.356308, label: 'Legislative', mapIcon: '🏛️ SB Hall' },
          { id: 'g3', name: 'COMELEC Calasiao', lat: 16.008645, lng: 120.356830, label: 'Elections Office', mapIcon: '🗳️ COMELEC' },
          { id: 'g4', name: 'PNP Calasiao (Police)', lat: 16.009078, lng: 120.356664, label: 'Police Station', mapIcon: '🚓 Police' },
          // === NATIONAL AGENCIES ===
          { id: 'g5', name: 'BIR RDO No. 4', lat: 16.015550, lng: 120.355914, label: 'Revenue Office', mapIcon: '🏢 BIR' },
          { id: 'g6', name: 'PRC (Professional Regulation)', lat: 16.022768, lng: 120.358384, label: 'Robinsons Area', mapIcon: '📜 PRC' },
          { id: 'g7', name: 'DFA (Foreign Affairs)', lat: 16.022068, lng: 120.359069, label: 'Robinsons Complex', mapIcon: '🛂 DFA' },
          { id: 'g8', name: 'PSA Pangasinan (Main)', lat: 16.021115, lng: 120.352411, label: 'Statistics Authority', mapIcon: '🏢 PSA Main' },
          { id: 'g9', name: 'PSA PhilSys (National ID)', lat: 16.020258, lng: 120.352765, label: 'Registration Center', mapIcon: '🪪 PhilSys' },
          // === SPECIALIZED LGU OFFICES ===
          { id: 'g10', name: 'MDRRMO Calasiao', lat: 16.008503, lng: 120.360134, label: 'Emergency Rescue', mapIcon: '🚨 MDRRMO' },
          { id: 'g11', name: 'Municipal Agriculture Office', lat: 16.011051, lng: 120.363453, label: 'Agriculture', mapIcon: '🌾 Agriculture' },
          { id: 'g12', name: 'Municipal Engineering Office', lat: 16.018880, lng: 120.354360, label: 'Engineering', mapIcon: '🏗️ Engineering' }
      ] 
  },
  { 
      id: 'schools', 
      name: 'Schools', 
      icon: '🏫', 
      searchQuery: 'school',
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
      searchQuery: 'hospital',
      places: [] // Purged: Now handled dynamically by Google Places API
  }
];