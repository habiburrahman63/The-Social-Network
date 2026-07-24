/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Router, Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import { db } from '../db';
import { User } from '../../src/types';

const authRouter = Router();
const JWT_SECRET = process.env.JWT_SECRET || 'facebook_clone_super_secret_session_key';

// Middleware to verify JWT token
export function authenticateToken(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers['authorization'];
  const tokenInHeader = authHeader && authHeader.split(' ')[1];
  
  // Also check cookies
  let token = tokenInHeader;
  if (!token && req.headers.cookie) {
    const cookies = req.headers.cookie.split(';').reduce((acc, c) => {
      const [name, val] = c.trim().split('=');
      acc[name] = val;
      return acc;
    }, {} as Record<string, string>);
    token = cookies['token'];
  }

  if (!token) {
    return res.status(401).json({ error: 'Authentication token is missing' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { userId: string; email: string };
    const user = db.getUserById(decoded.userId);
    
    if (!user) {
      return res.status(403).json({ error: 'User no longer exists' });
    }
    
    if (user.isLocked) {
      return res.status(403).json({ error: 'Account is locked. Please reset your password.' });
    }

    if (user.isDeactivated) {
      return res.status(403).json({ error: 'Account is deactivated' });
    }

    user.lastActiveAt = new Date().toISOString();
    db.saveUser(user);

    req.user = user;
    next();
  } catch (err) {
    return res.status(403).json({ error: 'Invalid or expired session token' });
  }
}

// Extend Express Request interface to hold req.user
declare global {
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}

// REGISTER
// Temporary store for registration email verification codes (backed by db)

// Helper function to send email verification code
async function sendVerificationEmail(toEmail: string, code: string): Promise<{ success: boolean; error?: string; realSent: boolean }> {
  const host = process.env.SMTP_HOST;
  const port = process.env.SMTP_PORT ? parseInt(process.env.SMTP_PORT, 10) : 587;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || `"Social Space" <${user || 'no-reply@socialspace.com'}>`;

  if (!user || !pass) {
    console.log(`⚠️ SMTP environment variables not configured. Verification code logged to console.`);
    return { success: true, realSent: false, error: 'SMTP credentials missing. Using local simulation.' };
  }

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: {
        user,
        pass,
      },
    });

    const mailOptions = {
      from,
      to: toEmail,
      subject: 'Email Verification Code - Social Space',
      text: `Your verification code is: ${code}\n\nThis code will expire in 10 minutes.\n\nIf you did not request this, please ignore this email.`,
      html: `
        <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 500px; margin: 0 auto; padding: 25px; border: 1px solid #e5e7eb; border-radius: 16px; background-color: #ffffff;">
          <div style="text-align: center; margin-bottom: 20px;">
            <span style="font-size: 24px; font-weight: bold; color: #1877f2; letter-spacing: -0.5px;">Social Space</span>
          </div>
          <h2 style="font-size: 18px; font-weight: bold; color: #111827; margin-bottom: 10px; text-align: center;">Verify Your Email Address</h2>
          <p style="font-size: 13px; color: #4b5563; line-height: 1.5; margin-bottom: 20px; text-align: center;">
            Thank you for starting your registration! Use the verification code below to verify your email address and activate your profile:
          </p>
          <div style="text-align: center; margin: 25px 0;">
            <span style="display: inline-block; background-color: #f3f4f6; border: 1px solid #e5e7eb; padding: 12px 30px; font-size: 24px; font-family: monospace; font-weight: bold; letter-spacing: 6px; color: #1877f2; border-radius: 8px;">${code}</span>
          </div>
          <p style="font-size: 11px; color: #9ca3af; line-height: 1.5; text-align: center; margin-top: 25px; border-top: 1px solid #f3f4f6; padding-top: 15px;">
            This code will expire in 10 minutes. If you did not make this request, you can safely ignore this email.
          </p>
        </div>
      `,
    };

    await transporter.sendMail(mailOptions);
    console.log(`✉️ Email successfully sent to ${toEmail}`);
    return { success: true, realSent: true };
  } catch (err: any) {
    console.error('❌ Error sending verification email:', err);
    return { success: false, error: err.message, realSent: false };
  }
}

