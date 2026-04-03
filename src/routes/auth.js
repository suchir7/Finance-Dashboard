const express  = require('express');
const router   = express.Router();
const { authenticate }                         = require('../middleware/auth');
const validate                                 = require('../middleware/validate');
const { register, login, me,
        registerValidators, loginValidators }  = require('../controllers/authController');

// POST /api/auth/register
router.post('/register', registerValidators, validate, register);

// POST /api/auth/login
router.post('/login', loginValidators, validate, login);

// GET  /api/auth/me
router.get('/me', authenticate, me);

module.exports = router;
