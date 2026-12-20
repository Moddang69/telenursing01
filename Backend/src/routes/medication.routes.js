import express from 'express';
import {
  listMedications, createMedication, updateMedication, deleteMedication, getSchedule, getAdherence, upsertLog, deleteLog,
} from '../controllers/medication.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { verifyRole } from '../middleware/verifyRole.js';
import { verifyPatientDataAccess } from '../middleware/verifyPatientDataAccess.js';
import { verifyConsent } from '../middleware/verifyConsent.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  patientIdParamValidator, createMedicationValidator, updateMedicationValidator, medicationIdParamValidator,
  scheduleQueryValidator, adherenceQueryValidator, createLogValidator, logIdParamValidator,
} from '../validators/medication.validator.js';

const router = express.Router();
const READERS = ['patient', 'caregiver', 'nurse', 'admin'];
const MANAGERS = ['patient', 'caregiver', 'nurse']; // จัดการรายการยา
const LOGGERS = ['patient', 'caregiver']; // ยืนยันกินยา (บันทึกของผู้ป่วย — พยาบาลดูอย่างเดียว)

// เส้นทางเฉพาะ (schedule / adherence / logs) ต้องมาก่อน '/:patientId/:medicationId'
router.get('/:patientId/schedule', authenticate, verifyRole(READERS), ...verifyPatientDataAccess('viewHealthData'), scheduleQueryValidator, validateRequest, getSchedule);
router.get('/:patientId/adherence', authenticate, verifyRole(READERS), ...verifyPatientDataAccess('viewHealthData'), adherenceQueryValidator, validateRequest, getAdherence);
router.post('/:patientId/logs', authenticate, verifyRole(LOGGERS), ...verifyPatientDataAccess('assistHealthLog'), verifyConsent, createLogValidator, validateRequest, upsertLog);
router.delete('/:patientId/logs/:logId', authenticate, verifyRole(LOGGERS), ...verifyPatientDataAccess('assistHealthLog'), verifyConsent, logIdParamValidator, validateRequest, deleteLog);

router.get('/:patientId', authenticate, verifyRole(READERS), ...verifyPatientDataAccess('viewHealthData'), patientIdParamValidator, validateRequest, listMedications);
router.post('/:patientId', authenticate, verifyRole(MANAGERS), ...verifyPatientDataAccess('assistHealthLog'), verifyConsent, createMedicationValidator, validateRequest, createMedication);
router.patch('/:patientId/:medicationId', authenticate, verifyRole(MANAGERS), ...verifyPatientDataAccess('assistHealthLog'), verifyConsent, updateMedicationValidator, validateRequest, updateMedication);
router.delete('/:patientId/:medicationId', authenticate, verifyRole(MANAGERS), ...verifyPatientDataAccess('assistHealthLog'), verifyConsent, medicationIdParamValidator, validateRequest, deleteMedication);

export default router;
