const { validationResult } = require('express-validator');
const { badRequest } = require('../utils/response');

/**
 * Reads express-validator results and short-circuits with a 400 if any fail.
 * Always place this after your validation chain:
 *
 *   router.post('/login', [...validators], validate, controller)
 */
function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const formatted = errors.array().map(e => ({ field: e.path, message: e.msg }));
    return badRequest(res, 'Validation failed', formatted);
  }
  next();
}

module.exports = validate;
