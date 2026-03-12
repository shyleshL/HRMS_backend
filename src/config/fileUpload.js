/**
 * File Upload Configuration
 * 
 * Configures multer for handling employee document uploads
 * Files are stored in 'uploads/employeesoftcopydetails' folder organized by user_id
 */

const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Base folder for employee documents
const UPLOAD_BASE_DIR = path.join(__dirname, '..', '..', 'uploads', 'employeesoftcopydetails');

// Ensure base directory exists
if (!fs.existsSync(UPLOAD_BASE_DIR)) {
    fs.mkdirSync(UPLOAD_BASE_DIR, { recursive: true });
}

// Allowed file types
const ALLOWED_MIME_TYPES = [
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
    'application/pdf'
];

// Document types and their allowed extensions
const DOCUMENT_TYPES = {
    pan_document: { maxSize: 5 * 1024 * 1024, extensions: ['.jpg', '.jpeg', '.png', '.pdf'] },
    aadhaar_document: { maxSize: 5 * 1024 * 1024, extensions: ['.jpg', '.jpeg', '.png', '.pdf'] },
    education_certificates: { maxSize: 10 * 1024 * 1024, extensions: ['.jpg', '.jpeg', '.png', '.pdf'] },
    relieving_letter: { maxSize: 5 * 1024 * 1024, extensions: ['.jpg', '.jpeg', '.png', '.pdf'] },
    passport_photo: { maxSize: 2 * 1024 * 1024, extensions: ['.jpg', '.jpeg', '.png'] }
};

/**
 * Get user folder path
 */
const getUserFolderPath = (userId) => {
    return path.join(UPLOAD_BASE_DIR, `user_${userId}`);
};

/**
 * Ensure user folder exists
 */
const ensureUserFolder = (userId) => {
    const userFolder = getUserFolderPath(userId);
    if (!fs.existsSync(userFolder)) {
        fs.mkdirSync(userFolder, { recursive: true });
    }
    return userFolder;
};

/**
 * Storage configuration
 */
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const userId = req.params.userId || req.user?.id;
        if (!userId) {
            return cb(new Error('User ID is required for file upload'));
        }
        
        const userFolder = ensureUserFolder(userId);
        cb(null, userFolder);
    },
    filename: (req, file, cb) => {
        const documentType = req.params.documentType || file.fieldname;
        const ext = path.extname(file.originalname).toLowerCase();
        const timestamp = Date.now();
        
        // Format: documentType_timestamp.ext
        const filename = `${documentType}_${timestamp}${ext}`;
        cb(null, filename);
    }
});

/**
 * File filter
 */
const fileFilter = (req, file, cb) => {
    const documentType = req.params.documentType || file.fieldname;
    const docConfig = DOCUMENT_TYPES[documentType];
    
    if (!docConfig) {
        return cb(new Error(`Invalid document type: ${documentType}`), false);
    }
    
    // Check MIME type
    if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
        return cb(new Error(`File type ${file.mimetype} is not allowed`), false);
    }
    
    // Check extension
    const ext = path.extname(file.originalname).toLowerCase();
    if (!docConfig.extensions.includes(ext)) {
        return cb(new Error(`Extension ${ext} is not allowed for ${documentType}`), false);
    }
    
    cb(null, true);
};

/**
 * Create multer instance for single file upload
 */
const uploadSingle = multer({
    storage,
    fileFilter,
    limits: {
        fileSize: 10 * 1024 * 1024 // 10MB max
    }
}).single('document');

/**
 * Delete file from storage
 */
const deleteFile = (filePath) => {
    return new Promise((resolve, reject) => {
        if (!filePath) {
            return resolve(false);
        }
        
        const fullPath = path.join(UPLOAD_BASE_DIR, filePath);
        
        if (fs.existsSync(fullPath)) {
            fs.unlink(fullPath, (err) => {
                if (err) {
                    console.error('Error deleting file:', err);
                    reject(err);
                } else {
                    resolve(true);
                }
            });
        } else {
            resolve(false);
        }
    });
};

/**
 * Get file path relative to upload dir
 */
const getRelativePath = (userId, filename) => {
    return `user_${userId}/${filename}`;
};

/**
 * Get absolute file path
 */
const getAbsolutePath = (relativePath) => {
    return path.join(UPLOAD_BASE_DIR, relativePath);
};

module.exports = {
    UPLOAD_BASE_DIR,
    DOCUMENT_TYPES,
    ALLOWED_MIME_TYPES,
    getUserFolderPath,
    ensureUserFolder,
    uploadSingle,
    deleteFile,
    getRelativePath,
    getAbsolutePath
};

