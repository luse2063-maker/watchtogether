/**
 * Generates a random 6-digit room ID.
 * @returns {string} 6-digit number string
 */
export function generateRoomId() {
    return Math.floor(100000 + Math.random() * 900000).toString();
}

/**
 * Parses query parameters from a URL.
 * @param {string} url - The URL to parse.
 * @returns {URLSearchParams} Search params object
 */
export function getQueryParams() {
    return new URLSearchParams(window.location.search);
}

/**
 * Formats a timestamp into HH:MM.
 * @param {number} timestamp - Date timestamp
 * @returns {string} Formatted time string
 */
export function formatTime(timestamp) {
    const date = new Date(timestamp);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * Simple debounce function to limit function call rate.
 * @param {Function} func 
 * @param {number} wait 
 * @returns {Function}
 */
export function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}
