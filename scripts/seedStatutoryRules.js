/**
 * Seed Statutory Rules
 * 
 * Creates default statutory rules for Indian payroll:
 * - PF (Provident Fund)
 * - ESI (Employee State Insurance)
 * - PT (Professional Tax) - state-specific
 * - TDS (Tax Deducted at Source) - with tax slabs
 */

const prisma = require('../src/config/prisma');

const defaultStatutoryRules = [
    // PF Rules
    {
        rule_name: 'PF_EMPLOYEE_RATE',
        rule_type: 'PF',
        value: 0.12, // 12%
        description: 'Employee PF contribution rate',
        is_active: true
    },
    {
        rule_name: 'PF_EMPLOYER_RATE',
        rule_type: 'PF',
        value: 0.12, // 12%
        description: 'Employer PF contribution rate',
        is_active: true
    },
    {
        rule_name: 'PF_WAGE_LIMIT',
        rule_type: 'PF',
        value: 15000,
        description: 'Maximum wage ceiling for PF calculation',
        is_active: true
    },
    {
        rule_name: 'PF_APPLY_ON',
        rule_type: 'PF',
        value: 0, // 0 = BASIC, 1 = GROSS (stored as numeric for compatibility)
        description: 'PF calculation basis: 0=Basic, 1=Gross',
        is_active: true
    },

    // ESI Rules
    {
        rule_name: 'ESI_EMPLOYEE_RATE',
        rule_type: 'ESI',
        value: 0.0075, // 0.75%
        description: 'Employee ESI contribution rate',
        is_active: true
    },
    {
        rule_name: 'ESI_EMPLOYER_RATE',
        rule_type: 'ESI',
        value: 0.0325, // 3.25%
        description: 'Employer ESI contribution rate',
        is_active: true
    },
    {
        rule_name: 'ESI_WAGE_LIMIT',
        rule_type: 'ESI',
        value: 21000,
        description: 'ESI applicable if gross salary <= this limit',
        is_active: true
    },

    // Professional Tax - Default slabs (can be overridden with state-specific rules)
    {
        rule_name: 'PROFESSIONAL_TAX',
        rule_type: 'PT',
        value: 0,
        description: 'Professional Tax calculation (state-specific slabs)',
        configuration: {
            default_slabs: [
                { from: 0, to: 5000, amount: 0 },
                { from: 5001, to: 10000, amount: 150 },
                { from: 10001, to: 15000, amount: 175 },
                { from: 15001, to: null, amount: 200 }
            ],
            // Example state-specific rules (Karnataka)
            states: {
                'Karnataka': {
                    slabs: [
                        { from: 0, to: 10000, amount: 0 },
                        { from: 10001, to: 15000, amount: 150 },
                        { from: 15001, to: null, amount: 200 }
                    ]
                },
                'Maharashtra': {
                    slabs: [
                        { from: 0, to: 5000, amount: 0 },
                        { from: 5001, to: 10000, amount: 150 },
                        { from: 10001, to: 15000, amount: 175 },
                        { from: 15001, to: null, amount: 200 }
                    ]
                },
                'Tamil Nadu': {
                    slabs: [
                        { from: 0, to: 21000, amount: 0 },
                        { from: 21001, to: null, amount: 250 }
                    ]
                }
            }
        },
        is_active: true
    },

    // TDS Calculation - New Tax Regime (FY 2024-25)
    {
        rule_name: 'TDS_CALCULATION',
        rule_type: 'TDS',
        value: 0,
        description: 'TDS calculation with tax slabs for Old and New regimes',
        configuration: {
            standard_deduction: 50000, // Per year
            new: {
                standard_deduction: 50000,
                tax_slabs: [
                    { from: 0, to: 300000, rate: 0 }, // 0%
                    { from: 300001, to: 700000, rate: 5 }, // 5%
                    { from: 700001, to: 1000000, rate: 10 }, // 10%
                    { from: 1000001, to: 1200000, rate: 15 }, // 15%
                    { from: 1200001, to: 1500000, rate: 20 }, // 20%
                    { from: 1500001, to: null, rate: 30 } // 30%
                ]
            },
            old: {
                standard_deduction: 50000,
                tax_slabs: [
                    { from: 0, to: 250000, rate: 0 }, // 0%
                    { from: 250001, to: 500000, rate: 5 }, // 5%
                    { from: 500001, to: 1000000, rate: 20 }, // 20%
                    { from: 1000001, to: null, rate: 30 } // 30%
                ]
            }
        },
        is_active: true
    }
];

async function seedStatutoryRules() {
    try {
        console.log('🌱 Seeding statutory rules...');

        for (const rule of defaultStatutoryRules) {
            await prisma.statutory_rules.upsert({
                where: { rule_name: rule.rule_name },
                update: {
                    rule_type: rule.rule_type,
                    value: rule.value,
                    configuration: rule.configuration || null,
                    description: rule.description,
                    is_active: rule.is_active,
                    updated_at: new Date()
                },
                create: rule
            });
            console.log(`✅ Rule created/updated: ${rule.rule_name}`);
        }

        console.log('✅ Statutory rules seeded successfully!');
    } catch (error) {
        console.error('❌ Error seeding statutory rules:', error);
        throw error;
    } finally {
        await prisma.$disconnect();
    }
}

// Run if called directly
if (require.main === module) {
    seedStatutoryRules()
        .then(() => {
            console.log('Done!');
            process.exit(0);
        })
        .catch((error) => {
            console.error(error);
            process.exit(1);
        });
}

module.exports = seedStatutoryRules;

