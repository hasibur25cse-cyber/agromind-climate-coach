import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { User } from '../models/User.js';
import { logger } from '../config/logger.js';

async function seedAdmin(): Promise<void> {
  const adminEmail = process.env.ADMIN_EMAIL || env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD || env.ADMIN_PASSWORD;

  if (!adminEmail || !adminPassword) {
    console.error(`
================================================================================
🚨 SEED ADMIN ERROR: Missing Required Credentials
================================================================================
The admin seed script requires both ADMIN_EMAIL and ADMIN_PASSWORD to be defined.
Per Non-Negotiable Rule 5 (Security By Default), credentials are NEVER hardcoded.

To fix:
1. Open server/.env (or set environment variables)
2. Add:
   ADMIN_EMAIL=admin@example.com
   ADMIN_PASSWORD=YourSecureAdminPassword123!
================================================================================
`);
    process.exit(1);
  }

  try {
    await connectDB();

    const existingAdmin = await User.findOne({ email: adminEmail.toLowerCase() });
    if (existingAdmin) {
      logger.info(`Administrator already exists with email: ${adminEmail}. No change made.`);
      await disconnectDB();
      process.exit(0);
    }

    const passwordHash = await bcrypt.hash(adminPassword, 12);
    const admin = await User.create({
      name: 'System Administrator',
      email: adminEmail.toLowerCase(),
      passwordHash,
      role: 'admin',
      language: 'bn',
      consent: {
        dataProcessing: true,
        acceptedAt: new Date(),
      },
    });

    logger.info(`✅ Initial system administrator successfully created: ${admin.email}`);
    await disconnectDB();
    process.exit(0);
  } catch (error) {
    logger.error({ error }, 'Failed to seed administrator');
    await disconnectDB();
    process.exit(1);
  }
}

seedAdmin();
