
const { spawn } = require('child_process');
const path = require('path');

class TelegramNotificationService {
    constructor() {
        this.pythonPath = 'python3'; // or 'python' depending on your system
        this.botScriptPath = path.join(__dirname, 'telegram_bot.py');
    }

    async sendQuoteNotification(quoteData) {
        return new Promise((resolve, reject) => {
            try {
                console.log('📤 Sending quote notification to Telegram...');
                console.log('📋 Quote data:', JSON.stringify(quoteData, null, 2));
                
                // Check if environment variables are set
                if (!process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_CHAT_ID) {
                    console.error('❌ Telegram bot token or chat ID not configured in environment variables');
                    resolve(false);
                    return;
                }
                
                // Convert quote data to JSON string
                const quoteJson = JSON.stringify(quoteData);
                
                // Spawn Python process
                const pythonProcess = spawn(this.pythonPath, [this.botScriptPath, quoteJson], {
                    stdio: ['pipe', 'pipe', 'pipe'],
                    env: { ...process.env } // Pass environment variables to Python process
                });

                let output = '';
                let errorOutput = '';

                pythonProcess.stdout.on('data', (data) => {
                    const text = data.toString();
                    output += text;
                    console.log('🐍 Python stdout:', text.trim());
                });

                pythonProcess.stderr.on('data', (data) => {
                    const text = data.toString();
                    errorOutput += text;
                    console.error('🐍 Python stderr:', text.trim());
                });

                pythonProcess.on('close', (code) => {
                    console.log(`🐍 Python process exited with code: ${code}`);
                    if (code === 0) {
                        console.log('✅ Telegram notification sent successfully');
                        console.log('📤 Full Python output:', output);
                        resolve(true);
                    } else {
                        console.error('❌ Failed to send Telegram notification');
                        console.error('📤 Error output:', errorOutput);
                        console.error('📤 Full output:', output);
                        resolve(false);
                    }
                });

                pythonProcess.on('error', (error) => {
                    console.error('❌ Error spawning Python process:', error);
                    console.error('💡 Make sure Python 3 is installed and accessible');
                    resolve(false);
                });

                // Set timeout for the process
                setTimeout(() => {
                    if (!pythonProcess.killed) {
                        console.error('❌ Telegram notification timeout - killing process');
                        pythonProcess.kill('SIGTERM');
                        resolve(false);
                    }
                }, 15000); // 15 second timeout

            } catch (error) {
                console.error('❌ Error in Telegram notification service:', error);
                resolve(false);
            }
        });
    }
async testTelegramConnection() {
        console.log('🧪 Testing Telegram bot connection...');
        
        const testQuote = {
            id: 'TEST-' + Date.now(),
            customerName: 'Test Customer',
            customerEmail: 'test@example.com',
            serviceType: 'sea-freight',
            origin: 'Test Origin',
            destination: 'Test Destination',
            submittedAt: new Date().toISOString(),
            status: 'test'
        };

        return await this.sendQuoteNotification(testQuote);
    }
}

module.exports = TelegramNotificationService;
