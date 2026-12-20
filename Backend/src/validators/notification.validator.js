import { body, param, query } from 'express-validator';
import { validateReminderOffsets } from '../constants/notification.js';

export const listNotificationsValidator = [
  query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('limit ต้องอยู่ระหว่าง 1 – 50'),
  query('before').optional().isISO8601().withMessage('before ต้องเป็นวันที่ ISO'),
];

export const notificationIdParamValidator = [param('id').isMongoId().withMessage('id ไม่ถูกต้อง')];

export const updateSettingsValidator = [
  // ส่งมาอย่างน้อย 1 ส่วน: videoCall / recordReminder / medication (ส่วนที่ไม่ส่งจะไม่ถูกแก้)
  body().custom((b) => {
    if (!b || (!b.videoCall && !b.recordReminder && !b.medication)) throw new Error('กรุณาระบุการตั้งค่าที่ต้องการแก้ไข');
    return true;
  }),
  body('videoCall').optional().isObject().withMessage('videoCall ไม่ถูกต้อง'),
  body('recordReminder').optional().isObject().withMessage('recordReminder ไม่ถูกต้อง'),
  body('recordReminder.enabled').if(body('recordReminder').exists()).isBoolean().withMessage('enabled ต้องเป็น true/false').toBoolean(),
  body('recordReminder.time').if(body('recordReminder').exists()).optional().matches(/^([01]\d|2[0-3]):[0-5]\d$/).withMessage('เวลาต้องอยู่ในรูปแบบ HH:mm'),
  body('medication').optional().isObject().withMessage('medication ไม่ถูกต้อง'),
  body('medication.enabled').if(body('medication').exists()).isBoolean().withMessage('enabled ต้องเป็น true/false').toBoolean(),
  body('videoCall.enabled').if(body('videoCall').exists()).isBoolean().withMessage('enabled ต้องเป็น true/false').toBoolean(),
  body('videoCall.reminders')
    .if(body('videoCall').exists())
    .isArray()
    .withMessage('reminders ต้องเป็นอาร์เรย์')
    .custom((reminders) => {
      const error = validateReminderOffsets(reminders);
      if (error) throw new Error(error);
      return true;
    }),
];

export const subscribePushValidator = [
  body('subscription.endpoint').isString().isLength({ min: 10, max: 2048 }).withMessage('endpoint ไม่ถูกต้อง'),
  body('subscription.keys.p256dh').isString().notEmpty().withMessage('p256dh ไม่ถูกต้อง'),
  body('subscription.keys.auth').isString().notEmpty().withMessage('auth ไม่ถูกต้อง'),
];

export const unsubscribePushValidator = [body('endpoint').isString().notEmpty().withMessage('endpoint ไม่ถูกต้อง')];