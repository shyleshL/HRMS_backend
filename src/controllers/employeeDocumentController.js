/**
 * Employee Document Controller
 * 
 * Handles employee document upload, download, and deletion
 * Documents are stored in 'uploads/employeesoftcopydetails' folder organized by user_id
 */

const prisma = require('../config/prisma');
const path = require('path');
const fs = require('fs');
const { 
    uploadSingle, 
    deleteFile, 
    getRelativePath, 
    getAbsolutePath,
    UPLOAD_BASE_DIR,
    DOCUMENT_TYPES 
} = require('../config/fileUpload');

/**
 * Upload a document for an employee
 * POST /api/employees/:userId/documents/:documentType
 */
const uploadDocument = async (req, res) => {
    uploadSingle(req, res, async (err) => {
        try {
            if (err) {
                console.error('Upload error:', err);
                return res.status(400).json({ success: false, error: err.message });
            }

            if (!req.file) {
                return res.status(400).json({ success: false, error: 'No file uploaded' });
            }

            const { userId, documentType } = req.params;

            // Validate document type
            if (!DOCUMENT_TYPES[documentType]) {
                // Delete uploaded file
                fs.unlinkSync(req.file.path);
                return res.status(400).json({ 
                    success: false, 
                    error: `Invalid document type: ${documentType}. Valid types: ${Object.keys(DOCUMENT_TYPES).join(', ')}` 
                });
            }

            // Find employee by user_id
            const employee = await prisma.employees.findUnique({
                where: { user_id: parseInt(userId) }
            });

            if (!employee) {
                // Delete uploaded file
                fs.unlinkSync(req.file.path);
                return res.status(404).json({ success: false, error: 'Employee not found' });
            }

            // Get old document path to delete
            const oldDocPath = employee[documentType];

            // Delete old file if exists
            if (oldDocPath) {
                try {
                    await deleteFile(oldDocPath);
                } catch (e) {
                    console.error('Error deleting old file:', e);
                }
            }

            // Get relative path for new file
            const relativePath = getRelativePath(userId, req.file.filename);

            // Update employee record with new document path
            const updatedEmployee = await prisma.employees.update({
                where: { id: employee.id },
                data: {
                    [documentType]: relativePath,
                    updated_at: new Date()
                }
            });

            res.json({
                success: true,
                message: `${documentType} uploaded successfully`,
                data: {
                    document_type: documentType,
                    file_name: req.file.filename,
                    file_path: relativePath,
                    file_size: req.file.size,
                    mime_type: req.file.mimetype
                }
            });

        } catch (error) {
            // Clean up uploaded file on error
            if (req.file) {
                try {
                    fs.unlinkSync(req.file.path);
                } catch (e) {}
            }
            console.error('Upload document error:', error);
            res.status(500).json({ success: false, error: 'Error uploading document' });
        }
    });
};

/**
 * Download/View a document
 * GET /api/employees/:userId/documents/:documentType
 */
const downloadDocument = async (req, res) => {
    try {
        const { userId, documentType } = req.params;

        // Validate document type
        if (!DOCUMENT_TYPES[documentType]) {
            return res.status(400).json({ 
                success: false, 
                error: `Invalid document type: ${documentType}` 
            });
        }

        // Find employee
        const employee = await prisma.employees.findUnique({
            where: { user_id: parseInt(userId) }
        });

        if (!employee) {
            return res.status(404).json({ success: false, error: 'Employee not found' });
        }

        const documentPath = employee[documentType];

        if (!documentPath) {
            return res.status(404).json({ success: false, error: 'Document not found' });
        }

        const absolutePath = getAbsolutePath(documentPath);

        if (!fs.existsSync(absolutePath)) {
            return res.status(404).json({ success: false, error: 'Document file not found on server' });
        }

        // Send file
        res.download(absolutePath, path.basename(documentPath));

    } catch (error) {
        console.error('Download document error:', error);
        res.status(500).json({ success: false, error: 'Error downloading document' });
    }
};

/**
 * View document (inline in browser)
 * GET /api/employees/:userId/documents/:documentType/view
 */
