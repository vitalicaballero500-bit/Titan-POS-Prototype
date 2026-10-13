import React from 'react';
import { Navigate } from 'react-router-dom';

// This component takes two things: 
// 1. 'children' -> The page you want to see (e.g., Dashboard)
// 2. 'allowedRoles' -> Who is allowed? (e.g., ['driver'] or ['passenger'])
const ProtectedRoute = ({ children, allowedRoles }) => {
  
  // 1. CHECK FOR ID CARD (Token)
  const token = localStorage.getItem('token');
  const userString = localStorage.getItem('user');
  const user = userString ? JSON.parse(userString) : null;

  // 2. IF NO ID -> KICK TO LOGIN
  if (!token || !user) {
    return <Navigate to="/login" replace />;
  }

  // 3. IF WRONG ROLE (e.g., Passenger trying to enter Driver App)
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    // If you are a driver trying to be a passenger, go to driver dashboard
    if (user.role === 'driver') {
        return <Navigate to="/driver" replace />;
    }
    // If you are a passenger trying to be a driver, go to passenger dashboard
    return <Navigate to="/dashboard" replace />;
  }

  // 4. ACCESS GRANTED -> SHOW THE PAGE
  return children;
};

export default ProtectedRoute;