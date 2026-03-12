/**
 * Generate Test Excel Files for Roster Upload
 * 
 * Creates two Excel files:
 * 1. roster_test_1week.xlsx - 10 employees for 1 week
 * 2. roster_test_1month.xlsx - 10 employees for 1 month
 */

const XLSX = require('xlsx');
const path = require('path');
const fs = require('fs');

// Create output directory if it doesn't exist
const outputDir = path.join(__dirname, '..', 'test_files');
if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
}

// Sample employee data (using employee_id 1-10)
const employees = [
    { employee_id: 1, name: 'John Doe' },
    { employee_id: 2, name: 'Jane Smith' },
    { employee_id: 3, name: 'Mike Johnson' },
    { employee_id: 4, name: 'Sarah Williams' },
    { employee_id: 5, name: 'David Brown' },
    { employee_id: 6, name: 'Emily Davis' },
    { employee_id: 7, name: 'Chris Wilson' },
    { employee_id: 8, name: 'Lisa Anderson' },
    { employee_id: 9, name: 'Robert Taylor' },
    { employee_id: 10, name: 'Amanda Martinez' }
];

// Shift patterns
const shiftPatterns = [
    { start: '09:00AM', end: '06:00PM', name: 'Regular Day' },
    { start: '10:00AM', end: '07:00PM', name: 'Late Shift' },
    { start: '08:00AM', end: '05:00PM', name: 'Early Shift' },
    { start: '11:00AM', end: '08:00PM', name: 'Evening Shift' }
];

/**
 * Generate 1 Week Roster Data
 */
function generate1WeekRoster() {
    const data = [];
    const startDate = new Date('2025-01-06'); // Monday, January 6, 2025
    
    employees.forEach((emp, empIndex) => {
        // Different shift patterns for different employees
        const shiftPattern = shiftPatterns[empIndex % shiftPatterns.length];
        
        // Generate 7 days (Monday to Sunday)
        for (let day = 0; day < 7; day++) {
            const currentDate = new Date(startDate);
            currentDate.setDate(startDate.getDate() + day);
            const dateStr = currentDate.toISOString().split('T')[0];
            const dayOfWeek = currentDate.getDay(); // 0 = Sunday, 1 = Monday, etc.
            
            // Different week-off patterns for different employees
            let isWeekOff = false;
            let shiftStart = shiftPattern.start;
            let shiftEnd = shiftPattern.end;
            
            // Employee 1: Weekends off (Saturday, Sunday)
            if (emp.employee_id === 1 && (dayOfWeek === 0 || dayOfWeek === 6)) {
                isWeekOff = true;
                shiftStart = null;
                shiftEnd = null;
            }
            // Employee 2: Sunday off
            else if (emp.employee_id === 2 && dayOfWeek === 0) {
                isWeekOff = true;
                shiftStart = null;
                shiftEnd = null;
            }
            // Employee 3: Saturday off
            else if (emp.employee_id === 3 && dayOfWeek === 6) {
                isWeekOff = true;
                shiftStart = null;
                shiftEnd = null;
            }
            // Employee 4: Friday and Saturday off
            else if (emp.employee_id === 4 && (dayOfWeek === 5 || dayOfWeek === 6)) {
                isWeekOff = true;
                shiftStart = null;
                shiftEnd = null;
            }
            // Employee 5: Monday off
            else if (emp.employee_id === 5 && dayOfWeek === 1) {
                isWeekOff = true;
                shiftStart = null;
                shiftEnd = null;
            }
            // Employee 6: Wednesday off
            else if (emp.employee_id === 6 && dayOfWeek === 3) {
                isWeekOff = true;
                shiftStart = null;
                shiftEnd = null;
            }
            // Employee 7: No week off (works all 7 days)
            // Employee 8: Sunday off
            else if (emp.employee_id === 8 && dayOfWeek === 0) {
                isWeekOff = true;
                shiftStart = null;
                shiftEnd = null;
            }
            // Employee 9: Saturday and Sunday off
            else if (emp.employee_id === 9 && (dayOfWeek === 0 || dayOfWeek === 6)) {
                isWeekOff = true;
                shiftStart = null;
                shiftEnd = null;
            }
            // Employee 10: Tuesday off
            else if (emp.employee_id === 10 && dayOfWeek === 2) {
                isWeekOff = true;
                shiftStart = null;
                shiftEnd = null;
            }
            
            data.push({
                'Employee ID': emp.employee_id,
                'Employee Name': emp.name,
                'Date': dateStr,
                'Shift Start': shiftStart,
                'Shift End': shiftEnd,
                'Week Off': isWeekOff
            });
        }
    });
    
    return data;
}

/**
 * Generate 1 Month Roster Data
 */
