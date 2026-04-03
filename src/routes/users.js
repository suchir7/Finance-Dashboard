const express  = require('express');
const router   = express.Router();
const { authenticate, adminOnly }           = require('../middleware/auth');
const validate                              = require('../middleware/validate');
const { listUsers, getUser, updateUser,
        deleteUser, updateUserValidators }  = require('../controllers/userController');

// All user management routes are admin-only
router.use(authenticate, adminOnly);

router.get('/',     listUsers);
router.get('/:id',  getUser);
router.patch('/:id', updateUserValidators, validate, updateUser);
router.delete('/:id', deleteUser);

module.exports = router;
