import { body, param, query } from 'express-validator';

export const nurseIdParamValidator = [
  param('nurseId').isMongoId().withMessage('nurseId ไม่ถูกต้อง'),
];

export const patientIdParamValidator = [
  param('patientId').isMongoId().withMessage('patientId ไม่ถูกต้อง'),
];

export const listUsersQueryValidator = [
  query('role').optional().isIn(['patient', 'caregiver', 'nurse', 'admin']),
  query('status').optional().isString(),
];

export const nurseApprovalValidator = [
  ...nurseIdParamValidator,
  body('action').isIn(['APPROVED', 'REJECTED', 'SUSPENDED', 'REACTIVATED']).withMessage('action ไม่ถูกต้อง'),
  body('reason').optional().isString(),
];

export const reassignNurseValidator = [
  ...patientIdParamValidator,
  body('nurseId').isMongoId().withMessage('nurseId ไม่ถูกต้อง'),
  body('reason').optional().isString(),
];

export const caregiverIdParamValidator = [
  param('caregiverId').isMongoId().withMessage('caregiverId ไม่ถูกต้อง'),
];

export const listCaregiversQueryValidator = [
  query('q').optional().isString().isLength({ max: 100 }),
  query('status').optional().isIn(['ACTIVE', 'SUSPENDED']).withMessage('status ไม่ถูกต้อง'),
];

export const caregiverStatusValidator = [
  ...caregiverIdParamValidator,
  body('action').isIn(['SUSPEND', 'REACTIVATE']).withMessage('action ต้องเป็น SUSPEND หรือ REACTIVATE'),
  body('reason').optional().isString().isLength({ max: 500 }),
];