function generate1MonthRoster() {
    const data = [];
    const startDate = new Date('2025-01-01'); // January 1, 2025
    const endDate = new Date('2025-01-31'); // January 31, 2025
    
    employees.forEach((emp, empIndex) => {
        // Different shift patterns for different employees
        const shiftPattern = shiftPatterns[empIndex % shiftPatterns.length];
        
        // Generate all days in January
        const currentDate = new Date(startDate);
        while (currentDate <= endDate) {
            const dateStr = currentDate.toISOString().split('T')[0];
            const dayOfWeek = currentDate.getDay();
            
            // Different week-off patterns for different employees
            let isWeekOff = false;
            let shiftStart = shiftPattern.start;
            let shiftEnd = shiftPattern.end;
            
            // Employee 1: Weekends off (Saturday, Sunday)
            if (emp.employee_id === 1 && (dayOfWeek === 0 || dayOfWeek === 6)) {
                isWeekOff = true;
                shiftStart = null;
                shiftEnd = null;
            }
            // Employee 2: Sunday off
            else if (emp.employee_id === 2 && dayOfWeek === 0) {
                isWeekOff = true;
                shiftStart = null;
                shiftEnd = null;
            }
            // Employee 3: Saturday off
            else if (emp.employee_id === 3 && dayOfWeek === 6) {
                isWeekOff = true;
                shiftStart = null;
                shiftEnd = null;
            }
            // Employee 4: Friday and Saturday off
            else if (emp.employee_id === 4 && (dayOfWeek === 5 || dayOfWeek === 6)) {
                isWeekOff = true;
                shiftStart = null;
                shiftEnd = null;
            }
            // Employee 5: Monday off
            else if (emp.employee_id === 5 && dayOfWeek === 1) {
                isWeekOff = true;
                shiftStart = null;
                shiftEnd = null;
            }
            // Employee 6: Wednesday off
            else if (emp.employee_id === 6 && dayOfWeek === 3) {
                isWeekOff = true;
                shiftStart = null;
                shiftEnd = null;
            }
            // Employee 7: No week off (works all days)
            // Employee 8: Sunday off
            else if (emp.employee_id === 8 && dayOfWeek === 0) {
                isWeekOff = true;
                shiftStart = null;
                shiftEnd = null;
            }
            // Employee 9: Saturday and Sunday off
            else if (emp.employee_id === 9 && (dayOfWeek === 0 || dayOfWeek === 6)) {
                isWeekOff = true;
                shiftStart = null;
                shiftEnd = null;
            }
            // Employee 10: Tuesday off
            else if (emp.employee_id === 10 && dayOfWeek === 2) {
                isWeekOff = true;
                shiftStart = null;
                shiftEnd = null;
            }
            
            data.push({
                'Employee ID': emp.employee_id,
                'Employee Name': emp.name,
                'Date': dateStr,
                'Shift Start': shiftStart,
                'Shift End': shiftEnd,
                'Week Off': isWeekOff
            });
            
            // Move to next day
            currentDate.setDate(currentDate.getDate() + 1);
        }
    });
    
    return data;
}

/**
 * Create Excel file from data
 */
function createExcelFile(data, filename) {
    // Create workbook
    const wb = XLSX.utils.book_new();
    
    // Convert data to worksheet
    const ws = XLSX.utils.json_to_sheet(data);
    
    // Set column widths
    ws['!cols'] = [
        { wch: 12 }, // Employee ID
        { wch: 20 }, // Employee Name
        { wch: 12 }, // Date
        { wch: 12 }, // Shift Start
        { wch: 12 }, // Shift End
        { wch: 10 }  // Week Off
    ];
    
    // Add worksheet to workbook
    XLSX.utils.book_append_sheet(wb, ws, 'Roster');
    
    // Write file
    const filePath = path.join(outputDir, filename);
    XLSX.writeFile(wb, filePath);
    
    console.log(`✅ Created: ${filePath}`);
    return filePath;
}

// Generate files
console.log('Generating roster test files...\n');

// Generate 1 Week Roster
const weekData = generate1WeekRoster();
createExcelFile(weekData, 'roster_test_1week.xlsx');
console.log(`   - Total rows: ${weekData.length} (10 employees × 7 days)\n`);

// Generate 1 Month Roster
const monthData = generate1MonthRoster();
createExcelFile(monthData, 'roster_test_1month.xlsx');
console.log(`   - Total rows: ${monthData.length} (10 employees × 31 days)\n`);

console.log('✅ All test files generated successfully!');
console.log(`\n📁 Files saved in: ${outputDir}`);
console.log('\n📋 Usage Instructions:');
console.log('1. For 1 week roster:');
console.log('   - Upload: roster_test_1week.xlsx');
console.log('   - Duration: "1 week"');
console.log('   - Start Date: "2025-01-06"');
console.log('\n2. For 1 month roster:');
console.log('   - Upload: roster_test_1month.xlsx');
console.log('   - Duration: "1 month"');
console.log('   - Start Date: "2025-01-01"');

