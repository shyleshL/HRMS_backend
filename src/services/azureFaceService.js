/**
 * Azure Face API Service
 * 
 * Handles face recognition operations using Microsoft Azure Face API
 * Free tier: 30,000 transactions per month
 */

const FACE_API_ENDPOINT = process.env.AZURE_FACE_API_ENDPOINT;
const FACE_API_KEY = process.env.AZURE_FACE_API_KEY;
const FACE_API_DETECTION_MODEL = process.env.AZURE_FACE_DETECTION_MODEL || 'detection_03';
const FACE_API_RECOGNITION_MODEL = process.env.AZURE_FACE_RECOGNITION_MODEL || 'recognition_04';

// Face API Person Group ID (used to group all employees)
const PERSON_GROUP_ID = 'hrms-employees';

/**
 * Check if Azure Face API is configured
 */
const isConfigured = () => {
    return !!(FACE_API_ENDPOINT && FACE_API_KEY);
};

/**
 * Make request to Azure Face API
 */
const makeFaceAPIRequest = async (endpoint, method = 'GET', body = null, contentType = 'application/json') => {
    if (!isConfigured()) {
        throw new Error('Azure Face API is not configured. Please set AZURE_FACE_API_ENDPOINT and AZURE_FACE_API_KEY environment variables.');
    }

    const url = `${FACE_API_ENDPOINT}/face/v1.0${endpoint}`;
    const headers = {
        'Ocp-Apim-Subscription-Key': FACE_API_KEY,
        'Content-Type': contentType
    };

    const options = {
        method,
        headers
    };

    if (body && method !== 'GET') {
        if (contentType === 'application/json') {
            options.body = JSON.stringify(body);
        } else {
            options.body = body;
        }
    }

    try {
        const response = await fetch(url, options);
        
        if (!response.ok) {
            const errorText = await response.text();
            let errorData;
            try {
                errorData = JSON.parse(errorText);
            } catch {
                errorData = { error: { message: errorText } };
            }
            throw new Error(errorData.error?.message || `Azure Face API error: ${response.status} ${response.statusText}`);
        }

        // Handle empty responses
        if (response.status === 200 && response.headers.get('content-length') === '0') {
            return { success: true };
        }

        const data = await response.json();
        return data;
    } catch (error) {
        console.error('Azure Face API request error:', error);
        throw error;
    }
};

/**
 * Initialize Person Group (run once to create the group)
 */
const initializePersonGroup = async () => {
    try {
        // Check if person group exists
        try {
            await makeFaceAPIRequest(`/persongroups/${PERSON_GROUP_ID}`, 'GET');
            console.log('Person group already exists');
            return { success: true, message: 'Person group already exists' };
        } catch (error) {
            // Person group doesn't exist, create it
            if (error.message.includes('404') || error.message.includes('not found')) {
                await makeFaceAPIRequest(`/persongroups/${PERSON_GROUP_ID}`, 'PUT', {
                    name: 'HRMS Employees',
                    recognitionModel: FACE_API_RECOGNITION_MODEL
                });
                console.log('Person group created successfully');
                return { success: true, message: 'Person group created' };
            }
            throw error;
        }
    } catch (error) {
        console.error('Error initializing person group:', error);
        throw error;
    }
};

/**
 * Train Person Group (required after adding/removing persons)
 */
const trainPersonGroup = async () => {
    try {
        await makeFaceAPIRequest(`/persongroups/${PERSON_GROUP_ID}/train`, 'POST');
        return { success: true };
    } catch (error) {
        console.error('Error training person group:', error);
        throw error;
    }
};

/**
 * Check training status
 */
const getTrainingStatus = async () => {
    try {
        const status = await makeFaceAPIRequest(`/persongroups/${PERSON_GROUP_ID}/training`, 'GET');
        return status;
    } catch (error) {
        console.error('Error getting training status:', error);
        throw error;
    }
};

/**
 * Detect faces in an image
 * @param {Buffer|string} imageData - Image as buffer or base64 string
 * @returns {Promise<Array>} Array of detected faces with faceId
 */
const detectFaces = async (imageData) => {
    try {
        let requestBody;
        let contentType;

        // Handle base64 string
        if (typeof imageData === 'string') {
            // Remove data URL prefix if present
            const base64Data = imageData.includes(',') ? imageData.split(',')[1] : imageData;
            requestBody = base64Data;
            contentType = 'application/octet-stream';
        } else {
            // Handle buffer
            requestBody = imageData;
            contentType = 'application/octet-stream';
        }

        const params = new URLSearchParams({
            detectionModel: FACE_API_DETECTION_MODEL,
            recognitionModel: FACE_API_RECOGNITION_MODEL,
            returnFaceId: 'true',
            returnFaceAttributes: 'qualityForRecognition'
        });

        const faces = await makeFaceAPIRequest(
            `/detect?${params.toString()}`,
            'POST',
            requestBody,
            contentType
        );

        if (!Array.isArray(faces) || faces.length === 0) {
            throw new Error('No face detected in the image');
        }

        // Check face quality
        const face = faces[0];
        if (face.faceAttributes?.qualityForRecognition === 'low') {
            throw new Error('Face quality is too low for recognition. Please ensure good lighting and face is clearly visible.');
        }

        return faces;
    } catch (error) {
        console.error('Error detecting faces:', error);
        throw error;
    }
};