const viewDocument = async (req, res) => {
    try {
        const { userId, documentType } = req.params;

        // Validate document type
        if (!DOCUMENT_TYPES[documentType]) {
            return res.status(400).json({ 
                success: false, 
                error: `Invalid document type: ${documentType}` 
            });
        }

        // Find employee
        const employee = await prisma.employees.findUnique({
            where: { user_id: parseInt(userId) }
        });

        if (!employee) {
            return res.status(404).json({ success: false, error: 'Employee not found' });
        }

        const documentPath = employee[documentType];

        if (!documentPath) {
            return res.status(404).json({ success: false, error: 'Document not found' });
        }

        const absolutePath = getAbsolutePath(documentPath);

        if (!fs.existsSync(absolutePath)) {
            return res.status(404).json({ success: false, error: 'Document file not found on server' });
        }

        // Determine content type
        const ext = path.extname(absolutePath).toLowerCase();
        const contentTypes = {
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.png': 'image/png',
            '.pdf': 'application/pdf',
            '.webp': 'image/webp'
        };

        const contentType = contentTypes[ext] || 'application/octet-stream';

        // Send file inline
        res.setHeader('Content-Type', contentType);
        res.setHeader('Content-Disposition', 'inline');
        res.sendFile(absolutePath);

    } catch (error) {
        console.error('View document error:', error);
        res.status(500).json({ success: false, error: 'Error viewing document' });
    }
};

/**
 * Delete a document
 * DELETE /api/employees/:userId/documents/:documentType
 */
const deleteDocument = async (req, res) => {
    try {
        const { userId, documentType } = req.params;

        // Validate document type
        if (!DOCUMENT_TYPES[documentType]) {
            return res.status(400).json({ 
                success: false, 
                error: `Invalid document type: ${documentType}` 
            });
        }

        // Find employee
        const employee = await prisma.employees.findUnique({
            where: { user_id: parseInt(userId) }
        });

        if (!employee) {
            return res.status(404).json({ success: false, error: 'Employee not found' });
        }

        const documentPath = employee[documentType];

        if (!documentPath) {
            return res.status(404).json({ success: false, error: 'Document not found' });
        }

        // Delete file from storage
        try {
            await deleteFile(documentPath);
        } catch (e) {
            console.error('Error deleting file from storage:', e);
        }

        // Update employee record
        await prisma.employees.update({
            where: { id: employee.id },
            data: {
                [documentType]: null,
                updated_at: new Date()
            }
        });

        res.json({
            success: true,
            message: `${documentType} deleted successfully`
        });

    } catch (error) {
        console.error('Delete document error:', error);
        res.status(500).json({ success: false, error: 'Error deleting document' });
    }
};

/**
 * Get all documents for an employee
 * GET /api/employees/:userId/documents
 */
const getAllDocuments = async (req, res) => {
    try {
        const { userId } = req.params;

        // Find employee
        const employee = await prisma.employees.findUnique({
            where: { user_id: parseInt(userId) },
            select: {
                id: true,
                user_id: true,
                employee_code: true,
                full_name: true,
                pan_document: true,
                aadhaar_document: true,
                education_certificates: true,
                relieving_letter: true,
                passport_photo: true
            }
        });

        if (!employee) {
            return res.status(404).json({ success: false, error: 'Employee not found' });
        }

        // Build documents list
        const documents = [];
        const documentTypes = ['pan_document', 'aadhaar_document', 'education_certificates', 'relieving_letter', 'passport_photo'];

        for (const docType of documentTypes) {
            const docPath = employee[docType];
            let fileExists = false;
            let fileInfo = null;

            if (docPath) {
                const absolutePath = getAbsolutePath(docPath);
                fileExists = fs.existsSync(absolutePath);
                
                if (fileExists) {
                    const stats = fs.statSync(absolutePath);
                    fileInfo = {
                        size: stats.size,
                        modified: stats.mtime
                    };
                }
            }

            documents.push({
                type: docType,
                path: docPath,
                exists: fileExists,
                info: fileInfo,
                download_url: docPath ? `/api/employees/${userId}/documents/${docType}` : null,
                view_url: docPath ? `/api/employees/${userId}/documents/${docType}/view` : null
            });
        }

        res.json({
            success: true,
            employee_id: employee.id,
            user_id: employee.user_id,
            employee_code: employee.employee_code,
            full_name: employee.full_name,
            documents
        });

    } catch (error) {
        console.error('Get all documents error:', error);
        res.status(500).json({ success: false, error: 'Error fetching documents' });
    }
};

module.exports = {
    uploadDocument,
    downloadDocument,
    viewDocument,
    deleteDocument,
    getAllDocuments
};

