const express = require('express');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const app = express();

// Middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// CORS middleware
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');

    if (req.method === 'OPTIONS') {
        res.sendStatus(200);
    } else {
        next();
    }
});

app.use(express.static('.'));

// Load environment variables
require('dotenv').config();

// Import Telegram notification service
const TelegramNotificationService = require('./telegram_service');
const telegramService = new TelegramNotificationService();

// Secure admin credentials from environment variables
const ADMIN_USERNAME = process.env.ADMIN_USERNAME;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const JWT_SECRET = process.env.JWT_SECRET;

// Validate required environment variables
if (!ADMIN_USERNAME || !ADMIN_PASSWORD || !JWT_SECRET) {
    console.error('Missing required environment variables. Please check your .env file.');
    process.exit(1);
}

// Store active sessions (in production, use Redis or database)
const activeSessions = new Map();

// Generate secure token
function generateSecureToken() {
    return crypto.randomBytes(32).toString('hex');
}

// Verify session
function verifySession(token) {
    const session = activeSessions.get(token);
    if (!session) return false;

    const now = Date.now();
    const sessionAge = now - session.createdAt;
    const maxAge = 2 * 60 * 60 * 1000; // 2 hours

    if (sessionAge > maxAge) {
        activeSessions.delete(token);
        return false;
    }

    return true;
}

// Login endpoint
app.post('/api/admin/login', (req, res) => {
    const { username, password } = req.body;

    if (!username || !password) {
        return res.status(400).json({
            success: false,
            message: 'Username and password required'
        });
    }

    // Simulate processing delay
    setTimeout(() => {
        if (username === ADMIN_USERNAME && password === ADMIN_PASSWORD) {
            const token = generateSecureToken();
            const session = {
                token,
                username,
                createdAt: Date.now()
            };

            activeSessions.set(token, session);

            res.json({
                success: true,
                token,
                expiresIn: 7200 // 2 hours in seconds
            });
        } else {
            res.status(401).json({
                success: false,
                message: 'Invalid username or password'
            });
        }
    }, 1000);
});

// Verify session endpoint
app.post('/api/admin/verify', (req, res) => {
    const { token } = req.body;

    if (!token) {
        return res.status(400).json({ success: false, valid: false, message: 'Token required' });
    }

    if (verifySession(token)) {
        res.json({ success: true, valid: true });
    } else {
        res.status(401).json({ success: false, valid: false, message: 'Invalid or expired token' });
    }
});

// Logout endpoint
app.post('/api/admin/logout', (req, res) => {
    const { token } = req.body;
    activeSessions.delete(token);
    res.json({ success: true });
});

// Quote storage endpoints
const QUOTES_FILE = './quoteRequests.json';

// Initialize quotes file if it doesn't exist
function initializeQuotesFile() {
    if (!fs.existsSync(QUOTES_FILE)) {
        fs.writeFileSync(QUOTES_FILE, JSON.stringify([], null, 2));
    }
}

// Process quote submissions with direct handling
app.post('/api/quotes', (req, res) => {
    console.log('=== QUOTE SUBMISSION RECEIVED ===');
    console.log('Request body:', JSON.stringify(req.body, null, 2));

    try {
        const quoteData = req.body;

        // Basic validation
        if (!quoteData || !quoteData.customerName || !quoteData.customerEmail) {
            console.error('Invalid quote data received');
            return res.status(400).json({ 
                success: false, 
                message: 'Invalid quote data. Name and email are required.' 
            });
        }

        // Generate sequential quote ID
        initializeQuotesFile();
        const quotesFileData = fs.readFileSync(QUOTES_FILE, 'utf8');
        const existingQuotes = JSON.parse(quotesFileData);
        const newQuoteId = existingQuotes.length + 1;

        // Prepare quote data with sequential ID
        const processedQuote = {
            id: newQuoteId,
            ...quoteData,
            submittedAt: new Date().toISOString(),
            status: 'pending',
            createdAt: new Date().toISOString()
        };

        // Save quote to file
        existingQuotes.push(processedQuote);
        fs.writeFileSync(QUOTES_FILE, JSON.stringify(existingQuotes, null, 2));

        // Generate email content
        const emailContent = generateQuoteEmailContent(processedQuote);
        
        // Send email notification (you can integrate with your preferred email service)
        console.log('📧 Email content generated for quote #' + newQuoteId);
        
        // Log the email content for manual sending
        console.log('=== EMAIL CONTENT TO SEND ===');
        console.log('To: ffnav26@gmail.com');
        console.log('Subject: New Quote Request #' + newQuoteId + ' - ' + quoteData.customerName);
        console.log('Content:');
        console.log(emailContent);
        console.log('=== END EMAIL CONTENT ===');

        res.json({
            success: true,
            message: 'Quote submitted successfully',
            quoteId: newQuoteId,
            data: {
                id: newQuoteId,
                customerName: quoteData.customerName,
                customerEmail: quoteData.customerEmail,
                serviceType: quoteData.serviceType
            }
        });

    } catch (error) {
        console.error('❌ Error processing quote:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to process quote request',
            error: error.message
        });
    }
});

