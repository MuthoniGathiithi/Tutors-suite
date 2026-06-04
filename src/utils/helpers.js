// Utility functions and constants

export const QUESTION_TYPES = {
  MULTIPLE_CHOICE: 'multiple_choice',
  TRUE_FALSE: 'true_false',
  SHORT_ANSWER: 'short_answer'
}

export const EXAM_STATUS = {
  DRAFT: 'draft',
  PUBLISHED: 'published',
  ACTIVE: 'active',
  COMPLETED: 'completed'
}

export const VIOLATION_TYPES = {
  TAB_SWITCH: 'tab_switch',
  FULLSCREEN_EXIT: 'fullscreen_exit',
  WEBCAM_OFF: 'webcam_off',
  COPY_PASTE: 'copy_paste_attempt',
  DEVTOOLS: 'devtools_attempt',
  WINDOW_BLUR: 'window_blur',
  RIGHT_CLICK: 'right_click'
}

export const SEVERITY_LEVELS = {
  INFO: 'info',
  WARNING: 'warning',
  CRITICAL: 'critical'
}

// Format functions
export const formatDate = (date) => {
  return new Date(date).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  })
}

export const formatTime = (seconds) => {
  if (seconds <= 0) return '0m 0s'
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const secs = seconds % 60

  if (hours > 0) {
    return `${hours}h ${minutes}m ${secs}s`
  }
  return `${minutes}m ${secs}s`
}

export const formatDateTime = (date) => {
  return new Date(date).toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  })
}

// Parse server/DB date values robustly.
// - Accepts Date objects, ISO strings with timezone, and local 'YYYY-MM-DDTHH:MM' inputs.
// - Returns a Date object or null for invalid input.
export const parseServerDate = (val) => {
  if (!val && val !== 0) return null
  if (val instanceof Date) return val
  if (typeof val !== 'string') return null

  // If string contains a timezone indicator (Z or +/-HH:MM), use native parser
  if (/[zZ]$/.test(val) || /[+-]\d{2}:?\d{2}$/.test(val)) {
    const d = new Date(val)
    return Number.isNaN(d.getTime()) ? null : d
  }

  // Accept local input format produced by <input type="datetime-local">: YYYY-MM-DDTHH:MM
  const m = String(val).match(/^([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2})/)
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), 0, 0)

  // Fallback to native parser
  const d = new Date(val)
  return Number.isNaN(d.getTime()) ? null : d
}

// Validation functions
export const validateEmail = (email) => {
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  return re.test(email)
}

// Calculation functions
export const calculatePercentage = (score, total) => {
  if (total === 0) return 0
  return ((score / total) * 100).toFixed(2)
}

export const calculateGrade = (percentage) => {
  if (percentage >= 90) return 'A'
  if (percentage >= 80) return 'B'
  if (percentage >= 70) return 'C'
  if (percentage >= 60) return 'D'
  return 'F'
}

export const getScoreStatus = (score, passingMarks) => {
  return score >= passingMarks ? 'passed' : 'failed'
}

// Color functions for UI
export const getStatusColor = (status) => {
  const colors = {
    passed: 'text-green-600',
    failed: 'text-red-600',
    pending: 'text-yellow-600',
    active: 'text-blue-600'
  }
  return colors[status] || colors.pending
}

export const getSeverityColor = (severity) => {
  const colors = {
    info: 'text-blue-600',
    warning: 'text-yellow-600',
    critical: 'text-red-600'
  }
  return colors[severity] || colors.info
}

// Violation severity calculator
export const calculateViolationSeverity = (violationCount) => {
  if (violationCount === 0) return 'info'
  if (violationCount <= 2) return 'warning'
  return 'critical'
}

// Timer helper
export const timeStringToSeconds = (timeString) => {
  // Convert "HH:MM:SS" or "MM:SS" to seconds
  const parts = timeString.split(':').map(Number)
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2]
  } else if (parts.length === 2) {
    return parts[0] * 60 + parts[1]
  }
  return 0
}

// Storage helpers
export const storage = {
  setItem: (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch (err) {
      console.error('Storage error:', err)
    }
  },
  getItem: (key) => {
    try {
      const item = localStorage.getItem(key)
      return item ? JSON.parse(item) : null
    } catch (err) {
      console.error('Storage error:', err)
      return null
    }
  },
  removeItem: (key) => {
    try {
      localStorage.removeItem(key)
    } catch (err) {
      console.error('Storage error:', err)
    }
  },
  clear: () => {
    try {
      localStorage.clear()
    } catch (err) {
      console.error('Storage error:', err)
    }
  }
}

// API error handler
export const handleApiError = (error) => {
  if (error.response) {
    // Server responded with error status
    return error.response.data?.message || 'Request failed'
  } else if (error.request) {
    // Request made but no response
    return 'No response from server'
  } else {
    // Error in request setup
    return error.message || 'An error occurred'
  }
}

// Generate unique ID
export const generateId = () => {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
}

// Debounce function
export const debounce = (func, wait) => {
  let timeout
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout)
      func(...args)
    }
    clearTimeout(timeout)
    timeout = setTimeout(later, wait)
  }
}

// Throttle function
export const throttle = (func, limit) => {
  let inThrottle
  return function(...args) {
    if (!inThrottle) {
      func.apply(this, args)
      inThrottle = true
      setTimeout(() => (inThrottle = false), limit)
    }
  }
}
