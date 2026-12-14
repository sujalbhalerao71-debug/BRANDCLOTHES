const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const dataService = require('../services/dataService');
const otpService = require('../services/otpService');
const { successResponse, errorResponse } = require('../utils/apiResponse');
const { JWT_SECRET } = require('../middleware/authMiddleware');

const ADMIN_USERNAME = (process.env.ADMIN_USERNAME || 'admin').toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin@123456';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

// Cache hashed default password
let cachedHashedPassword = null;
const getHashedPassword = async () => {
    if (!cachedHashedPassword) {
        cachedHashedPassword = await bcrypt.hash(ADMIN_PASSWORD, 10);
    }
    return cachedHashedPassword;
};

// Helper to sanitize user object
const sanitizeUser = (user) => {
    if (!user) return null;
    const sanitized = { ...(user.toObject ? user.toObject() : user) };
    delete sanitized.password;
    sanitized.id = (sanitized._id || sanitized.id || '').toString();
    return sanitized;
};

const authController = {
    /**
     * Send 6-digit OTP to customer mobile number
     */
    async sendOtp(req, res) {
        try {
            const { phone } = req.body;
            if (!phone) {
                return errorResponse(res, 'Mobile phone number is required.', 400);
            }
            const result = await otpService.sendOtp(phone);
            return successResponse(res, result, result.message);
        } catch (err) {
            return errorResponse(res, err.message, err.statusCode || 500);
        }
    },

    /**
     * Verify 6-digit OTP and issue JWT session
     */
    async verifyOtp(req, res) {
        try {
            const { phone, otp, name } = req.body;
            if (!phone) {
                return errorResponse(res, 'Mobile phone number is required.', 400);
            }
            if (!otp) {
                return errorResponse(res, 'Verification code (OTP) is required.', 400);
            }

            const rawDigits = phone.toString().replace(/\D/g, '');
            const cleanPhone = rawDigits.slice(-10);
            if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
                return errorResponse(res, 'Please enter a valid 10-digit Indian mobile number.', 400);
            }

            // Verify OTP code
            await otpService.verifyOtp(cleanPhone, otp);

            let user = await dataService.getUserByPhone(cleanPhone);
            const isExisting = Boolean(user);
            const cleanName = (name || '').trim();

            if (isExisting) {
                if (cleanName && cleanName !== user.name) {
                    try {
                        user = await dataService.updateUser(user._id || user.id, { name: cleanName });
                    } catch {}
                }
            } else {
                user = await dataService.createUser({
                    name: cleanName || `VIP Customer`,
                    phone: cleanPhone,
                    email: `${cleanPhone}@customer.brandclothes.com`,
                    membership: 'VIP Platinum',
                    addresses: []
                });
            }

            const userId = (user._id || user.id).toString();
            const token = jwt.sign(
                { id: userId, phone: cleanPhone, name: user.name, email: user.email || '', role: 'customer' },
                JWT_SECRET,
                { expiresIn: '30d' }
            );

            res.cookie('user_token', token, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'lax',
                maxAge: 30 * 24 * 60 * 60 * 1000
            });

            return successResponse(res, {
                token,
                user: sanitizeUser(user),
                isNewUser: !isExisting,
                verified: true
            }, isExisting ? 'Welcome back! Signed in successfully.' : 'Welcome to BRAND CLOTHES! Account created and verified.');
        } catch (err) {
            return errorResponse(res, err.message, err.statusCode || 500);
        }
    },

    /**
     * Unified Login (Phone-based Customer Authentication & Admin Login)
     */
    async login(req, res) {
        try {
            const { username, password, phone, name, otp } = req.body;

            // 1. Phone-based Customer Sign In / Instant Registration
            if (phone || (!username && name)) {
                if (!phone) {
                    return errorResponse(res, 'Mobile phone number is required.', 400);
                }

                const rawDigits = phone.toString().replace(/[^0-9]/g, '');
                const cleanPhone = rawDigits.slice(-10);

                if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
                    return errorResponse(res, 'Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.', 400);
                }

                if (!name || !name.trim()) {
                    return errorResponse(res, 'Please provide your full name.', 400);
                }

                // If OTP is provided, verify it
                if (otp) {
                    await otpService.verifyOtp(cleanPhone, otp);
                }

                const cleanName = name.trim();
                let user = await dataService.getUserByPhone(cleanPhone);
                const isExisting = Boolean(user);

                if (isExisting) {
                    // Update name if updated or missing
                    if (cleanName && cleanName !== user.name) {
                        try {
                            user = await dataService.updateUser(user._id || user.id, { name: cleanName });
                        } catch {}
                    }
                } else {
                    // Automatic registration for new customer
                    user = await dataService.createUser({
                        name: cleanName,
                        phone: cleanPhone,
                        email: `${cleanPhone}@customer.brandclothes.com`,
                        membership: 'VIP Platinum',
                        addresses: []
                    });
                }

                const userId = (user._id || user.id).toString();
                const token = jwt.sign(
                    { id: userId, phone: cleanPhone, name: user.name, email: user.email || '', role: 'customer' },
                    JWT_SECRET,
                    { expiresIn: '30d' }
                );

                res.cookie('user_token', token, {
                    httpOnly: true,
                    secure: process.env.NODE_ENV === 'production',
                    sameSite: 'lax',
                    maxAge: 30 * 24 * 60 * 60 * 1000
                });

                return successResponse(res, {
                    token,
                    user: sanitizeUser(user),
                    isNewUser: !isExisting,
                    otpVerified: Boolean(otp)
                }, isExisting ? 'Welcome back! Signed in successfully.' : 'Welcome to BRAND CLOTHES! Account created and signed in.');
            }

            // 2. Admin Username & Password Authentication
            if (!username || !password) {
                return errorResponse(res, 'Full name and 10-digit mobile number are required.', 400);
            }

            const cleanUsername = username.trim().toLowerCase();
            if (cleanUsername !== ADMIN_USERNAME) {
                return errorResponse(res, 'Invalid credentials', 401);
            }

            const hashedPassword = await getHashedPassword();
            const isMatch = await bcrypt.compare(password, hashedPassword);

            if (!isMatch) {
                return errorResponse(res, 'Invalid credentials', 401);
            }

            // Generate JWT Token
            const token = jwt.sign(
                { username: cleanUsername, role: 'admin' },
                JWT_SECRET,
                { expiresIn: JWT_EXPIRES_IN }
            );

            // Set HttpOnly Cookie
            res.cookie('admin_token', token, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'lax',
                maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
            });

            return successResponse(res, {
                token,
                admin: { username: cleanUsername, role: 'admin' }
            }, 'Login successful');
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Verify Active Admin Session
     */
    async verifySession(req, res) {
        return successResponse(res, {
            valid: true,
            admin: req.admin
        }, 'Session is valid');
    },

    /**
     * Admin Logout
     */
    async logout(req, res) {
        res.clearCookie('admin_token');
        res.clearCookie('user_token');
        return successResponse(res, null, 'Logged out successfully');
    },

    // ================= CUSTOMER USER ACTIONS =================

    /**
     * Customer Registration
     */
    async register(req, res) {
        try {
            const { name, email, password, phone = '' } = req.body;

            if (!name || !name.trim()) {
                return errorResponse(res, 'Please provide your full name.', 400);
            }
            if (!email || !email.includes('@')) {
                return errorResponse(res, 'Please provide a valid email address.', 400);
            }
            if (!password || password.length < 6) {
                return errorResponse(res, 'Password must be at least 6 characters long.', 400);
            }

            const cleanEmail = email.trim().toLowerCase();
            const existingUser = await dataService.getUserByEmail(cleanEmail);
            if (existingUser) {
                return errorResponse(res, 'An account with this email address already exists. Please sign in.', 409);
            }

            const hashedPassword = await bcrypt.hash(password, 10);
            const user = await dataService.createUser({
                name: name.trim(),
                email: cleanEmail,
                password: hashedPassword,
                phone: phone.trim(),
                membership: 'VIP Platinum',
                addresses: []
            });

            const userId = (user._id || user.id).toString();
            const token = jwt.sign(
                { id: userId, email: cleanEmail, name: user.name, role: 'customer' },
                JWT_SECRET,
                { expiresIn: '30d' }
            );

            res.cookie('user_token', token, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'lax',
                maxAge: 30 * 24 * 60 * 60 * 1000
            });

            return successResponse(res, {
                token,
                user: sanitizeUser(user)
            }, 'Account registered successfully', 201);
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Customer Login
     */
    async userLogin(req, res) {
        try {
            if (req.body.phone) {
                return this.login(req, res);
            }
            const { email, password } = req.body;

            if (!email || !password) {
                return errorResponse(res, 'Email and password are required.', 400);
            }

            const cleanEmail = email.trim().toLowerCase();
            const user = await dataService.getUserByEmail(cleanEmail);

            if (!user) {
                return errorResponse(res, 'No account found with this email address.', 401);
            }

            const isMatch = await bcrypt.compare(password, user.password);
            if (!isMatch) {
                return errorResponse(res, 'Incorrect password. Please try again.', 401);
            }

            const userId = (user._id || user.id).toString();
            const token = jwt.sign(
                { id: userId, email: cleanEmail, name: user.name, role: 'customer' },
                JWT_SECRET,
                { expiresIn: '30d' }
            );

            res.cookie('user_token', token, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'lax',
                maxAge: 30 * 24 * 60 * 60 * 1000
            });

            return successResponse(res, {
                token,
                user: sanitizeUser(user)
            }, 'Signed in successfully');
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * GET /api/user/profile — Fetch logged-in user profile, addresses, and order history
     */
    async getUserProfile(req, res) {
        try {
            const userAuth = req.user;
            if (!userAuth) {
                return errorResponse(res, 'Authentication required.', 401);
            }

            const userId = (userAuth.id || userAuth._id || userAuth.userId || '').toString();
            let user = null;

            if (userId) {
                user = await dataService.getUserById(userId);
            }
            if (!user && userAuth.email) {
                user = await dataService.getUserByEmail(userAuth.email);
            }

            // If user logged in as Admin or demo token
            if (!user) {
                user = {
                    id: userId || 'demo_vip_user',
                    _id: userId || 'demo_vip_user',
                    name: userAuth.name || userAuth.username || 'VIP Customer',
                    email: userAuth.email || `${userAuth.username || 'customer'}@brandclothes.com`,
                    phone: '+91 98765 43210',
                    membership: 'VIP Platinum',
                    addresses: []
                };
            }

            const cleanUser = sanitizeUser(user);
            const addresses = cleanUser.addresses || [];

            // Query order history matching email, phone, or userId
            const orders = await dataService.getUserOrders(cleanUser.email, cleanUser.phone, cleanUser.id);

            return successResponse(res, {
                user: cleanUser,
                addresses,
                orders,
                totalOrders: orders.length
            }, 'Profile fetched successfully');
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * PUT /api/user/profile — Update user personal profile details
     */
    async updateUserProfile(req, res) {
        try {
            const userAuth = req.user;
            if (!userAuth) {
                return errorResponse(res, 'Authentication required.', 401);
            }

            const userId = (userAuth.id || userAuth._id || userAuth.userId || '').toString();
            const { name, phone, email } = req.body;

            const updateData = {};
            if (name && name.trim()) updateData.name = name.trim();
            if (phone !== undefined) updateData.phone = phone.trim();
            if (email && email.trim()) {
                const cleanEmail = email.trim().toLowerCase();
                // Check if email already in use by another user
                const existing = await dataService.getUserByEmail(cleanEmail);
                if (existing && (existing._id?.toString() !== userId && existing.id?.toString() !== userId)) {
                    return errorResponse(res, 'This email address is already in use by another account.', 409);
                }
                updateData.email = cleanEmail;
            }

            let updatedUser = null;
            if (userId && userId !== 'demo_vip_user') {
                try {
                    updatedUser = await dataService.updateUser(userId, updateData);
                } catch {
                    // Fallback to update by email
                    if (userAuth.email) {
                        const byEmail = await dataService.getUserByEmail(userAuth.email);
                        if (byEmail) {
                            updatedUser = await dataService.updateUser(byEmail._id || byEmail.id, updateData);
                        }
                    }
                }
            }

            if (!updatedUser) {
                updatedUser = {
                    id: userId,
                    name: updateData.name || userAuth.name || 'VIP Customer',
                    email: updateData.email || userAuth.email,
                    phone: updateData.phone || '+91 98765 43210',
                    membership: 'VIP Platinum',
                    addresses: []
                };
            }

            return successResponse(res, {
                user: sanitizeUser(updatedUser)
            }, 'Profile details updated successfully');
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * POST /api/user/address — Add a new shipping address
     */
    async addAddress(req, res) {
        try {
            const userAuth = req.user;
            if (!userAuth) return errorResponse(res, 'Authentication required.', 401);

            const { fullName, street, city, state, pincode, phone, isDefault } = req.body;
            if (!fullName || !street || !city || !state || !pincode || !phone) {
                return errorResponse(res, 'Please provide all address fields (full name, street, city, state, pincode, phone).', 400);
            }

            const userId = (userAuth.id || userAuth._id || userAuth.userId || '').toString();
            let user = await dataService.getUserById(userId);
            if (!user && userAuth.email) {
                user = await dataService.getUserByEmail(userAuth.email);
            }

            if (!user) {
                // Auto create account if user logged in via token but no DB doc exists yet
                user = await dataService.createUser({
                    name: userAuth.name || fullName,
                    email: userAuth.email || `${userAuth.username || 'user'}@brandclothes.com`,
                    password: await bcrypt.hash('Demo@12345', 10),
                    phone: phone,
                    membership: 'VIP Platinum',
                    addresses: []
                });
            }

            const targetUserId = (user._id || user.id).toString();
            const updatedAddresses = await dataService.addAddress(targetUserId, {
                fullName,
                street,
                city,
                state,
                pincode,
                phone,
                isDefault: Boolean(isDefault)
            });

            return successResponse(res, {
                addresses: updatedAddresses
            }, 'Address added successfully', 201);
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * PUT /api/user/address/:id — Update existing shipping address
     */
    async updateAddress(req, res) {
        try {
            const userAuth = req.user;
            if (!userAuth) return errorResponse(res, 'Authentication required.', 401);

            const addressId = req.params.id;
            const userId = (userAuth.id || userAuth._id || userAuth.userId || '').toString();

            let user = await dataService.getUserById(userId);
            if (!user && userAuth.email) {
                user = await dataService.getUserByEmail(userAuth.email);
            }
            if (!user) return errorResponse(res, 'User account not found.', 404);

            const targetUserId = (user._id || user.id).toString();
            const updatedAddresses = await dataService.updateAddress(targetUserId, addressId, req.body);

            return successResponse(res, {
                addresses: updatedAddresses
            }, 'Address updated successfully');
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * DELETE /api/user/address/:id — Delete shipping address
     */
    async deleteAddress(req, res) {
        try {
            const userAuth = req.user;
            if (!userAuth) return errorResponse(res, 'Authentication required.', 401);

            const addressId = req.params.id;
            const userId = (userAuth.id || userAuth._id || userAuth.userId || '').toString();

            let user = await dataService.getUserById(userId);
            if (!user && userAuth.email) {
                user = await dataService.getUserByEmail(userAuth.email);
            }
            if (!user) return errorResponse(res, 'User account not found.', 404);

            const targetUserId = (user._id || user.id).toString();
            const updatedAddresses = await dataService.deleteAddress(targetUserId, addressId);

            return successResponse(res, {
                addresses: updatedAddresses
            }, 'Address deleted successfully');
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * PUT /api/user/address/:id/default — Set shipping address as default
     */
    async setDefaultAddress(req, res) {
        try {
            const userAuth = req.user;
            if (!userAuth) return errorResponse(res, 'Authentication required.', 401);

            const addressId = req.params.id;
            const userId = (userAuth.id || userAuth._id || userAuth.userId || '').toString();

            let user = await dataService.getUserById(userId);
            if (!user && userAuth.email) {
                user = await dataService.getUserByEmail(userAuth.email);
            }
            if (!user) return errorResponse(res, 'User account not found.', 404);

            const targetUserId = (user._id || user.id).toString();
            const updatedAddresses = await dataService.setDefaultAddress(targetUserId, addressId);

            return successResponse(res, {
                addresses: updatedAddresses
            }, 'Default address updated successfully');
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * PUT /api/user/change-password — Update customer password securely
     */
    async changePassword(req, res) {
        try {
            const userAuth = req.user;
            if (!userAuth) return errorResponse(res, 'Authentication required.', 401);

            const { currentPassword, newPassword } = req.body;
            if (!currentPassword || !newPassword) {
                return errorResponse(res, 'Current and new password are required.', 400);
            }
            if (newPassword.length < 6) {
                return errorResponse(res, 'New password must be at least 6 characters long.', 400);
            }

            const userId = (userAuth.id || userAuth._id || userAuth.userId || '').toString();
            let user = await dataService.getUserById(userId);
            if (!user && userAuth.email) {
                user = await dataService.getUserByEmail(userAuth.email);
            }
            if (!user) return errorResponse(res, 'User account not found.', 404);

            const isMatch = await bcrypt.compare(currentPassword, user.password);
            if (!isMatch) {
                return errorResponse(res, 'Current password does not match our records.', 400);
            }

            const targetUserId = (user._id || user.id).toString();
            const hashed = await bcrypt.hash(newPassword, 10);
            await dataService.updateUser(targetUserId, { password: hashed });

            return successResponse(res, null, 'Password updated successfully');
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    }
};

module.exports = authController;
