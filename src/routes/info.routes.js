import { Router } from 'express';
import * as info from '../controllers/infoController.js';
import { validate } from '../middleware/validate.js';

const router = Router();

router.get('/health', info.health);
router.get('/holidays', validate({ query: { year: { type: 'int', min: 2000, max: 2100, label: 'Year' } } }), info.holidays);
router.get('/weather', info.weather);

export default router;
