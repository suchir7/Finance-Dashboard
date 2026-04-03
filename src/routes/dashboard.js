const express  = require('express');
const router   = express.Router();
const { authenticate, allRoles } = require('../middleware/auth');
const {
  summary, categoryBreakdown, monthlyTrend, weeklyTrend, recentActivity, typeSplit,
} = require('../controllers/dashboardController');

router.use(authenticate, allRoles);

router.get('/summary',            summary);
router.get('/category-breakdown', categoryBreakdown);
router.get('/monthly-trend',      monthlyTrend);
router.get('/weekly-trend',       weeklyTrend);
router.get('/recent-activity',    recentActivity);
router.get('/type-split',         typeSplit);

module.exports = router;