// SEND EMAIL VERIFICATION CODE
authRouter.post('/send-code', async (req: Request, res: Response) => {
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({ error: 'Email is required' });
  }

  const lowerEmail = email.toLowerCase().trim();
  // Validate format simply
  if (!lowerEmail.includes('@')) {
    return res.status(400).json({ error: 'Invalid email address' });
  }

  const existing = db.getUserByEmail(lowerEmail);
  if (existing) {
    return res.status(400).json({ error: 'An account with this email already exists' });
  }

  // Generate 6-digit verification code
  const code = Math.floor(100000 + Math.random() * 900000).toString();

  // Save to db (expires in 10 minutes)
  await db.setVerificationCode(lowerEmail, code, Date.now() + 10 * 60 * 1000);

  console.log(`\n==================================================`);
  console.log(`✉️ [EMAIL VERIFICATION CODE FOR ${lowerEmail}]: ${code}`);
  console.log(`==================================================\n`);

  // Try sending real email
  const sendResult = await sendVerificationEmail(lowerEmail, code);

  return res.json({
    success: true,
    message: sendResult.realSent
      ? 'Verification code has been sent to your email address!'
      : 'Verification code generated locally.',
    realSent: sendResult.realSent,
    error: sendResult.error,
    code // Always return code for smooth simulation fallback
  });
});

authRouter.post('/register', async (req: Request, res: Response) => {
  const { username, email, password, gender, birthday, code } = req.body;

  if (!username || !email || !password) {
    return res.status(400).json({ error: 'Username, email, and password are required' });
  }

  if (!code) {
    return res.status(400).json({ error: 'Email verification code is required. Please verify your email first.' });
  }

  const lowerEmail = email.toLowerCase().trim();
  const existing = db.getUserByEmail(lowerEmail);
  if (existing) {
    return res.status(400).json({ error: 'An account with this email already exists' });
  }

  // Verify code from db state
  const saved = db.getVerificationCode(lowerEmail);
  if (!saved) {
    return res.status(400).json({ error: 'No verification session found. Please request a new code.' });
  }

  if (Date.now() > saved.expires) {
    await db.deleteVerificationCode(lowerEmail);
    return res.status(400).json({ error: 'Verification code has expired. Please request a new code.' });
  }

  if (saved.code !== code.trim()) {
    return res.status(400).json({ error: 'Incorrect verification code. Please check and try again.' });
  }

  // Clear verification code after successful verification
  await db.deleteVerificationCode(lowerEmail);

  const salt = bcrypt.genSaltSync(10);
  const passwordHash = bcrypt.hashSync(password, salt);

  const newUser: User = {
    id: 'usr-' + Math.random().toString(36).substr(2, 9),
    username,
    email: lowerEmail,
    passwordHash,
    profilePic: `https://api.dicebear.com/7.x/adventurer/svg?seed=${encodeURIComponent(username)}`,
    coverPhoto: 'https://images.unsplash.com/photo-1557683316-973673baf926?w=800',
    bio: 'Hello world, I just joined the network!',
    relationship: 'Single',
    gender: gender || 'Prefer not to say',
    birthday: birthday || '',
    friendsCount: 0,
    friends: [],
    followers: [],
    following: [],
    postsCount: 0,
    visibility: 'Public',
    verifyBadge: false,
    loginHistory: [],
    failedLoginAttempts: 0,
    isLocked: false,
    createdAt: new Date().toISOString()
  };

  db.saveUser(newUser);

  // Sign token
  const token = jwt.sign({ userId: newUser.id, email: newUser.email }, JWT_SECRET, { expiresIn: '7d' });

  // Record login history
  newUser.loginHistory.push({
    timestamp: new Date().toISOString(),
    device: req.headers['user-agent'] || 'Unknown Device',
    ip: req.ip || '127.0.0.1',
    status: 'success'
  });
  db.saveUser(newUser);

  // Create welcome notification
  db.saveNotification({
    id: 'ntf-' + Math.random().toString(36).substr(2, 9),
    recipientId: newUser.id,
    senderId: 'usr-admin',
    senderName: 'System Admin',
    senderAvatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150',
    type: 'system',
    message: 'Welcome to our social network! Complete your profile to connect with friends.',
    isRead: false,
    createdAt: new Date().toISOString()
  });

  // Set Cookie
  res.cookie('token', token, { httpOnly: true, maxAge: 7 * 24 * 60 * 60 * 1000 });

  const { passwordHash: _, ...userWithoutPassword } = newUser;
  return res.status(201).json({ user: userWithoutPassword, token });
});

