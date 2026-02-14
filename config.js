require('dotenv').config();

module.exports = {
  port: process.env.PORT || 3000,
  mongodbUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/harsha-kaptures',
  adminPassword: process.env.ADMIN_PASSWORD || 'admin123', // Change in production!
  googleSheetExportUrl: process.env.GOOGLE_SHEET_EXPORT_URL || '',
  googleSheetExportKey: process.env.GOOGLE_SHEET_EXPORT_KEY || 'export_key',
};