// Function to generate email content from template
function generateQuoteEmailContent(quoteData) {
    try {
        // Read the email template
        const templatePath = path.join(__dirname, 'email-templates', 'quote-notification-template.html');
        let emailTemplate = fs.readFileSync(templatePath, 'utf8');

        // Format service type for display
        const serviceTypeFormatted = quoteData.serviceType 
            ? quoteData.serviceType.split('-').map(word => 
                word.charAt(0).toUpperCase() + word.slice(1)
              ).join(' ')
            : 'Not specified';

        // Format additional services
        const additionalServices = quoteData.additionalServices && quoteData.additionalServices.length > 0
            ? quoteData.additionalServices.map(service => 
                service.split('-').map(word => 
                    word.charAt(0).toUpperCase() + word.slice(1)
                ).join(' ')
              ).join(', ')
            : 'None';

        // Replace template variables
        const replacements = {
            '{{QUOTE_ID}}': quoteData.id,
            '{{CUSTOMER_NAME}}': quoteData.customerName || 'Not provided',
            '{{CUSTOMER_EMAIL}}': quoteData.customerEmail || 'Not provided',
            '{{PHONE}}': quoteData.phone || 'Not provided',
            '{{COMPANY}}': quoteData.company || 'Not provided',
            '{{SERVICE_TYPE}}': serviceTypeFormatted,
            '{{ORIGIN}}': quoteData.origin || 'Not specified',
            '{{DESTINATION}}': quoteData.destination || 'Not specified',
            '{{CARGO_TYPE}}': quoteData.cargoType || 'Not specified',
            '{{INCOTERMS}}': quoteData.incoterms || 'Not specified',
            '{{WEIGHT}}': quoteData.weight || '0',
            '{{VOLUME}}': quoteData.volume || '0',
            '{{PACKAGES}}': quoteData.packages || '0',
            '{{LENGTH}}': quoteData.length || '0',
            '{{WIDTH}}': quoteData.width || '0',
            '{{HEIGHT}}': quoteData.height || '0',
            '{{ADDITIONAL_SERVICES}}': additionalServices,
            '{{SPECIAL_REQUIREMENTS}}': quoteData.specialRequirements || 'None',
            '{{SUBMITTED_AT}}': new Date(quoteData.submittedAt).toLocaleString(),
            '{{MARKETING_CONSENT}}': quoteData.marketingConsent ? 'Yes' : 'No'
        };

        // Replace all template variables
        for (const [placeholder, value] of Object.entries(replacements)) {
            emailTemplate = emailTemplate.replace(new RegExp(placeholder, 'g'), value);
        }

        return emailTemplate;
    } catch (error) {
        console.error('❌ Error generating email content:', error);
        return `New quote request received from ${quoteData.customerName} (${quoteData.customerEmail})`;
    }
}

// Test Telegram notification endpoint
app.post('/api/test/telegram', async (req, res) => {
    try {
        console.log('🧪 Testing Telegram notification...');
        const success = await telegramService.testTelegramConnection();
        
        if (success) {
            res.json({ success: true, message: 'Telegram test notification sent successfully!' });
        } else {
            res.json({ success: false, message: 'Failed to send Telegram test notification. Check server logs for details.' });
        }
    } catch (error) {
        console.error('❌ Telegram test error:', error);
        res.status(500).json({ success: false, message: 'Telegram test failed', error: error.message });
    }
});

// Get all quotes
app.get('/api/quotes', (req, res) => {
    try {
        initializeQuotesFile();

        const quotesData = fs.readFileSync(QUOTES_FILE, 'utf8');
        const quotes = JSON.parse(quotesData);

        res.json({ success: true, quotes });
    } catch (error) {
        console.error('Error reading quotes:', error);
        res.status(500).json({ success: false, quotes: [] });
    }
});

// Update quote status
app.post('/api/quotes/update', (req, res) => {
    try {
        const { token, quoteId, updates } = req.body;

        // Verify admin session
        if (!verifySession(token)) {
            return res.status(401).json({ success: false, message: 'Unauthorized' });
        }

        initializeQuotesFile();

        const quotesData = fs.readFileSync(QUOTES_FILE, 'utf8');
        const quotes = JSON.parse(quotesData);

        // Find and update quote
        const quoteIndex = quotes.findIndex(q => q.id === quoteId);
        if (quoteIndex === -1) {
            return res.status(404).json({ success: false, message: 'Quote not found' });
        }

        // Update quote
        quotes[quoteIndex] = { ...quotes[quoteIndex], ...updates, lastUpdated: new Date().toISOString() };

        // Write back to file
        fs.writeFileSync(QUOTES_FILE, JSON.stringify(quotes, null, 2));

        res.json({ success: true, message: 'Quote updated successfully' });
    } catch (error) {
        console.error('Error updating quote:', error);
        res.status(500).json({ success: false, message: 'Failed to update quote' });
    }
});

// Serve quote page
app.get('/quote', (req, res) => {
    res.sendFile(path.join(__dirname, 'new.html'));
});

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, '0.0.0.0', () => {
    console.log(`Secure server running on port ${PORT}`);
    console.log('Admin credentials loaded from environment variables');
});