// LOGIN
authRouter.post('/login', (req: Request, res: Response) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const user = db.getUserByEmail(email);
  if (!user) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  if (user.isLocked) {
    return res.status(403).json({ error: 'Your account is locked due to multiple failed login attempts. Please reset your password.' });
  }

  const isValid = bcrypt.compareSync(password, user.passwordHash);

  const device = req.headers['user-agent'] || 'Unknown Device';
  const ip = req.ip || '127.0.0.1';

  if (!isValid) {
    user.failedLoginAttempts += 1;
    user.loginHistory.push({
      timestamp: new Date().toISOString(),
      device,
      ip,
      status: 'failed'
    });

    if (user.failedLoginAttempts >= 5) {
      user.isLocked = true;
      db.saveUser(user);
      return res.status(403).json({ error: 'Account has been locked due to 5 consecutive failed login attempts. Contact admin or reset password.' });
    }

    db.saveUser(user);
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  // Success login
  if (user.isDeactivated) {
    // Auto re-activate
    user.isDeactivated = false;
  }

  user.failedLoginAttempts = 0;
  user.loginHistory.push({
    timestamp: new Date().toISOString(),
    device,
    ip,
    status: 'success'
  });
  db.saveUser(user);

  const token = jwt.sign({ userId: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
  res.cookie('token', token, { httpOnly: true, maxAge: 7 * 24 * 60 * 60 * 1000 });

  const { passwordHash: _, ...userWithoutPassword } = user;
  return res.json({ user: userWithoutPassword, token });
});

// LOGOUT
authRouter.post('/logout', (req: Request, res: Response) => {
  res.clearCookie('token');
  return res.json({ success: true, message: 'Logged out successfully' });
});

// GET ME (Session verification)
authRouter.get('/me', authenticateToken, (req: Request, res: Response) => {
  const { passwordHash: _, ...userWithoutPassword } = req.user!;
  return res.json({ user: userWithoutPassword });
});

// FORGOT PASSWORD (OTP generation & email simulation)

authRouter.post('/forgot-password', async (req: Request, res: Response) => {
  const { email } = req.body;
  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  const lowerEmail = email.toLowerCase().trim();
  const user = db.getUserByEmail(lowerEmail);
  if (!user) {
    return res.status(404).json({ error: 'No user account found with this email address.' });
  }

  // Generate 6-digit OTP code
  const code = Math.floor(100000 + Math.random() * 900000).toString();
  const expires = Date.now() + 10 * 60 * 1000; // 10 minutes validity

  await db.setResetOTP(lowerEmail, code, expires);

  console.log(`\n==================================================`);
  console.log(`🔑 [PASSWORD RESET OTP FOR ${lowerEmail}]: ${code}`);
  console.log(`==================================================\n`);

  // Try sending real email if SMTP is configured
  const emailResult = await sendVerificationEmail(
    user.email,
    code
  );

  // Create reset request notification for the user
  db.saveNotification({
    id: 'ntf-' + Math.random().toString(36).substr(2, 9),
    recipientId: user.id,
    senderId: 'usr-admin',
    senderName: 'System Security',
    senderAvatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150',
    type: 'system',
    message: `A password reset code was requested for your account: ${code}`,
    isRead: false,
    createdAt: new Date().toISOString()
  });

  return res.json({
    success: true,
    message: emailResult.realSent
      ? 'Password reset code has been sent to your email.'
      : 'Password reset code generated.',
    otp: code,
    realSent: emailResult.realSent
  });
});

// VERIFY RESET CODE
authRouter.post('/verify-reset-code', async (req: Request, res: Response) => {
  const { email, otp } = req.body;
  if (!email || !otp) {
    return res.status(400).json({ error: 'Email and verification code are required.' });
  }

  const lowerEmail = email.toLowerCase().trim();
  const record = db.getResetOTP(lowerEmail);

  if (!record) {
    return res.status(400).json({ error: 'No password reset request found for this email. Please request a new code.' });
  }

  if (Date.now() > record.expires) {
    await db.deleteResetOTP(lowerEmail);
    return res.status(400).json({ error: 'Verification code has expired. Please request a new code.' });
  }

  if (record.code !== otp.trim()) {
    return res.status(400).json({ error: 'Invalid verification code. Please check the code and try again.' });
  }

  return res.json({ success: true, message: 'Verification code verified successfully.' });
});

// RESET PASSWORD
authRouter.post('/reset-password', async (req: Request, res: Response) => {
  const { email, otp, newPassword } = req.body;

  if (!email || !otp || !newPassword) {
    return res.status(400).json({ error: 'Email, verification code, and new password are required.' });
  }

  if (newPassword.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
  }

  const lowerEmail = email.toLowerCase().trim();
  const user = db.getUserByEmail(lowerEmail);
  if (!user) {
    return res.status(404).json({ error: 'User account not found.' });
  }

  const record = db.getResetOTP(lowerEmail);
  if (!record) {
    return res.status(400).json({ error: 'No password reset request found. Please request a new code.' });
  }

  if (Date.now() > record.expires) {
    await db.deleteResetOTP(lowerEmail);
    return res.status(400).json({ error: 'Verification code has expired. Please request a new code.' });
  }

  if (record.code !== otp.trim()) {
    return res.status(400).json({ error: 'Invalid verification code. Please check the code and try again.' });
  }

  // Update password hash & unlock account
  const salt = bcrypt.genSaltSync(10);
  user.passwordHash = bcrypt.hashSync(newPassword, salt);
  user.isLocked = false;
  user.failedLoginAttempts = 0;
  
  await db.deleteResetOTP(lowerEmail);
  db.saveUser(user);

  // Send system security notification
  db.saveNotification({
    id: 'ntf-' + Math.random().toString(36).substr(2, 9),
    recipientId: user.id,
    senderId: 'usr-admin',
    senderName: 'System Security',
    senderAvatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150',
    type: 'system',
    message: 'Your account password was successfully updated.',
    isRead: false,
    createdAt: new Date().toISOString()
  });

  return res.json({ success: true, message: 'Password reset successful. You can now log in with your new password.' });
});

// UPDATE PROFILE
authRouter.put('/profile', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const {
    username,
    bio,
    work,
    education,
    city,
    hometown,
    relationship,
    website,
    phone,
    birthday,
    gender,
    profilePic,
    coverPhoto,
    isDeactivated,
    currentPassword,
    newPassword
  } = req.body;

  if (currentPassword && newPassword) {
    const isValid = bcrypt.compareSync(currentPassword, user.passwordHash);
    if (!isValid) {
      return res.status(400).json({ error: 'Incorrect current password' });
    }
    const salt = bcrypt.genSaltSync(10);
    user.passwordHash = bcrypt.hashSync(newPassword, salt);
  }

  if (username) user.username = username;
  if (bio !== undefined) user.bio = bio;
  if (work !== undefined) user.work = work;
  if (education !== undefined) user.education = education;
  if (city !== undefined) user.city = city;
  if (hometown !== undefined) user.hometown = hometown;
  if (relationship !== undefined) user.relationship = relationship;
  if (website !== undefined) user.website = website;
  if (phone !== undefined) user.phone = phone;
  if (birthday !== undefined) user.birthday = birthday;
  if (gender !== undefined) user.gender = gender;
  if (profilePic !== undefined) user.profilePic = profilePic;
  if (coverPhoto !== undefined) user.coverPhoto = coverPhoto;
  
  if (isDeactivated !== undefined) {
    user.isDeactivated = isDeactivated;
  }

  db.saveUser(user);

  // Synchronize profilePic & username updates across all DB collections (posts, comments, stories, etc.)
  if (profilePic !== undefined || username) {
    const newPic = user.profilePic;
    const newName = user.username;

    // Update posts
    const posts = db.getPosts();
    posts.forEach(p => {
      let postModified = false;
      if (p.userId === user.id) {
        if (newPic) p.userAvatar = newPic;
        if (newName) p.username = newName;
        postModified = true;
      }
      if (p.comments) {
        p.comments.forEach(c => {
          if (c.userId === user.id) {
            if (newPic) c.userAvatar = newPic;
            if (newName) c.username = newName;
            postModified = true;
          }
          if (c.replies) {
            c.replies.forEach(r => {
              if (r.userId === user.id) {
                if (newPic) r.userAvatar = newPic;
                if (newName) r.username = newName;
                postModified = true;
              }
            });
          }
        });
      }
      if (postModified) {
        db.savePost(p);
      }
    });

    // Update stories
    const stories = db.getStories();
    stories.forEach(s => {
      if (s.userId === user.id) {
        if (newPic) s.userAvatar = newPic;
        if (newName) s.username = newName;
        db.updateStory(s);
      }
    });

    // Update marketplace items
    const marketplace = db.getMarketplace();
    marketplace.forEach(m => {
      if (m.sellerId === user.id) {
        if (newPic) m.sellerAvatar = newPic;
        if (newName) m.sellerName = newName;
        db.saveMarketplace(m);
      }
    });
  }
  
  const { passwordHash: _, ...userWithoutPassword } = user;
  return res.json({ success: true, user: userWithoutPassword });
});

export default authRouter;
