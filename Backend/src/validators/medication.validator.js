import { body, param, query } from 'express-validator';
import { MEDICATION_LIMITS } from '../constants/notification.js';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export const patientIdParamValidator = [param('patientId').isMongoId().withMessage('patientId ไม่ถูกต้อง')];
export const medicationIdParamValidator = [...patientIdParamValidator, param('medicationId').isMongoId().withMessage('medicationId ไม่ถูกต้อง')];

const timesRule = (optional) => {
  const chain = body('times');
  return (optional ? chain.optional() : chain)
    .isArray({ min: 1, max: MEDICATION_LIMITS.maxTimesPerDay })
    .withMessage(`ระบุเวลากินยา 1 – ${MEDICATION_LIMITS.maxTimesPerDay} ครั้งต่อวัน`)
    .custom((times) => {
      if (!times.every((t) => typeof t === 'string' && HHMM.test(t))) throw new Error('เวลากินยาต้องอยู่ในรูปแบบ HH:mm');
      if (new Set(times).size !== times.length) throw new Error('มีเวลากินยาซ้ำกัน');
      return true;
    });
};

export const createMedicationValidator = [
  ...patientIdParamValidator,
  body('name').isString().trim().isLength({ min: 1, max: 100 }).withMessage('กรุณาระบุชื่อยา (ไม่เกิน 100 ตัวอักษร)'),
  body('dosage').optional({ nullable: true }).isString().trim().isLength({ max: 100 }).withMessage('ขนาดยายาวเกินไป'),
  body('instructions').optional({ nullable: true }).isString().trim().isLength({ max: 300 }).withMessage('วิธีใช้ยาวเกินไป'),
  timesRule(false),
  body('startDate').optional({ nullable: true }).isISO8601().withMessage('startDate ไม่ถูกต้อง'),
  body('endDate').optional({ nullable: true }).isISO8601().withMessage('endDate ไม่ถูกต้อง'),
];

export const updateMedicationValidator = [
  ...medicationIdParamValidator,
  body('name').optional().isString().trim().isLength({ min: 1, max: 100 }).withMessage('ชื่อยาไม่ถูกต้อง'),
  body('dosage').optional({ nullable: true }).isString().trim().isLength({ max: 100 }),
  body('instructions').optional({ nullable: true }).isString().trim().isLength({ max: 300 }),
  timesRule(true),
  body('active').optional().isBoolean().withMessage('active ต้องเป็น true/false').toBoolean(),
  body('startDate').optional({ nullable: true }).isISO8601(),
  body('endDate').optional({ nullable: true }).isISO8601(),
];

export const scheduleQueryValidator = [...patientIdParamValidator, query('date').optional().matches(/^\d{4}-\d{2}-\d{2}$/).withMessage('date ต้องเป็น YYYY-MM-DD')];
export const adherenceQueryValidator = [...patientIdParamValidator, query('days').optional().isInt({ min: 1, max: 31 }).withMessage('days ต้องอยู่ระหว่าง 1 – 31')];

export const createLogValidator = [
  ...patientIdParamValidator,
  body('medicationId').isMongoId().withMessage('medicationId ไม่ถูกต้อง'),
  body('date').matches(/^\d{4}-\d{2}-\d{2}$/).withMessage('date ต้องเป็น YYYY-MM-DD'),
  body('time').matches(HHMM).withMessage('time ต้องอยู่ในรูปแบบ HH:mm'),
  body('status').isIn(['taken', 'skipped']).withMessage('status ต้องเป็น taken หรือ skipped'),
];

export const logIdParamValidator = [...patientIdParamValidator, param('logId').isMongoId().withMessage('logId ไม่ถูกต้อง')];
