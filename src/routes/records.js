const express  = require('express');
const router   = express.Router();
const { authenticate, analystPlus, adminOnly, allRoles } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  listRecords, getRecord, createRecord, updateRecord, deleteRecord,
  recordValidators, updateRecordValidators,
} = require('../controllers/recordController');

// All routes require a valid JWT
router.use(authenticate);

// Read: all roles
router.get('/',     allRoles,     listRecords);
router.get('/:id',  allRoles,     getRecord);

// Write: analyst + admin
router.post('/',    analystPlus,  recordValidators,       validate, createRecord);
router.patch('/:id', analystPlus, updateRecordValidators, validate, updateRecord);

// Delete: admin only (soft delete)
router.delete('/:id', adminOnly, deleteRecord);

module.exports = router;
