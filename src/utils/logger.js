/**
 * Structured Application Logger
 */

const logLevels = {
    INFO: 'INFO',
    WARN: 'WARN',
    ERROR: 'ERROR',
    DEBUG: 'DEBUG'
};

const formatMessage = (level, message, meta = '') => {
    const timestamp = new Date().toISOString();
    const metaStr = meta ? ` | ${typeof meta === 'object' ? JSON.stringify(meta) : meta}` : '';
    return `[${timestamp}] [${level}] ${message}${metaStr}`;
};

const logger = {
    info: (message, meta) => console.log('\x1b[36m%s\x1b[0m', formatMessage(logLevels.INFO, message, meta)),
    warn: (message, meta) => console.warn('\x1b[33m%s\x1b[0m', formatMessage(logLevels.WARN, message, meta)),
    error: (message, meta) => console.error('\x1b[31m%s\x1b[0m', formatMessage(logLevels.ERROR, message, meta)),
    debug: (message, meta) => {
        if (process.env.NODE_ENV !== 'production') {
            console.log('\x1b[90m%s\x1b[0m', formatMessage(logLevels.DEBUG, message, meta));
        }
    }
};

module.exports = logger;
