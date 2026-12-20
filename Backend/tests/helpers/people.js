import authService from '../../src/services/auth.service.js';
import careTeamService from '../../src/services/careTeam.service.js';
import { Nurse, Patient, CaregiverLink } from '../../src/models/index.js';
import { generateToken } from '../../src/utils/generateToken.js';

/** ตัวช่วยสร้างผู้ใช้ทดสอบ (ใช้ร่วมกันในเทสต์ Integration ที่เพิ่มใหม่) */
let seq = 0;
const next = () => { seq += 1; return `${Date.now().toString(36)}${seq}`; };

export async function createPatient({ consent = 'GIVEN' } = {}) {
  const k = next();
  const r = await authService.registerUser({
    email: `patient-${k}@example.com`, password: 'Passw0rd1', role: 'patient',
    profile: { firstName: 'ผู้ป่วย', lastName: k, hn: `HN-${k}`, dob: '1960-01-01', gender: 'female', phone: '0811111111' },
  });
  await Patient.findByIdAndUpdate(r.roleRefId, { $set: { consentStatus: consent } });
  return { patientId: r.roleRefId, userId: r.userId, token: generateToken({ userId: r.userId, role: 'patient', roleRefId: r.roleRefId }) };
}

export async function createNurseFor(patient) {
  const k = next();
  const r = await authService.registerUser({
    email: `nurse-${k}@example.com`, password: 'Passw0rd1', role: 'nurse',
    profile: { firstName: 'พยาบาล', lastName: k, phone: '0822222222', licenseNumber: `NUR-${k}`, hospital: 'Test' },
  });
  await Nurse.findByIdAndUpdate(r.roleRefId, { $set: { approvalStatus: 'APPROVED', confidentialityAccepted: true } });
  if (patient) await careTeamService.assignNurse({ patientId: patient.patientId, nurseId: r.roleRefId, assignedByUserId: patient.userId });
  return { nurseId: r.roleRefId, userId: r.userId, token: generateToken({ userId: r.userId, role: 'nurse', roleRefId: r.roleRefId }) };
}

export async function createCaregiverFor(patient, permissions = {}) {
  const k = next();
  const r = await authService.registerUser({
    email: `cg-${k}@example.com`, password: 'Passw0rd1', role: 'caregiver',
    profile: { firstName: 'ผู้ดูแล', lastName: k, phone: '0833333333' },
    consent: { accepted: true, version: 'test-v1' },
  });
  await CaregiverLink.create({
    caregiverId: r.roleRefId, patientId: patient.patientId, status: 'ACTIVE', relationship: 'child',
    permissions: { viewHealthData: true, assistHealthLog: true, ...permissions },
  });
  return { caregiverId: r.roleRefId, userId: r.userId, token: generateToken({ userId: r.userId, role: 'caregiver', roleRefId: r.roleRefId }) };
}

export const smbgBody = (rangeKey = 'glu_70_99', date = new Date().toISOString().slice(0, 10)) => ({
  type: 'SMBG', date, time: '07:00', unit: 'mg/dL', smbg: { rangeKey, measurementType: 'fasting' },
});
