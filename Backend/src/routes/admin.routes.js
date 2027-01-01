import express from 'express';
import {
  listUsers,
  listPendingNurses,
  listAllNurses,
  getDashboardSummary,
  processNurseApproval,
  listAllPatients,
  reassignPatientNurse,
  suspendUser,
  listCaregivers,
  getCaregiverLinksForAdmin,
  setCaregiverStatus,
  deleteCaregiver,
  getAuditLogs,
  listAutoClosedCalls,
} from '../controllers/admin.controller.js';
import {
  getPatientCaregiverLinks,
  listPendingCaregiverLinks,
} from '../controllers/caregiver.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { verifyRole } from '../middleware/verifyRole.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  listUsersQueryValidator,
  nurseApprovalValidator,
  reassignNurseValidator,
  caregiverIdParamValidator,
  caregiverStatusValidator,
  listCaregiversQueryValidator,
} from '../validators/admin.validator.js';

const router = express.Router();

router.use(authenticate, verifyRole(['admin']));

router.get('/dashboard-summary', getDashboardSummary);

router.get('/users', listUsersQueryValidator, validateRequest, listUsers);
router.patch('/users/:userId/suspend', suspendUser);

router.get('/nurses/pending', listPendingNurses);
router.get('/nurses', listAllNurses);
router.patch('/nurses/:nurseId/approval', nurseApprovalValidator, validateRequest, processNurseApproval);

router.get('/patients', listAllPatients);
router.patch('/patients/:patientId/reassign', reassignNurseValidator, validateRequest, reassignPatientNurse);
router.get('/patients/:patientId/caregiver-links', getPatientCaregiverLinks);
router.get('/caregiver-links/pending', listPendingCaregiverLinks);

// จัดการผู้ดูแล: ดูรายชื่อ / ดูการเชื่อมโยงผู้ป่วย / ระงับ-เปิดใช้งาน / ลบ
router.get('/caregivers', listCaregiversQueryValidator, validateRequest, listCaregivers);
router.get('/caregivers/:caregiverId/links', caregiverIdParamValidator, validateRequest, getCaregiverLinksForAdmin);
router.patch('/caregivers/:caregiverId/status', caregiverStatusValidator, validateRequest, setCaregiverStatus);
router.delete('/caregivers/:caregiverId', caregiverIdParamValidator, validateRequest, deleteCaregiver);

router.get('/audit-logs', getAuditLogs);
router.get('/auto-closed-calls', listAutoClosedCalls);

export default router;
