const prisma = require('../config/prisma');

// 1. Create a Survey (Admin)
const createSurvey = async (req, res) => {
    try {
        const { title, description, questions } = req.body;

        const result = await prisma.$transaction(async (tx) => {
            const survey = await tx.surveys.create({
                data: {
                    title,
                    description,
                    created_by: req.user.id,
                    is_active: true
                }
            });

            if (questions && questions.length > 0) {
                await tx.survey_questions.createMany({
                    data: questions.map(q => ({
                        survey_id: survey.id,
                        question_text: q.question_text,
                        type: q.type || 'rating'
                    }))
                });
            }

            return survey;
        });

        const fullSurvey = await prisma.surveys.findUnique({
            where: { id: result.id },
            include: { questions: true }
        });

        res.status(201).json({ message: 'Survey created successfully', survey: fullSurvey });

    } catch (error) {
        console.error('Create survey error:', error);
        res.status(500).json({ error: 'Error creating survey' });
    }
};

// 2. Get Active Surveys (Employee)
const getActiveSurveys = async (req, res) => {
    try {
        // Get surveys that are active
        const surveys = await prisma.surveys.findMany({
            where: { is_active: true },
            include: {
                questions: true,
                responses: {
                    where: { employee_id: req.user.employeeId },
                    select: { id: true } // Just to check if already responded
                }
            },
            orderBy: { created_at: 'desc' }
        });

        // Filter out surveys already taken by this employee
        const surveysToTake = surveys.map(s => ({
            ...s,
            has_responded: s.responses.length > 0
        }));

        res.json({ surveys: surveysToTake });

    } catch (error) {
        console.error('Get active surveys error:', error);
        res.status(500).json({ error: 'Error fetching surveys' });
    }
};

// 3. Submit Survey Response (Employee)
const submitSurveyResponse = async (req, res) => {
    try {
        const { survey_id, answers } = req.body;
        const employee_id = req.user.employeeId;

        // Check if already responded
        const existing = await prisma.survey_responses.findFirst({
            where: { survey_id, employee_id }
        });

        if (existing) {
            return res.status(400).json({ error: 'You have already responded to this survey' });
        }

        const response = await prisma.survey_responses.create({
            data: {
                survey_id,
                employee_id,
                answers
            }
        });

        res.status(201).json({ message: 'Response submitted successfully', response });

    } catch (error) {
        console.error('Submit response error:', error);
        res.status(500).json({ error: 'Error submitting response' });
    }
};

// 4. Submit Feedback (Employee)
const submitFeedback = async (req, res) => {
    try {
        const { category, message, is_anonymous } = req.body;

        await prisma.employee_feedback.create({
            data: {
                employee_id: is_anonymous ? null : req.user.employeeId,
                category,
                message,
                is_anonymous,
                status: 'Pending'
            }
        });

        res.status(201).json({ message: 'Feedback submitted successfully' });

    } catch (error) {
        console.error('Submit feedback error:', error);
        res.status(500).json({ error: 'Error submitting feedback' });
    }
};

// 5. Get Engagement Stats (Admin)
const getEngagementStats = async (req, res) => {
    try {
        // 1. Survey Participation
        const totalSurveys = await prisma.surveys.count({ where: { is_active: true } });
        const totalResponses = await prisma.survey_responses.count();

        // 2. Feedback Stats
        const feedbackCounts = await prisma.employee_feedback.groupBy({
            by: ['category'],
            _count: { id: true }
        });

        // 3. Recent Feedback
        const recentFeedback = await prisma.employee_feedback.findMany({
            take: 5,
            orderBy: { created_at: 'desc' },
            include: {
                employees: {
                    select: { first_name: true, last_name: true }
                }
            }
        });

        res.json({
            stats: {
                active_surveys: totalSurveys,
                total_responses: totalResponses,
                feedback_distribution: feedbackCounts
            },
            recent_feedback: recentFeedback
        });

    } catch (error) {
        console.error('Get stats error:', error);
        res.status(500).json({ error: 'Error fetching engagement stats' });
    }
};

// 6. Get All Feedback (Admin)
const getAllFeedback = async (req, res) => {
    try {
        const feedback = await prisma.employee_feedback.findMany({
            orderBy: { created_at: 'desc' },
            include: {
                employees: {
                    select: { first_name: true, last_name: true, employee_code: true }
                }
            }
        });
        res.json({ feedback });
    } catch (error) {
        console.error('Get all feedback error:', error);
        res.status(500).json({ error: 'Error fetching feedback' });
    }
};

module.exports = {
    createSurvey,
    getActiveSurveys,
    submitSurveyResponse,
    submitFeedback,
    getEngagementStats,
    getAllFeedback
};
