const prisma = require('../config/prisma');
const azureFaceService = require('../services/azureFaceService');

/**
 * Register employee face
 * This endpoint is called when an employee registers their face for the first time
 */
const registerFace = async (req, res) => {
    try {
        const { employee_id } = req.body;
        const imageData = req.body.image; // Base64 encoded image or image buffer

        if (!imageData) {
            return res.status(400).json({ error: 'Image is required' });
        }

        // Check if Azure Face API is configured
        if (!azureFaceService.isConfigured()) {
            return res.status(503).json({ 
                error: 'Face recognition service is not configured. Please contact administrator.' 
            });
        }

        // For employees, use their own employee_id
        let finalEmployeeId = employee_id;
        if (req.user.role === 'employee') {
            const emp = await prisma.employees.findFirst({
                where: { user_id: req.user.id }
            });
            if (!emp) {
                return res.status(400).json({ error: 'Employee profile not found' });
            }
            finalEmployeeId = emp.id;
        }

        const employee = await prisma.employees.findUnique({
            where: { id: parseInt(finalEmployeeId) },
            select: {
                id: true,
                first_name: true,
                last_name: true,
                face_id: true,
                face_registered: true
            }
        });

        if (!employee) {
            return res.status(404).json({ error: 'Employee not found' });
        }

        // Check if face is already registered
        if (employee.face_registered && employee.face_id) {
            return res.status(400).json({ 
                error: 'Face is already registered. To update, please contact administrator.' 
            });
        }

        // Initialize person group if needed
        await azureFaceService.initializePersonGroup();

        // Create person in Azure Face API
        const personId = await azureFaceService.createPerson(
            `${employee.first_name} ${employee.last_name}`,
            employee.id.toString()
        );

        // Add face to person
        const persistedFaceId = await azureFaceService.addFaceToPerson(personId, imageData);

        // Update employee record
        await prisma.employees.update({
            where: { id: employee.id },
            data: {
                face_id: persistedFaceId,
                face_person_id: personId,
                face_registered: true,
                updated_at: new Date()
            }
        });

        res.status(201).json({
            message: 'Face registered successfully',
            face_id: persistedFaceId,
            person_id: personId
        });

    } catch (error) {
        console.error('Face registration error:', error);
        
        // Handle specific Azure Face API errors
        if (error.message.includes('No face detected')) {
            return res.status(400).json({ error: 'No face detected in the image. Please ensure your face is clearly visible.' });
        }
        if (error.message.includes('Multiple faces')) {
            return res.status(400).json({ error: 'Multiple faces detected. Please provide an image with only your face.' });
        }
        if (error.message.includes('quality is too low')) {
            return res.status(400).json({ error: 'Face quality is too low. Please ensure good lighting and face is clearly visible.' });
        }

        res.status(500).json({ error: 'Error registering face: ' + error.message });
    }
};

/**
 * Verify face for clock-in
 * This endpoint verifies the employee's face before allowing clock-in
 */
const verifyFace = async (req, res) => {
    try {
        const { employee_id, image } = req.body;

        if (!image) {
            return res.status(400).json({ error: 'Image is required' });
        }

        // Check if Azure Face API is configured
        if (!azureFaceService.isConfigured()) {
            return res.status(503).json({ 
                error: 'Face recognition service is not configured. Please contact administrator.' 
            });
        }

        // For employees, use their own employee_id
        let finalEmployeeId = employee_id;
        if (req.user.role === 'employee') {
            const emp = await prisma.employees.findFirst({
                where: { user_id: req.user.id }
            });
            if (!emp) {
                return res.status(400).json({ error: 'Employee profile not found' });
            }
            finalEmployeeId = emp.id;
        }

        const employee = await prisma.employees.findUnique({
            where: { id: parseInt(finalEmployeeId) },
            select: {
                id: true,
                first_name: true,
                last_name: true,
                face_id: true,
                face_person_id: true,
                face_registered: true,
                user_id: true
            }
        });

        if (!employee) {
            return res.status(404).json({ error: 'Employee not found' });
        }

        // Check if face is registered
        if (!employee.face_registered || !employee.face_id || !employee.face_person_id) {
            return res.status(400).json({ 
                error: 'Face is not registered. Please register your face first.',
                requires_registration: true
            });
        }

        // Verify face against the employee's registered person
        // This will detect faces first, then verify against the person
        const verifyResult = await azureFaceService.verifyFace(employee.face_person_id, image);

        // Check confidence threshold (minimum 60% confidence)
        const confidenceThreshold = 0.6;
        if (!verifyResult.isIdentical || verifyResult.confidence < confidenceThreshold) {
            return res.status(403).json({ 
                error: `Face verification failed. Face does not match registered profile. Confidence: ${(verifyResult.confidence * 100).toFixed(1)}%`,
                verified: false,
                confidence: verifyResult.confidence
            });
        }

        // Face verified successfully
        const candidate = { confidence: verifyResult.confidence };

        // Face verified successfully - return verification result
        // Frontend should then call /api/attendance/clock-in-final to complete clock-in
        res.json({
            message: 'Face verified successfully',
            verified: true,
            confidence: candidate.confidence,
            employee_id: employee.id,
            proceed_to_clock_in: true
        });

    } catch (error) {
        console.error('Face verification error:', error);
        
        // Handle specific Azure Face API errors
        if (error.message.includes('No face detected')) {
            return res.status(400).json({ error: 'No face detected in the image. Please ensure your face is clearly visible.' });
        }
        if (error.message.includes('Multiple faces')) {
            return res.status(400).json({ error: 'Multiple faces detected. Please provide an image with only your face.' });
        }

        res.status(500).json({ error: 'Error verifying face: ' + error.message });
    }
};

module.exports = {
    registerFace,
    verifyFace
};
