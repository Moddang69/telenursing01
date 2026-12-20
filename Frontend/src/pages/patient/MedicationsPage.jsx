import React from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import MedicationsView from '../../components/medication/MedicationsView.jsx';

export default function MedicationsPage() {
  const { user } = useAuth();
  return <MedicationsView patientId={user.roleRefId} canLog canManage />;
}
