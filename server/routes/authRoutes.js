const express = require('express');
const router = express.Router();
const { registerUser, loginUser, getMe } = require('../controllers/authController');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');

router.post('/register', registerUser);
router.post('/login', loginUser);
router.get('/me', protect, getMe);

// Role-verification test route for Admin RBAC check
router.get('/admin-check', protect, authorizeRoles('admin'), (req, res) => {
  res.status(200).json({ message: `Admin RBAC verified for ${req.user.name}` });
});

module.exports = router;