/**
 * Create a Person in Person Group (for employee registration)
 * @param {string} employeeName - Name of the employee
 * @param {string} employeeId - Employee ID
 * @returns {Promise<string>} Person ID (persistedFaceId)
 */
const createPerson = async (employeeName, employeeId) => {
    try {
        // Ensure person group exists
        await initializePersonGroup();

        const personData = await makeFaceAPIRequest(
            `/persongroups/${PERSON_GROUP_ID}/persons`,
            'POST',
            {
                name: employeeName,
                userData: employeeId.toString()
            }
        );

        return personData.personId;
    } catch (error) {
        console.error('Error creating person:', error);
        throw error;
    }
};

/**
 * Add face to a Person (register employee face)
 * @param {string} personId - Person ID from createPerson
 * @param {Buffer|string} imageData - Image as buffer or base64 string
 * @returns {Promise<string>} Persisted Face ID
 */
const addFaceToPerson = async (personId, imageData) => {
    try {
        // Detect face first
        const faces = await detectFaces(imageData);

        if (faces.length === 0) {
            throw new Error('No face detected in the image');
        }

        if (faces.length > 1) {
            throw new Error('Multiple faces detected. Please provide an image with only one face.');
        }

        const faceId = faces[0].faceId;

        let requestBody;
        let contentType;

        // Handle base64 string
        if (typeof imageData === 'string') {
            const base64Data = imageData.includes(',') ? imageData.split(',')[1] : imageData;
            requestBody = Buffer.from(base64Data, 'base64');
            contentType = 'application/octet-stream';
        } else {
            requestBody = imageData;
            contentType = 'application/octet-stream';
        }

        const params = new URLSearchParams({
            detectionModel: FACE_API_DETECTION_MODEL
        });

        const result = await makeFaceAPIRequest(
            `/persongroups/${PERSON_GROUP_ID}/persons/${personId}/persistedfaces?${params.toString()}`,
            'POST',
            requestBody,
            contentType
        );

        // Train person group after adding face
        await trainPersonGroup();

        return result.persistedFaceId;
    } catch (error) {
        console.error('Error adding face to person:', error);
        throw error;
    }
};

/**
 * Verify face against a person (for clock-in)
 * @param {string} personId - Person ID to verify against
 * @param {Buffer|string} imageData - Image as buffer or base64 string
 * @returns {Promise<Object>} Verification result with confidence
 */
const verifyFace = async (personId, imageData) => {
    try {
        // Detect face in the provided image
        const faces = await detectFaces(imageData);

        if (faces.length === 0) {
            throw new Error('No face detected in the image');
        }

        if (faces.length > 1) {
            throw new Error('Multiple faces detected. Please provide an image with only one face.');
        }

        const faceId = faces[0].faceId;

        // Verify face against person
        const verificationResult = await makeFaceAPIRequest(
            `/verify`,
            'POST',
            {
                faceId1: faceId,
                faceId2: null, // Not used for person verification
                personId: personId,
                personGroupId: PERSON_GROUP_ID
            }
        );

        return {
            isIdentical: verificationResult.isIdentical,
            confidence: verificationResult.confidence,
            faceId: faceId
        };
    } catch (error) {
        console.error('Error verifying face:', error);
        throw error;
    }
};

/**
 * Delete a Person from Person Group
 * @param {string} personId - Person ID to delete
 */
const deletePerson = async (personId) => {
    try {
        await makeFaceAPIRequest(
            `/persongroups/${PERSON_GROUP_ID}/persons/${personId}`,
            'DELETE'
        );

        // Train person group after deletion
        await trainPersonGroup();

        return { success: true };
    } catch (error) {
        console.error('Error deleting person:', error);
        throw error;
    }
};

/**
 * Get Person details
 * @param {string} personId - Person ID
 */
const getPerson = async (personId) => {
    try {
        const person = await makeFaceAPIRequest(
            `/persongroups/${PERSON_GROUP_ID}/persons/${personId}`,
            'GET'
        );
        return person;
    } catch (error) {
        console.error('Error getting person:', error);
        throw error;
    }
};

/**
 * Identify faces in a person group
 * @param {Array<string>} faceIds - Array of face IDs to identify
 * @returns {Promise<Array>} Identification results
 */
const identifyFaces = async (faceIds) => {
    try {
        const result = await makeFaceAPIRequest(
            '/identify',
            'POST',
            {
                faceIds: faceIds,
                personGroupId: PERSON_GROUP_ID,
                maxNumOfCandidatesReturned: 1,
                confidenceThreshold: 0.5
            }
        );
        return result;
    } catch (error) {
        console.error('Error identifying faces:', error);
        throw error;
    }
};

module.exports = {
    isConfigured,
    makeFaceAPIRequest,
    initializePersonGroup,
    trainPersonGroup,
    getTrainingStatus,
    detectFaces,
    createPerson,
    addFaceToPerson,
    verifyFace,
    identifyFaces,
    deletePerson,
    getPerson,
    PERSON_GROUP_ID
};
